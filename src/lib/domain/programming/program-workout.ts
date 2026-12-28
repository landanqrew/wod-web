import { Modality, MovementPattern, type Muscle } from "../models/body";
import {
  Equipment,
  type EquipmentInventory,
} from "../models/equipment";
import type { Movement } from "../models/movement";
import {
  ScoreType,
  WorkoutFormat,
  type HeartRateZone,
  type Workout,
} from "../models/workout";
import { getAllMovements, getMovement } from "../movements/library";
import {
  createProgrammedMovementPrescription,
  STRENGTH_SETS,
} from "../prescription";
import { filterAllowedMovements } from "../scaling";
import { isBodyweightStrength, isLoadedStrength } from "../strength/strength-movements";
import { isCardioMovement } from "../cardio/cardio";
import {
  asTimedEffort,
  DEFAULT_INTERVAL,
  intervalDefaults,
  intervalMinutes,
  IntervalPreset,
  isNorwegian4x4,
  isSustainedCardio,
  NORWEGIAN_4X4_DESCRIPTION,
} from "../intervals";
import { formatLabel } from "@/lib/format";

export interface ProgrammingFloor {
  availableEquipment: EquipmentInventory;
  stationCounts?: Partial<Record<Equipment, number>>;
}

export interface ProgrammingContext {
  floor: ProgrammingFloor;
  avoidedMuscles: ReadonlySet<Muscle>;
}

export interface ProgramOptions {
  format: WorkoutFormat;
  movementCount?: number;
  modalities?: Modality[];
  movementPatterns?: MovementPattern[];
  timeCap?: number;
  rounds?: number;
  emomMinutes?: number;
  /** Seconds. */
  workInterval?: number;
  /** Seconds. */
  restInterval?: number;
  /** Interval only: a named session, whose timing the fields above still override. */
  intervalPreset?: IntervalPreset;
  /** Explicit calorie prescription; useful for compatibility or coach intent. */
  calorieTarget?: number;
  excludeMovements?: string[];
  /** The session's other Segments, whose work this one should not repeat. */
  otherSegments?: Workout[];
  /** Cardio only: the movement to do; any available one when omitted. */
  cardioMovementId?: string;
  /** Cardio only */
  cardioMinutes?: number;
  /** Cardio only */
  heartRateZone?: HeartRateZone;
}

const FORMAT_DEFAULTS: Record<
  WorkoutFormat,
  {
    movementCount: number;
    timeCap?: number;
    rounds?: number;
    emomMinutes?: number;
    workInterval?: number;
    restInterval?: number;
  }
> = {
  [WorkoutFormat.AMRAP]: { movementCount: 3, timeCap: 12 },
  [WorkoutFormat.EMOM]: { movementCount: 3, emomMinutes: 12 },
  [WorkoutFormat.ForTime]: { movementCount: 3, timeCap: 15 },
  [WorkoutFormat.RoundsForTime]: {
    movementCount: 3,
    rounds: 5,
    timeCap: 20,
  },
  [WorkoutFormat.Tabata]: {
    movementCount: 4,
    rounds: 8,
    workInterval: 20,
    restInterval: 10,
  },
  [WorkoutFormat.Interval]: {
    movementCount: 2,
    ...DEFAULT_INTERVAL,
  },
  [WorkoutFormat.Strength]: { movementCount: 1, rounds: STRENGTH_SETS },
  [WorkoutFormat.Chipper]: { movementCount: 6, timeCap: 25 },
  [WorkoutFormat.Ladder]: { movementCount: 2, timeCap: 15 },
  [WorkoutFormat.Cardio]: { movementCount: 1 },
};

const TIME_CAP_FORMATS = new Set<WorkoutFormat>([
  WorkoutFormat.AMRAP,
  WorkoutFormat.ForTime,
  WorkoutFormat.RoundsForTime,
  WorkoutFormat.Chipper,
  WorkoutFormat.Ladder,
]);
const ROUND_FORMATS = new Set<WorkoutFormat>([
  WorkoutFormat.EMOM,
  WorkoutFormat.RoundsForTime,
  WorkoutFormat.Tabata,
  WorkoutFormat.Interval,
  WorkoutFormat.Strength,
]);

/** Produce a Workout for a floor without using any Athlete data. */
export function programWorkout(
  context: ProgrammingContext,
  options: ProgramOptions,
): Workout {
  const isNorwegian =
    options.format === WorkoutFormat.Interval &&
    options.intervalPreset === IntervalPreset.Norwegian4x4;
  const defaults = isNorwegian
    ? { ...FORMAT_DEFAULTS[options.format], ...intervalDefaults(options.intervalPreset) }
    : FORMAT_DEFAULTS[options.format];
  const movementCount = isNorwegian
    ? 1
    : options.movementCount ?? defaults.movementCount;
  const availableEquipment = new Set(
    [...context.floor.availableEquipment].filter((equipment) => {
      const stations = context.floor.stationCounts?.[equipment];
      return stations === undefined || stations > 0;
    }),
  );
  let available = filterAllowedMovements(
    getAllMovements(),
    null,
    availableEquipment,
  ).filter((movement) => !movement.tags.includes("isolation"));
  available = available.filter((movement) =>
    options.format === WorkoutFormat.Cardio
      ? isCardioMovement(movement) &&
        (!options.cardioMovementId || movement.id === options.cardioMovementId)
      : !movement.tags.includes("steady_cardio"),
  );

  if (context.avoidedMuscles.size > 0) {
    available = available.filter((movement) =>
      [...movement.primaryMuscles, ...movement.secondaryMuscles].every(
        (muscle) => !context.avoidedMuscles.has(muscle),
      ),
    );
  }

  if (options.excludeMovements?.length) {
    const excluded = new Set(options.excludeMovements);
    available = available.filter((movement) => !excluded.has(movement.id));
  }

  if (options.format === WorkoutFormat.Cardio) {
    return programCardio(available, options);
  }

  if (isNorwegian) {
    available = available.filter(({ id }) => isSustainedCardio(id));
    if (available.length === 0) {
      throw new Error("A Norwegian 4x4 needs a run, row, bike or ski to be available");
    }
  }

  if (options.modalities?.length) {
    const modalities = new Set(options.modalities);
    const filtered = available.filter((movement) =>
      modalities.has(movement.modality),
    );
    if (filtered.length >= movementCount) available = filtered;
  }

  if (options.movementPatterns?.length) {
    const patterns = new Set(options.movementPatterns);
    const preferred = available.filter((movement) =>
      movement.movementPatterns.some((pattern) => patterns.has(pattern)),
    );
    if (preferred.length >= movementCount) available = preferred;
  }

  if (options.format === WorkoutFormat.Strength) available = strengthPool(available);
  available = preferFreshWork(available, movementCount, options.otherSegments);

  const selected =
    options.format === WorkoutFormat.Strength
      ? selectStrengthMovements(available, movementCount)
      : selectDiverseMovements(available, movementCount);
  const timeCap = TIME_CAP_FORMATS.has(options.format)
    ? options.timeCap ?? defaults.timeCap
    : undefined;
  const rounds = ROUND_FORMATS.has(options.format)
    ? options.rounds ?? defaults.rounds
    : undefined;
  const emomMinutes =
    options.format === WorkoutFormat.EMOM
      ? options.emomMinutes ?? defaults.emomMinutes
      : undefined;
  const workInterval =
    defaults.workInterval && (options.workInterval ?? defaults.workInterval);
  const restInterval =
    defaults.restInterval && (options.restInterval ?? defaults.restInterval);
  const movements = selected.map((movement) => {
    const prescription = createProgrammedMovementPrescription(
      movement,
      options.format,
      options.calorieTarget,
    );
    return isNorwegian && workInterval
      ? asTimedEffort(prescription, workInterval)
      : prescription;
  });
  const timing = { rounds, workInterval, restInterval };

  return {
    id: generateId(),
    name: formatWorkoutName(
      { format: options.format, movements, ...timing },
      selected,
    ),
    format: options.format,
    movements,
    timeCap,
    emomMinutes,
    ...timing,
    description: isNorwegian ? NORWEGIAN_4X4_DESCRIPTION : undefined,
    scoreType: getScoreType(options.format),
    isBenchmark: false,
    estimatedDuration: estimateDuration({
      timeCap,
      emomMinutes,
      rounds,
      workInterval,
      restInterval,
    }),
  };
}

function programCardio(available: Movement[], options: ProgramOptions): Workout {
  if (available.length === 0) throw new Error("No cardio movement is available");
  const candidates = withoutRepeats(available, 1, options.otherSegments);
  const movement = candidates[Math.floor(Math.random() * candidates.length)];
  const prescription = createProgrammedMovementPrescription(movement, options.format);
  if (options.cardioMinutes) prescription.duration = options.cardioMinutes * 60;
  if (options.heartRateZone) prescription.heartRateZone = options.heartRateZone;
  return {
    id: generateId(),
    name: formatWorkoutName({ format: options.format, movements: [prescription] }, [movement]),
    format: options.format,
    movements: [prescription],
    scoreType: getScoreType(options.format),
    isBenchmark: false,
  };
}

/** Narrow the pool only while it can still fill the workout. */
function narrow(
  pool: Movement[],
  count: number,
  keep: (movement: Movement) => boolean,
): Movement[] {
  const kept = pool.filter(keep);
  return kept.length >= count ? kept : pool;
}

function withoutRepeats(pool: Movement[], count: number, otherSegments: Workout[] = []) {
  const used = new Set(
    otherSegments.flatMap(({ movements }) => movements.map(({ movementId }) => movementId)),
  );
  return narrow(pool, count, ({ id }) => !used.has(id));
}

/**
 * Prefer Movements the other Segments don't use, then ones that spare the
 * Muscles their strength work mainly loads.
 */
function preferFreshWork(pool: Movement[], count: number, otherSegments: Workout[] = []) {
  const worked = new Set(
    otherSegments
      .filter(({ format }) => format === WorkoutFormat.Strength)
      .flatMap(({ movements }) =>
        movements.flatMap(({ movementId }) => getMovement(movementId)?.primaryMuscles ?? []),
      ),
  );
  return narrow(withoutRepeats(pool, count, otherSegments), count, ({ primaryMuscles }) =>
    primaryMuscles.every((muscle) => !worked.has(muscle)),
  );
}

/** Patterns a strength session rotates through, big lifts first. */
const STRENGTH_PATTERN_ORDER = [
  MovementPattern.Squat,
  MovementPattern.Hinge,
  MovementPattern.Push,
  MovementPattern.Pull,
  MovementPattern.Carry,
  MovementPattern.Core,
];

/**
 * Loaded strength Movements only, even if that makes for a shorter workout.
 * Bodyweight strength work stands in only when nothing loaded is available.
 */
function strengthPool(pool: Movement[]): Movement[] {
  const loaded = pool.filter(isLoadedStrength);
  return loaded.length > 0 ? loaded : pool.filter(isBodyweightStrength);
}

/** One Movement per primary pattern in turn: squat, hinge, push, pull, … */
function selectStrengthMovements(pool: Movement[], count: number): Movement[] {
  if (pool.length === 0) throw new Error("No strength movement is available");
  const byPattern = new Map<MovementPattern, Movement[]>();
  for (const movement of pool) {
    const pattern = movement.movementPatterns[0];
    if (pattern === undefined) continue;
    byPattern.set(pattern, [...(byPattern.get(pattern) ?? []), movement]);
  }

  const selected: Movement[] = [];
  const usedIds = new Set<string>();
  while (selected.length < count) {
    const before = selected.length;
    for (const pattern of STRENGTH_PATTERN_ORDER) {
      if (selected.length >= count) break;
      const options = (byPattern.get(pattern) ?? []).filter(
        (movement) => !usedIds.has(movement.id),
      );
      if (options.length === 0) continue;
      const movement = options[Math.floor(Math.random() * options.length)];
      selected.push(movement);
      usedIds.add(movement.id);
    }
    if (selected.length === before) break;
  }
  return selected;
}

function selectDiverseMovements(pool: Movement[], count: number): Movement[] {
  if (pool.length <= count) return [...pool];

  const byModality = new Map<Modality, Movement[]>();
  for (const movement of pool) {
    const group = byModality.get(movement.modality) ?? [];
    group.push(movement);
    byModality.set(movement.modality, group);
  }

  const modalities = [...byModality.keys()];
  const selected: Movement[] = [];
  const usedIds = new Set<string>();
  let modalityIndex = 0;

  while (selected.length < count) {
    const modality = modalities[modalityIndex % modalities.length];
    const candidates = (byModality.get(modality) ?? []).filter(
      (movement) => !usedIds.has(movement.id),
    );
    if (candidates.length > 0) {
      const movement =
        candidates[Math.floor(Math.random() * candidates.length)];
      selected.push(movement);
      usedIds.add(movement.id);
    }
    modalityIndex += 1;
    if (modalityIndex > count * modalities.length) break;
  }

  return selected;
}

function getScoreType(format: WorkoutFormat): ScoreType {
  switch (format) {
    case WorkoutFormat.AMRAP:
      return ScoreType.RoundsAndReps;
    case WorkoutFormat.ForTime:
    case WorkoutFormat.RoundsForTime:
    case WorkoutFormat.Chipper:
      return ScoreType.Time;
    case WorkoutFormat.Strength:
      return ScoreType.Load;
    case WorkoutFormat.Tabata:
      return ScoreType.Reps;
    case WorkoutFormat.Cardio:
      return ScoreType.Cardio;
    default:
      return ScoreType.None;
  }
}

function generateId(): string {
  return `wod_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function formatWorkoutName(
  workout: Parameters<typeof isNorwegian4x4>[0],
  movements: Array<{ name: string }>,
): string {
  const label = isNorwegian4x4(workout) ? "Norwegian 4x4" : formatLabel(workout.format);
  const movementNames = movements.slice(0, 3).map((movement) => movement.name);
  const suffix = movements.length > 3 ? " + more" : "";
  return `${label.toUpperCase()}: ${movementNames.join(", ")}${suffix}`;
}

function estimateDuration(timing: {
  timeCap?: number;
  emomMinutes?: number;
  rounds?: number;
  workInterval?: number;
  restInterval?: number;
}): number {
  if (timing.timeCap) return timing.timeCap;
  if (timing.emomMinutes) return timing.emomMinutes;
  if (timing.rounds && timing.workInterval !== undefined) {
    return intervalMinutes({
      rounds: timing.rounds,
      workInterval: timing.workInterval,
      restInterval: timing.restInterval ?? 0,
    });
  }
  return 15;
}
