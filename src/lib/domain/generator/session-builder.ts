import type { Athlete } from "../models/athlete";
import type { Workout, TrainingSession, SessionBlock } from "../models/workout";
import { SessionBlockType, WorkoutFormat } from "../models/workout";
import { cardioMinutes } from "../cardio/cardio";
import { generateWorkout } from "./workout-generator";
import type { GenerateOptions } from "./workout-generator";
import { generateWarmUp, generateCoolDown } from "./warmup-engine";
import type { WarmUpDrill, CoolDownDrill } from "./warmup-engine";

/**
 * Options for building a full training session.
 */
export interface SessionOptions {
  /** Total target duration in minutes (default: 60) */
  totalMinutes?: number;
  /** Include warm-up block (default: true) */
  includeWarmUp?: boolean;
  /** Include cool-down block (default: true) */
  includeCoolDown?: boolean;
  /** The session's Segments in order, instead of generating one */
  segments?: Workout[];
  /** Options for generating the WOD (if no segments provided) */
  generateOptions?: GenerateOptions;
}

export interface SessionResult {
  session: TrainingSession;
  warmUpDrills: WarmUpDrill[];
  coolDownDrills: CoolDownDrill[];
}

/**
 * Build a complete training session with warm-up, WOD, and cool-down.
 *
 * Time allocation (for a 60-min session):
 * - Warm-up: ~10 min
 * - WOD: ~35-40 min (scales with total time), shared between its Segments
 * - Cool-down: ~5-10 min
 */
export function buildSession(
  athlete: Athlete,
  options: SessionOptions = {}
): SessionResult {
  const totalMinutes = options.totalMinutes ?? 60;
  const includeWarmUp = options.includeWarmUp ?? true;
  const includeCoolDown = options.includeCoolDown ?? true;

  // Allocate time for blocks
  const warmUpMinutes = includeWarmUp ? Math.max(5, Math.round(totalMinutes * 0.15)) : 0;
  const coolDownMinutes = includeCoolDown ? Math.max(5, Math.round(totalMinutes * 0.1)) : 0;
  const wodMinutes = totalMinutes - warmUpMinutes - coolDownMinutes;

  // Get or generate the workouts
  const segments = options.segments?.length
    ? options.segments
    : [
        generateWorkout(athlete, {
          ...(options.generateOptions ?? { format: WorkoutFormat.AMRAP }),
          timeCap:
            options.generateOptions?.timeCap ?? Math.min(wodMinutes, 20),
        }),
      ];

  // One warm-up and cool-down cover every Segment's movements
  const allWork: Workout = {
    ...segments[0],
    movements: segments.flatMap(({ movements }) => movements),
  };
  const warmUpDrills = includeWarmUp ? generateWarmUp(allWork) : [];
  const coolDownDrills = includeCoolDown ? generateCoolDown(allWork) : [];

  // Build session blocks
  const blocks: SessionBlock[] = [];

  if (includeWarmUp) {
    blocks.push({
      type: SessionBlockType.WarmUp,
      durationMinutes: warmUpMinutes,
      notes: formatWarmUpNotes(warmUpDrills),
    });
  }

  const evenShare = Math.max(1, Math.round(wodMinutes / segments.length));
  for (const workout of segments) {
    blocks.push({
      type: blockTypeFor(workout),
      durationMinutes: cardioMinutes(workout) ?? workout.estimatedDuration ?? evenShare,
      workout,
    });
  }

  if (includeCoolDown) {
    blocks.push({
      type: SessionBlockType.CoolDown,
      durationMinutes: coolDownMinutes,
      notes: formatCoolDownNotes(coolDownDrills),
    });
  }

  const session: TrainingSession = {
    id: `session_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    date: new Date().toISOString().split("T")[0],
    blocks,
    totalDurationMinutes: blocks.reduce((sum, b) => sum + b.durationMinutes, 0),
  };

  return { session, warmUpDrills, coolDownDrills };
}

function blockTypeFor({ format }: Workout): SessionBlockType {
  switch (format) {
    case WorkoutFormat.Strength:
      return SessionBlockType.Strength;
    case WorkoutFormat.Cardio:
      return SessionBlockType.Cardio;
    default:
      return SessionBlockType.Metcon;
  }
}

function formatWarmUpNotes(drills: WarmUpDrill[]): string {
  return drills
    .map((d) => {
      const note = d.notes ? ` (${d.notes})` : "";
      return `${d.name}: ${d.durationOrReps}${note}`;
    })
    .join("\n");
}

function formatCoolDownNotes(drills: CoolDownDrill[]): string {
  return drills.map((d) => `${d.name}: ${d.duration}`).join("\n");
}
