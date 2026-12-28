"use client";

import * as React from "react";
import { toast } from "sonner";
import { Trophy } from "lucide-react";
import { FieldRow, Input, Label, Select, Toggle } from "@/components/ui/field";
import { DifficultyTier } from "@/lib/domain/models/movement";
import { ScoreType } from "@/lib/domain/models/workout";
import type { PersonalRecord, WorkoutResult } from "@/lib/domain/models/workout-result";
import { getMovement } from "@/lib/domain/movements/library";
import { formatPRValue, formatSeconds, parseClock, TIER_LABELS } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Celebrate new PRs, or just confirm the save. */
export function announceResult(prs: PersonalRecord[], workoutName: string, saved = "Result logged") {
  if (prs.length === 0) {
    toast.success(saved);
    return;
  }
  for (const pr of prs) {
    const label =
      pr.referenceType === "movement" ? (getMovement(pr.referenceId)?.name ?? pr.referenceId) : workoutName;
    toast.custom(() => (
      <div className="animate-pr-pop flex items-center gap-3 rounded-2xl border border-primary/50 bg-primary px-4 py-3 text-on-primary shadow-glow">
        <Trophy size={20} strokeWidth={2.4} />
        <div>
          <b className="block text-sm font-extrabold">New PR — {label}</b>
          <span className="font-mono text-[13px]">
            {formatPRValue(pr.value, pr.unit)}
            {pr.previousValue !== undefined ? (
              <span className="opacity-70"> (was {formatPRValue(pr.previousValue, pr.unit)})</span>
            ) : null}
          </span>
        </div>
      </div>
    ));
  }
}

export function RpePicker({
  value,
  onChange,
}: {
  value: number | undefined;
  onChange: (value: number | undefined) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label>RPE</Label>
      <div className="flex flex-wrap gap-1.5 max-md:grid max-md:grid-cols-5">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onChange(value === n ? undefined : n)}
            className={cn(
              "h-8 w-8 cursor-pointer rounded-full border font-mono text-[13px] transition max-md:h-11 max-md:w-full",
              value === n
                ? n >= 9
                  ? "border-danger/50 bg-danger/20 text-danger"
                  : "border-primary/50 bg-primary text-on-primary font-semibold"
                : "border-border-hi text-muted-fg hover:bg-muted hover:text-ink"
            )}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

export function RxFields({
  rx,
  onRxChange,
  tier,
  onTierChange,
}: {
  rx: boolean;
  onRxChange: (rx: boolean) => void;
  tier: DifficultyTier;
  onTierChange: (tier: DifficultyTier) => void;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border p-3.5">
      <Toggle checked={rx} onChange={onRxChange} label="Completed as prescribed (Rx)" />
      {!rx ? (
        <FieldRow label="Scaling tier">
          <Select value={tier} onChange={(e) => onTierChange(e.target.value as DifficultyTier)}>
            {Object.values(DifficultyTier).map((t) => (
              <option key={t} value={t}>
                {TIER_LABELS[t]}
              </option>
            ))}
          </Select>
        </FieldRow>
      ) : null}
    </div>
  );
}

export function ScoreInputs({
  scoreType,
  score,
  onChange,
  autoFocus = true,
}: {
  scoreType: ScoreType;
  score: Record<string, string>;
  onChange: (key: string, value: string) => void;
  autoFocus?: boolean;
}) {
  const big = "h-14 text-center font-mono text-[26px] font-bold";

  switch (scoreType) {
    case ScoreType.Time:
      return (
        <FieldRow label="Time" hint="mm:ss">
          <Input
            autoFocus={autoFocus}
            placeholder="8:42"
            value={score.time ?? ""}
            onChange={(e) => onChange("time", e.target.value)}
            className={big}
          />
        </FieldRow>
      );
    case ScoreType.RoundsAndReps:
      return (
        <div className="grid grid-cols-2 gap-3">
          <FieldRow label="Rounds">
            <Input
              autoFocus={autoFocus}
              type="number"
              min={0}
              value={score.rounds ?? ""}
              onChange={(e) => onChange("rounds", e.target.value)}
              className={big}
            />
          </FieldRow>
          <FieldRow label="+ Reps">
            <Input
              type="number"
              min={0}
              value={score.reps ?? ""}
              onChange={(e) => onChange("reps", e.target.value)}
              className={big}
            />
          </FieldRow>
        </div>
      );
    case ScoreType.Load:
      return (
        <FieldRow label="Peak load" hint="lb">
          <Input
            autoFocus={autoFocus}
            type="number"
            min={0}
            value={score.load ?? ""}
            onChange={(e) => onChange("load", e.target.value)}
            className={big}
          />
        </FieldRow>
      );
    case ScoreType.Reps:
      return (
        <FieldRow label="Total reps">
          <Input
            autoFocus={autoFocus}
            type="number"
            min={0}
            value={score.totalReps ?? ""}
            onChange={(e) => onChange("totalReps", e.target.value)}
            className={big}
          />
        </FieldRow>
      );
    case ScoreType.Calories:
      return (
        <FieldRow label="Calories">
          <Input
            autoFocus={autoFocus}
            type="number"
            min={0}
            value={score.calories ?? ""}
            onChange={(e) => onChange("calories", e.target.value)}
            className={big}
          />
        </FieldRow>
      );
    case ScoreType.Distance:
      return (
        <FieldRow label="Distance" hint="meters">
          <Input
            autoFocus={autoFocus}
            type="number"
            min={0}
            value={score.distance ?? ""}
            onChange={(e) => onChange("distance", e.target.value)}
            className={big}
          />
        </FieldRow>
      );
    default:
      return (
        <p className="rounded-lg border border-dashed border-border-hi px-3 py-4 text-center text-xs text-subtle">
          This workout isn&apos;t scored — just log RPE and notes.
        </p>
      );
  }
}

function num(value?: string): number | undefined {
  if (!value) return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : undefined;
}

type ScoreValues = Pick<
  WorkoutResult,
  | "timeSeconds"
  | "roundsCompleted"
  | "partialReps"
  | "peakLoad"
  | "totalReps"
  | "totalCalories"
  | "totalDistance"
>;

export function scoreFields(scoreType: ScoreType, score: Record<string, string>): ScoreValues {
  switch (scoreType) {
    case ScoreType.Time:
      return { timeSeconds: score.time ? parseClock(score.time) : undefined };
    case ScoreType.RoundsAndReps:
      return {
        roundsCompleted: num(score.rounds),
        partialReps: num(score.reps),
      };
    case ScoreType.Load:
      return { peakLoad: num(score.load) };
    case ScoreType.Reps:
      return { totalReps: num(score.totalReps) };
    case ScoreType.Calories:
      return { totalCalories: num(score.calories) };
    case ScoreType.Distance:
      return { totalDistance: num(score.distance) };
    default:
      return {};
  }
}

/** The reverse of `scoreFields`: a logged score as it would have been typed. */
export function scoreEntry(result: ScoreValues): Record<string, string> {
  const text = (value: number | undefined) => (value === undefined ? "" : String(value));
  return {
    time: result.timeSeconds === undefined ? "" : formatSeconds(result.timeSeconds),
    rounds: text(result.roundsCompleted),
    reps: text(result.partialReps),
    load: text(result.peakLoad),
    totalReps: text(result.totalReps),
    calories: text(result.totalCalories),
    distance: text(result.totalDistance),
  };
}
