"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarPlus, Plus } from "lucide-react";
import { announceResult, RpePicker, RxFields, scoreFields, ScoreInputs } from "@/components/log-fields";
import { CardioEntryFields, CardioMovementSelect, ZoneSelect } from "@/components/cardio-fields";
import { IntervalPresetPicker } from "@/components/interval-preset-picker";
import { MovementLinesEditor } from "@/components/movement-lines-editor";
import { Button } from "@/components/ui/button";
import { ChipToggle, FieldRow, Input, Label, Textarea } from "@/components/ui/field";
import { SidePane } from "@/components/ui/side-pane";
import { logPastWorkoutAction } from "@/lib/actions/training";
import { DifficultyTier } from "@/lib/domain/models/movement";
import { intervalDefaults, type IntervalPreset } from "@/lib/domain/intervals";
import { ScoreType, WorkoutFormat, type HeartRateZone } from "@/lib/domain/models/workout";
import { getAllMovements } from "@/lib/domain/movements/library";
import {
  createPickedLine,
  impliedSets,
  LineError,
  linesToResults,
  retimeLines,
  MAX_MOVEMENT_LINES,
  type MovementLine,
} from "@/lib/domain/tracking/movement-lines";
import {
  cardioMovementResult,
  changeCardioMovement,
  createCardioEntry,
  readCardioEntry,
} from "@/lib/domain/tracking/cardio-entry";
import { formatLabel } from "@/lib/format";
import { PAST_WORKOUT_FORMATS, pastWorkoutScoreType, type PastWorkoutField } from "@/lib/training/past-workout";

const FIELD_LABELS: Record<PastWorkoutField, string> = {
  timeCap: "Time cap (min)",
  rounds: "Rounds",
  emomMinutes: "Minutes",
  workInterval: "Work (sec)",
  restInterval: "Rest (sec)",
};

const DEFAULT_CARDIO_MOVEMENT = "run";

const TABATA_DEFAULTS = { rounds: "8", workInterval: "20", restInterval: "10" };

/** Only a preset says how each movement is done; custom intervals are left blank. */
function prefillTiming(
  preset: IntervalPreset | undefined,
  { rounds, workInterval }: Partial<Record<PastWorkoutField, string>>,
) {
  return preset ? { rounds: Number(rounds), workInterval: Number(workInterval) } : undefined;
}

export function LogPastWorkoutButton() {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        <CalendarPlus size={14} /> Log past workout
      </Button>
      {open ? <LogPastWorkoutPane onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function LogPastWorkoutPane({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [today] = React.useState(() => localDate(0));
  const [date, setDate] = React.useState(() => localDate(-1));
  const [format, setFormat] = React.useState<WorkoutFormat>(WorkoutFormat.AMRAP);
  const [preset, setPreset] = React.useState<IntervalPreset | undefined>();
  const [answers, setAnswers] = React.useState<Partial<Record<PastWorkoutField, string>>>({});
  const [score, setScore] = React.useState<Record<string, string>>({});
  const [lines, setLines] = React.useState<MovementLine[]>([]);
  const [cardioMovementId, setCardioMovementId] = React.useState(DEFAULT_CARDIO_MOVEMENT);
  const [cardioZone, setCardioZone] = React.useState<HeartRateZone | undefined>();
  const [cardioEntry, setCardioEntry] = React.useState(() =>
    createCardioEntry(DEFAULT_CARDIO_MOVEMENT),
  );
  const [rpe, setRpe] = React.useState<number | undefined>();
  const [rx, setRx] = React.useState(true);
  const [tier, setTier] = React.useState<DifficultyTier>(DifficultyTier.Intermediate);
  const [notes, setNotes] = React.useState("");

  const { fields } = PAST_WORKOUT_FORMATS[format];
  const scoreType = pastWorkoutScoreType(format, preset);
  const isCardio = format === WorkoutFormat.Cardio;
  const asksForScore =
    !isCardio && scoreType !== ScoreType.None && scoreType !== ScoreType.Load;
  const scored = asksForScore ? scoreFields(scoreType, score) : {};
  const setsWhenBlank = impliedSets(format, {
    rounds: Number(answers.rounds),
    roundsCompleted: scored.roundsCompleted,
  });

  /** Change what the timing depends on, bringing prefilled lines along. */
  function changeTiming(
    nextPreset: IntervalPreset | undefined,
    nextAnswers: Partial<Record<PastWorkoutField, string>>,
  ) {
    setPreset(nextPreset);
    setAnswers(nextAnswers);
    setLines((prev) =>
      retimeLines(prev, prefillTiming(preset, answers), prefillTiming(nextPreset, nextAnswers)),
    );
  }

  function chooseFormat(next: WorkoutFormat) {
    if (next === format) return;
    setFormat(next);
    changeTiming(undefined, next === WorkoutFormat.Tabata ? TABATA_DEFAULTS : {});
  }

  function choosePreset(next: IntervalPreset | undefined) {
    if (next === preset) return;
    const { rounds, workInterval, restInterval } = intervalDefaults(next);
    changeTiming(
      next,
      next
        ? {
            rounds: String(rounds),
            workInterval: String(workInterval),
            restInterval: String(restInterval),
          }
        : {},
    );
  }

  function chooseCardioMovement(movementId: string) {
    setCardioEntry(changeCardioMovement(cardioEntry, cardioMovementId, movementId));
    setCardioMovementId(movementId);
  }

  async function save() {
    if (!date || date > today) {
      toast.error("Pick a date that isn't in the future");
      return;
    }
    if (!isCardio && lines.length === 0) {
      toast.error("Add at least one movement");
      return;
    }
    setPending(true);
    try {
      const cardioScore = isCardio ? readCardioEntry(cardioEntry) : undefined;
      const { result: _result, prs } = await logPastWorkoutAction({
        performedAt: performedAt(date),
        format,
        intervalPreset: preset,
        ...Object.fromEntries(
          fields.map((field) => [field, answers[field] ? Number(answers[field]) : undefined]),
        ),
        ...scored,
        ...cardioScore,
        movementResults: cardioScore
          ? [cardioMovementResult(cardioMovementId, cardioScore, cardioZone)]
          : linesToResults(lines, rx, setsWhenBlank),
        rpe,
        rx: isCardio || rx,
        scalingTier: isCardio || rx ? undefined : tier,
        notes: notes || undefined,
      });
      announceResult(prs, formatLabel(format));
      onClose();
      router.refresh();
    } catch (error) {
      toast.error(error instanceof LineError ? error.message : "Could not save the workout");
      setPending(false);
    }
  }

  return (
    <SidePane
      open
      onClose={onClose}
      title="Log past workout"
      footer={
        <>
          <Button onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} disabled={pending}>
            {pending ? "Saving…" : "Save workout"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <FieldRow label="Date">
          <Input
            aria-label="Date"
            type="date"
            max={today}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </FieldRow>

        <div className="flex flex-col gap-2">
          <Label>Type</Label>
          <div className="flex flex-wrap gap-1.5">
            {Object.values(WorkoutFormat).map((option) => (
              <ChipToggle key={option} active={format === option} onClick={() => chooseFormat(option)}>
                {formatLabel(option)}
              </ChipToggle>
            ))}
          </div>
        </div>

        {format === WorkoutFormat.Interval ? (
          <IntervalPresetPicker value={preset} onChange={choosePreset} />
        ) : null}

        {fields.length > 0 ? (
          <div className="grid grid-cols-2 gap-3">
            {fields.map((field) => (
              <FieldRow key={field} label={FIELD_LABELS[field]}>
                <Input
                  aria-label={FIELD_LABELS[field]}
                  type="number"
                  inputMode="numeric"
                  min={field === "restInterval" ? 0 : 1}
                  value={answers[field] ?? ""}
                  onChange={(e) => changeTiming(preset, { ...answers, [field]: e.target.value })}
                  className="font-mono"
                />
              </FieldRow>
            ))}
          </div>
        ) : null}

        {asksForScore ? (
          <ScoreInputs
            scoreType={scoreType}
            score={score}
            onChange={(key, value) => setScore((prev) => ({ ...prev, [key]: value }))}
            autoFocus={false}
          />
        ) : null}

        {isCardio ? (
          <>
            <FieldRow label="Movement">
              <CardioMovementSelect value={cardioMovementId} onChange={chooseCardioMovement} />
            </FieldRow>
            <FieldRow label="Heart rate zone" hint="Zone 2 counts toward your weekly minutes">
              <ZoneSelect value={cardioZone} onChange={setCardioZone} />
            </FieldRow>
            <CardioEntryFields
              movementId={cardioMovementId}
              entry={cardioEntry}
              onChange={setCardioEntry}
            />
          </>
        ) : (
          <div className="flex flex-col gap-2">
            <Label>Movements</Label>
            <MovementLinesEditor lines={lines} onChange={setLines} impliedSets={setsWhenBlank} />
            {lines.length < MAX_MOVEMENT_LINES ? (
              <MovementPicker
                onPick={(movementId) =>
                  setLines((prev) => [
                    ...prev,
                    createPickedLine(movementId, prefillTiming(preset, answers)),
                  ])
                }
              />
            ) : null}
          </div>
        )}

        <RpePicker value={rpe} onChange={setRpe} />
        {isCardio ? null : (
          <RxFields rx={rx} onRxChange={setRx} tier={tier} onTierChange={setTier} />
        )}

        <FieldRow label="Notes">
          <Textarea
            aria-label="Notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={
              preset ? "Pace, heart rate, how well did the rounds hold up?" : "Anything worth remembering?"
            }
          />
        </FieldRow>
      </div>
    </SidePane>
  );
}

function MovementPicker({ onPick }: { onPick: (movementId: string) => void }) {
  const [query, setQuery] = React.useState("");
  const words = query.toLowerCase().split(/[\s-]+/).filter(Boolean);
  const matches = words.length
    ? getAllMovements()
        .filter(({ name }) => words.every((word) => name.toLowerCase().includes(word)))
        .sort((a, b) => a.name.length - b.name.length)
        .slice(0, 6)
    : [];

  function pick(movementId: string) {
    onPick(movementId);
    setQuery("");
  }

  return (
    <div className="flex flex-col gap-1">
      <Input
        aria-label="Add a movement"
        placeholder="Add a movement, e.g. push-up"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && matches[0]) pick(matches[0].id);
        }}
      />
      {matches.map((movement) => (
        <button
          key={movement.id}
          type="button"
          onClick={() => pick(movement.id)}
          className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-1.5 text-left text-[13px] hover:bg-muted max-md:min-h-11"
        >
          <Plus size={13} className="text-primary" /> {movement.name}
        </button>
      ))}
      {words.length > 0 && matches.length === 0 ? (
        <p className="px-3 py-1.5 text-xs text-subtle">No movement matches “{query}”.</p>
      ) : null}
    </div>
  );
}

function localDate(offsetDays: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Midday keeps the result on the chosen day in nearby time zones; never later than now. */
function performedAt(date: string): string {
  const noon = new Date(`${date}T12:00:00`).getTime();
  return new Date(Math.min(noon, Date.now())).toISOString();
}
