"use client";

import * as React from "react";
import { Check, Layers, Pencil, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldRow, Input, Select } from "@/components/ui/field";
import { CardioMovementSelect, MinutesInput, ZoneSelect } from "@/components/cardio-fields";
import { Pill } from "@/components/ui/pill";
import { WorkoutCard } from "@/components/workout-card";
import { fillsWorkInterval } from "@/lib/domain/intervals";
import { DifficultyTier, LoadType } from "@/lib/domain/models/movement";
import { WorkoutFormat, type MovementPrescription, type Workout } from "@/lib/domain/models/workout";
import type { Sex } from "@/lib/domain/models/athlete";
import { getAllMovements, getMovementOrThrow } from "@/lib/domain/movements";
import { replaceWorkoutMovement } from "@/lib/domain/generator/edit-workout";
import type { ScaledWorkout } from "@/lib/domain/scaling/scaling-tiers";
import { formatInterval, TIER_LABELS } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { SegmentSettings } from "./segment-settings";

const TIERS = Object.values(DifficultyTier);

/** A generated Segment and what the athlete has done to it since. */
export interface GeneratedSegment {
  settings: SegmentSettings;
  base: Workout;
  tiers: ScaledWorkout[] | null;
  tier: DifficultyTier;
  saved: boolean;
  logged: boolean;
}

export function newGeneratedSegment(settings: SegmentSettings, base: Workout): GeneratedSegment {
  return {
    settings,
    base,
    tiers: null,
    tier: DifficultyTier.Rx,
    saved: base.isBenchmark, // benchmarks are already persisted
    logged: false,
  };
}

/** The version on screen: the chosen Scaling Tier, or the workout as generated. */
export function activeWorkout({ base, tiers, tier }: GeneratedSegment): Workout {
  return tiers?.find((scaled) => scaled.tier === tier)?.workout ?? base;
}

/** Why a Strength workout came back shorter than asked for; null when it didn't. */
function shortStrengthNote(actual: number, requested: number): string | null {
  if (actual >= requested) return null;
  return `Only ${actual} of ${requested} movements: nothing else suited to strength work fits your equipment, impediments and opt-outs.`;
}

export function SegmentCard({
  segment,
  onEdit,
  onTierChange,
  onRegenerate,
  onShowTiers,
  pending,
  showSegmentActions,
  actions,
  athleteSex,
  allowedMovementIds,
  cardioMovementIds,
}: {
  segment: GeneratedSegment;
  onEdit: (workout: Workout) => void;
  onTierChange: (tier: DifficultyTier) => void;
  onRegenerate: () => void;
  onShowTiers: () => void;
  pending: boolean;
  /** Phones: a lone workout's actions live in the bottom bar instead. */
  showSegmentActions: boolean;
  actions: React.ReactNode;
  athleteSex: Sex;
  allowedMovementIds: string[];
  cardioMovementIds: string[];
}) {
  const [editing, setEditing] = React.useState(false);
  const allowedMovements = React.useMemo(() => {
    const allowed = new Set(allowedMovementIds);
    return getAllMovements()
      .filter(({ id }) => allowed.has(id))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [allowedMovementIds]);
  const { tiers, tier, settings, base } = segment;
  const active = activeWorkout(segment);
  const isCardio = active.format === WorkoutFormat.Cardio;
  const activeNotes = tiers?.find((t) => t.tier === tier)?.scalingNotes ?? [];
  const shortNote =
    base.format === WorkoutFormat.Strength && !settings.benchmarkId
      ? shortStrengthNote(base.movements.length, settings.movementCount)
      : null;

  function editActive(edited: Workout) {
    const needsNewIdentity = segment.saved || segment.logged || active.isBenchmark;
    onEdit({
      ...edited,
      id: needsNewIdentity ? generatedWorkoutId() : edited.id,
      isBenchmark: false,
    });
  }

  function replaceMovement(index: number, movementId: string) {
    editActive(
      replaceWorkoutMovement(active, index, getMovementOrThrow(movementId), athleteSex),
    );
  }

  function updatePrescription(index: number, patch: Partial<MovementPrescription>) {
    editActive({
      ...active,
      movements: active.movements.map((prescription, movementIndex) =>
        movementIndex === index ? { ...prescription, ...patch } : prescription,
      ),
    });
  }

  const renderEditor = (prescription: MovementPrescription, index: number) => {
    if (isCardio) {
      return (
        <div className="grid items-end gap-2 sm:grid-cols-[minmax(160px,1fr)_110px_130px]">
          <FieldRow label="Movement">
            <CardioMovementSelect
              value={prescription.movementId}
              onChange={(movementId) => replaceMovement(index, movementId)}
              allowedIds={cardioMovementIds}
            />
          </FieldRow>
          <FieldRow label="Minutes">
            <MinutesInput
              value={Math.round((prescription.duration ?? 0) / 60)}
              onChange={(minutes) =>
                updatePrescription(index, { duration: minutes * 60 })
              }
            />
          </FieldRow>
          <FieldRow label="Heart rate zone">
            <ZoneSelect
              value={prescription.heartRateZone}
              onChange={(heartRateZone) =>
                updatePrescription(index, { heartRateZone })
              }
            />
          </FieldRow>
        </div>
      );
    }
    const movement = getMovementOrThrow(prescription.movementId);
    const usedIds = new Set(
      active.movements
        .filter((_, movementIndex) => movementIndex !== index)
        .map(({ movementId }) => movementId),
    );
    return (
      <div className="grid items-end gap-2 sm:grid-cols-[minmax(180px,1fr)_120px_auto]">
        <FieldRow label="Exercise">
          <Select
            aria-label={`Exercise ${index + 1}`}
            value={prescription.movementId}
            onChange={(event) => replaceMovement(index, event.target.value)}
          >
            {!allowedMovementIds.includes(prescription.movementId) ? (
              <option value={prescription.movementId}>{movement.name}</option>
            ) : null}
            {allowedMovements.map((option) => (
              <option
                key={option.id}
                value={option.id}
                disabled={usedIds.has(option.id)}
              >
                {option.name}
              </option>
            ))}
          </Select>
        </FieldRow>
        <QuantityEditor
          prescription={prescription}
          loadType={movement.loadType}
          fillsInterval={fillsWorkInterval(active, prescription)}
          supportsLoad={
            movement.defaultLoadMale !== undefined ||
            movement.defaultLoadFemale !== undefined
          }
          onChange={(patch) => updatePrescription(index, patch)}
        />
      </div>
    );
  };

  return (
    <>
      {shortNote ? (
        <p className="rounded-lg border border-dashed border-warn/35 bg-warn/8 px-3 py-2.5 text-xs text-warn">
          {shortNote}
        </p>
      ) : null}
      <WorkoutCard
        workout={active}
        headerRight={
          <div className="flex shrink-0 gap-1.5">
            {segment.logged ? <Pill tone="ok">Logged</Pill> : null}
            {segment.saved && !active.isBenchmark ? <Pill tone="ok">Saved</Pill> : null}
            {active.isBenchmark ? <Pill tone="rx">Benchmark</Pill> : null}
          </div>
        }
        note={
          tiers ? (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap gap-1">
                {TIERS.map((t) => (
                  <button
                    key={t}
                    onClick={() => onTierChange(t)}
                    disabled={pending}
                    className={cn(
                      "cursor-pointer rounded-full px-3 py-1 text-[12px] transition max-md:py-2 max-md:text-[13px]",
                      tier === t
                        ? "bg-primary font-semibold text-on-primary"
                        : "text-muted-fg hover:bg-muted hover:text-ink"
                    )}
                  >
                    {TIER_LABELS[t]}
                  </button>
                ))}
              </div>
              {changedNotes(activeNotes).length > 0 ? (
                <ul className="rounded-lg border border-warn/30 bg-warn/8 px-3 py-2 text-[12px] text-warn">
                  {changedNotes(activeNotes).map((n) => (
                    <li key={n.originalId}>
                      {n.originalName === n.tieredMovementName
                        ? n.originalName
                        : `${n.originalName} → ${n.tieredMovementName}`}{" "}
                      ({n.changes.filter((c) => c !== "kept").join(", ")})
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null
        }
        renderMovement={editing && !pending ? renderEditor : undefined}
        footer={
          <>
            <Button size="sm" onClick={() => setEditing((value) => !value)} disabled={pending}>
              {editing ? <Check size={14} /> : <Pencil size={14} />}
              {editing ? "Done editing" : isCardio ? "Edit" : "Edit movements"}
            </Button>
            <Button size="sm" onClick={onRegenerate} disabled={pending}>
              <RefreshCw size={14} /> Regenerate
            </Button>
            {isCardio ? null : (
              <Button
                size="sm"
                onClick={onShowTiers}
                disabled={pending || !!tiers}
                className={cn(!showSegmentActions && "max-md:hidden")}
              >
                <Layers size={14} /> Scaled versions
              </Button>
            )}
            {actions}
          </>
        }
      />
    </>
  );
}

function QuantityEditor({
  prescription,
  loadType,
  fillsInterval,
  supportsLoad,
  onChange,
}: {
  prescription: MovementPrescription;
  loadType: LoadType;
  /** Done for the whole work interval, so there is no quantity to set. */
  fillsInterval: boolean;
  supportsLoad: boolean;
  onChange: (patch: Partial<MovementPrescription>) => void;
}) {
  const field = quantityField(loadType);
  const label = quantityLabel(loadType);
  const value = prescription[field] ?? 0;

  return (
    <>
      {fillsInterval ? (
        <FieldRow label="Work">
          <Input
            aria-label="Work"
            className="font-mono"
            value={formatInterval(prescription.duration ?? 0)}
            disabled
          />
        </FieldRow>
      ) : (
        <FieldRow label={label}>
          <Input
            aria-label={label}
            type="number"
            min={0}
            step={1}
            className="font-mono"
            value={value}
            onChange={(event) => onChange({ [field]: Number(event.target.value) })}
          />
        </FieldRow>
      )}
      {supportsLoad || prescription.load !== undefined ? (
        <FieldRow label="Load (lb)" className="sm:w-28">
          <Input
            aria-label="Load (lb)"
            type="number"
            min={0}
            step={1}
            className="font-mono"
            value={prescription.load ?? 0}
            onChange={(event) => onChange({ load: Number(event.target.value) })}
          />
        </FieldRow>
      ) : (
        <span />
      )}
    </>
  );
}

function quantityField(loadType: LoadType): "reps" | "distance" | "duration" | "calories" {
  switch (loadType) {
    case LoadType.Distance:
      return "distance";
    case LoadType.Duration:
      return "duration";
    case LoadType.Calories:
      return "calories";
    default:
      return "reps";
  }
}

function quantityLabel(loadType: LoadType): string {
  switch (loadType) {
    case LoadType.Distance:
      return "Distance (m)";
    case LoadType.Duration:
      return "Duration (sec)";
    case LoadType.Calories:
      return "Calories";
    default:
      return "Reps";
  }
}

/** "kept" alone means nothing changed at this tier — don't warn about it. */
function changedNotes(notes: ScaledWorkout["scalingNotes"]) {
  return notes.filter((n) => n.changes.some((c) => c !== "kept"));
}

function generatedWorkoutId(): string {
  return `wod_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}
