"use server";

import { revalidatePath } from "next/cache";
import { requireAthlete } from "../data/athlete";
import type { ProgramOptions } from "../domain/programming";
import { generateOptionsSchema, segmentIndexSchema, segmentTargetSchema } from "../validation";
import {
  generateProgrammedWorkoutForGymDay,
  programGymDay,
  programGymDayFromSource,
  removeProgrammedSegmentForSession,
  updateProgrammedWorkoutForSession,
} from "../training/programmed-workout";

export async function programGymDayAction(
  gymId: string,
  localDate: string,
  workout: unknown,
  target?: unknown,
) {
  const athlete = await requireAthlete();
  const result = await programGymDay(
    gymId,
    athlete.id,
    localDate,
    workout,
    null,
    segmentTargetSchema.parse(target),
  );
  revalidatePath("/classes");
  return result;
}

export async function programGymDayFromSourceAction(
  gymId: string,
  localDate: string,
  sourceWorkoutId: string,
  workout?: unknown,
  target?: unknown,
) {
  const athlete = await requireAthlete();
  const result = await programGymDayFromSource(
    gymId,
    athlete.id,
    localDate,
    sourceWorkoutId,
    workout,
    segmentTargetSchema.parse(target),
  );
  revalidatePath("/classes");
  return result;
}

export async function generateGymDayAction(
  gymId: string,
  localDate: string,
  options: unknown,
  target?: unknown,
) {
  const athlete = await requireAthlete();
  const parsedOptions = generateOptionsSchema.parse(options);
  const result = await generateProgrammedWorkoutForGymDay(
    gymId,
    athlete.id,
    localDate,
    parsedOptions as ProgramOptions,
    segmentTargetSchema.parse(target),
  );
  revalidatePath("/classes");
  return result;
}

export async function updateSessionProgrammedWorkoutAction(
  classSessionId: string,
  workout: unknown,
  segmentIndex?: unknown,
) {
  const athlete = await requireAthlete();
  const result = await updateProgrammedWorkoutForSession(
    classSessionId,
    athlete.id,
    workout,
    segmentIndexSchema.parse(segmentIndex),
  );
  revalidatePath("/classes");
  return result;
}

export async function removeSessionSegmentAction(
  classSessionId: string,
  segmentIndex: unknown,
) {
  const athlete = await requireAthlete();
  await removeProgrammedSegmentForSession(
    classSessionId,
    athlete.id,
    segmentIndexSchema.parse(segmentIndex),
  );
  revalidatePath("/classes");
}
