"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { SidePane } from "@/components/ui/side-pane";
import { Button } from "@/components/ui/button";
import { FieldRow, Label, Textarea } from "@/components/ui/field";
import { announceResult, RpePicker, RxFields, scoreFields, ScoreInputs } from "@/components/log-fields";
import { CardioEntryFields } from "@/components/cardio-fields";
import { MovementLinesEditor } from "@/components/movement-lines-editor";
import { logAssignedWorkoutResultAction, logResultAction } from "@/lib/actions/training";
import { WorkoutFormat, type Workout } from "@/lib/domain/models/workout";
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
import { heaviestPerMovement } from "@/lib/domain/tracking/movement-results";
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
};

export function LogResultPane({ open, onClose, workout, persistWorkout, scalingTier, classSessionId }: Props) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [rx, setRx] = React.useState(true);
  const [tier, setTier] = React.useState<DifficultyTier>(scalingTier ?? DifficultyTier.Rx);
  const [rpe, setRpe] = React.useState<number | undefined>();
  const [notes, setNotes] = React.useState("");
  const [score, setScore] = React.useState<Record<string, string>>({});
  const [lines, setLines] = React.useState(() => linesFromWorkout(workout));
  const [cardioEntry, setCardioEntry] = React.useState(() => cardioEntryFor(workout));
  const [feedback, setFeedback] = React.useState<Record<string, LoadFeedback>>({});

  // The pane stays mounted while the workout behind it is regenerated or edited.
  const [linesFor, setLinesFor] = React.useState(workout);
  if (linesFor !== workout) {
    setLinesFor(workout);
    setLines(linesFromWorkout(workout));
    setCardioEntry(cardioEntryFor(workout));
    setFeedback({});
  }

  const isCardio = workout.format === WorkoutFormat.Cardio;
  const cardioMovementId = workout.movements[0]?.movementId ?? "";
  const scored = scoreFields(workout.scoreType, score);
  const setsWhenBlank = impliedSets(workout.format, {
    rounds: workout.rounds,
    roundsCompleted: scored.roundsCompleted,
  });

  const setScoreField = (key: string, value: string) => setScore((prev) => ({ ...prev, [key]: value }));

  async function save() {
    setPending(true);
    try {
      const cardioScore = isCardio ? readCardioEntry(cardioEntry) : undefined;
      const movementResults = cardioScore
        ? [cardioMovementResult(cardioMovementId, cardioScore, workout.movements[0]?.heartRateZone)]
        : linesToResults(lines, rx, setsWhenBlank);
      const input = {
        workout: persistWorkout ? stripWorkout(workout) : undefined,
        workoutId: workout.id,
        performedAt: new Date().toISOString(),
        scoreType: workout.scoreType,
        ...scored,
        ...cardioScore,
        rpe,
        rx: isCardio || rx,
        scalingTier: isCardio || rx ? undefined : tier,
        movementResults,
        loadFeedback: Object.entries(feedback).flatMap(([movementId, value]) => {
          const heaviest = heaviestPerMovement({ movementResults }).find(
            (line) => line.movementId === movementId,
          );
          if (!heaviest) return [];
          return {
            movementId,
            feedback: value,
            load: heaviest.load || undefined,
            reps: heaviest.reps && heaviest.reps <= 10 ? heaviest.reps : undefined,
          };
        }),
        notes: notes || undefined,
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
      title={`Log — ${workout.name}`}
      subtitle={new Date().toLocaleDateString("en-US", {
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
            {pending ? "Saving…" : "Save result"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {isCardio ? (
          <CardioEntryFields
            movementId={cardioMovementId}
            entry={cardioEntry}
            onChange={setCardioEntry}
          />
        ) : (
          <ScoreInputs scoreType={workout.scoreType} score={score} onChange={setScoreField} />
        )}

        <RpePicker value={rpe} onChange={setRpe} />
        {isCardio ? null : (
          <RxFields rx={rx} onRxChange={setRx} tier={tier} onTierChange={setTier} />
        )}

        {!isCardio && workout.movements.length > 0 ? (
          <div className="flex flex-col gap-2">
            <Label>What you did</Label>
            <MovementLinesEditor
              lines={lines}
              onChange={setLines}
              impliedSets={setsWhenBlank}
              renderExtra={(movementId) => {
                const movement = getMovement(movementId);
                if (movement?.loadType !== "weighted") return null;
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
