import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { athletes, oneRepMaxes } from "@/lib/db/schema";
import { newId } from "@/lib/ids";
import { strengthBasicsSchema, loadFeedbackSchema } from "@/lib/validation";
import type { Athlete } from "@/lib/domain/models/athlete";
import {
  applyLoadFeedback,
  epleyOneRepMax,
  estimateOneRepMax,
  recordsFromResult,
  type OneRepMaxRecord,
  type StrengthProfile,
} from "@/lib/domain/strength/one-rep-max";
import type { WorkoutResult } from "@/lib/domain/models/workout-result";

type Db = typeof db;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Every One Rep Max record for an athlete; the domain picks the current ones. */
export async function getOneRepMaxRecords(
  athleteId: string,
  executor: Db | Tx = db,
): Promise<OneRepMaxRecord[]> {
  const rows = await executor
    .select()
    .from(oneRepMaxes)
    .where(eq(oneRepMaxes.athleteId, athleteId));
  return rows.map((row) => ({
    movementId: row.movementId,
    value: row.value,
    source: row.source as OneRepMaxRecord["source"],
    recordedAt: row.recordedAt.toISOString(),
  }));
}

export function strengthProfileFor(
  athlete: Pick<Athlete, "sex" | "bodyweight" | "experience">,
  records: OneRepMaxRecord[],
): StrengthProfile {
  return {
    sex: athlete.sex,
    bodyweight: athlete.bodyweight,
    experience: athlete.experience,
    records,
  };
}

export async function getStrengthProfile(
  athlete: Pick<Athlete, "id" | "sex" | "bodyweight" | "experience">,
  executor: Db | Tx = db,
): Promise<StrengthProfile> {
  return strengthProfileFor(athlete, await getOneRepMaxRecords(athlete.id, executor));
}

async function insertRecords(
  athleteId: string,
  records: OneRepMaxRecord[],
  executor: Db | Tx,
  workoutResultId?: string,
) {
  if (records.length === 0) return;
  await executor.insert(oneRepMaxes).values(
    records.map((record) => ({
      id: newId("orm"),
      athleteId,
      movementId: record.movementId,
      value: record.value,
      source: record.source,
      workoutResultId: workoutResultId ?? null,
      recordedAt: new Date(record.recordedAt),
    })),
  );
}

/**
 * Save the optional strength questions: bodyweight, experience, and any key
 * lifts the athlete knows as weight × reps. Blank answers leave things as they are.
 */
export async function saveStrengthBasics(
  athleteId: string,
  raw: unknown,
  now = new Date(),
  executor: Db | Tx = db,
): Promise<void> {
  const input = strengthBasicsSchema.parse(raw);
  const profileUpdate: { bodyweight?: number; experience?: string; updatedAt: Date } = {
    updatedAt: now,
  };
  if (input.bodyweight !== undefined) profileUpdate.bodyweight = input.bodyweight;
  if (input.experience !== undefined) profileUpdate.experience = input.experience;
  await executor.update(athletes).set(profileUpdate).where(eq(athletes.id, athleteId));

  const records = input.keyLifts.flatMap(({ movementId, load, reps }) => {
    const value = epleyOneRepMax(load, reps);
    return value === undefined
      ? []
      : [{ movementId, value, source: "reported" as const, recordedAt: now.toISOString() }];
  });
  await insertRecords(athleteId, records, executor);
}

/** After a result is logged: keep any Epley estimate that beats what we had. */
export async function recordOneRepMaxesFromResult(
  athlete: Pick<Athlete, "id" | "sex" | "bodyweight" | "experience">,
  result: Pick<WorkoutResult, "id" | "movementResults" | "performedAt">,
  now = new Date(),
  executor: Db | Tx = db,
): Promise<OneRepMaxRecord[]> {
  const profile = await getStrengthProfile(athlete, executor);
  const records = recordsFromResult(result, profile, now);
  await insertRecords(athlete.id, records, executor, result.id);
  return records;
}

/**
 * "Too light / too heavy" moves the estimate the load came from by a few
 * percent, recorded against the exact Movement so it wins from then on.
 */
export async function applyLoadFeedbackForAthlete(
  athlete: Pick<Athlete, "id" | "sex" | "bodyweight" | "experience">,
  raw: unknown,
  now = new Date(),
  executor: Db | Tx = db,
): Promise<OneRepMaxRecord[]> {
  const input = loadFeedbackSchema.parse(raw);
  const profile = await getStrengthProfile(athlete, executor);
  const records = input.flatMap(({ movementId, feedback, load, reps }) => {
    const current =
      estimateOneRepMax(movementId, profile, now)?.value ??
      (load !== undefined ? epleyOneRepMax(load, reps ?? 5) : undefined);
    if (current === undefined) return [];
    const value = applyLoadFeedback(current, feedback);
    return value === undefined
      ? []
      : [{ movementId, value, source: "feedback" as const, recordedAt: now.toISOString() }];
  });
  await insertRecords(athlete.id, records, executor);
  return records;
}

/**
 * Everything a logged result teaches us about loads: Epley estimates from the
 * sets, then the athlete's "too light / too heavy" on top. Recorded in that
 * order so feedback, recorded at `now`, is the latest word.
 */
export async function learnLoadsFromResult(
  athleteId: string,
  result: Pick<WorkoutResult, "id" | "movementResults" | "performedAt">,
  loadFeedback: unknown,
  now = new Date(),
  executor: Db | Tx = db,
): Promise<void> {
  const [athlete] = await executor
    .select({
      id: athletes.id,
      sex: athletes.sex,
      bodyweight: athletes.bodyweight,
      experience: athletes.experience,
    })
    .from(athletes)
    .where(eq(athletes.id, athleteId))
    .limit(1);
  if (!athlete) throw new Error("Athlete not found");
  const subject = {
    id: athlete.id,
    sex: athlete.sex as Athlete["sex"],
    bodyweight: athlete.bodyweight ?? undefined,
    experience: (athlete.experience ?? undefined) as Athlete["experience"],
  };
  await recordOneRepMaxesFromResult(subject, result, now, executor);
  if (loadFeedback !== undefined) {
    await applyLoadFeedbackForAthlete(subject, loadFeedback, now, executor);
  }
}
