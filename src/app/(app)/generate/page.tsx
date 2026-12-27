import { requireAthleteToday } from "@/lib/data/athlete";
import { getBenchmarkWorkouts } from "@/lib/data/training";
import { GenerateClient } from "./generate-client";
import { getCardioMovements } from "@/lib/domain/cardio/cardio";
import {
  checkMovement,
  filterAllowedMovements,
  mergeConstraints,
} from "@/lib/domain/scaling/constraint-engine";
import { getAllMovements } from "@/lib/domain/movements";
import { titleCase } from "@/lib/format";

export default async function GeneratePage() {
  const athlete = await requireAthleteToday();
  const benchmarks = await getBenchmarkWorkouts();
  const constraints = mergeConstraints(athlete.impediments);
  const allowedMovementIds = filterAllowedMovements(
    getAllMovements(),
    constraints,
    athlete.equipment,
    athlete.optedOutMovements,
  ).map(({ id }) => id);

  // Equipment is ignored here: choosing to swim says there is a pool.
  const cardioMovementIds = getCardioMovements()
    .filter(
      (movement) =>
        checkMovement(
          movement,
          constraints,
          new Set(movement.equipment),
          athlete.optedOutMovements,
        ).allowed,
    )
    .map(({ id }) => id);

  const constraintNote = constraints
    ? [
        athlete.impediments.map((i) => titleCase(i.category)).join(", "),
        constraints.maxLoadPercent !== undefined
          ? `loads capped at ${constraints.maxLoadPercent}%`
          : null,
        ...(constraints.scopedLoadCaps ?? []).map((cap) => {
          const area = [...cap.muscles, ...cap.joints]
            .map(titleCase)
            .join(", ")
            .toLowerCase();
          return cap.maxLoadPercent === 0
            ? `no weighted work involving ${area}`
            : `loads capped at ${cap.maxLoadPercent}% on movements involving ${area}`;
        }),
        constraints.avoidMuscles.length || constraints.avoidJoints.length
          ? `avoiding ${[
              ...constraints.avoidMuscles,
              ...constraints.avoidJoints,
            ]
              .map(titleCase)
              .join(", ")
              .toLowerCase()}`
          : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : null;

  return (
    <GenerateClient
      benchmarks={benchmarks}
      constraintNote={constraintNote}
      defaultDuration={athlete.preferredDuration ?? 60}
      athleteSex={athlete.sex}
      allowedMovementIds={allowedMovementIds}
      cardioMovementIds={cardioMovementIds}
      optedOutCount={athlete.optedOutMovements?.size ?? 0}
    />
  );
}
