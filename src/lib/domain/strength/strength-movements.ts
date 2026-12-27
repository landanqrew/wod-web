import { Modality } from "../models/body";
import type { Movement } from "../models/movement";

const NOT_STRENGTH_TAGS = ["conditioning", "isolation"];
const NOT_BODYWEIGHT_STRENGTH_TAGS = [
  ...NOT_STRENGTH_TAGS,
  "high_impact",
  "plyometric",
];

/** Weightlifting whose load can keep going up, and that isn't a conditioning piece. */
export function isLoadedStrength(movement: Movement): boolean {
  return (
    movement.loadType === "weighted" &&
    movement.modality === Modality.Weightlifting &&
    !movement.tags.some((tag) => NOT_STRENGTH_TAGS.includes(tag))
  );
}

/** Gymnastics strength work, for when nothing loaded is possible. */
export function isBodyweightStrength(movement: Movement): boolean {
  return (
    movement.loadType === "bodyweight" &&
    movement.modality === Modality.Gymnastics &&
    !movement.tags.some((tag) => NOT_BODYWEIGHT_STRENGTH_TAGS.includes(tag))
  );
}
