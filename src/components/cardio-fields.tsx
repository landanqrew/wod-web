"use client";

import * as React from "react";
import { FieldRow, Input, Select } from "@/components/ui/field";
import {
  describeZone,
  getCardioMovements,
  MAX_CARDIO_MINUTES,
  parseCardioMinutes,
  ZONES,
} from "@/lib/domain/cardio/cardio";
import { formatPace, type DistanceUnit } from "@/lib/domain/cardio/pace";
import type { HeartRateZone } from "@/lib/domain/models/workout";
import {
  readCardioDistance,
  readCardioTime,
  type CardioEntry,
} from "@/lib/domain/tracking/cardio-entry";

const CARDIO_MOVEMENTS = getCardioMovements().sort((a, b) => a.name.localeCompare(b.name));

export interface CardioSettings {
  /** Empty: let the generator pick from the athlete's equipment. */
  movementId: string;
  minutes: number;
  zone: HeartRateZone | undefined;
}

export function CardioMovementSelect({
  value,
  onChange,
  allowedIds,
  anyLabel,
}: {
  value: string;
  onChange: (movementId: string) => void;
  /** Offer only these; every cardio movement when omitted. */
  allowedIds?: string[];
  anyLabel?: string;
}) {
  return (
    <Select
      aria-label="Cardio movement"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {anyLabel ? <option value="">{anyLabel}</option> : null}
      {CARDIO_MOVEMENTS.filter(
        ({ id }) => !allowedIds || allowedIds.includes(id) || id === value,
      ).map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </Select>
  );
}

/** Reports only usable minutes; the raw text shows until the field loses focus. */
export function MinutesInput({
  value,
  onChange,
}: {
  value: number;
  onChange: (minutes: number) => void;
}) {
  const [draft, setDraft] = React.useState<string | null>(null);

  function type(text: string) {
    setDraft(text);
    const minutes = parseCardioMinutes(text);
    if (minutes !== undefined) onChange(minutes);
  }

  return (
    <Input
      aria-label="Minutes"
      type="number"
      min={1}
      max={MAX_CARDIO_MINUTES}
      className="font-mono"
      value={draft ?? value}
      onChange={(event) => type(event.target.value)}
      onBlur={() => setDraft(null)}
    />
  );
}

export function ZoneSelect({
  value,
  onChange,
}: {
  value: HeartRateZone | undefined;
  onChange: (zone: HeartRateZone | undefined) => void;
}) {
  return (
    <Select
      aria-label="Heart rate zone"
      value={value ?? ""}
      onChange={(event) =>
        onChange(event.target.value ? (Number(event.target.value) as HeartRateZone) : undefined)
      }
    >
      <option value="">No target</option>
      {ZONES.map((zone) => (
        <option key={zone} value={zone}>
          Zone {zone}
        </option>
      ))}
    </Select>
  );
}

export function CardioSettingsFields({
  settings,
  onChange,
  allowedIds,
}: {
  settings: CardioSettings;
  onChange: (settings: CardioSettings) => void;
  allowedIds: string[];
}) {
  return (
    <div className="flex flex-col gap-3">
      <FieldRow label="Movement">
        <CardioMovementSelect
          value={settings.movementId}
          onChange={(movementId) => onChange({ ...settings, movementId })}
          allowedIds={allowedIds}
          anyLabel="Pick for me"
        />
      </FieldRow>
      <div className="grid grid-cols-2 gap-3">
        <FieldRow label="Minutes">
          <MinutesInput
            value={settings.minutes}
            onChange={(minutes) => onChange({ ...settings, minutes })}
          />
        </FieldRow>
        <FieldRow label="Heart rate zone">
          <ZoneSelect
            value={settings.zone}
            onChange={(zone) => onChange({ ...settings, zone })}
          />
        </FieldRow>
      </div>
      {settings.zone ? (
        <p className="text-xs text-muted-fg">{describeZone(settings.zone)}</p>
      ) : null}
    </div>
  );
}

const DISTANCE_UNITS: DistanceUnit[] = ["mi", "km", "m"];

/** Time, distance and heart rate after a cardio workout, with the pace worked out live. */
export function CardioEntryFields({
  movementId,
  entry,
  onChange,
}: {
  movementId: string;
  entry: CardioEntry;
  onChange: (entry: CardioEntry) => void;
}) {
  const pace = formatPace(
    movementId,
    readCardioTime(entry.time),
    readCardioDistance(entry.distance, entry.distanceUnit),
  );
  const big = "h-14 text-center font-mono text-[22px] font-bold";

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <FieldRow label="Time" hint="Minutes or mm:ss">
          <Input
            aria-label="Time"
            placeholder="45:00"
            value={entry.time}
            onChange={(event) => onChange({ ...entry, time: event.target.value })}
            className={big}
          />
        </FieldRow>
        <FieldRow label="Avg heart rate" hint="bpm, optional">
          <Input
            aria-label="Average heart rate"
            type="number"
            inputMode="numeric"
            placeholder="125"
            value={entry.heartRate}
            onChange={(event) => onChange({ ...entry, heartRate: event.target.value })}
            className={big}
          />
        </FieldRow>
      </div>
      <FieldRow label="Distance" hint="Optional">
        <div className="grid grid-cols-[1fr_84px] gap-2">
          <Input
            aria-label="Distance"
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            className="font-mono"
            value={entry.distance}
            onChange={(event) => onChange({ ...entry, distance: event.target.value })}
          />
          <Select
            aria-label="Distance unit"
            value={entry.distanceUnit}
            onChange={(event) =>
              onChange({ ...entry, distanceUnit: event.target.value as DistanceUnit })
            }
          >
            {DISTANCE_UNITS.map((unit) => (
              <option key={unit} value={unit}>
                {unit}
              </option>
            ))}
          </Select>
        </div>
      </FieldRow>
      <p className="flex items-baseline justify-between rounded-lg border border-border px-3 py-2 text-[13px]">
        <span className="text-muted-fg">Average pace</span>
        {pace ? (
          <b className="font-mono text-primary">{pace}</b>
        ) : (
          <span className="text-xs text-subtle">Add time and distance</span>
        )}
      </p>
    </div>
  );
}
