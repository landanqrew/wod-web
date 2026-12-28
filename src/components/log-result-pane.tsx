"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { SidePane } from "@/components/ui/side-pane";
import { Button } from "@/components/ui/button";
import { FieldRow, Label, Textarea, Toggle } from "@/components/ui/field";
import { announceResult, RpePicker, RxFields, scoreFields, ScoreInputs } from "@/components/log-fields";
import { CardioEntryFields } from "@/components/cardio-fields";
import { MovementLinesEditor } from "@/components/movement-lines-editor";
import { logAssignedWorkoutResultAction, logResultAction } from "@/lib/actions/training";
import { ScoreType, WorkoutFormat, type Workout } from "@/lib/domain/models/workout";
import { fillsWorkInterval } from "@/lib/domain/intervals";
import { DifficultyTier } from "@/lib/domain/models/movement";
import { getMovement } from "@/lib/domain/movements/library";
import {
  impliedSets,
  LineError,
  linesFromWorkout,
  linesToResults,
} from "@/lib/domain/tracking/movement-lines";
import {
  cardioMovementResult,
  createCardioEntry,
  readCardioEntry,
} from "@/lib/domain/tracking/cardio-entry";
import { cn } from "@/lib/utils";
import type { LoadFeedback } from "@/lib/domain/strength/one-rep-max";

const FEEDBACK_OPTIONS: { value: LoadFeedback; label: string }[] = [
  { value: "too_light", label: "Too light" },
  { value: "just_right", label: "Just right" },
  { value: "too_heavy", label: "Too heavy" },
];

/** A Segment that can still be logged, or already has been. */
export type LoggableSegment = {
  /** Stays the same while the pane is open; in a class, the Assigned Workout's id. */
  id: string;
  workout: Workout;
  /** Where the result is filed when that isn't the workout shown, as for a scaled benchmark. */
  resultWorkoutId?: string;
  /** Pass true when the workout isn't persisted yet (freshly generated). */
  persistWorkout?: boolean;
  scalingTier?: DifficultyTier;
  logged?: boolean;
};

type Props = {
  /** Positions of the Segments to start with switched on; null keeps the pane closed. */
  selection: number[] | null;
  onClose: () => void;
  /** The session's Segments in order; a lone workout is a session of one. */
  segments: LoggableSegment[];
  onLogged?: (index: number) => void;
  /** Ties a solo session's results together. */
  sessionGroupId?: string;
  classSessionId?: string;
};

export type LogForm = {
  rx: boolean;
  tier: DifficultyTier;
  rpe: number | undefined;
  notes: string;
  score: Record<string, string>;
  lines: ReturnType<typeof linesFromWorkout>;
  cardioEntry: ReturnType<typeof createCardioEntry>;
  feedback: Record<string, LoadFeedback>;
  /** True when blank sets must stay blank instead of standing for every round. */
  keepBlankSets?: boolean;
};

type FormEntry = { id: string; workout: Workout; form: LogForm };

function newEntry({ id, workout, scalingTier }: LoggableSegment): FormEntry {
  return {
    id,
    workout,
    form: {
      rx: (scalingTier ?? DifficultyTier.Rx) === DifficultyTier.Rx,
      tier: scalingTier ?? DifficultyTier.Rx,
      rpe: undefined,
      notes: "",
      score: {},
      lines: linesFromWorkout(workout),
      cardioEntry: cardioEntryFor(workout),
      feedback: {},
    },
  };
}

/** Keep what was typed through a refresh, which delivers equal workouts as new objects. */
function carryEntry(entries: FormEntry[], segment: LoggableSegment): FormEntry {
  const current = entries.find(({ id }) => id === segment.id);
  return current && JSON.stringify(current.workout) === JSON.stringify(segment.workout)
    ? { ...current, workout: segment.workout }
    : newEntry(segment);
}

/** Logs a session's Segments from one screen, as one result each. */
export function LogResultPane({
  selection,
  onClose,
  segments,
  onLogged,
  sessionGroupId,
  classSessionId,
}: Props) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [entries, setEntries] = React.useState<FormEntry[]>(() => segments.map(newEntry));
  const [openedFor, setOpenedFor] = React.useState(selection);
  const [included, setIncluded] = React.useState<ReadonlySet<number>>(new Set(selection));
  // Saved since the pane opened, before the page behind it has caught up.
  const [justSaved, setJustSaved] = React.useState<ReadonlySet<number>>(new Set());

  // The pane stays mounted while the workouts behind it are regenerated or edited.
  if (
    entries.length !== segments.length ||
    entries.some(
      ({ id, workout }, index) => id !== segments[index].id || workout !== segments[index].workout,
    )
  ) {
    setEntries(segments.map((segment) => carryEntry(entries, segment)));
  }
  if (openedFor !== selection) {
    setOpenedFor(selection);
    setIncluded(new Set(selection));
    setJustSaved(new Set());
  }

  const isMulti = segments.length > 1;
  const loggable = segments.flatMap((segment, index) =>
    segment.logged || justSaved.has(index) || !entries[index] ? [] : [index],
  );
  const chosen = loggable.filter((index) => included.has(index));

  function updateForm(index: number, patch: Partial<LogForm>) {
    setEntries((prev) =>
      prev.map((entry, i) =>
        i === index ? { ...entry, form: { ...entry.form, ...patch } } : entry,
      ),
    );
  }

  function toggle(index: number, on: boolean) {
    setIncluded((prev) => {
      const next = new Set(prev);
      if (on) next.add(index);
      else next.delete(index);
      return next;
    });
  }

  function close() {
    onClose();
    if (justSaved.size > 0) router.refresh();
  }

  async function save() {
    setPending(true);
    try {
      // Read every form first, so a typo in one Segment saves none of them.
      const inputs = chosen.map((index) => ({
        index,
        input: resultInput(entries[index].workout, entries[index].form),
      }));
      for (const { index, input } of inputs) {
        const { id, workout, resultWorkoutId, persistWorkout } = segments[index];
        const performedAt = new Date().toISOString();
        const { prs } = classSessionId
          ? await logAssignedWorkoutResultAction(classSessionId, {
              ...input,
              performedAt,
              assignedWorkoutId: id,
            })
          : await logResultAction({
              ...input,
              performedAt,
              workoutId: resultWorkoutId ?? workout.id,
              workout: persistWorkout ? stripWorkout(workout) : undefined,
              sessionGroupId,
            });
        setJustSaved((prev) => new Set(prev).add(index));
        onLogged?.(index);
        announceResult(prs, workout.name);
      }
      onClose();
      router.refresh();
    } catch (error) {
      toast.error(error instanceof LineError ? error.message : "Could not save the result");
    } finally {
      setPending(false);
    }
  }

  const only = segments[loggable[0]]?.workout ?? segments[0]?.workout;
  return (
    <SidePane
      open={selection !== null}
      onClose={close}
      title={isMulti ? "Log session" : `Log — ${only?.name}`}
      subtitle={new Date().toLocaleDateString("en-US", {
        weekday: "long",
        month: "short",
        day: "numeric",
      })}
      footer={
        <>
          <Button onClick={close} disabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} disabled={pending || chosen.length === 0}>
            {pending ? "Saving…" : chosen.length > 1 ? `Save ${chosen.length} results` : "Save result"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {loggable.map((index) => {
          const { workout, form } = entries[index];
          const fields = included.has(index) ? (
            <SegmentLogFields
              workout={workout}
              form={form}
              onChange={(patch) => updateForm(index, patch)}
              autoFocus={index === chosen[0]}
            />
          ) : null;
          if (!isMulti) return <React.Fragment key={index}>{fields}</React.Fragment>;
          return (
            <section key={index} className="flex flex-col gap-5 rounded-2xl border border-border p-3.5">
              <Toggle
                checked={included.has(index)}
                onChange={(on) => toggle(index, on)}
                label={workout.name}
              />
              {fields}
            </section>
          );
        })}
      </div>
    </SidePane>
  );
}

function loggedSets(workout: Workout, form: LogForm) {
  if (form.keepBlankSets) return undefined;
  return impliedSets(workout.format, {
    rounds: workout.rounds,
    roundsCompleted: scoreFields(workout.scoreType, form.score).roundsCompleted,
  });
}

/** Throws a LineError with a message fit for the athlete when a field can't be read. */
export function resultInput(workout: Workout, form: LogForm) {
  const { rx, tier, rpe, notes, feedback } = form;
  const isCardio = workout.format === WorkoutFormat.Cardio;
  const score = scoreFields(workout.scoreType, form.score);
  if (workout.scoreType === ScoreType.Time && form.score.time?.trim() && score.timeSeconds === undefined) {
    throw new LineError("Enter your time as mm:ss");
  }
  const cardioScore = isCardio ? readCardioEntry(form.cardioEntry) : undefined;
  const movementResults = cardioScore
    ? [
        cardioMovementResult(
          workout.movements[0]?.movementId ?? "",
          cardioScore,
          workout.movements[0]?.heartRateZone,
        ),
      ]
    : linesToResults(form.lines, rx, loggedSets(workout, form));
  return {
    scoreType: workout.scoreType,
    ...score,
    ...cardioScore,
    rpe,
    rx: isCardio || rx,
    scalingTier: isCardio || rx ? undefined : tier,
    movementResults,
    loadFeedback: Object.entries(feedback)
      .filter(([movementId]) => movementResults.some((line) => line.movementId === movementId))
      .map(([movementId, value]) => ({ movementId, feedback: value })),
    notes: notes || undefined,
  };
}

export function SegmentLogFields({
  workout,
  form,
  onChange,
  autoFocus,
  asksForScore = true,
  asksForFeedback = true,
}: {
  workout: Workout;
  form: LogForm;
  onChange: (patch: Partial<LogForm>) => void;
  autoFocus: boolean;
  asksForScore?: boolean;
  asksForFeedback?: boolean;
}) {
  const isCardio = workout.format === WorkoutFormat.Cardio;

  function toggleFeedback(movementId: string, value: LoadFeedback) {
    const next = { ...form.feedback };
    if (next[movementId] === value) delete next[movementId];
    else next[movementId] = value;
    onChange({ feedback: next });
  }

  return (
    <>
      {isCardio ? (
        <CardioEntryFields
          movementId={workout.movements[0]?.movementId ?? ""}
          entry={form.cardioEntry}
          onChange={(cardioEntry) => onChange({ cardioEntry })}
        />
      ) : !asksForScore ? null : (
        <ScoreInputs
          scoreType={workout.scoreType}
          score={form.score}
          onChange={(key, value) => onChange({ score: { ...form.score, [key]: value } })}
          autoFocus={autoFocus}
        />
      )}

      <RpePicker value={form.rpe} onChange={(rpe) => onChange({ rpe })} />
      {isCardio ? null : (
        <RxFields
          rx={form.rx}
          onRxChange={(rx) => onChange({ rx })}
          tier={form.tier}
          onTierChange={(tier) => onChange({ tier })}
        />
      )}

      {!isCardio && workout.movements.length > 0 ? (
        <div className="flex flex-col gap-2">
          <Label>What you did</Label>
          <MovementLinesEditor
            lines={form.lines}
            onChange={(lines) => onChange({ lines })}
            impliedSets={loggedSets(workout, form)}
            renderExtra={(movementId) => {
              const movement = getMovement(movementId);
              if (!asksForFeedback || movement?.loadType !== "weighted") return null;
              return (
                <div className="flex gap-1" role="group" aria-label={`How did the ${movement.name} load feel?`}>
                  {FEEDBACK_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={form.feedback[movementId] === option.value}
                      onClick={() => toggleFeedback(movementId, option.value)}
                      className={cn(
                        "cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] transition max-md:px-3.5 max-md:py-2 max-md:text-[13px]",
                        form.feedback[movementId] === option.value
                          ? "border-primary/50 bg-primary font-semibold text-on-primary"
                          : "border-border-hi text-muted-fg hover:bg-muted hover:text-ink",
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              );
            }}
          />
        </div>
      ) : null}

      <FieldRow label="Notes">
        <Textarea
          rows={3}
          value={form.notes}
          onChange={(e) => onChange({ notes: e.target.value })}
          placeholder={
            workout.movements.some((line) => fillsWorkInterval(workout, line))
              ? "Pace, heart rate, how well did the rounds hold up?"
              : "How did it feel? Anything you'd change?"
          }
        />
      </FieldRow>
    </>
  );
}

function cardioEntryFor({ movements: [prescription] }: Workout) {
  return createCardioEntry(prescription?.movementId ?? "", prescription?.duration);
}

/** Server-side zod rejects the hydrated `movement` object — send prescriptions only. */
function stripWorkout(workout: Workout): Workout {
  return {
    ...workout,
    movements: workout.movements.map(({ movement: _movement, ...rest }) => rest),
  };
}
