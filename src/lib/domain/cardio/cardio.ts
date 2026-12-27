import { Modality } from "../models/body";
import { LoadType, type Movement } from "../models/movement";
import { WorkoutFormat, type HeartRateZone, type Workout } from "../models/workout";
import { getAllMovements } from "../movements/library";

export const DEFAULT_CARDIO_MINUTES = 30;
export const DEFAULT_FINISHER_MINUTES = 20;
export const MAX_CARDIO_MINUTES = 180;

interface ZoneInfo {
  /** Share of max heart rate, in percent. */
  percent: [low: number, high: number];
  /** How the effort feels, for anyone without a heart rate monitor. */
  cue: string;
}

export const HEART_RATE_ZONES: Record<HeartRateZone, ZoneInfo> = {
  1: { percent: [50, 60], cue: "Very easy, you could sing" },
  2: { percent: [60, 70], cue: "Easy, you can talk in full sentences" },
  3: { percent: [70, 80], cue: "Steady, short sentences only" },
  4: { percent: [80, 90], cue: "Hard, a few words at a time" },
  5: { percent: [90, 100], cue: "All out, no talking" },
};

export const ZONES = Object.keys(HEART_RATE_ZONES).map(Number) as HeartRateZone[];

export function describeZone(zone: HeartRateZone): string {
  const { percent, cue } = HEART_RATE_ZONES[zone];
  return `${percent[0]}–${percent[1]}% of max heart rate. ${cue}.`;
}

/** Movements that can be sustained as a whole workout. Jump rope is counted in reps, so it is out. */
export function isCardioMovement(movement: Movement): boolean {
  return movement.modality === Modality.Monostructural && movement.loadType !== LoadType.Bodyweight;
}

export function getCardioMovements(): Movement[] {
  return getAllMovements().filter(isCardioMovement);
}

/** Whole minutes within the allowed range, or undefined when nothing usable was typed. */
export function parseCardioMinutes(value: string): number | undefined {
  const minutes = Math.round(Number(value));
  if (!value.trim() || !Number.isFinite(minutes)) return undefined;
  return Math.min(MAX_CARDIO_MINUTES, Math.max(1, minutes));
}

/** Whole minutes a Cardio workout is prescribed for; undefined for any other format. */
export function cardioMinutes({ format, movements }: Workout): number | undefined {
  const seconds = format === WorkoutFormat.Cardio ? movements[0]?.duration : undefined;
  return seconds ? Math.max(1, Math.round(seconds / 60)) : undefined;
}
