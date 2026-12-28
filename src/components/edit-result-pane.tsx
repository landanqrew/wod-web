"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { announceResult, scoreEntry } from "@/components/log-fields";
import { resultInput, SegmentLogFields, type LogForm } from "@/components/log-result-pane";
import { Button } from "@/components/ui/button";
import { FieldRow, Input } from "@/components/ui/field";
import { SidePane } from "@/components/ui/side-pane";
import { updateResultAction } from "@/lib/actions/training";
import { DifficultyTier } from "@/lib/domain/models/movement";
import { ScoreType, WorkoutFormat, type Workout } from "@/lib/domain/models/workout";
import type { WorkoutResult } from "@/lib/domain/models/workout-result";
import { cardioEntryFromResult } from "@/lib/domain/tracking/cardio-entry";
import { impliedSets, LineError, linesFromResults } from "@/lib/domain/tracking/movement-lines";
import { localDateOf, onLocalDate } from "@/lib/performed-at";

/** Corrects one logged result. Mount it per edit, so it opens on what is saved. */
export function EditResultPane({
  workout: loggedWorkout,
  result,
  onClose,
}: {
  workout: Workout;
  result: WorkoutResult;
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [date, setDate] = React.useState(() => localDateOf(result.performedAt));
  const workout = asPerformed(loggedWorkout, result);
  const [form, setForm] = React.useState<LogForm>(() => formFor(workout, result));

  async function save() {
    setPending(true);
    try {
      if (!date || date > localDateOf()) throw new LineError("Pick a date that isn't in the future");
      if (result.isPastWorkout && workout.format !== WorkoutFormat.Cardio && form.lines.length === 0) {
        throw new LineError("Keep at least one movement");
      }
      const input = resultInput(workout, form);
      const { prs } = await updateResultAction(result.id, {
        ...input,
        loadFeedback: result.loadFeedback && input.loadFeedback,
        performedAt: onLocalDate(result.performedAt, date),
      });
      announceResult(prs, workout.name, "Result updated");
      onClose();
      router.refresh();
    } catch (error) {
      toast.error(error instanceof LineError ? error.message : "Could not save the result");
      setPending(false);
    }
  }

  return (
    <SidePane
      open
      onClose={onClose}
      title={`Edit — ${workout.name}`}
      footer={
        <>
          <Button onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} disabled={pending}>
            {pending ? "Saving…" : "Save changes"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <FieldRow label="Date">
          <Input
            aria-label="Date"
            type="date"
            max={localDateOf()}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </FieldRow>
        <SegmentLogFields
          workout={workout}
          form={form}
          onChange={(patch) => setForm((prev) => ({ ...prev, ...patch }))}
          autoFocus={false}
          // Past strength work is scored from its heaviest line.
          asksForScore={!(result.isPastWorkout && workout.scoreType === ScoreType.Load)}
          asksForFeedback={result.loadFeedback !== undefined}
        />
      </div>
    </SidePane>
  );
}

/** Cardio fields read their movement and zone from the workout, so give them the logged ones. */
function asPerformed(workout: Workout, { movementResults: [line] }: WorkoutResult): Workout {
  if (workout.format !== WorkoutFormat.Cardio || !line) return workout;
  return { ...workout, movements: [{ movementId: line.movementId, heartRateZone: line.heartRateZone }] };
}

function formFor(workout: Workout, result: WorkoutResult): LogForm {
  const { movementResults, roundsCompleted } = result;
  const implied = impliedSets(workout.format, { rounds: workout.rounds, roundsCompleted });
  // Sets left blank although the rounds were known come from before they were filled in.
  const keepBlankSets = implied !== undefined && movementResults.some(({ sets }) => sets === undefined);
  return {
    rx: result.rx,
    tier: (result.scalingTier as DifficultyTier | undefined) ?? DifficultyTier.Rx,
    rpe: result.rpe,
    notes: result.notes ?? "",
    score: scoreEntry(result),
    lines: linesFromResults(movementResults, keepBlankSets ? undefined : implied),
    cardioEntry: cardioEntryFromResult(workout.movements[0]?.movementId ?? "", result),
    feedback: Object.fromEntries(
      (result.loadFeedback ?? []).map(({ movementId, feedback }) => [movementId, feedback]),
    ),
    keepBlankSets,
  };
}
