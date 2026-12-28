"use client";

import * as React from "react";
import { Dices } from "lucide-react";
import { ChipToggle, FieldRow, Input, Label, Select } from "@/components/ui/field";
import { CardioSettingsFields, type CardioSettings } from "@/components/cardio-fields";
import { IntervalPresetPicker } from "@/components/interval-preset-picker";
import {
  DEFAULT_INTERVAL,
  intervalDefaults,
  type IntervalPreset,
  type IntervalTiming,
} from "@/lib/domain/intervals";
import { DEFAULT_CARDIO_MINUTES, DEFAULT_FINISHER_MINUTES } from "@/lib/domain/cardio/cardio";
import type { SegmentPlan } from "@/lib/domain/generator/workout-generator";
import { WorkoutFormat, type Workout } from "@/lib/domain/models/workout";
import { formatLabel } from "@/lib/format";

const FORMATS = Object.values(WorkoutFormat);
// "Surprise me" means a WOD; cardio is something you choose.
const SURPRISE_FORMATS = FORMATS.filter((format) => format !== WorkoutFormat.Cardio);
const INTERVAL_FIELDS = [
  { field: "rounds", label: "Rounds", min: 1, max: 50 },
  { field: "workInterval", label: "Work (sec)", min: 1, max: 3600 },
  { field: "restInterval", label: "Rest (sec)", min: 0, max: 3600 },
] as const;

export interface SegmentSettings {
  key: string;
  format: WorkoutFormat;
  movementCount: number;
  timeCap: number;
  rounds: number;
  cardio: CardioSettings;
  preset: IntervalPreset | undefined;
  interval: IntervalTiming;
  /** Overrides everything above when set. */
  benchmarkId: string;
}

function newSettings(format: WorkoutFormat, cardioMinutes: number): SegmentSettings {
  return {
    key: crypto.randomUUID(),
    format,
    movementCount: 3,
    timeCap: 12,
    rounds: 5,
    cardio: { movementId: "", minutes: cardioMinutes, zone: 2 },
    preset: undefined,
    interval: DEFAULT_INTERVAL,
    benchmarkId: "",
  };
}

export function firstSegment(): SegmentSettings {
  // A fixed key: this one is rendered on the server too.
  return { ...newSettings(WorkoutFormat.AMRAP, DEFAULT_CARDIO_MINUTES), key: "first" };
}

/** What usually comes next: an EMOM after lifting, cardio to finish anything else. */
export function nextSegment(previous: SegmentSettings): SegmentSettings {
  const isLifting = previous.format === WorkoutFormat.Strength && !previous.benchmarkId;
  return newSettings(
    isLifting ? WorkoutFormat.EMOM : WorkoutFormat.Cardio,
    DEFAULT_FINISHER_MINUTES,
  );
}

export function segmentPlan(settings: SegmentSettings, benchmarks: Workout[]): SegmentPlan {
  const { format, timeCap, cardio } = settings;
  const benchmark = benchmarks.find(({ id }) => id === settings.benchmarkId);
  if (benchmark) return { workout: benchmark };
  if (format === WorkoutFormat.Cardio) {
    return {
      options: {
        format,
        cardioMovementId: cardio.movementId || undefined,
        cardioMinutes: cardio.minutes,
        heartRateZone: cardio.zone,
      },
    };
  }
  return {
    options: {
      format,
      movementCount: settings.movementCount,
      timeCap: needsTimeCap(format) ? timeCap : undefined,
      rounds: needsRounds(format) ? settings.rounds : undefined,
      emomMinutes: format === WorkoutFormat.EMOM ? timeCap : undefined,
      ...(format === WorkoutFormat.Interval
        ? { ...settings.interval, intervalPreset: settings.preset }
        : {}),
    },
  };
}

export function SegmentSettingsFields({
  settings,
  onChange,
  benchmarks,
  cardioMovementIds,
  canDoCardio,
}: {
  settings: SegmentSettings;
  onChange: (settings: SegmentSettings) => void;
  benchmarks: Workout[];
  cardioMovementIds: string[];
  canDoCardio: boolean;
}) {
  const { format, benchmarkId, preset, interval } = settings;
  const isInterval = !benchmarkId && format === WorkoutFormat.Interval;

  function update(patch: Partial<SegmentSettings>) {
    onChange({ ...settings, ...patch });
  }

  function chooseFormat(next: WorkoutFormat) {
    update({
      benchmarkId: "",
      ...(next === format
        ? {}
        : { format: next, preset: undefined, interval: intervalDefaults(undefined) }),
    });
  }

  function choosePreset(next: IntervalPreset | undefined) {
    if (next === preset) return;
    update({ preset: next, interval: intervalDefaults(next) });
  }

  return (
    <>
      <div className="flex flex-col gap-2">
        <Label>Format</Label>
        <div className="flex flex-wrap gap-1.5">
          {FORMATS.map((f) => (
            <ChipToggle
              key={f}
              active={!benchmarkId && format === f}
              onClick={() => chooseFormat(f)}
            >
              {formatLabel(f)}
            </ChipToggle>
          ))}
          <ChipToggle
            active={false}
            onClick={() =>
              chooseFormat(SURPRISE_FORMATS[Math.floor(Math.random() * SURPRISE_FORMATS.length)])
            }
          >
            <span className="inline-flex items-center gap-1.5">
              <Dices size={13} /> Surprise me
            </span>
          </ChipToggle>
        </div>
      </div>

      {isInterval ? (
        <>
          <IntervalPresetPicker value={preset} onChange={choosePreset} disabled={!canDoCardio} />
          {!canDoCardio ? (
            <p className="text-xs text-muted-fg">
              A Norwegian 4x4 needs a run, row, bike or ski, and none is available to you
              right now.
            </p>
          ) : null}
          <div className="grid grid-cols-3 gap-3">
            {INTERVAL_FIELDS.map(({ field, label, min, max }) => (
              <FieldRow key={field} label={label}>
                <Input
                  aria-label={label}
                  type="number"
                  min={min}
                  max={max}
                  className="font-mono"
                  value={interval[field]}
                  onChange={(e) =>
                    update({ interval: { ...interval, [field]: Number(e.target.value) } })
                  }
                />
              </FieldRow>
            ))}
          </div>
        </>
      ) : null}

      {format === WorkoutFormat.Cardio && !benchmarkId ? (
        <CardioSettingsFields
          settings={settings.cardio}
          onChange={(cardio) => update({ cardio })}
          allowedIds={cardioMovementIds}
        />
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <FieldRow label="Movements">
            <Input
              type="number"
              min={1}
              max={10}
              className="font-mono"
              value={preset ? 1 : settings.movementCount}
              onChange={(e) => update({ movementCount: Number(e.target.value) })}
              disabled={!!benchmarkId || !!preset}
            />
          </FieldRow>
          <FieldRow label={format === WorkoutFormat.EMOM ? "Minutes" : "Time cap"}>
            <Input
              type="number"
              min={1}
              max={90}
              className="font-mono"
              value={settings.timeCap}
              onChange={(e) => update({ timeCap: Number(e.target.value) })}
              disabled={!!benchmarkId || (!needsTimeCap(format) && format !== WorkoutFormat.EMOM)}
            />
          </FieldRow>
        </div>
      )}

      {needsRounds(format) ? (
        <FieldRow label="Rounds">
          <Input
            type="number"
            min={1}
            max={50}
            className="font-mono"
            value={settings.rounds}
            onChange={(e) => update({ rounds: Number(e.target.value) })}
            disabled={!!benchmarkId}
          />
        </FieldRow>
      ) : null}

      <FieldRow label="Or pick a benchmark" hint="Overrides the settings above">
        <Select value={benchmarkId} onChange={(e) => update({ benchmarkId: e.target.value })}>
          <option value="">—</option>
          {benchmarks.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
      </FieldRow>
    </>
  );
}

function needsTimeCap(format: WorkoutFormat) {
  return [
    WorkoutFormat.AMRAP,
    WorkoutFormat.ForTime,
    WorkoutFormat.RoundsForTime,
    WorkoutFormat.Chipper,
    WorkoutFormat.Ladder,
  ].includes(format);
}

function needsRounds(format: WorkoutFormat) {
  return format === WorkoutFormat.RoundsForTime;
}
