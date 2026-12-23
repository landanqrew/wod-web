import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db, pool } from "../db";
import { athletes, users } from "../db/schema";
import { getAthleteById } from "../data/athlete";
import { Sex, TrainingExperience } from "../domain/models/athlete";
import { Equipment } from "../domain/models/equipment";
import { ScoreType, WorkoutFormat, type Workout } from "../domain/models/workout";
import { generateWorkout } from "../domain/generator/workout-generator";
import { newId } from "../ids";
import { logResultForAthlete } from "./log";
import { getOneRepMaxRecords, getStrengthProfile, saveStrengthBasics } from "./strength";

const userIds = [newId("test_user"), newId("test_user")];
const [liftsAthleteId, standardsAthleteId] = [newId("test_ath"), newId("test_ath")];
const now = new Date("2026-12-01T12:00:00Z");

function squatDay(): Workout {
  return {
    id: newId("wod"),
    name: "Squat day",
    format: WorkoutFormat.Strength,
    movements: [{ movementId: "back_squat", reps: 5, percentOfMax: 75, rxLoad: { male: 225, female: 155 } }],
    rounds: 5,
    scoreType: ScoreType.Load,
    isBenchmark: false,
  };
}

beforeAll(async () => {
  await db.insert(users).values(
    userIds.map((id) => ({ id, name: "Lifter", email: `${id}@test.local` })),
  );
  await db.insert(athletes).values([
    { id: liftsAthleteId, userId: userIds[0], name: "Lifts", sex: Sex.Male, equipment: [Equipment.Barbell] },
    { id: standardsAthleteId, userId: userIds[1], name: "Standards", sex: Sex.Female, equipment: [Equipment.Barbell] },
  ]);
});

afterAll(async () => {
  await db.delete(users).where(inArray(users.id, userIds));
  await pool.end();
});

describe("strength profile", () => {
  it("turns reported weight × reps into One Rep Max records", async () => {
    await saveStrengthBasics(
      liftsAthleteId,
      {
        bodyweight: 190,
        experience: TrainingExperience.Some,
        keyLifts: [
          { movementId: "back_squat", load: 255, reps: 5 },
          { movementId: "bench_press", load: 185, reps: 1 },
        ],
      },
      now,
    );
    const athlete = await getAthleteById(liftsAthleteId);
    expect(athlete).toMatchObject({ bodyweight: 190, experience: TrainingExperience.Some });
    const records = await getOneRepMaxRecords(liftsAthleteId);
    expect(records.map(({ movementId, value, source }) => ({ movementId, value, source }))).toEqual(
      expect.arrayContaining([
        { movementId: "back_squat", value: 298, source: "reported" },
        { movementId: "bench_press", value: 185, source: "reported" },
      ]),
    );
  });

  it("loads Strength work from the athlete's numbers", async () => {
    const athlete = (await getAthleteById(liftsAthleteId))!;
    const strength = await getStrengthProfile(athlete);
    const workout = generateWorkout(
      athlete,
      { format: WorkoutFormat.Strength, movementCount: 1, excludeMovements: [] },
      { ...strength },
    );
    for (const prescription of workout.movements) {
      if (prescription.percentOfMax !== undefined) {
        expect(prescription.load).toBeLessThan(298);
      }
    }
  });

  it("raises an estimate from a heavier logged set, then applies feedback", async () => {
    const workout = squatDay();
    await logResultForAthlete(liftsAthleteId, {
      workout,
      workoutId: workout.id,
      performedAt: "2026-12-22T18:00:00Z",
      scoreType: ScoreType.Load,
      peakLoad: 285,
      rx: true,
      movementResults: [{ movementId: "back_squat", load: 285, reps: 5, rx: true }],
      loadFeedback: [{ movementId: "back_squat", feedback: "too_heavy" }],
    });
    const squats = (await getOneRepMaxRecords(liftsAthleteId))
      .filter(({ movementId }) => movementId === "back_squat")
      .map(({ value, source }) => ({ value, source }));
    // 285 × 5 → Epley 333 beats the reported 298; "too heavy" then takes 8% off.
    expect(squats).toEqual(
      expect.arrayContaining([
        { value: 333, source: "logged" },
        { value: 306, source: "feedback" },
      ]),
    );
    const athlete = (await getAthleteById(liftsAthleteId))!;
    const profile = await getStrengthProfile(athlete);
    const latest = [...profile.records]
      .filter(({ movementId }) => movementId === "back_squat")
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))[0];
    expect(latest.value).toBe(306);
  });

  it("ignores a lighter logged set", async () => {
    const workout = squatDay();
    const before = (await getOneRepMaxRecords(liftsAthleteId)).length;
    await logResultForAthlete(liftsAthleteId, {
      workout,
      workoutId: workout.id,
      performedAt: new Date().toISOString(),
      scoreType: ScoreType.Load,
      rx: true,
      movementResults: [{ movementId: "back_squat", load: 225, reps: 5, rx: true }],
    });
    expect(await getOneRepMaxRecords(liftsAthleteId)).toHaveLength(before);
  });
});

describe("strength standards", () => {
  it("estimates from experience and bodyweight alone", async () => {
    await saveStrengthBasics(standardsAthleteId, { experience: TrainingExperience.New, keyLifts: [] }, now);
    const [row] = await db.select().from(athletes).where(eq(athletes.id, standardsAthleteId));
    expect(row.experience).toBe(TrainingExperience.New);
    expect(await getOneRepMaxRecords(standardsAthleteId)).toEqual([]);
  });
});
