"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarPlus, Ellipsis, Layers, Plus, Save, Trash2, Zap } from "lucide-react";
import { Card, PageHeader } from "@/components/ui/card";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { SessionView } from "@/components/session-view";
import { LogResultPane } from "@/components/log-result-pane";
import {
  buildSessionAction,
  generateSegmentsAction,
  saveSessionAction,
  saveWorkoutAction,
  scaleWorkoutAction,
} from "@/lib/actions/training";
import { isSustainedCardio } from "@/lib/domain/intervals";
import { cardioMinutes } from "@/lib/domain/cardio/cardio";
import { DifficultyTier } from "@/lib/domain/models/movement";
import { MAX_SEGMENTS, WorkoutFormat } from "@/lib/domain/models/workout";
import type { SegmentPlan } from "@/lib/domain/generator/workout-generator";
import type { TrainingSession, Workout } from "@/lib/domain/models/workout";
import type { Sex } from "@/lib/domain/models/athlete";
import { formatInterval, formatLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  firstSegment,
  nextSegment,
  segmentPlan,
  SegmentSettingsFields,
  type SegmentSettings,
} from "./segment-settings";
import {
  activeWorkout,
  newGeneratedSegment,
  SegmentCard,
  type GeneratedSegment,
} from "./segment-card";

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
  const [settings, setSettings] = React.useState<SegmentSettings[]>(() => [firstSegment()]);
  const [expandedKey, setExpandedKey] = React.useState<string | null>(null);
  const [segments, setSegments] = React.useState<GeneratedSegment[]>([]);
  const [sessionGroupId, setSessionGroupId] = React.useState("");
  const [session, setSession] = React.useState<TrainingSession | null>(null);
  const [logging, setLogging] = React.useState<number[] | null>(null);
  const [pending, setPending] = React.useState(false);
  // Phones only: once there's a workout, the settings fold away behind it.
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [moreOpen, setMoreOpen] = React.useState(false);
  const closeMore = React.useCallback(() => setMoreOpen(false), []);
  const topRef = React.useRef<HTMLDivElement>(null);

  const canDoCardio = allowedMovementIds.some(isSustainedCardio);
  const hasWorkout = segments.length > 0;
  const isMulti = segments.length > 1;
  const unlogged = segments.flatMap(({ logged }, index) => (logged ? [] : [index]));
  const hasNewSettings =
    hasWorkout && settings.some(({ key }) => !segments.some((s) => s.settings.key === key));
  const lone = segments.length === 1 ? segments[0] : null;
  const loneIsCardio = lone?.base.format === WorkoutFormat.Cardio;

  function updateSegment(index: number, patch: Partial<GeneratedSegment>) {
    setSegments((prev) =>
      prev.map((segment, i) => (i === index ? { ...segment, ...patch } : segment)),
    );
  }

  function addSegment() {
    const added = nextSegment(settings[settings.length - 1]);
    setSettings([...settings, added]);
    setExpandedKey(added.key);
  }

  function removeSegment(key: string) {
    setSettings(settings.filter((s) => s.key !== key));
    setSegments(segments.filter((segment) => segment.settings.key !== key));
    setSession(null);
  }

  /** Generate every Segment, or only those `keep` doesn't hold on to. */
  async function generate(keep: GeneratedSegment[] = []) {
    // Swapping out a lone workout that hasn't been logged carries on the same session.
    const isNewSession = keep.length === 0 && !(lone && !lone.logged);
    setPending(true);
    try {
      const kept = settings.map(({ key }) => keep.find((s) => s.settings.key === key));
      const plans = settings.map((setting, index) => {
        const current = kept[index];
        return current ? { workout: activeWorkout(current) } : segmentPlan(setting, benchmarks);
      });
      const workouts = await generateSegmentsAction(plans.map(stripPlan));
      setSegments(
        plans.map(
          (plan, index) =>
            kept[index] ??
            newGeneratedSegment(
              settings[index],
              "workout" in plan ? plan.workout : workouts[index],
            ),
        ),
      );
      setSession(null);
      if (isNewSession) setSessionGroupId(crypto.randomUUID());
      if (keep.length === 0) {
        setSettingsOpen(false);
        if (window.matchMedia("(width < 48rem)").matches) {
          topRef.current?.closest("main")?.scrollTo({ top: 0 });
        }
      }
    } catch {
      toast.error("Could not generate a workout with those constraints");
    } finally {
      setPending(false);
    }
  }

  async function showTiers(index: number) {
    setPending(true);
    try {
      updateSegment(index, { tiers: await scaleWorkoutAction(stripped(segments[index].base)) });
      toast.success("Scaled to all five tiers");
    } catch {
      toast.error("Could not build the scaled versions");
    } finally {
      setPending(false);
    }
  }

  async function buildFullSession() {
    setPending(true);
    try {
      const result = await buildSessionAction(
        segments.map((segment) => stripped(activeWorkout(segment))),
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
        for (const segment of segments) await saveWorkoutAction(stripped(activeWorkout(segment)));
        toast.success(isMulti ? "Workouts saved" : "Workout saved");
      }
      setSegments((prev) => prev.map((segment) => ({ ...segment, saved: true })));
      router.refresh();
    } catch {
      toast.error("Could not save");
    } finally {
      setPending(false);
    }
  }

  const sessionActions = (
    <>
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
        onClick={() => setLogging(unlogged)}
        disabled={pending || unlogged.length === 0}
        className="ml-auto max-md:hidden"
      >
        {isMulti ? "Log session" : "Log result"}
      </Button>
    </>
  );

  return (
    <>
      <PageHeader
        title="Generate"
        subtitle={
          <span className={cn(hasWorkout && "max-md:hidden")}>
            Constraint-aware programming — equipment and impediments are applied before a single
            movement is picked.
          </span>
        }
      />

      <div
        ref={topRef}
        className={cn(
          "grid grid-cols-1 gap-3.5 xl:grid-cols-[380px_1fr] xl:items-start",
          hasWorkout && "max-md:pb-16"
        )}
      >
        {hasWorkout ? (
          <Card className="flex items-center gap-3 py-2.5 pr-2 pl-5 md:hidden">
            <div className="min-w-0 flex-1">
              <b className="block truncate text-[15px]">
                {lone
                  ? workoutSummary(lone.base)
                  : segments.map(({ base }) => workoutLabel(base)).join(" + ")}
              </b>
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

        <Card
          className={cn("flex flex-col gap-4 p-5", hasWorkout && !settingsOpen && "max-md:hidden")}
        >
          {settings.map((setting, index) => {
            const fields = (
              <SegmentSettingsFields
                settings={setting}
                onChange={(next) =>
                  setSettings((prev) => prev.map((s) => (s.key === next.key ? next : s)))
                }
                benchmarks={benchmarks}
                cardioMovementIds={cardioMovementIds}
                canDoCardio={canDoCardio}
              />
            );
            if (settings.length === 1) {
              return <React.Fragment key={setting.key}>{fields}</React.Fragment>;
            }
            const expanded = setting.key === expandedKey;
            return (
              <section
                key={setting.key}
                aria-label={`Segment ${index + 1}`}
                className="flex flex-col gap-4 rounded-xl border border-border p-3.5"
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => setExpandedKey(expanded ? null : setting.key)}
                    className="min-w-0 flex-1 cursor-pointer truncate text-left text-sm font-semibold"
                  >
                    <span className="mr-2 font-mono text-subtle">{index + 1}</span>
                    {benchmarks.find(({ id }) => id === setting.benchmarkId)?.name ??
                      formatLabel(setting.format)}
                  </button>
                  <Button
                    size="sm"
                    variant="quiet"
                    aria-label={`Remove segment ${index + 1}`}
                    onClick={() => removeSegment(setting.key)}
                    disabled={pending}
                  >
                    <Trash2 size={14} />
                  </Button>
                </div>
                {expanded ? fields : null}
              </section>
            );
          })}

          {settings.length < MAX_SEGMENTS ? (
            <Button onClick={addSegment} disabled={pending} className="w-full">
              <Plus size={15} /> Add segment
            </Button>
          ) : null}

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

          {hasNewSettings ? (
            <Button
              variant="primary"
              onClick={() => generate(segments)}
              disabled={pending}
              className="w-full"
            >
              <Zap size={15} strokeWidth={2.4} />
              {pending ? "Working…" : "Generate new segments"}
            </Button>
          ) : null}
          <Button
            variant={hasNewSettings ? undefined : "primary"}
            onClick={() => generate()}
            disabled={pending}
            className="w-full"
          >
            {hasNewSettings ? null : <Zap size={15} strokeWidth={2.4} />}
            {pending && !hasNewSettings
              ? "Working…"
              : hasNewSettings
                ? "Regenerate everything"
                : hasWorkout
                  ? "Generate again"
                  : "Generate workout"}
          </Button>
          <p className="text-center text-[11px] text-subtle">
            Sessions run {defaultDuration} min by default — build one from any workout.
          </p>
        </Card>

        <div className="flex flex-col gap-3.5">
          {!hasWorkout ? (
            <Card className="flex flex-col items-center gap-2 px-6 py-20 text-center">
              <p className="text-sm font-medium text-muted-fg">Nothing generated yet</p>
              <p className="max-w-sm text-xs text-subtle">
                Pick a format and hit generate. Every movement is filtered against your
                equipment and active impediments first.
              </p>
            </Card>
          ) : (
            <>
              {segments.map((segment, index) => (
                <SegmentCard
                  key={segment.settings.key}
                  segment={segment}
                  onEdit={(base) => {
                    updateSegment(index, {
                      base,
                      tiers: null,
                      tier: DifficultyTier.Rx,
                      saved: false,
                      logged: false,
                    });
                    setSession(null);
                  }}
                  onTierChange={(tier) => {
                    updateSegment(index, { tier });
                    setSession(null);
                  }}
                  onRegenerate={() => generate(segments.filter((_, i) => i !== index))}
                  onShowTiers={() => showTiers(index)}
                  pending={pending}
                  showSegmentActions={isMulti}
                  actions={
                    isMulti ? (
                      <Button
                        size="sm"
                        onClick={() => setLogging([index])}
                        disabled={pending || segment.logged}
                        className="ml-auto"
                      >
                        {segment.logged ? "Logged" : "Log"}
                      </Button>
                    ) : (
                      sessionActions
                    )
                  }
                  athleteSex={athleteSex}
                  allowedMovementIds={allowedMovementIds}
                  cardioMovementIds={cardioMovementIds}
                />
              ))}

              {isMulti ? (
                <Card className="flex flex-wrap items-center gap-2 p-3.5 max-md:hidden">
                  {sessionActions}
                </Card>
              ) : null}

              {session ? <SessionView session={session} /> : null}
            </>
          )}
        </div>
      </div>

      {hasWorkout ? (
        <>
          {/* Sits directly on top of the shell's 60px tab bar and its 1px border. */}
          <div className="fixed inset-x-0 bottom-[calc(61px+env(safe-area-inset-bottom))] z-30 flex gap-2 border-t border-border bg-card px-5 py-2.5 md:hidden">
            <Button aria-label="More actions" onClick={() => setMoreOpen(true)} className="w-11 px-0">
              <Ellipsis size={18} />
            </Button>
            <Button
              variant="primary"
              onClick={() => setLogging(unlogged)}
              disabled={pending || unlogged.length === 0}
              className="flex-1"
            >
              {isMulti ? "Log session" : "Log result"}
            </Button>
          </div>
          <BottomSheet open={moreOpen} onClose={closeMore} label="More actions">
            {lone && !loneIsCardio ? (
              <SheetAction onClick={() => showTiers(0)} disabled={pending || !!lone.tiers}>
                <Layers size={18} /> Scaled versions
              </SheetAction>
            ) : null}
            <SheetAction onClick={buildFullSession} disabled={pending || !!session}>
              <CalendarPlus size={18} /> Build full session
            </SheetAction>
            <SheetAction onClick={save} disabled={pending}>
              <Save size={18} /> Save
            </SheetAction>
          </BottomSheet>
          <LogResultPane
            selection={logging}
            onClose={() => setLogging(null)}
            segments={segments.map((segment) => ({
              id: segment.settings.key,
              workout: activeWorkout(segment),
              // A scaled benchmark is an attempt at that benchmark, not a workout of its own.
              resultWorkoutId: segment.base.isBenchmark ? segment.base.id : undefined,
              persistWorkout: !segment.base.isBenchmark,
              scalingTier: segment.tiers ? segment.tier : undefined,
              logged: segment.logged,
            }))}
            onLogged={(index) => updateSegment(index, { logged: true })}
            sessionGroupId={sessionGroupId}
          />
        </>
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

function workoutLabel(workout: Workout): string {
  return workout.isBenchmark ? workout.name : formatLabel(workout.format);
}

function workoutSummary(workout: Workout): string {
  const minutes = workout.timeCap ?? workout.emomMinutes ?? cardioMinutes(workout);
  return [
    workoutLabel(workout),
    minutes ? `${minutes} min` : null,
    workout.format === WorkoutFormat.Interval && workout.workInterval
      ? `${workout.rounds} × ${formatInterval(workout.workInterval)}`
      : null,
    `${workout.movements.length} movement${workout.movements.length === 1 ? "" : "s"}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

function stripPlan(plan: SegmentPlan): SegmentPlan {
  return "workout" in plan ? { workout: stripped(plan.workout) } : plan;
}

function stripped(workout: Workout): Workout {
  return {
    ...workout,
    movements: workout.movements.map(({ movement: _movement, ...rest }) => rest),
  };
}
