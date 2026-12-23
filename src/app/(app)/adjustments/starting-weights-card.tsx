"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { saveStrengthBasicsAction } from "@/lib/actions/athlete";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  emptyStrengthBasics,
  StrengthBasicsFields,
  strengthBasicsInput,
} from "@/components/strength-basics-fields";
import type { TrainingExperience } from "@/lib/domain/models/athlete";

export type KeyLiftEstimate = { name: string; value: number; basis: string };

/** Lets an existing athlete answer the onboarding strength questions, and shows current estimates. */
export function StartingWeightsCard({
  experience,
  bodyweight,
  estimates,
}: {
  experience?: TrainingExperience;
  bodyweight?: number;
  estimates: KeyLiftEstimate[];
}) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [draft, setDraft] = React.useState(() => emptyStrengthBasics({ experience, bodyweight }));

  function save() {
    startTransition(async () => {
      try {
        await saveStrengthBasicsAction(strengthBasicsInput(draft));
        setDraft(emptyStrengthBasics(strengthBasicsInput(draft)));
        toast.success("Starting weights saved");
        router.refresh();
      } catch {
        toast.error("Could not save. Check the numbers and try again.");
      }
    });
  }

  return (
    <Card className="mt-4 flex flex-col gap-4 p-5">
      <div>
        <h2 className="font-bold">Starting weights</h2>
        <p className="mt-0.5 text-xs text-subtle">
          Strength work is written as a percentage of your one-rep max. These answers set the
          estimate until your logged sets and &ldquo;too light / too heavy&rdquo; taps refine it.
        </p>
      </div>
      {estimates.length > 0 ? (
        <ul className="grid gap-1.5 text-[13px] sm:grid-cols-2">
          {estimates.map((estimate) => (
            <li key={estimate.name} className="flex items-baseline justify-between gap-3 rounded-lg border border-border px-3 py-2">
              <span>{estimate.name}</span>
              <span className="font-mono">
                {estimate.value} lb <small className="text-subtle">{estimate.basis}</small>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <StrengthBasicsFields value={draft} onChange={setDraft} />
      <div className="flex justify-end">
        <Button variant="primary" disabled={pending} onClick={save}>
          {pending ? "Saving…" : "Save starting weights"}
        </Button>
      </div>
    </Card>
  );
}
