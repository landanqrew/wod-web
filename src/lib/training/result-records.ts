import { and, asc, eq, inArray } from "drizzle-orm";
import type { db } from "@/lib/db";
import { athletes, oneRepMaxes, personalRecords, workoutResults } from "@/lib/db/schema";
import { prToRow, rowToPR, rowToResult } from "@/lib/db/mappers";
import { newId } from "@/lib/ids";
import type { Athlete } from "@/lib/domain/models/athlete";
import type { PersonalRecord, WorkoutResult } from "@/lib/domain/models/workout-result";
import { liftsEstimatedFrom, type OneRepMaxSource } from "@/lib/domain/strength/one-rep-max";
import { rebuildOneRepMaxes, rebuildPersonalRecords } from "@/lib/domain/tracking/rebuild-records";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type AthleteRow = typeof athletes.$inferSelect;

/** Two changes to one athlete's results must not rebuild from each other's leftovers. */
export async function lockAthlete(tx: Tx, athleteId: string): Promise<AthleteRow> {
  const [athlete] = await tx
    .select()
    .from(athletes)
    .where(eq(athletes.id, athleteId))
    .limit(1)
    .for("no key update");
  if (!athlete) throw new Error("Athlete not found");
  return athlete;
}

/**
 * Bring PRs and One Rep Maxes in line with an athlete's results after one of them
 * was logged, edited or deleted. Pass every version of it, before and after; only
 * the Movements and Workout they mention are rebuilt. Returns the rebuilt PRs.
 */
export async function rebuildRecordsForResult(
  tx: Tx,
  athlete: AthleteRow,
  versions: readonly WorkoutResult[],
): Promise<PersonalRecord[]> {
  const rows = await tx
    .select()
    .from(workoutResults)
    .where(eq(workoutResults.athleteId, athlete.id))
    .orderBy(asc(workoutResults.performedAt), asc(workoutResults.createdAt), asc(workoutResults.id));
  const results = rows.map(rowToResult);
  const movementIds = new Set(
    versions.flatMap(({ movementResults }) => movementResults.map(({ movementId }) => movementId)),
  );
  const workoutIds = versions.map(({ sourceWorkoutId, workoutId }) => sourceWorkoutId ?? workoutId);

  await rebuildStoredOneRepMaxes(tx, athlete, results, movementIds, versions[0]?.id);
  return rebuildStoredPRs(tx, athlete.id, results, [...movementIds, ...workoutIds]);
}

async function rebuildStoredPRs(
  tx: Tx,
  athleteId: string,
  results: WorkoutResult[],
  referenceIds: string[],
): Promise<PersonalRecord[]> {
  const affected = and(
    eq(personalRecords.athleteId, athleteId),
    inArray(personalRecords.referenceId, referenceIds),
  );
  const stored = (await tx.select().from(personalRecords).where(affected)).map(rowToPR);
  const hadWorkoutPR = new Set(
    stored.filter((pr) => pr.referenceType === "workout").map((pr) => pr.workoutResultId),
  );
  const isPast = new Map(results.map((result) => [result.id, result.isPastWorkout]));
  const references = new Set(referenceIds);

  /**
   * A past workout's Workout is a one-off, so beating it means nothing. Results from
   * before that was recorded might be one, so they only keep a PR they already had.
   */
  function mayHoldWorkoutPR(resultId: string | undefined): boolean {
    const past = resultId === undefined ? undefined : isPast.get(resultId);
    return past === undefined ? hadWorkoutPR.has(resultId) : !past;
  }

  const rebuilt = rebuildPersonalRecords(
    results,
    stored.filter((pr) => pr.workoutResultId === undefined),
    (pr) =>
      references.has(pr.referenceId) &&
      (pr.referenceType === "movement" || mayHoldWorkoutPR(pr.workoutResultId)),
  );

  const replaced = stored.filter((pr) => pr.workoutResultId !== undefined).map(({ id }) => id);
  if (replaced.length > 0) await tx.delete(personalRecords).where(inArray(personalRecords.id, replaced));
  if (rebuilt.length > 0) await tx.insert(personalRecords).values(rebuilt.map(prToRow));
  return rebuilt;
}

async function rebuildStoredOneRepMaxes(
  tx: Tx,
  athlete: AthleteRow,
  results: WorkoutResult[],
  changedMovementIds: ReadonlySet<string>,
  changedResultId: string | undefined,
): Promise<void> {
  const movementIds = new Set([...changedMovementIds].flatMap(liftsEstimatedFrom));
  if (movementIds.size === 0) return;

  const stored = await tx.select().from(oneRepMaxes).where(eq(oneRepMaxes.athleteId, athlete.id));
  const replaced = stored.filter((row) => row.workoutResultId !== null && movementIds.has(row.movementId));
  const replacedIds = new Set(replaced.map(({ id }) => id));
  const unchanged = new Map(
    replaced
      .filter((row) => row.workoutResultId !== changedResultId)
      .map((row) => [`${row.workoutResultId} ${row.movementId} ${row.source}`, row.value]),
  );

  const rebuilt = rebuildOneRepMaxes({
    results,
    fixed: stored
      .filter(({ id }) => !replacedIds.has(id))
      .map((row) => ({
        movementId: row.movementId,
        value: row.value,
        source: row.source as OneRepMaxSource,
        recordedAt: row.recordedAt.toISOString(),
      })),
    athlete: {
      sex: athlete.sex as Athlete["sex"],
      bodyweight: athlete.bodyweight ?? undefined,
      experience: (athlete.experience ?? undefined) as Athlete["experience"],
    },
    movementIds,
    storedValue: (resultId, movementId, source) => unchanged.get(`${resultId} ${movementId} ${source}`),
  });

  if (replaced.length > 0) await tx.delete(oneRepMaxes).where(inArray(oneRepMaxes.id, [...replacedIds]));
  if (rebuilt.length > 0) {
    await tx.insert(oneRepMaxes).values(
      rebuilt.map(({ recordedAt, ...record }) => ({
        id: newId("orm"),
        athleteId: athlete.id,
        ...record,
        recordedAt: new Date(recordedAt),
      })),
    );
  }
}
