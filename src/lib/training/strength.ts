import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { athletes, oneRepMaxes } from "@/lib/db/schema";
import { newId } from "@/lib/ids";
import { strengthBasicsSchema } from "@/lib/validation";
import type { Athlete } from "@/lib/domain/models/athlete";
import {
  epleyOneRepMax,
  type OneRepMaxRecord,
  type StrengthProfile,
} from "@/lib/domain/strength/one-rep-max";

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
) {
  if (records.length === 0) return;
  await executor.insert(oneRepMaxes).values(
    records.map((record) => ({
      id: newId("orm"),
      athleteId,
      movementId: record.movementId,
      value: record.value,
      source: record.source,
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
