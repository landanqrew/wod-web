import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, pool } from "../db";
import { athletes, gyms, programmedWorkouts, users } from "../db/schema";
import { getAssignedWorkoutsForAthlete } from "../data/assigned-workout";
import { getClassSessionsForGym } from "../data/gym-class";
import { getProgrammedWorkoutsForSession } from "../data/programmed-workout";
import { getClassSessionRoster } from "../data/roster";
import { getPRs, getResults } from "../data/training";
import { Equipment } from "../domain/models/equipment";
import { MembershipRole } from "../domain/models/gym";
import { MAX_SEGMENTS, ScoreType, WorkoutFormat, type Workout } from "../domain/models/workout";
import { countSessions } from "../domain/tracking/sessions";
import { newId } from "../ids";
import { assignedWorkoutId, programmedWorkoutId } from "../../../test/first-segment";
import {
  ensureAssignedWorkoutsForAthlete,
  reconcileAssignedWorkoutsForAthlete,
} from "./assigned-workout";
import { overrideAssignedWorkoutForAthlete } from "./assigned-workout-override";
import { createGymForOwner, grantGymMembership } from "./gym";
import { createClassForOwner } from "./gym-class";
import { saveGymLibraryWorkout } from "./gym-library";
import { promoteLoadAdjustmentForAthlete } from "./load-adjustment";
import { logAssignedWorkoutResultForAthlete, logResultForAthlete } from "./log";
import {
  generateProgrammedWorkoutForGymDay,
  programGymDay,
  programGymDayFromSource,
  removeProgrammedSegmentForSession,
  updateProgrammedWorkoutForSession,
} from "./programmed-workout";
import { reserveClassSessionForAthlete } from "./reservation";

const owner = { userId: newId("test_user"), athleteId: newId("test_ath") };
const member = { userId: newId("test_user"), athleteId: newId("test_ath") };
const afterClass = new Date("2027-06-30T00:00:00Z");
let gymId: string;
let classId: string;

const squats: Workout = {
  id: newId("wod"),
  name: "Squats",
  format: WorkoutFormat.Strength,
  movements: [{ movementId: "back_squat", reps: 5, rxLoad: { male: 225, female: 155 } }],
  rounds: 5,
  scoreType: ScoreType.Load,
  isBenchmark: false,
};
const emom: Workout = {
  id: newId("wod"),
  name: "Bench EMOM",
  format: WorkoutFormat.EMOM,
  movements: [
    { movementId: "bench_press", reps: 5, rxLoad: { male: 135, female: 95 } },
    { movementId: "push_up", reps: 10 },
  ],
  emomMinutes: 10,
  scoreType: ScoreType.None,
  isBenchmark: false,
};

const names = (segments: Array<{ workout: Workout }>) => segments.map(({ workout }) => workout.name);
const assignedTo = (sessionId: string) => getAssignedWorkoutsForAthlete(sessionId, member.athleteId);
const programmedFor = (sessionId: string) =>
  getProgrammedWorkoutsForSession(sessionId, owner.athleteId);

/** Each test takes its own Monday. */
async function sessionsOn(localDate: string) {
  const sessions = await getClassSessionsForGym(gymId, owner.athleteId, [classId]);
  return sessions.filter((session) => session.localDate === localDate);
}

async function reservedSession(localDate: string) {
  const [session] = await sessionsOn(localDate);
  await reserveClassSessionForAthlete(session.id, member.athleteId, new Date("2027-05-01T00:00:00Z"));
  return session;
}

function resultFor(segmentIndex: number, localDate: string, overrides = {}) {
  return {
    performedAt: `${localDate}T14:00:00Z`,
    scoreType: segmentIndex === 0 ? ScoreType.Load : ScoreType.None,
    peakLoad: segmentIndex === 0 ? 155 : undefined,
    rx: true,
    movementResults: [],
    ...overrides,
  };
}

beforeAll(async () => {
  await db.insert(users).values(
    [owner, member].map(({ userId }) => ({ id: userId, name: userId, email: `${userId}@test.local` })),
  );
  await db.insert(athletes).values(
    [owner, member].map(({ userId, athleteId }) => ({
      id: athleteId,
      userId,
      name: athleteId,
      sex: "female",
      equipment: [],
    })),
  );
  gymId = await createGymForOwner(owner.athleteId, {
    name: "Segment Gym",
    floor: [
      { equipment: Equipment.Barbell },
      { equipment: Equipment.Plates },
      { equipment: Equipment.SquatRack },
      { equipment: Equipment.Bench },
    ],
  });
  await grantGymMembership(gymId, owner.athleteId, {
    email: `${member.userId}@test.local`,
    role: MembershipRole.Member,
  });
  classId = await createClassForOwner(
    gymId,
    owner.athleteId,
    {
      name: "Morning",
      coachAthleteId: owner.athleteId,
      weeklyTimes: [{ dayOfWeek: 1, localTime: "06:00" }],
      timeZone: "America/Chicago",
      capacity: 12,
    },
    { startDate: "2027-05-03", endDate: "2027-06-28" },
  );
});

afterAll(async () => {
  if (gymId) await db.delete(gyms).where(eq(gyms.id, gymId));
  for (const { userId } of [owner, member]) await db.delete(users).where(eq(users.id, userId));
  await pool.end();
});

describe("Class Sessions with several Segments", () => {
  it("adds Segments to a day and gives each athlete a version of every one", async () => {
    const day = "2027-05-03";
    const session = await reservedSession(day);
    await programGymDay(gymId, owner.athleteId, day, squats);
    await programGymDay(gymId, owner.athleteId, day, emom, null, "append");
    expect(names(await programmedFor(session.id))).toEqual(["Squats", "Bench EMOM"]);
    expect(names(await assignedTo(session.id))).toEqual(["Squats", "Bench EMOM"]);

    await programGymDay(gymId, owner.athleteId, day, { ...squats, name: "Heavier" }, null, 0);
    expect(names(await assignedTo(session.id))).toEqual(["Heavier", "Bench EMOM"]);
  });

  it("covers every Segment when the athlete reserves later, or predates one", async () => {
    const day = "2027-05-10";
    await programGymDay(gymId, owner.athleteId, day, squats);
    await programGymDay(gymId, owner.athleteId, day, emom, null, "append");
    const session = await reservedSession(day);
    expect(names(await assignedTo(session.id))).toEqual(["Squats", "Bench EMOM"]);

    await db.insert(programmedWorkouts).values({
      id: newId("programmed_workout"),
      classSessionId: session.id,
      segmentIndex: 2,
      workout: { ...emom, name: "Late addition" },
    });
    await ensureAssignedWorkoutsForAthlete(member.athleteId);
    expect(names(await assignedTo(session.id))).toEqual(["Squats", "Bench EMOM", "Late addition"]);
  });

  it("adds to a shorter session instead of leaving a gap, up to the limit", async () => {
    const day = "2027-05-17";
    const [session] = await sessionsOn(day);
    await programGymDay(gymId, owner.athleteId, day, squats, null, 2);
    for (let count = 1; count < MAX_SEGMENTS; count += 1) {
      await programGymDay(gymId, owner.athleteId, day, emom, null, "append");
    }
    expect((await programmedFor(session.id)).map(({ segmentIndex }) => segmentIndex)).toEqual([
      0, 1, 2, 3,
    ]);
    await expect(
      programGymDay(gymId, owner.athleteId, day, emom, null, "append"),
    ).rejects.toThrow("at most");
  });

  it("generates a Segment that avoids what the others use", async () => {
    const day = "2027-05-24";
    const [session] = await sessionsOn(day);
    await programGymDay(gymId, owner.athleteId, day, squats);
    await generateProgrammedWorkoutForGymDay(
      gymId,
      owner.athleteId,
      day,
      { format: WorkoutFormat.EMOM },
      "append",
    );
    const [, generated] = await programmedFor(session.id);
    expect(generated.workout.format).toBe(WorkoutFormat.EMOM);
    expect(generated.workout.movements.map(({ movementId }) => movementId)).not.toContain("back_squat");
  });

  it("edits, overrides and reconciles only the Segment it is pointed at", async () => {
    const day = "2027-05-31";
    const session = await reservedSession(day);
    await programGymDay(gymId, owner.athleteId, day, squats);
    await programGymDay(gymId, owner.athleteId, day, emom, null, "append");

    await overrideAssignedWorkoutForAthlete(session.id, member.athleteId, {
      assignedWorkoutId: await assignedWorkoutId(session.id, member.athleteId, 1),
      movementIndex: 0,
      load: 65,
    });
    const loads = async () =>
      (await assignedTo(session.id)).map(({ workout }) => workout.movements[0].load);
    const [squatLoad] = await loads();
    expect(await loads()).toEqual([squatLoad, 65]);

    await updateProgrammedWorkoutForSession(
      session.id,
      owner.athleteId,
      await programmedWorkoutId(session.id, 1),
      { ...emom, name: "Longer EMOM", emomMinutes: 14 },
    );
    await reconcileAssignedWorkoutsForAthlete(member.athleteId);
    expect(names(await assignedTo(session.id))).toEqual(["Squats", "Longer EMOM"]);
    expect(await loads()).toEqual([squatLoad, 65]);

    await expect(
      promoteLoadAdjustmentForAthlete(member.athleteId, {
        classSessionId: session.id,
        assignedWorkoutId: await assignedWorkoutId(session.id, member.athleteId, 0),
        movementIndex: 0,
        reason: "capability",
      }),
    ).rejects.toThrow("must be promoted from a load Override");
    await expect(
      promoteLoadAdjustmentForAthlete(member.athleteId, {
        classSessionId: session.id,
        assignedWorkoutId: await assignedWorkoutId(session.id, member.athleteId, 1),
        movementIndex: 0,
        reason: "capability",
      }),
    ).resolves.toMatchObject({ status: "created" });

    const roster = await getClassSessionRoster(session.id, owner.athleteId);
    expect(roster.programmedWorkouts.map(({ name }) => name)).toEqual(["Squats", "Longer EMOM"]);
    expect(roster.athletes[0].segments[1].diffs).toMatchObject([
      { programmedMovementId: "bench_press", fields: [{ field: "load", assignedValue: 65 }] },
    ]);
  });

  it("locks a Segment when it is logged and leaves the rest open", async () => {
    const day = "2027-06-07";
    const session = await reservedSession(day);
    const source = await saveGymLibraryWorkout(gymId, owner.athleteId, squats);
    await programGymDayFromSource(gymId, owner.athleteId, day, source);
    await programGymDay(gymId, owner.athleteId, day, emom, null, "append");

    const log = async (segmentIndex: number, overrides = {}) =>
      logAssignedWorkoutResultForAthlete(
        session.id,
        member.athleteId,
        {
          ...resultFor(segmentIndex, day, overrides),
          assignedWorkoutId: await assignedWorkoutId(session.id, member.athleteId, segmentIndex),
        },
        afterClass,
      );
    const { result, prs } = await log(0);
    expect(result.sourceWorkoutId).toBe(source);
    expect(prs).toMatchObject([{ referenceType: "workout", referenceId: source, value: 155 }]);
    expect((await assignedTo(session.id)).map(({ resultLogged }) => resultLogged)).toEqual([true, false]);

    const override = async (segmentIndex: number) =>
      overrideAssignedWorkoutForAthlete(session.id, member.athleteId, {
        assignedWorkoutId: await assignedWorkoutId(session.id, member.athleteId, segmentIndex),
        movementIndex: 0,
        reps: 3,
      });
    await expect(override(0)).rejects.toThrow("completed Assigned Workout");
    await expect(override(1)).resolves.toBeNull();
    await updateProgrammedWorkoutForSession(
      session.id,
      owner.athleteId,
      await programmedWorkoutId(session.id, 0),
      { ...squats, name: "Changed" },
    );
    await updateProgrammedWorkoutForSession(
      session.id,
      owner.athleteId,
      await programmedWorkoutId(session.id, 1),
      { ...emom, name: "Changed" },
    );
    expect(names(await assignedTo(session.id))).toEqual(["Squats", "Changed"]);

    await expect(log(0)).rejects.toThrow();
    await expect(log(1, { scoreType: ScoreType.Load })).rejects.toThrow("score type");
    const second = await log(1);
    expect(second.result.sourceWorkoutId).toBeUndefined();
    const results = (await getResults(member.athleteId)).filter(
      ({ classSessionId }) => classSessionId === session.id,
    );
    expect(results).toHaveLength(2);
    expect(countSessions(results)).toBe(1);
    await expect(
      removeProgrammedSegmentForSession(
        session.id,
        owner.athleteId,
        await programmedWorkoutId(session.id, 0),
      ),
    ).rejects.toThrow("logged Segment");
  });

  it("removes a Segment and closes the gap, keeping athletes' edits to the others", async () => {
    const day = "2027-06-14";
    const session = await reservedSession(day);
    const remove = async (segmentIndex: number, athleteId = owner.athleteId) =>
      removeProgrammedSegmentForSession(
        session.id,
        athleteId,
        await programmedWorkoutId(session.id, segmentIndex),
      );
    await programGymDay(gymId, owner.athleteId, day, squats);
    await programGymDay(gymId, owner.athleteId, day, { ...emom, name: "Middle" }, null, "append");
    await programGymDay(gymId, owner.athleteId, day, emom, null, "append");
    await overrideAssignedWorkoutForAthlete(session.id, member.athleteId, {
      assignedWorkoutId: await assignedWorkoutId(session.id, member.athleteId, 2),
      movementIndex: 1,
      reps: 7,
    });

    await expect(
      remove(1, member.athleteId),
    ).rejects.toThrow("not found");
    await remove(1);
    expect(names(await programmedFor(session.id))).toEqual(["Squats", "Bench EMOM"]);
    const assigned = await assignedTo(session.id);
    expect(assigned.map(({ segmentIndex }) => segmentIndex)).toEqual([0, 1]);
    expect(assigned[1].workout.movements[1].reps).toBe(7);

    await remove(0);
    await expect(remove(0)).rejects.toThrow(
      "at least one Segment",
    );
  });
});

describe("a page that predates a removed Segment", () => {
  it("still writes to the Segment it was showing", async () => {
    const day = "2027-06-21";
    const session = await reservedSession(day);
    await programGymDay(gymId, owner.athleteId, day, squats);
    await programGymDay(gymId, owner.athleteId, day, emom, null, "append");
    await programGymDay(gymId, owner.athleteId, day, { ...emom, name: "Last" }, null, "append");
    const [squatsId, emomId] = [
      await programmedWorkoutId(session.id, 0),
      await programmedWorkoutId(session.id, 1),
    ];
    const shownEmom = await assignedWorkoutId(session.id, member.athleteId, 1);
    await removeProgrammedSegmentForSession(session.id, owner.athleteId, squatsId);

    await expect(
      removeProgrammedSegmentForSession(session.id, owner.athleteId, squatsId),
    ).rejects.toThrow("Programmed Workout not found");
    await overrideAssignedWorkoutForAthlete(session.id, member.athleteId, {
      assignedWorkoutId: shownEmom,
      movementIndex: 1,
      reps: 4,
    });
    await updateProgrammedWorkoutForSession(session.id, owner.athleteId, emomId, {
      ...emom,
      name: "Edited",
    });
    await logAssignedWorkoutResultForAthlete(
      session.id,
      member.athleteId,
      { ...resultFor(1, day), assignedWorkoutId: shownEmom },
      afterClass,
    );

    const assigned = await assignedTo(session.id);
    expect(
      assigned.map(({ workout, resultLogged }) => [
        workout.name,
        workout.movements[1].reps,
        resultLogged,
      ]),
    ).toEqual([
      ["Edited", 4, true],
      ["Last", 10, false],
    ]);
  });
});

describe("solo sessions with several Segments", () => {
  it("logs one result per Segment, tied together", async () => {
    const sessionGroupId = newId("group");
    const log = (workout: Workout, extra = {}) =>
      logResultForAthlete(owner.athleteId, {
        workout,
        workoutId: workout.id,
        sessionGroupId,
        performedAt: "2027-06-01T12:00:00Z",
        scoreType: workout.scoreType,
        rx: true,
        movementResults: [],
        ...extra,
      });
    await log(squats, { peakLoad: 200 });
    await log(emom);

    const results = await getResults(owner.athleteId);
    expect(results).toHaveLength(2);
    expect(results.every((result) => result.sessionGroupId === sessionGroupId)).toBe(true);
    expect(countSessions(results)).toBe(1);
    expect(await getPRs(owner.athleteId)).toMatchObject([{ referenceId: squats.id, value: 200 }]);
  });
});
