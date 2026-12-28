import type { PersonalisationChange } from "../personalisation";
import type { Workout } from "./workout";

export type ValueProvenance = "programmed" | "adjusted" | "overridden";

export interface AssignedMovementProvenance {
  /** Coach-authored movement identity; absent only on pre-reconciliation rows. */
  programmedMovementId?: string;
  movementId: ValueProvenance;
  reps?: ValueProvenance;
  load?: ValueProvenance;
  /** Effective load immediately before the athlete's latest load Override. */
  loadOverridePreviousValue?: number;
  distance?: ValueProvenance;
  duration?: ValueProvenance;
  calories?: ValueProvenance;
  notes?: ValueProvenance;
}

export interface AssignedWorkout {
  id: string;
  reservationId: string;
  segmentIndex: number;
  workout: Workout;
  provenance: AssignedMovementProvenance[];
  changes: PersonalisationChange[];
  createdAt: Date;
  updatedAt: Date;
}
