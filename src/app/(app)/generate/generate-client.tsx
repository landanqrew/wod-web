"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarPlus, Check, Dices, Ellipsis, Layers, Pencil, RefreshCw, Save, Zap } from "lucide-react";
import { Card, PageHeader } from "@/components/ui/card";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { ChipToggle, FieldRow, Input, Label, Select, Toggle } from "@/components/ui/field";
import {
  CardioMovementSelect,
  CardioSettingsFields,
  MinutesInput,
  ZoneSelect,
  type CardioSettings,
} from "@/components/cardio-fields";
import { Pill } from "@/components/ui/pill";
import { WorkoutCard } from "@/components/workout-card";
import { IntervalPresetPicker } from "@/components/interval-preset-picker";
import { SessionView } from "@/components/session-view";
import { LogResultPane } from "@/components/log-result-pane";
import {
  buildSessionAction,
  generateWorkoutAction,
  saveSessionAction,
  saveWorkoutAction,
  scaleWorkoutAction,
} from "@/lib/actions/training";
import {
  DEFAULT_INTERVAL,
  fillsWorkInterval,
  intervalDefaults,
  isSustainedCardio,
  type IntervalPreset,
  type IntervalTiming,
} from "@/lib/domain/intervals";
import { WorkoutFormat } from "@/lib/domain/models/workout";
import type { TrainingSession, Workout } from "@/lib/domain/models/workout";
import {
  cardioMinutes,
  DEFAULT_CARDIO_MINUTES,
  DEFAULT_FINISHER_MINUTES,
} from "@/lib/domain/cardio/cardio";
import { DifficultyTier } from "@/lib/domain/models/movement";
import { LoadType } from "@/lib/domain/models/movement";
import type { MovementPrescription } from "@/lib/domain/models/workout";
import { Sex } from "@/lib/domain/models/athlete";
import { getAllMovements, getMovementOrThrow } from "@/lib/domain/movements";
import { replaceWorkoutMovement } from "@/lib/domain/generator/edit-workout";
import type { ScaledWorkout } from "@/lib/domain/scaling/scaling-tiers";
import { formatInterval, formatLabel, TIER_LABELS } from "@/lib/format";
import { cn } from "@/lib/utils";

const FORMATS = Object.values(WorkoutFormat);
// "Surprise me" means a WOD; cardio is something you choose.
const SURPRISE_FORMATS = FORMATS.filter((format) => format !== WorkoutFormat.Cardio);
const TIERS = Object.values(DifficultyTier);
const INTERVAL_FIELDS = [
  { field: "rounds", label: "Rounds", min: 1, max: 50 },
  { field: "workInterval", label: "Work (sec)", min: 1, max: 3600 },
  { field: "restInterval", label: "Rest (sec)", min: 0, max: 3600 },
] as const;

/** Why a Strength workout came back shorter than asked for; null when it didn't. */
function shortStrengthNote(actual: number, requested: number): string | null {
  if (actual >= requested) return null;
  return `Only ${actual} of ${requested} movements: nothing else suited to strength work fits your equipment, impediments and opt-outs.`;
}

export function GenerateClient({
  benchmarks,
  constraintNote,
  defaultDuration,
  athleteSex,
  allowedMovementIds,
  cardioMovementIds,
  optedOutCount,
}: {
  benchmarks: Workout[];
  constraintNote: string | null;
  defaultDuration: number;
  athleteSex: Sex;
  allowedMovementIds: string[];
  cardioMovementIds: string[];
  optedOutCount: number;
}) {
  const router = useRouter();
  const [format, setFormat] = React.useState<WorkoutFormat>(WorkoutFormat.AMRAP);
  const [movementCount, setMovementCount] = React.useState(3);
  const [timeCap, setTimeCap] = React.useState(12);
  const [rounds, setRounds] = React.useState(5);
  const [cardio, setCardio] = React.useState<CardioSettings>({
    movementId: "",
    minutes: DEFAULT_CARDIO_MINUTES,
    zone: 2,
  });
  const [wantsFinisher, setWantsFinisher] = React.useState(false);
  const [finisherSettings, setFinisherSettings] = React.useState<CardioSettings>({
    movementId: "",
    minutes: DEFAULT_FINISHER_MINUTES,
    zone: 2,
  });
  const [preset, setPreset] = React.useState<IntervalPreset | undefined>();
  const [interval, setIntervalTiming] = React.useState<IntervalTiming>(DEFAULT_INTERVAL);
  const [benchmarkId, setBenchmarkId] = React.useState("");
  const [pending, setPending] = React.useState(false);

  const [base, setBase] = React.useState<Workout | null>(null);
  const [finisher, setFinisher] = React.useState<Workout | null>(null);
  const [tiers, setTiers] = React.useState<ScaledWorkout[] | null>(null);
  const [tier, setTier] = React.useState<DifficultyTier>(DifficultyTier.Rx);
  const [session, setSession] = React.useState<TrainingSession | null>(null);
  const [logging, setLogging] = React.useState(false);
  const [loggingFinisher, setLoggingFinisher] = React.useState(false);
  const [shortNote, setShortNote] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  // Phones only: once there's a workout, the settings fold away behind it.
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [moreOpen, setMoreOpen] = React.useState(false);
  const closeMore = React.useCallback(() => setMoreOpen(false), []);
  const topRef = React.useRef<HTMLDivElement>(null);
  const allowedMovements = React.useMemo(() => {
    const allowed = new Set(allowedMovementIds);
    return getAllMovements()
      .filter(({ id }) => allowed.has(id))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [allowedMovementIds]);

  const canDoCardio = allowedMovementIds.some(isSustainedCardio);
  const isInterval = !benchmarkId && format === WorkoutFormat.Interval;

  function chooseFormat(next: WorkoutFormat) {
    setBenchmarkId("");
    if (next === format) return;
    setFormat(next);
    choosePreset(undefined);
  }

  function choosePreset(next: IntervalPreset | undefined) {
    if (next === preset) return;
    setPreset(next);
    setIntervalTiming(intervalDefaults(next));
  }

  const active =
    tiers?.find((t) => t.tier === tier)?.workout ??
    (tier === DifficultyTier.Rx ? base : null) ??
    base;
  const isCardio = active?.format === WorkoutFormat.Cardio;
  const activeNotes = tiers?.find((t) => t.tier === tier)?.scalingNotes ?? [];

  function reset(workout: Workout, nextFinisher: Workout | null = null) {
    setBase(workout);
    setFinisher(nextFinisher);
    setShortNote(null);
    setTiers(null);
    setTier(DifficultyTier.Rx);
    setSession(null);
    setSaved(false);
    setEditing(false);
    setSettingsOpen(false);
    if (window.matchMedia("(width < 48rem)").matches) {
      topRef.current?.closest("main")?.scrollTo({ top: 0 });
    }
  }

  function editActive(update: (workout: Workout) => Workout) {
    if (!active) return;
    const edited = update(active);
    const needsNewIdentity = saved || active.isBenchmark;
    setBase({
      ...edited,
      id: needsNewIdentity ? generatedWorkoutId() : edited.id,
      isBenchmark: false,
    });
    setTiers(null);
    setTier(DifficultyTier.Rx);
    setSession(null);
    setSaved(false);
  }

  function replaceMovement(index: number, movementId: string) {
    editActive((workout) =>
      replaceWorkoutMovement(
        workout,
        index,
        getMovementOrThrow(movementId),
        athleteSex,
      ),
    );
  }

  function updatePrescription(index: number, patch: Partial<MovementPrescription>) {
    editActive((workout) => ({
      ...workout,
      movements: workout.movements.map((prescription, movementIndex) =>
        movementIndex === index ? { ...prescription, ...patch } : prescription,
      ),
    }));
  }

  async function generate() {
    setPending(true);
    try {
      if (benchmarkId) {
        const benchmark = benchmarks.find((b) => b.id === benchmarkId);
        if (benchmark) {
          reset(benchmark);
          setSaved(true); // benchmarks are already persisted
          return;
        }
      }
      if (format === WorkoutFormat.Cardio) {
        reset(await generateWorkoutAction(cardioOptions(cardio)));
        return;
      }
      const withFinisher = format === WorkoutFormat.Strength && wantsFinisher;
      const nextFinisher = withFinisher
        ? await generateWorkoutAction(cardioOptions(finisherSettings))
        : null;
      const workout = await generateWorkoutAction({
        format,
        movementCount,
        timeCap: needsTimeCap(format) ? timeCap : undefined,
        rounds: needsRounds(format) ? rounds : undefined,
        emomMinutes: format === WorkoutFormat.EMOM ? timeCap : undefined,
        ...(format === WorkoutFormat.Interval ? { ...interval, intervalPreset: preset } : {}),
      });
      reset(workout, nextFinisher);
      if (format === WorkoutFormat.Strength) {
        setShortNote(shortStrengthNote(workout.movements.length, movementCount));
      }
    } catch {
      toast.error("Could not generate a workout with those constraints");
    } finally {
      setPending(false);
    }
  }

  async function showTiers() {
    if (!base) return;
    setPending(true);
    try {
      setTiers(await scaleWorkoutAction(stripped(base)));
      toast.success("Scaled to all five tiers");
    } catch {
      toast.error("Could not build the scaled versions");
    } finally {
      setPending(false);
    }
  }

  async function buildFullSession() {
    if (!active) return;
    setPending(true);
    try {
      const result = await buildSessionAction(
        stripped(active),
        finisher ? stripped(finisher) : undefined,
      );
      setSession(result.session);
      toast.success("Full session added below the workout");
    } catch {
      toast.error("Could not build the session");
    } finally {
      setPending(false);
    }
  }

  async function save() {
    if (!active) return;
    setPending(true);
    try {
      if (session) {
        await saveSessionAction({
          date: new Date().toISOString().slice(0, 10),
          blocks: session.blocks.map((b) => ({
            ...b,
            workout: b.workout ? stripped(b.workout) : undefined,
          })),
          totalDurationMinutes: session.totalDurationMinutes,
        });
        toast.success("Session saved");
      } else {
        await saveWorkoutAction(stripped(active));
        if (finisher) await saveWorkoutAction(stripped(finisher));
        toast.success("Workout saved");
      }
      setSaved(true);
      router.refresh();
    } catch {
      toast.error("Could not save");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Generate"
        subtitle={
          <span className={cn(base && "max-md:hidden")}>
            Constraint-aware programming — equipment and impediments are applied before a single
            movement is picked.
          </span>
        }
      />

      <div
        ref={topRef}
        className={cn(
          "grid grid-cols-1 gap-3.5 xl:grid-cols-[380px_1fr] xl:items-start",
          active && "max-md:pb-16"
        )}
      >
        {base ? (
          <Card className="flex items-center gap-3 py-2.5 pr-2 pl-5 md:hidden">
            <div className="min-w-0 flex-1">
              <b className="block truncate text-[15px]">{settingsSummary(base)}</b>
              {constraintNote ? (
                <p className="mt-0.5 text-xs text-warn">{constraintNote}</p>
              ) : null}
            </div>
            <Button
              size="sm"
              variant="quiet"
              aria-expanded={settingsOpen}
              onClick={() => setSettingsOpen((open) => !open)}
            >
              {settingsOpen ? "Close" : "Change"}
            </Button>
          </Card>
        ) : null}

        <Card className={cn("flex flex-col gap-4 p-5", base && !settingsOpen && "max-md:hidden")}>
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
                        setIntervalTiming((prev) => ({ ...prev, [field]: Number(e.target.value) }))
                      }
                    />
                  </FieldRow>
                ))}
              </div>
            </>
          ) : null}

          {format === WorkoutFormat.Cardio && !benchmarkId ? (
            <CardioSettingsFields
              settings={cardio}
              onChange={setCardio}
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
                  value={preset ? 1 : movementCount}
                  onChange={(e) => setMovementCount(Number(e.target.value))}
                  disabled={!!benchmarkId || !!preset}
                />
              </FieldRow>
              <FieldRow label={format === WorkoutFormat.EMOM ? "Minutes" : "Time cap"}>
                <Input
                  type="number"
                  min={1}
                  max={90}
                  className="font-mono"
                  value={timeCap}
                  onChange={(e) => setTimeCap(Number(e.target.value))}
                  disabled={!!benchmarkId || (!needsTimeCap(format) && format !== WorkoutFormat.EMOM)}
                />
              </FieldRow>
            </div>
          )}

          {format === WorkoutFormat.Strength && !benchmarkId ? (
            <div className="flex flex-col gap-3 rounded-xl border border-border p-3.5">
              <Toggle
                checked={wantsFinisher}
                onChange={setWantsFinisher}
                label="Add a cardio finisher"
              />
              {wantsFinisher ? (
                <CardioSettingsFields
                  settings={finisherSettings}
                  onChange={setFinisherSettings}
                  allowedIds={cardioMovementIds}
                />
              ) : null}
            </div>
          ) : null}

          {needsRounds(format) ? (
            <FieldRow label="Rounds">
              <Input
                type="number"
                min={1}
                max={50}
                className="font-mono"
                value={rounds}
                onChange={(e) => setRounds(Number(e.target.value))}
                disabled={!!benchmarkId}
              />
            </FieldRow>
          ) : null}

          <FieldRow label="Or pick a benchmark" hint="Overrides the settings above">
            <Select value={benchmarkId} onChange={(e) => setBenchmarkId(e.target.value)}>
              <option value="">—</option>
              {benchmarks.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </FieldRow>

          {constraintNote ? (
            <p className="rounded-lg border border-dashed border-warn/35 bg-warn/8 px-3 py-2.5 text-xs text-warn">
              {constraintNote}. Movements that mainly work those areas are left out automatically.
            </p>
          ) : null}

          {optedOutCount > 0 ? (
            <p className="text-xs text-muted-fg">
              {optedOutCount === 1
                ? "1 movement you opted out of is left out."
                : `${optedOutCount} movements you opted out of are left out.`}{" "}
              <Link href="/movements" className="text-ink underline underline-offset-2">
                Manage movements
              </Link>
            </p>
          ) : null}

          <Button variant="primary" onClick={generate} disabled={pending} className="w-full">
            <Zap size={15} strokeWidth={2.4} />
            {pending ? "Working…" : base ? "Generate again" : "Generate workout"}
          </Button>
          <p className="text-center text-[11px] text-subtle">
            Sessions run {defaultDuration} min by default — build one from any workout.
          </p>
        </Card>

        <div className="flex flex-col gap-3.5">
          {!active ? (
            <Card className="flex flex-col items-center gap-2 px-6 py-20 text-center">
              <p className="text-sm font-medium text-muted-fg">Nothing generated yet</p>
              <p className="max-w-sm text-xs text-subtle">
                Pick a format and hit generate. Every movement is filtered against your
                equipment and active impediments first.
              </p>
            </Card>
          ) : (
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
                    {saved ? <Pill tone="ok">Saved</Pill> : null}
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
                            onClick={() => setTier(t)}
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
                renderMovement={
                  editing
                    ? (prescription, index) => {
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
                      }
                    : undefined
                }
                footer={
                  <>
                    <Button size="sm" onClick={() => setEditing((value) => !value)}>
                      {editing ? <Check size={14} /> : <Pencil size={14} />}
                      {editing ? "Done editing" : isCardio ? "Edit" : "Edit movements"}
                    </Button>
                    <Button size="sm" onClick={generate} disabled={pending}>
                      <RefreshCw size={14} /> Regenerate
                    </Button>
                    {isCardio ? null : (
                      <Button
                        size="sm"
                        onClick={showTiers}
                        disabled={pending || !!tiers}
                        className="max-md:hidden"
                      >
                        <Layers size={14} /> Scaled versions
                      </Button>
                    )}
                    <Button
                      size="sm"
                      onClick={buildFullSession}
                      disabled={pending || !!session}
                      className="max-md:hidden"
                    >
                      Build full session
                    </Button>
                    <Button size="sm" onClick={save} disabled={pending} className="max-md:hidden">
                      <Save size={14} /> Save
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => setLogging(true)}
                      className="ml-auto max-md:hidden"
                    >
                      Log result
                    </Button>
                  </>
                }
              />

              {finisher ? (
                <WorkoutCard
                  workout={finisher}
                  headerRight={<Pill tone="neutral">Finisher</Pill>}
                  footer={
                    <Button size="sm" onClick={() => setLoggingFinisher(true)} className="ml-auto">
                      Log finisher
                    </Button>
                  }
                />
              ) : null}

              {session ? <SessionView session={session} /> : null}
            </>
          )}
        </div>
      </div>

      {active ? (
        <>
          {/* Sits directly on top of the shell's 60px tab bar and its 1px border. */}
          <div className="fixed inset-x-0 bottom-[calc(61px+env(safe-area-inset-bottom))] z-30 flex gap-2 border-t border-border bg-card px-5 py-2.5 md:hidden">
            <Button aria-label="More actions" onClick={() => setMoreOpen(true)} className="w-11 px-0">
              <Ellipsis size={18} />
            </Button>
            <Button variant="primary" onClick={() => setLogging(true)} className="flex-1">
              Log result
            </Button>
          </div>
          <BottomSheet open={moreOpen} onClose={closeMore} label="More actions">
            {isCardio ? null : (
              <SheetAction onClick={showTiers} disabled={pending || !!tiers}>
                <Layers size={18} /> Scaled versions
              </SheetAction>
            )}
            <SheetAction onClick={buildFullSession} disabled={pending || !!session}>
              <CalendarPlus size={18} /> Build full session
            </SheetAction>
            <SheetAction onClick={save} disabled={pending}>
              <Save size={18} /> Save
            </SheetAction>
          </BottomSheet>
        </>
      ) : null}

      {active ? (
        <LogResultPane
          open={logging}
          onClose={() => setLogging(false)}
          workout={active}
          persistWorkout={!saved}
          scalingTier={tiers ? tier : undefined}
        />
      ) : null}
      {finisher ? (
        <LogResultPane
          open={loggingFinisher}
          onClose={() => setLoggingFinisher(false)}
          workout={finisher}
          persistWorkout
        />
      ) : null}
    </>
  );
}

function SheetAction(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-3 text-[15px] disabled:opacity-50"
      {...props}
    />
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

function cardioOptions({ movementId, minutes, zone }: CardioSettings) {
  return {
    format: WorkoutFormat.Cardio,
    cardioMovementId: movementId || undefined,
    cardioMinutes: minutes,
    heartRateZone: zone,
  };
}

function settingsSummary(workout: Workout): string {
  const minutes = workout.timeCap ?? workout.emomMinutes ?? cardioMinutes(workout);
  return [
    workout.isBenchmark ? workout.name : formatLabel(workout.format),
    minutes ? `${minutes} min` : null,
    workout.format === WorkoutFormat.Interval && workout.workInterval
      ? `${workout.rounds} × ${formatInterval(workout.workInterval)}`
      : null,
    `${workout.movements.length} movement${workout.movements.length === 1 ? "" : "s"}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

function generatedWorkoutId(): string {
  return `wod_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/** "kept" alone means nothing changed at this tier — don't warn about it. */
function changedNotes(notes: ScaledWorkout["scalingNotes"]) {
  return notes.filter((n) => n.changes.some((c) => c !== "kept"));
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

function stripped(workout: Workout): Workout {
  return {
    ...workout,
    movements: workout.movements.map(({ movement: _movement, ...rest }) => rest),
  };
}
