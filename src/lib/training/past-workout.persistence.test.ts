import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, pool } from "@/lib/db";
import { athletes, users } from "@/lib/db/schema";
import { getPRs, getResult, getWorkout } from "@/lib/data/training";
import { ScoreType, WorkoutFormat } from "@/lib/domain/models/workout";
import { newId } from "@/lib/ids";
import { deleteResultForAthlete, logPastWorkoutForAthlete } from "./log";

const userId = newId("test_user");
const athleteId = newId("test_ath");
const now = new Date("2026-06-10T15:00:00Z");
const yesterday = "2026-06-09T12:00:00.000Z";

beforeAll(async () => {
  await db.insert(users).values({ id: userId, name: "Past", email: `${userId}@test.local` });
  await db.insert(athletes).values({ id: athleteId, userId, name: "Past", sex: "male", equipment: [] });
});

afterAll(async () => {
  await db.delete(users).where(eq(users.id, userId));
  await pool.end();
});

describe("logging a past workout", () => {
  it("stores it on its own day with each line's quantity", async () => {
    const { result, prs } = await logPastWorkoutForAthlete(
      athleteId,
      {
        performedAt: yesterday,
        format: WorkoutFormat.EMOM,
        emomMinutes: 12,
        timeCap: 20, // not an EMOM question, so it is ignored
        rx: true,
        movementResults: [
          { movementId: "push_up", sets: 6, reps: 15, rx: true },
          { movementId: "assault_bike", sets: 6, calories: 12, rx: true },
        ],
      },
      now,
    );

    expect(prs).toEqual([]);
    expect(await getResult(athleteId, result.id)).toMatchObject({
      performedAt: yesterday,
      scoreType: ScoreType.None,
      movementResults: [
        { movementId: "push_up", sets: 6, reps: 15 },
        { movementId: "assault_bike", sets: 6, calories: 12 },
      ],
    });
    const workout = await getWorkout(result.workoutId);
    expect(workout).toMatchObject({ format: WorkoutFormat.EMOM, emomMinutes: 12 });
    expect(workout?.timeCap).toBeUndefined();
  });

  it("scores strength from the heaviest line, sets one PR, and deletes both together", async () => {
    const { result, prs } = await logPastWorkoutForAthlete(
      athleteId,
      {
        performedAt: yesterday,
        format: WorkoutFormat.Strength,
        rx: true,
        movementResults: [
          { movementId: "back_squat", sets: 3, reps: 5, load: 185, rx: true },
          { movementId: "back_squat", sets: 1, reps: 3, load: 225, rx: true },
        ],
      },
      now,
    );

    expect(result).toMatchObject({ scoreType: ScoreType.Load, peakLoad: 225 });
    expect(prs).toMatchObject([{ referenceId: "back_squat", value: 225 }]);

    await deleteResultForAthlete("someone_else", result.id);
    expect(await getPRs(athleteId)).toHaveLength(1);

    await deleteResultForAthlete(athleteId, result.id);
    expect(await getResult(athleteId, result.id)).toBeNull();
    expect(await getPRs(athleteId)).toEqual([]);
  });

  it("does not call a one-off workout's time a PR", async () => {
    const { result, prs } = await logPastWorkoutForAthlete(
      athleteId,
      {
        performedAt: yesterday,
        format: WorkoutFormat.ForTime,
        timeSeconds: 512,
        rx: true,
        movementResults: [{ movementId: "run", distance: 1600, rx: true }],
      },
      now,
    );
    expect(result.timeSeconds).toBe(512);
    expect(prs).toEqual([]);
  });

  it.each([
    ["a future date", { performedAt: "2026-06-11T12:00:00Z" }],
    ["no movements", { movementResults: [] }],
    ["an unknown movement", { movementResults: [{ movementId: "nope", reps: 5, rx: true }] }],
  ])("rejects %s", async (_label, patch) => {
    await expect(
      logPastWorkoutForAthlete(
        athleteId,
        {
          performedAt: yesterday,
          format: WorkoutFormat.ForTime,
          rx: true,
          movementResults: [{ movementId: "push_up", reps: 5, rx: true }],
          ...patch,
        },
        now,
      ),
    ).rejects.toThrow();
  });

  it("stores a cardio workout with its distance and heart rate, and sets no PR", async () => {
    const { result, prs } = await logPastWorkoutForAthlete(
      athleteId,
      {
        performedAt: yesterday,
        format: WorkoutFormat.Cardio,
        timeSeconds: 2700,
        totalDistance: 8047,
        averageHeartRate: 128,
        rx: true,
        movementResults: [{ movementId: "run", duration: 2700, distance: 8047, heartRateZone: 2, rx: true }],
      },
      now,
    );

    expect(prs).toEqual([]);
    expect(await getResult(athleteId, result.id)).toMatchObject({
      scoreType: ScoreType.Cardio,
      timeSeconds: 2700,
      totalDistance: 8047,
      averageHeartRate: 128,
      movementResults: [{ movementId: "run", heartRateZone: 2 }],
    });
    expect(await getWorkout(result.workoutId)).toMatchObject({
      name: "CARDIO: Run",
      format: WorkoutFormat.Cardio,
      movements: [{ movementId: "run", duration: 2700, distance: 8047, heartRateZone: 2 }],
    });
  });
});
