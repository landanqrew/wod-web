import "dotenv/config";
import { afterAll, beforeEach, afterEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, pool } from "@/lib/db";
import { athletes, oneRepMaxes, personalRecords, users, workoutResults, workouts } from "@/lib/db/schema";
import { getPRs, getResult, getWorkout } from "@/lib/data/training";
import { ScoreType, WorkoutFormat, type Workout } from "@/lib/domain/models/workout";
import type { MovementLoadFeedback, WorkoutResult } from "@/lib/domain/models/workout-result";
import { currentOneRepMax } from "@/lib/domain/strength/one-rep-max";
import { newId } from "@/lib/ids";
import {
  deleteResultForAthlete,
  logPastWorkoutForAthlete,
  logResultForAthlete,
  updateResultForAthlete,
} from "./log";
import { getOneRepMaxRecords } from "./strength";

const now = new Date("2026-06-20T15:00:00.000Z");
const day = (n: number) => `2026-06-${String(n).padStart(2, "0")}T12:34:56.789Z`;

let userId: string;
let athleteId: string;
let createdWorkoutIds: string[];

beforeEach(async () => {
  [userId, athleteId, createdWorkoutIds] = [newId("test_user"), newId("test_ath"), []];
  await db.insert(users).values({ id: userId, name: "Edit", email: `${userId}@test.local` });
  await db.insert(athletes).values({ id: athleteId, userId, name: "Edit", sex: "male", equipment: [] });
});

afterEach(async () => {
  await db.delete(users).where(eq(users.id, userId));
  for (const id of createdWorkoutIds) await db.delete(workouts).where(eq(workouts.id, id));
});

afterAll(() => pool.end());

function workoutWith(overrides: Partial<Workout>): Workout {
  const workout = {
    id: newId("wod"),
    name: "Test",
    format: WorkoutFormat.Strength,
    movements: [{ movementId: "back_squat", reps: 5 }],
    rounds: 5,
    scoreType: ScoreType.Load,
    isBenchmark: false,
    ...overrides,
  };
  createdWorkoutIds.push(workout.id);
  return workout;
}

async function squat(on: number, load: number, loadFeedback?: MovementLoadFeedback[]) {
  const workout = workoutWith({});
  return logResultForAthlete(athleteId, {
    workout,
    workoutId: workout.id,
    performedAt: day(on),
    scoreType: ScoreType.Load,
    peakLoad: load,
    rx: true,
    movementResults: [{ movementId: "back_squat", sets: 5, reps: 5, load, rx: true }],
    loadFeedback,
  });
}

const withLoad = (result: WorkoutResult, load: number) => ({
  ...result,
  peakLoad: load,
  movementResults: result.movementResults.map((line) => ({ ...line, load })),
});

async function squatPRs() {
  const prs = (await getPRs(athleteId)).filter(({ referenceId }) => referenceId === "back_squat");
  return prs.map(({ value, achievedAt }) => [value, achievedAt]).reverse();
}

const currentSquatMax = async () =>
  currentOneRepMax(await getOneRepMaxRecords(athleteId), "back_squat", now);

async function derivedRecords() {
  const prs = await db.select().from(personalRecords).where(eq(personalRecords.athleteId, athleteId));
  const maxes = await db.select().from(oneRepMaxes).where(eq(oneRepMaxes.athleteId, athleteId));
  const strip = ({ id: _id, ...row }: { id: string }) => JSON.stringify(row);
  return { prs: prs.map(strip).sort(), maxes: maxes.map(strip).sort() };
}

describe("correcting a load", () => {
  it("takes back what a typo earned and restores what it hid", async () => {
    await squat(1, 200);
    const typo = await squat(2, 2000);
    await squat(3, 225, [{ movementId: "back_squat", feedback: "just_right" }]);
    expect(await currentSquatMax()).toBe(2333);

    const { prs } = await updateResultForAthlete(athleteId, typo.result.id, withLoad(typo.result, 205), now);

    expect(prs).toMatchObject(expect.arrayContaining([expect.objectContaining({ referenceId: "back_squat", value: 205, previousValue: 200 })]));
    expect(await squatPRs()).toEqual([[200, day(1)], [205, day(2)], [225, day(3)]]);
    expect(await currentSquatMax()).toBe(263);
  });

  it("awards the PR a load typed too low should have earned", async () => {
    await squat(1, 200);
    const low = await squat(2, 100);
    expect(low.prs.filter(({ referenceType }) => referenceType === "movement")).toEqual([]);

    await updateResultForAthlete(athleteId, low.result.id, withLoad(low.result, 210), now);
    expect(await squatPRs()).toEqual([[200, day(1)], [210, day(2)]]);
  });

  it("works feedback out again from the corrected load", async () => {
    const heavy = await squat(1, 2000, [{ movementId: "back_squat", feedback: "too_heavy" }]);
    await updateResultForAthlete(athleteId, heavy.result.id, withLoad(heavy.result, 200), now);
    expect(await currentSquatMax()).toBe(Math.round(233 * 0.92));
  });
});

describe("records by the day performed", () => {
  it("counts a better lift logged late, and not the lighter one after it", async () => {
    await squat(8, 200);
    const late = await logPastWorkoutForAthlete(
      athleteId,
      {
        performedAt: day(1),
        format: WorkoutFormat.Strength,
        rx: true,
        movementResults: [{ movementId: "back_squat", sets: 1, reps: 3, load: 230, rx: true }],
      },
      now,
    );
    expect(late.prs).toMatchObject([{ referenceId: "back_squat", value: 230 }]);
    expect(await squatPRs()).toEqual([[230, day(1)]]);
    expect(await currentSquatMax()).toBe(253);
  });

  it("follows a changed date", async () => {
    await squat(5, 200);
    const later = await squat(6, 220);
    await updateResultForAthlete(athleteId, later.result.id, { ...later.result, performedAt: day(2) }, now);
    expect(await squatPRs()).toEqual([[220, day(2)]]);
  });
});

describe("deleting", () => {
  it("leaves records as if the result had never been logged", async () => {
    await squat(1, 200);
    const base = await squat(4, 225);
    const before = await derivedRecords();
    const typo = await squat(3, 1950, [{ movementId: "back_squat", feedback: "too_light" }]);
    expect(await derivedRecords()).not.toEqual(before);

    await deleteResultForAthlete(newId("someone_else"), typo.result.id);
    expect(await getResult(athleteId, typo.result.id)).not.toBeNull();

    await deleteResultForAthlete(athleteId, typo.result.id);
    expect(await derivedRecords()).toEqual(before);
    expect(base.result.id).toBeTruthy();
  });
});

describe("saving an edit", () => {
  it("changes nothing when nothing was changed", async () => {
    const { result } = await squat(2, 200, [{ movementId: "back_squat", feedback: "too_heavy" }]);
    const stored = await getResult(athleteId, result.id);
    const before = await derivedRecords();
    const edited = await updateResultForAthlete(athleteId, result.id, stored, now);
    expect(edited.prs).toEqual([]);
    expect(await getResult(athleteId, result.id)).toEqual(stored);
    expect(await derivedRecords()).toEqual(before);
  });

  it("clears optional fields and leaves the shared Workout alone", async () => {
    const { result } = await squat(2, 200);
    const workout = await getWorkout(result.workoutId);
    const noted = { ...result, rpe: 8, notes: "Grip went" };
    await updateResultForAthlete(athleteId, result.id, noted, now);
    expect(await getResult(athleteId, result.id)).toMatchObject({ rpe: 8, notes: "Grip went" });

    await updateResultForAthlete(athleteId, result.id, { ...noted, rpe: undefined, notes: undefined }, now);
    const cleared = await getResult(athleteId, result.id);
    expect(cleared?.rpe).toBeUndefined();
    expect(cleared?.notes).toBeUndefined();
    expect(await getWorkout(result.workoutId)).toEqual(workout);
  });

  it("refuses other athletes, future dates and unknown Movements, and rolls back", async () => {
    const { result } = await squat(2, 200);
    const before = await getResult(athleteId, result.id);
    await expect(updateResultForAthlete(newId("ath"), result.id, result, now)).rejects.toThrow();

    const other = newId("test_ath");
    const otherUser = newId("test_user");
    await db.insert(users).values({ id: otherUser, name: "Other", email: `${otherUser}@test.local` });
    await db.insert(athletes).values({ id: other, userId: otherUser, name: "Other", sex: "male", equipment: [] });
    await expect(updateResultForAthlete(other, result.id, result, now)).rejects.toThrow("Result not found");
    await db.delete(users).where(eq(users.id, otherUser));

    await expect(
      updateResultForAthlete(athleteId, result.id, { ...result, performedAt: "2026-06-21T12:00:00Z" }, now),
    ).rejects.toThrow("future");
    await expect(
      updateResultForAthlete(
        athleteId,
        result.id,
        { ...result, movementResults: [{ movementId: "deadlift", reps: 5, load: 300, rx: true }] },
        now,
      ),
    ).rejects.toThrow("outside its Workout");
    expect(await getResult(athleteId, result.id)).toEqual(before);
  });
});

describe("whole-workout PRs", () => {
  async function timed(workout: Workout, on: number, timeSeconds: number) {
    return logResultForAthlete(athleteId, {
      workout,
      workoutId: workout.id,
      performedAt: day(on),
      scoreType: ScoreType.Time,
      timeSeconds,
      rx: true,
      movementResults: [],
    });
  }
  const workoutPRs = async () =>
    (await getPRs(athleteId)).filter(({ referenceType }) => referenceType === "workout").map(({ value }) => value);

  it("come back when the time that hid them is corrected", async () => {
    const workout = workoutWith({ format: WorkoutFormat.ForTime, rounds: undefined, scoreType: ScoreType.Time });
    await timed(workout, 1, 400);
    const typo = await timed(workout, 2, 36);
    await timed(workout, 3, 350);
    await updateResultForAthlete(athleteId, typo.result.id, { ...typo.result, timeSeconds: 360 }, now);
    expect(await workoutPRs()).toEqual([350, 360, 400]);
  });

  it("are never given to a past workout, whose score follows its heaviest line", async () => {
    const { result } = await logPastWorkoutForAthlete(
      athleteId,
      {
        performedAt: day(1),
        format: WorkoutFormat.Strength,
        rx: true,
        movementResults: [{ movementId: "back_squat", sets: 1, reps: 5, load: 1205, rx: true }],
      },
      now,
    );
    createdWorkoutIds.push(result.workoutId);
    const edited = await updateResultForAthlete(
      athleteId,
      result.id,
      { ...withLoad(result, 205), peakLoad: 1205 },
      now,
    );
    expect(edited.result.peakLoad).toBe(205);
    expect(await workoutPRs()).toEqual([]);
    await expect(
      updateResultForAthlete(athleteId, result.id, { ...result, movementResults: [] }, now),
    ).rejects.toThrow("at least one Movement");
  });

  it("are not added to results from before past workouts were marked", async () => {
    const workout = workoutWith({ format: WorkoutFormat.ForTime, rounds: undefined, scoreType: ScoreType.Time });
    const first = await timed(workout, 1, 400);
    const unawarded = await timed(workout, 2, 450);
    await db
      .update(workoutResults)
      .set({ isPastWorkout: null, loadFeedback: null })
      .where(eq(workoutResults.athleteId, athleteId));

    await updateResultForAthlete(athleteId, unawarded.result.id, { ...unawarded.result, timeSeconds: 390 }, now);
    expect(await workoutPRs()).toEqual([400]);
    await updateResultForAthlete(athleteId, first.result.id, { ...first.result, timeSeconds: 395 }, now);
    expect(await workoutPRs()).toEqual([395]);
  });
});

it("keeps feedback estimates that were never linked to a result", async () => {
  const { result } = await squat(1, 200);
  await db.insert(oneRepMaxes).values({
    id: newId("orm"),
    athleteId,
    movementId: "back_squat",
    value: 215,
    source: "feedback",
    recordedAt: new Date(day(2)),
  });
  await updateResultForAthlete(athleteId, result.id, withLoad(result, 190), now);
  expect(await currentSquatMax()).toBe(215);
  await deleteResultForAthlete(athleteId, result.id);
  expect(await currentSquatMax()).toBe(215);
});

it("rounds a fractional single instead of failing to save", async () => {
  const workout = workoutWith({});
  await logResultForAthlete(athleteId, {
    workout,
    workoutId: workout.id,
    performedAt: day(1),
    scoreType: ScoreType.Load,
    peakLoad: 133,
    rx: true,
    movementResults: [{ movementId: "back_squat", reps: 1, load: 132.5, rx: true }],
  });
  expect(await currentSquatMax()).toBe(133);
});

it("keeps old feedback when the athlete's experience changes later", async () => {
  await db.update(athletes).set({ bodyweight: 200, experience: "new" }).where(eq(athletes.id, athleteId));
  await squat(1, 100, [{ movementId: "back_squat", feedback: "too_heavy" }]);
  const lowered = await currentSquatMax();
  await db.update(athletes).set({ experience: "experienced" }).where(eq(athletes.id, athleteId));
  await squat(2, 95);
  expect(await currentSquatMax()).toBe(lowered);
});
