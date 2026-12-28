import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db, pool } from "../db";
import { athletes, gyms, programmedWorkouts, users } from "../db/schema";
import { getAthleteById } from "../data/athlete";
import { getAssignedWorkoutForAthlete } from "../../../test/first-segment";
import { getClassSessionsForGym } from "../data/gym-class";
import { Equipment } from "../domain/models/equipment";
import { MembershipRole } from "../domain/models/gym";
import { ScoreType, WorkoutFormat, type Workout } from "../domain/models/workout";
import { newId } from "../ids";
import { createClassForOwner } from "./gym-class";
import { createGymForOwner, grantGymMembership } from "./gym";
import { reserveClassSessionForAthlete } from "./reservation";
import { getOptedOutMovementIds, setMovementOptOut } from "./movement-opt-out";

const ownerUserId = newId("test_user");
const ownerAthleteId = newId("test_ath");
const memberUserId = newId("test_user");
const memberAthleteId = newId("test_ath");
let gymId: string | undefined;

const workout: Workout = {
  id: newId("wod"),
  name: "Squats and burpees",
  format: WorkoutFormat.AMRAP,
  movements: [
    { movementId: "back_squat", reps: 10, rxLoad: { male: 135, female: 95 } },
    { movementId: "burpee", reps: 10 },
  ],
  timeCap: 12,
  scoreType: ScoreType.RoundsAndReps,
  isBenchmark: false,
};

beforeAll(async () => {
  await db.insert(users).values([
    { id: ownerUserId, name: "Owner", email: `${ownerUserId}@test.local` },
    { id: memberUserId, name: "Member", email: `${memberUserId}@test.local` },
  ]);
  await db.insert(athletes).values([
    { id: ownerAthleteId, userId: ownerUserId, name: "Owner", sex: "male", equipment: [] },
    { id: memberAthleteId, userId: memberUserId, name: "Member", sex: "male", equipment: [] },
  ]);
});

afterAll(async () => {
  if (gymId) await db.delete(gyms).where(eq(gyms.id, gymId));
  await db.delete(users).where(inArray(users.id, [ownerUserId, memberUserId]));
  await pool.end();
});

describe("Movement Opt-Outs", () => {
  it("toggles idempotently and hydrates onto the athlete", async () => {
    await setMovementOptOut(memberAthleteId, "burpee", true);
    await setMovementOptOut(memberAthleteId, "burpee", true);
    await setMovementOptOut(memberAthleteId, "run", true);
    expect((await getOptedOutMovementIds(memberAthleteId)).sort()).toEqual(["burpee", "run"]);

    await setMovementOptOut(memberAthleteId, "run", false);
    await setMovementOptOut(memberAthleteId, "run", false);
    const athlete = await getAthleteById(memberAthleteId);
    expect([...(athlete?.optedOutMovements ?? [])]).toEqual(["burpee"]);
  });

  it("rejects movements that are not in the library", async () => {
    await expect(setMovementOptOut(memberAthleteId, "not_a_movement", true)).rejects.toThrow(
      /Unknown movement/,
    );
  });

  it("substitutes opted-out movements in upcoming class workouts, and restores them", async () => {
    gymId = await createGymForOwner(ownerAthleteId, {
      name: "Opt-Out Barbell",
      floor: [
        { equipment: Equipment.Barbell },
        { equipment: Equipment.Plates },
        { equipment: Equipment.SquatRack },
      ],
    });
    await grantGymMembership(gymId, ownerAthleteId, {
      email: `${memberUserId}@test.local`,
      role: MembershipRole.Member,
    });
    const classId = await createClassForOwner(
      gymId,
      ownerAthleteId,
      {
        name: "Noon",
        coachAthleteId: ownerAthleteId,
        weeklyTimes: [{ dayOfWeek: 1, localTime: "12:00" }],
        timeZone: "America/Chicago",
        capacity: 20,
      },
      { startDate: "2027-03-01", endDate: "2027-03-01" },
    );
    const [session] = await getClassSessionsForGym(gymId, ownerAthleteId, [classId]);
    await db.insert(programmedWorkouts).values({
      id: newId("programmed_workout"),
      classSessionId: session.id,
      workout,
      programmedByAthleteId: ownerAthleteId,
    });
    await reserveClassSessionForAthlete(session.id, memberAthleteId, new Date("2027-02-01T00:00:00Z"));

    // Already opted out of burpees before reserving.
    let assigned = await getAssignedWorkoutForAthlete(session.id, memberAthleteId);
    expect(assigned?.workout.movements.map(({ movementId }) => movementId)).toEqual([
      "back_squat",
      expect.not.stringMatching(/^burpee$/),
    ]);
    expect(assigned?.changes.find(({ movementIndex }) => movementIndex === 1)?.explanations).toContain(
      "Opted out",
    );

    // Opting out after the fact re-personalises the upcoming workout.
    await setMovementOptOut(memberAthleteId, "back_squat", true);
    assigned = await getAssignedWorkoutForAthlete(session.id, memberAthleteId);
    expect(assigned?.workout.movements[0].movementId).not.toBe("back_squat");

    await setMovementOptOut(memberAthleteId, "back_squat", false);
    await setMovementOptOut(memberAthleteId, "burpee", false);
    assigned = await getAssignedWorkoutForAthlete(session.id, memberAthleteId);
    expect(assigned?.workout.movements.map(({ movementId }) => movementId)).toEqual([
      "back_squat",
      "burpee",
    ]);
  });
});
