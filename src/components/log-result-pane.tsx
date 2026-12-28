"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { SidePane } from "@/components/ui/side-pane";
import { Button } from "@/components/ui/button";
import { FieldRow, Input, Label, Textarea } from "@/components/ui/field";
import {
  announceResult,
  RpePicker,
  RxFields,
  scoreEntry,
  scoreFields,
  ScoreInputs,
} from "@/components/log-fields";
import { CardioEntryFields } from "@/components/cardio-fields";
import { MovementLinesEditor } from "@/components/movement-lines-editor";
import {
  logAssignedWorkoutResultAction,
  logResultAction,
  updateResultAction,
} from "@/lib/actions/training";
import { ScoreType, WorkoutFormat, type Workout } from "@/lib/domain/models/workout";
import type { WorkoutResult } from "@/lib/domain/models/workout-result";
import { fillsWorkInterval } from "@/lib/domain/intervals";
import { DifficultyTier } from "@/lib/domain/models/movement";
import { getMovement } from "@/lib/domain/movements/library";
import {
  impliedSets,
  LineError,
  linesFromResults,
  linesFromWorkout,
  linesToResults,
} from "@/lib/domain/tracking/movement-lines";
import {
  cardioEntryFromResult,
  cardioMovementResult,
  createCardioEntry,
  readCardioEntry,
} from "@/lib/domain/tracking/cardio-entry";
import { localDateOf, onLocalDate } from "@/lib/performed-at";
import { cn } from "@/lib/utils";
import type { LoadFeedback } from "@/lib/domain/strength/one-rep-max";

const FEEDBACK_OPTIONS: { value: LoadFeedback; label: string }[] = [
  { value: "too_light", label: "Too light" },
  { value: "just_right", label: "Just right" },
  { value: "too_heavy", label: "Too heavy" },
];

type Props = {
  open: boolean;
  onClose: () => void;
  workout: Workout;
  /** Pass true when the workout isn't persisted yet (freshly generated). */
  persistWorkout?: boolean;
  scalingTier?: DifficultyTier;
  classSessionId?: string;
  /** The logged result to correct; without it the pane logs a new one. */
  result?: WorkoutResult;
};

export function LogResultPane({
  open,
  onClose,
  workout,
  persistWorkout,
  scalingTier,
  classSessionId,
  result,
}: Props) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [rx, setRx] = React.useState(result?.rx ?? true);
  const [tier, setTier] = React.useState<DifficultyTier>(
    (result?.scalingTier as DifficultyTier | undefined) ?? scalingTier ?? DifficultyTier.Rx,
  );
  const [rpe, setRpe] = React.useState(result?.rpe);
  const [notes, setNotes] = React.useState(result?.notes ?? "");
  const [date, setDate] = React.useState(() => localDateOf(result?.performedAt));
  const [score, setScore] = React.useState<Record<string, string>>(() =>
    result ? scoreEntry(result) : {},
  );
  const [lines, setLines] = React.useState(() =>
    result ? linesFromResults(result.movementResults, loggedImpliedSets(workout, result)) : linesFromWorkout(workout),
  );
  const [cardioEntry, setCardioEntry] = React.useState(() =>
    result ? cardioEntryFromResult(cardioMovementOf(workout, result), result) : cardioEntryFor(workout),
  );
  const [feedback, setFeedback] = React.useState<Record<string, LoadFeedback>>(() =>
    Object.fromEntries((result?.loadFeedback ?? []).map((entry) => [entry.movementId, entry.feedback])),
  );

  // The pane stays mounted while the workout behind it is regenerated or edited.
  const [linesFor, setLinesFor] = React.useState(workout);
  if (!result && linesFor !== workout) {
    setLinesFor(workout);
    setLines(linesFromWorkout(workout));
    setCardioEntry(cardioEntryFor(workout));
    setFeedback({});
  }

  const isCardio = workout.format === WorkoutFormat.Cardio;
  const cardioMovementId = cardioMovementOf(workout, result);
  const scored = scoreFields(workout.scoreType, score);
  const setsWhenBlank =
    result && !loggedImpliedSets(workout, result)
      ? undefined
      : impliedSets(workout.format, {
          rounds: workout.rounds,
          roundsCompleted: scored.roundsCompleted,
        });
  /** Past strength work is scored from its heaviest line, so there is no score to ask for. */
  const isScoredFromLines = result?.isPastWorkout === true && workout.scoreType === ScoreType.Load;
  const asksForFeedback = !result || result.loadFeedback !== undefined;

  const heartRateZone = (result ? result.movementResults : workout.movements)[0]?.heartRateZone;

  const setScoreField = (key: string, value: string) => setScore((prev) => ({ ...prev, [key]: value }));

  async function save() {
    if (result && !date) {
      toast.error("Pick the date you did this");
      return;
    }
    setPending(true);
    try {
      if (score.time?.trim() && workout.scoreType === ScoreType.Time && scored.timeSeconds === undefined) {
        throw new LineError("Enter your time as mm:ss");
      }
      if (result?.isPastWorkout && !isCardio && lines.length === 0) {
        throw new LineError("Keep at least one movement");
      }
      const cardioScore = isCardio ? readCardioEntry(cardioEntry) : undefined;
      const movementResults = cardioScore
        ? [cardioMovementResult(cardioMovementId, cardioScore, heartRateZone)]
        : linesToResults(lines, rx, setsWhenBlank);
      const entered = {
        ...scored,
        ...cardioScore,
        rpe,
        rx: isCardio || rx,
        scalingTier: isCardio || rx ? undefined : tier,
        movementResults,
        loadFeedback: asksForFeedback
          ? Object.entries(feedback)
              .filter(([movementId]) => movementResults.some((line) => line.movementId === movementId))
              .map(([movementId, value]) => ({ movementId, feedback: value }))
          : undefined,
        notes: notes || undefined,
      };
      if (result) {
        const { prs } = await updateResultAction(result.id, {
          ...entered,
          performedAt: onLocalDate(result.performedAt, date),
        });
        announceResult(prs, workout.name, "Result updated");
        onClose();
        router.refresh();
        return;
      }
      const input = {
        ...entered,
        workout: persistWorkout ? stripWorkout(workout) : undefined,
        workoutId: workout.id,
        performedAt: new Date().toISOString(),
        scoreType: workout.scoreType,
      };
      const { prs } = classSessionId
        ? await logAssignedWorkoutResultAction(classSessionId, input)
        : await logResultAction(input);

      announceResult(prs, workout.name);
      onClose();
      router.refresh();
    } catch (error) {
      toast.error(error instanceof LineError ? error.message : "Could not save the result");
    } finally {
      setPending(false);
    }
  }

  return (
    <SidePane
      open={open}
      onClose={onClose}
      title={`${result ? "Edit" : "Log"} — ${workout.name}`}
      subtitle={(result ? new Date(result.performedAt) : new Date()).toLocaleDateString("en-US", {
        weekday: "long",
        month: "short",
        day: "numeric",
      })}
      footer={
        <>
          <Button onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} disabled={pending}>
            {pending ? "Saving…" : result ? "Save changes" : "Save result"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {result ? (
          <FieldRow label="Date">
            <Input
              aria-label="Date"
              type="date"
              max={localDateOf()}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </FieldRow>
        ) : null}

        {isCardio ? (
          <CardioEntryFields
            movementId={cardioMovementId}
            entry={cardioEntry}
            onChange={setCardioEntry}
          />
        ) : isScoredFromLines ? null : (
          <ScoreInputs
            scoreType={workout.scoreType}
            score={score}
            onChange={setScoreField}
            autoFocus={!result}
          />
        )}

        <RpePicker value={rpe} onChange={setRpe} />
        {isCardio ? null : (
          <RxFields rx={rx} onRxChange={setRx} tier={tier} onTierChange={setTier} />
        )}

        {!isCardio && lines.length + workout.movements.length > 0 ? (
          <div className="flex flex-col gap-2">
            <Label>What you did</Label>
            <MovementLinesEditor
              lines={lines}
              onChange={setLines}
              impliedSets={setsWhenBlank}
              renderExtra={(movementId) => {
                const movement = getMovement(movementId);
                if (!asksForFeedback || movement?.loadType !== "weighted") return null;
                return (
                  <div className="flex gap-1" role="group" aria-label={`How did the ${movement.name} load feel?`}>
                    {FEEDBACK_OPTIONS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={feedback[movementId] === option.value}
                        onClick={() =>
                          setFeedback((prev) => {
                            const next = { ...prev };
                            if (next[movementId] === option.value) delete next[movementId];
                            else next[movementId] = option.value;
                            return next;
                          })
                        }
                        className={cn(
                          "cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] transition max-md:px-3.5 max-md:py-2 max-md:text-[13px]",
                          feedback[movementId] === option.value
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
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={
              workout.movements.some((line) => fillsWorkInterval(workout, line))
                ? "Pace, heart rate, how well did the rounds hold up?"
                : "How did it feel? Anything you'd change?"
            }
          />
        </FieldRow>
      </div>
    </SidePane>
  );
}

/** Sets a blank field stood for when this was logged; undefined if any line had none. */
function loggedImpliedSets(workout: Workout, { roundsCompleted, movementResults }: WorkoutResult) {
  return movementResults.every(({ sets }) => sets !== undefined)
    ? impliedSets(workout.format, { rounds: workout.rounds, roundsCompleted })
    : undefined;
}

function cardioMovementOf(workout: Workout, result?: WorkoutResult): string {
  return (result?.movementResults[0] ?? workout.movements[0])?.movementId ?? "";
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
