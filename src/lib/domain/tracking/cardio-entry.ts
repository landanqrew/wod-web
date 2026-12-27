import { formatSeconds, parseClock } from "@/lib/format";
import { defaultDistanceUnit, METERS_PER_UNIT, type DistanceUnit } from "../cardio/pace";
import type { HeartRateZone } from "../models/workout";
import type { MovementResult, WorkoutResult } from "../models/workout-result";
import { LineError } from "./movement-lines";

/** What a cardio log form holds. Quantities stay as typed until saved. */
export interface CardioEntry {
  time: string;
  distance: string;
  distanceUnit: DistanceUnit;
  heartRate: string;
}

type CardioScore = Pick<WorkoutResult, "timeSeconds" | "totalDistance" | "averageHeartRate">;

const HEART_RATE_RANGE = { min: 30, max: 250 };

/** A bare number means minutes: nobody logs a 45-second run. */
export function readCardioTime(value: string): number | undefined {
  const parsed = parseClock(value);
  if (parsed === undefined || !(parsed > 0)) return undefined;
  return Math.round(value.includes(":") ? parsed : parsed * 60);
}

export function readCardioDistance(value: string, unit: DistanceUnit): number | undefined {
  const parsed = Number(value);
  if (!value.trim() || !Number.isFinite(parsed) || parsed <= 0) return undefined;
  return Math.round(parsed * METERS_PER_UNIT[unit]);
}

/** Throws with a message fit for the athlete when a field can't be read. */
export function readCardioEntry(entry: CardioEntry): CardioScore {
  const timeSeconds = readCardioTime(entry.time);
  if (timeSeconds === undefined) throw new LineError("Enter your time in minutes or as mm:ss");

  const totalDistance = readCardioDistance(entry.distance, entry.distanceUnit);
  if (entry.distance.trim() && totalDistance === undefined) throw new LineError("Check the distance");

  return { timeSeconds, totalDistance, averageHeartRate: readHeartRate(entry.heartRate) };
}

function readHeartRate(value: string): number | undefined {
  if (!value.trim()) return undefined;
  const bpm = Math.round(Number(value));
  if (!(bpm >= HEART_RATE_RANGE.min && bpm <= HEART_RATE_RANGE.max)) {
    throw new LineError(
      `Average heart rate should be between ${HEART_RATE_RANGE.min} and ${HEART_RATE_RANGE.max} bpm`,
    );
  }
  return bpm;
}

export function cardioMovementResult(
  movementId: string,
  score: CardioScore,
  heartRateZone?: HeartRateZone,
): MovementResult {
  return {
    movementId,
    duration: score.timeSeconds,
    distance: score.totalDistance,
    heartRateZone,
    rx: true,
  };
}

/** Start a log from the prescribed time, in the movement's usual distance unit. */
export function createCardioEntry(movementId: string, seconds?: number): CardioEntry {
  return {
    time: seconds ? formatSeconds(seconds) : "",
    distance: "",
    distanceUnit: defaultDistanceUnit(movementId),
    heartRate: "",
  };
}
