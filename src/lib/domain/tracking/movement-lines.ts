import { formatSeconds, parseClock } from "@/lib/format";
import { fillsWorkInterval, isSustainedCardio, type IntervalTiming } from "../intervals";
import { Modality } from "../models/body";
import { LoadType, type Movement } from "../models/movement";
import { WorkoutFormat, type MovementPrescription, type Workout } from "../models/workout";
import type { MovementResult } from "../models/workout-result";
import { getMovement } from "../movements/library";

export const MAX_MOVEMENT_LINES = 20;

const MEASURES = ["reps", "calories", "distance", "duration"] as const;
export type Measure = (typeof MEASURES)[number];

/** One editable row of a log form. Quantities stay as typed until saved. */
export interface MovementLine {
  key: string;
  movementId: string;
  sets: string;
  measure: Measure;
  /** What this line can be counted in. */
  measures: Measure[];
  amount: string;
  load: string;
  takesLoad: boolean;
}

let keyCount = 0;
const nextKey = () => `line_${++keyCount}`;

/** How a movement can be counted, its usual measure first. */
export function measuresFor(movement: Movement | undefined): Measure[] {
  switch (movement?.loadType) {
    case LoadType.Calories:
      return ["calories", "distance", "duration"];
    case LoadType.Distance:
      return movement.modality === Modality.Monostructural
        ? ["distance", "calories", "duration"]
        : ["distance", "duration"];
    case LoadType.Duration:
      return ["duration"];
    default:
      return ["reps"];
  }
}

export function createMovementLine(
  movementId: string,
  prescription: Omit<MovementPrescription, "movementId" | "movement"> = {},
  sets?: number,
): MovementLine {
  const movement = getMovement(movementId);
  const measures = measuresFor(movement);
  const isTimed = prescription.duration !== undefined && prescription.reps === undefined;
  if (isTimed && !measures.includes("duration")) measures.push("duration");
  const measure = measures.find((option) => prescription[option]) ?? measures[0];
  return {
    key: nextKey(),
    movementId,
    sets: sets ? String(sets) : "",
    measure,
    measures,
    amount: formatAmount(measure, prescription[measure]),
    load: prescription.load ? String(prescription.load) : "",
    takesLoad:
      movement?.loadType === LoadType.Weighted ||
      movement?.modality === Modality.Strongman ||
      !!prescription.load,
  };
}

type PrefillTiming = Pick<IntervalTiming, "rounds" | "workInterval">;

/** A line for a movement just picked: cardio in a timed session starts filled in. */
export function createPickedLine(movementId: string, timing?: PrefillTiming): MovementLine {
  return timing && isSustainedCardio(movementId)
    ? createMovementLine(movementId, { duration: timing.workInterval }, timing.rounds)
    : createMovementLine(movementId);
}

/** Follow a change of timing on lines still as we filled them in; edited ones stay. */
export function retimeLines(
  lines: MovementLine[],
  previous: PrefillTiming | undefined,
  next: PrefillTiming | undefined,
): MovementLine[] {
  return lines.map((line) => {
    const untouched = createPickedLine(line.movementId, previous);
    const isUntouched = (["sets", "measure", "amount", "load"] as const).every(
      (field) => line[field] === untouched[field],
    );
    return isUntouched ? { ...createPickedLine(line.movementId, next), key: line.key } : line;
  });
}

/** Start a log from what was prescribed. */
export function linesFromWorkout(workout: Workout): MovementLine[] {
  return workout.movements.map((line) => {
    const { movementId, movement: _movement, ...prescription } = line;
    const isPerRound =
      workout.format === WorkoutFormat.Strength || fillsWorkInterval(workout, line);
    return createMovementLine(movementId, prescription, isPerRound ? workout.rounds : undefined);
  });
}

/**
 * Reopen what was logged. Sets that only followed the rounds go back to blank, so
 * they keep following them when the score is corrected.
 */
export function linesFromResults(results: MovementResult[], setsWhenBlank?: number): MovementLine[] {
  return results.map(({ movementId, sets, rx: _rx, ...quantity }) => {
    const line = createMovementLine(movementId, quantity, sets === setsWhenBlank ? undefined : sets);
    const measure = MEASURES.find((option) => quantity[option] !== undefined);
    if (!measure) return line;
    return {
      ...line,
      measure,
      measures: line.measures.includes(measure) ? line.measures : [...line.measures, measure],
      amount: formatAmount(measure, quantity[measure]) || "0",
    };
  });
}

/** Copy a line directly below itself, ready for a different weight or rep count. */
export function duplicateLine(lines: MovementLine[], key: string): MovementLine[] {
  return lines.flatMap((line) =>
    line.key === key ? [line, { ...line, key: nextKey() }] : [line],
  );
}

/** Sets a blank field stands for: every round of a workout done in rounds. */
export function impliedSets(
  format: WorkoutFormat,
  { rounds, roundsCompleted }: { rounds?: number; roundsCompleted?: number },
): number | undefined {
  if (format === WorkoutFormat.RoundsForTime) return rounds || undefined;
  if (format === WorkoutFormat.AMRAP) return roundsCompleted || undefined;
  return undefined;
}

/** Throws with a message fit for the athlete when a field can't be read. */
export function linesToResults(
  lines: MovementLine[],
  rx: boolean,
  setsWhenBlank?: number,
): MovementResult[] {
  return lines.map((line) => {
    const name = getMovement(line.movementId)?.name ?? line.movementId;
    const sets = readNumber(line.sets, `${name}: check the sets`, true) ?? setsWhenBlank;
    if (sets === 0) throw new LineError(`${name}: sets must be at least 1`);
    return {
      movementId: line.movementId,
      sets,
      [line.measure]: readAmount(line, name),
      load: line.takesLoad ? readNumber(line.load, `${name}: check the weight`) : undefined,
      rx,
    };
  });
}

export class LineError extends Error {}

function readAmount({ measure, amount }: MovementLine, name: string): number | undefined {
  if (measure !== "duration") {
    return readNumber(amount, `${name}: check the ${measure}`, measure === "reps");
  }
  if (!amount.trim()) return undefined;
  const seconds = parseClock(amount);
  if (seconds === undefined || seconds < 0) throw new LineError(`${name}: enter time as m:ss`);
  return seconds;
}

function readNumber(value: string, message: string, whole = false): number | undefined {
  if (!value.trim()) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || (whole && !Number.isInteger(parsed))) {
    throw new LineError(message);
  }
  return parsed;
}

function formatAmount(measure: Measure, value: number | undefined): string {
  if (!value) return "";
  return measure === "duration" ? formatSeconds(value) : String(value);
}
