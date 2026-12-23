"use client";

import * as React from "react";
import { FieldRow, Input, Label, Segmented } from "@/components/ui/field";
import { TrainingExperience } from "@/lib/domain/models/athlete";
import { getMovement } from "@/lib/domain/movements/library";
import { KEY_LIFTS, type KeyLift } from "@/lib/domain/strength/one-rep-max";

export type StrengthBasicsDraft = {
  experience?: TrainingExperience;
  bodyweight: string;
  keyLifts: Record<KeyLift, { load: string; reps: string }>;
};

export function emptyStrengthBasics(
  initial: { experience?: TrainingExperience; bodyweight?: number } = {},
): StrengthBasicsDraft {
  return {
    experience: initial.experience,
    bodyweight: initial.bodyweight ? String(initial.bodyweight) : "",
    keyLifts: Object.fromEntries(
      KEY_LIFTS.map((lift) => [lift, { load: "", reps: "" }]),
    ) as StrengthBasicsDraft["keyLifts"],
  };
}

/** The payload `strengthBasicsSchema` expects; blank answers are left out. */
export function strengthBasicsInput(draft: StrengthBasicsDraft) {
  const bodyweight = Number(draft.bodyweight);
  return {
    experience: draft.experience,
    bodyweight: draft.bodyweight && bodyweight > 0 ? Math.round(bodyweight) : undefined,
    keyLifts: KEY_LIFTS.flatMap((movementId) => {
      const { load, reps } = draft.keyLifts[movementId];
      const loadValue = Number(load);
      const repsValue = reps ? Number(reps) : 1;
      if (!load || !(loadValue > 0) || !(repsValue >= 1 && repsValue <= 10)) return [];
      return [{ movementId, load: loadValue, reps: Math.round(repsValue) }];
    }),
  };
}

const EXPERIENCE_OPTIONS = [
  { value: TrainingExperience.New, label: "New to lifting" },
  { value: TrainingExperience.Some, label: "Under 2 years" },
  { value: TrainingExperience.Experienced, label: "2+ years" },
];

/**
 * Optional questions that seed starting loads. Every field can be skipped; the
 * app also learns from logged sets, so this only has to beat a blank slate.
 */
export function StrengthBasicsFields({
  value,
  onChange,
}: {
  value: StrengthBasicsDraft;
  onChange: (next: StrengthBasicsDraft) => void;
}) {
  const setLift = (lift: KeyLift, field: "load" | "reps", next: string) =>
    onChange({
      ...value,
      keyLifts: { ...value.keyLifts, [lift]: { ...value.keyLifts[lift], [field]: next } },
    });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label>Lifting experience</Label>
        <Segmented
          options={EXPERIENCE_OPTIONS}
          value={value.experience ?? ("" as TrainingExperience)}
          onChange={(experience) => onChange({ ...value, experience })}
          className="flex-wrap self-start"
        />
      </div>

      <FieldRow label="Bodyweight" hint="lb" className="max-w-40">
        <Input
          type="number"
          inputMode="numeric"
          min={60}
          max={600}
          value={value.bodyweight}
          onChange={(e) => onChange({ ...value, bodyweight: e.target.value })}
        />
      </FieldRow>

      <div className="flex flex-col gap-2">
        <Label>Know any of these? Weight × reps is fine (10 reps or fewer).</Label>
        <div className="flex flex-col gap-1.5">
          {KEY_LIFTS.map((lift) => (
            <div key={lift} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-[13px]">
                {getMovement(lift)?.name ?? lift}
              </span>
              <Input
                type="number"
                inputMode="numeric"
                placeholder="lb"
                aria-label={`${getMovement(lift)?.name ?? lift} weight`}
                value={value.keyLifts[lift].load}
                onChange={(e) => setLift(lift, "load", e.target.value)}
                className="w-24 py-1.5 text-right font-mono text-[13px]"
              />
              <span className="text-subtle">×</span>
              <Input
                type="number"
                inputMode="numeric"
                placeholder="1"
                min={1}
                max={10}
                aria-label={`${getMovement(lift)?.name ?? lift} reps`}
                value={value.keyLifts[lift].reps}
                onChange={(e) => setLift(lift, "reps", e.target.value)}
                className="w-16 py-1.5 text-right font-mono text-[13px]"
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
