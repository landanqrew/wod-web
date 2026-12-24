import type { MovementResult, WorkoutResult } from "../models/workout-result";

/** Pounds moved by one logged line. Loaded work with no reps counts once per set. */
export function movementResultVolume({ load, reps, sets }: MovementResult): number {
  return (load ?? 0) * (reps ?? 1) * (sets ?? 1);
}

export function resultVolume({ movementResults }: Pick<WorkoutResult, "movementResults">): number {
  return movementResults.reduce((sum, line) => sum + movementResultVolume(line), 0);
}

/** One line per Movement, its heaviest: what a session with ramping sets amounts to. */
export function heaviestPerMovement({
  movementResults,
}: Pick<WorkoutResult, "movementResults">): MovementResult[] {
  const heaviest = new Map<string, MovementResult>();
  for (const line of movementResults) {
    const current = heaviest.get(line.movementId);
    if (!current || (line.load ?? 0) > (current.load ?? 0)) heaviest.set(line.movementId, line);
  }
  return [...heaviest.values()];
}
