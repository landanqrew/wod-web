import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { movementOptOuts } from "@/lib/db/schema";
import { getMovement } from "@/lib/domain/movements/library";
import { reconcileAssignedWorkoutsForAthleteInTransaction } from "./assigned-workout";

type Db = typeof db;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Movement IDs the athlete opted out of. */
export async function getOptedOutMovementIds(
  athleteId: string,
  executor: Db | Tx = db,
): Promise<string[]> {
  const rows = await executor
    .select({ movementId: movementOptOuts.movementId })
    .from(movementOptOuts)
    .where(eq(movementOptOuts.athleteId, athleteId));
  return rows.map(({ movementId }) => movementId);
}

/**
 * Opt an athlete out of, or back into, one library Movement. Idempotent.
 * Upcoming Assigned Workouts are re-personalised, as for an Impediment.
 */
export async function setMovementOptOut(
  athleteId: string,
  movementId: string,
  optedOut: boolean,
): Promise<void> {
  if (!getMovement(movementId)) throw new Error(`Unknown movement "${movementId}"`);
  await db.transaction(async (tx) => {
    if (optedOut) {
      await tx
        .insert(movementOptOuts)
        .values({ athleteId, movementId })
        .onConflictDoNothing();
    } else {
      await tx
        .delete(movementOptOuts)
        .where(
          and(
            eq(movementOptOuts.athleteId, athleteId),
            eq(movementOptOuts.movementId, movementId),
          ),
        );
    }
    await reconcileAssignedWorkoutsForAthleteInTransaction(tx, athleteId);
  });
}
