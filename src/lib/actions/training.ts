"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { trainingSessions } from "@/lib/db/schema";
import { requireAthlete, requireAthleteToday } from "@/lib/data/athlete";
import { hydrateWorkout } from "@/lib/data/training";
import {
  deleteResultForAthlete,
  logAssignedWorkoutResultForAthlete,
  logPastWorkoutForAthlete,
  logResultForAthlete,
  updateResultForAthlete,
  upsertWorkout,
} from "@/lib/training/log";
import { newId } from "@/lib/ids";
import { getStrengthProfile } from "@/lib/training/strength";
import { saveSessionSchema, segmentPlansSchema, segmentsSchema, workoutSchema } from "@/lib/validation";
import { generateSegments } from "@/lib/domain/generator/workout-generator";
import type { SegmentPlan } from "@/lib/domain/generator/workout-generator";
import { buildSession } from "@/lib/domain/generator/session-builder";
import { mergeConstraints } from "@/lib/domain/scaling/constraint-engine";
import { generateAllScalingTiers } from "@/lib/domain/scaling/scaling-tiers";
import type { ScaledWorkout } from "@/lib/domain/scaling/scaling-tiers";
import type { Workout, TrainingSession, SessionBlock } from "@/lib/domain/models/workout";
import type { PersonalRecord, WorkoutResult } from "@/lib/domain/models/workout-result";
import type { WarmUpDrill, CoolDownDrill } from "@/lib/domain/generator/warmup-engine";

/** Generate a session's Segments under the athlete's equipment + impediment constraints. */
export async function generateSegmentsAction(raw: unknown): Promise<Workout[]> {
  const athlete = await requireAthleteToday();
  const plans = segmentPlansSchema.parse(raw) as SegmentPlan[];
  const strength = await getStrengthProfile(athlete);
  return generateSegments(athlete, plans, strength).map(hydrateWorkout);
}

export async function scaleWorkoutAction(raw: unknown): Promise<ScaledWorkout[]> {
  const athlete = await requireAthleteToday();
  const workout = workoutSchema.parse(raw) as Workout;
  return generateAllScalingTiers(workout, {
    equipment: athlete.equipment,
    constraints: mergeConstraints(athlete.impediments),
    optedOut: athlete.optedOutMovements,
  }).map((tier) => ({
    ...tier,
    workout: hydrateWorkout({
      ...tier.workout,
      // Benchmark ids are the same for everyone; this athlete's version needs its own.
      id: workout.isBenchmark ? newId("wod") : tier.workout.id,
    }),
  }));
}

export async function buildSessionAction(raw: unknown): Promise<{
  session: TrainingSession;
  warmUpDrills: WarmUpDrill[];
  coolDownDrills: CoolDownDrill[];
}> {
  const athlete = await requireAthlete();
  const segments = segmentsSchema.parse(raw) as Workout[];
  const result = buildSession(athlete, {
    segments,
    totalMinutes: athlete.preferredDuration ?? 60,
  });
  return {
    ...result,
    session: {
      ...result.session,
      blocks: result.session.blocks.map((b) => ({
        ...b,
        workout: b.workout ? hydrateWorkout(b.workout) : undefined,
      })),
    },
  };
}

export async function saveWorkoutAction(raw: unknown): Promise<{ id: string }> {
  const athlete = await requireAthlete();
  const workout = workoutSchema.parse(raw) as Workout;
  await upsertWorkout(workout, athlete.id);
  revalidatePath("/history");
  return { id: workout.id };
}

export async function saveSessionAction(raw: unknown): Promise<{ id: string }> {
  const athlete = await requireAthlete();
  const input = saveSessionSchema.parse(raw);

  // Persist any embedded workouts so blocks stay loggable later.
  for (const block of input.blocks) {
    if (block.workout) await upsertWorkout(block.workout as Workout, athlete.id);
  }

  const id = newId("ses");
  await db.insert(trainingSessions).values({
    id,
    athleteId: athlete.id,
    date: input.date,
    blocks: input.blocks as SessionBlock[],
    totalDurationMinutes: input.totalDurationMinutes,
    notes: input.notes ?? null,
  });

  revalidatePath("/history");
  return { id };
}

/**
 * Log a result, then run PR detection. New PRs are returned so the client can
 * celebrate them — the app's one loud moment.
 */
export async function logResultAction(raw: unknown): Promise<{
  result: WorkoutResult;
  prs: PersonalRecord[];
}> {
  const athlete = await requireAthlete();
  const logged = await logResultForAthlete(athlete.id, raw);
  revalidatePath("/", "layout");
  return logged;
}

export async function logPastWorkoutAction(raw: unknown): Promise<{
  result: WorkoutResult;
  prs: PersonalRecord[];
}> {
  const athlete = await requireAthlete();
  const logged = await logPastWorkoutForAthlete(athlete.id, raw);
  revalidatePath("/", "layout");
  return logged;
}

export async function logAssignedWorkoutResultAction(
  classSessionId: string,
  raw: unknown
): Promise<{ result: WorkoutResult; prs: PersonalRecord[] }> {
  const athlete = await requireAthlete();
  const logged = await logAssignedWorkoutResultForAthlete(classSessionId, athlete.id, raw);
  revalidatePath("/", "layout");
  return logged;
}

export async function updateResultAction(
  resultId: string,
  raw: unknown
): Promise<{ result: WorkoutResult; prs: PersonalRecord[] }> {
  const athlete = await requireAthlete();
  const updated = await updateResultForAthlete(athlete.id, resultId, raw);
  revalidatePath("/", "layout");
  return updated;
}

export async function deleteResultAction(resultId: string) {
  const athlete = await requireAthlete();
  await deleteResultForAthlete(athlete.id, resultId);
  revalidatePath("/", "layout");
}
