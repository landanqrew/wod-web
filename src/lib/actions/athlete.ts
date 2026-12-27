"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { athletes } from "@/lib/db/schema";
import { getAthlete, getUser } from "@/lib/data/athlete";
import {
  addImpedimentFor,
  createAthleteProfile,
  removeImpedimentFor,
} from "@/lib/training/profile";
import { saveStrengthBasics } from "@/lib/training/strength";
import { setMovementOptOut } from "@/lib/training/movement-opt-out";
import { movementOptOutSchema, zone2TargetSchema } from "@/lib/validation";

export async function completeOnboarding(raw: unknown) {
  const user = await getUser();
  if (!user) redirect("/sign-in");

  const existing = await getAthlete();
  if (existing) redirect("/");

  await createAthleteProfile(user.id, raw);

  revalidatePath("/", "layout");
  redirect("/");
}

export async function addImpediment(raw: unknown) {
  const athlete = await getAthlete();
  if (!athlete) redirect("/onboarding");

  await addImpedimentFor(athlete.id, raw);
  revalidatePath("/", "layout");
}

export async function removeImpediment(impedimentId: string) {
  const athlete = await getAthlete();
  if (!athlete) redirect("/onboarding");

  await removeImpedimentFor(athlete.id, impedimentId);

  revalidatePath("/", "layout");
}

export async function updateEquipment(equipment: string[]) {
  const athlete = await getAthlete();
  if (!athlete) redirect("/onboarding");

  await db
    .update(athletes)
    .set({ equipment, updatedAt: new Date() })
    .where(eq(athletes.id, athlete.id));

  revalidatePath("/", "layout");
}

/** Set the weekly Zone 2 minutes the signed-in athlete aims for. */
export async function setZone2TargetAction(raw: unknown) {
  const athlete = await getAthlete();
  if (!athlete) redirect("/onboarding");

  await db
    .update(athletes)
    .set({ zone2Target: zone2TargetSchema.parse(raw), updatedAt: new Date() })
    .where(eq(athletes.id, athlete.id));

  revalidatePath("/", "layout");
}

/** Save the optional strength questions from the Adjustments page. */
export async function saveStrengthBasicsAction(raw: unknown) {
  const athlete = await getAthlete();
  if (!athlete) redirect("/onboarding");

  await saveStrengthBasics(athlete.id, raw);
  revalidatePath("/", "layout");
}

/** Opt the signed-in athlete out of, or back into, one movement. */
export async function setMovementOptOutAction(raw: unknown) {
  const athlete = await getAthlete();
  if (!athlete) redirect("/onboarding");

  const { movementId, optedOut } = movementOptOutSchema.parse(raw);
  await setMovementOptOut(athlete.id, movementId, optedOut);
  revalidatePath("/movements");
  revalidatePath(`/movements/${movementId}`);
  revalidatePath("/generate");
}
