"use client";

import * as React from "react";
import { Card, PageHeader } from "@/components/ui/card";
import { Segmented } from "@/components/ui/field";
import { LogPastWorkoutButton } from "@/components/log-past-workout";
import { ResultsTable } from "@/components/results-table";
import { resultVolume } from "@/lib/domain/tracking/movement-results";
import { WorkoutFormat } from "@/lib/domain/models/workout";
import type { Workout } from "@/lib/domain/models/workout";
import type { PersonalRecord, WorkoutResult } from "@/lib/domain/models/workout-result";
import { formatLabel, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

type Period = "30" | "90" | "all";
type Kind = "all" | "rx" | "scaled" | "pr";

const PERIODS: { value: Period; label: string }[] = [
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "all", label: "All" },
];

const KINDS: { value: Kind; label: string }[] = [
  { value: "all", label: "All" },
  { value: "rx", label: "Rx" },
  { value: "scaled", label: "Scaled" },
  { value: "pr", label: "PRs" },
];

const FILTER_SELECT =
  "h-9 cursor-pointer rounded-full border border-border bg-app px-3.5 text-[13px] text-muted-fg outline-none focus:ring-2 focus:ring-primary/25 max-md:h-11 max-md:min-w-0 max-md:px-3 max-md:text-base";

export function HistoryClient({
  results,
  workouts,
  prs,
}: {
  results: WorkoutResult[];
  workouts: Record<string, Workout>;
  prs: PersonalRecord[];
}) {
  // Frozen once per mount so filtering stays pure across re-renders.
  const [now] = React.useState(() => Date.now());
  const [period, setPeriod] = React.useState<Period>("90");
  const [kind, setKind] = React.useState<Kind>("all");
  const [format, setFormat] = React.useState<string>("all");

  const workoutMap = React.useMemo(() => new Map(Object.entries(workouts)), [workouts]);
  const prResultIds = React.useMemo(
    () => new Set(prs.map((p) => p.workoutResultId).filter(Boolean)),
    [prs]
  );

  const filtered = React.useMemo(() => {
    const cutoff =
      period === "all" ? 0 : now - Number(period) * 86_400_000;
    return results.filter((r) => {
      if (new Date(r.performedAt).getTime() < cutoff) return false;
      if (kind === "rx" && !r.rx) return false;
      if (kind === "scaled" && r.rx) return false;
      if (kind === "pr" && !prResultIds.has(r.id)) return false;
      if (format !== "all" && workoutMap.get(r.workoutId)?.format !== format) return false;
      return true;
    });
  }, [results, now, period, kind, format, prResultIds, workoutMap]);

  const volume = filtered.reduce(
    (sum, r) =>
      sum + resultVolume(r),
    0
  );

  return (
    <>
      <PageHeader
        title="History"
        subtitle={
          <>
            {filtered.length} result{filtered.length === 1 ? "" : "s"} ·{" "}
            <span className="font-mono">{formatNumber(volume)} lb</span> moved
          </>
        }
        action={<LogPastWorkoutButton />}
      />

      <div className="mb-3.5 flex flex-wrap items-center gap-2 max-md:grid max-md:grid-cols-[auto_auto_1fr]">
        <select
          aria-label="Period"
          value={period}
          onChange={(e) => setPeriod(e.target.value as Period)}
          className={cn(FILTER_SELECT, "md:hidden")}
        >
          {PERIODS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.value === "all" ? "All time" : p.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Results"
          value={kind}
          onChange={(e) => setKind(e.target.value as Kind)}
          className={cn(FILTER_SELECT, "md:hidden")}
        >
          {KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.value === "all" ? "Results" : k.label}
            </option>
          ))}
        </select>
        <Segmented
          value={period}
          onChange={setPeriod}
          options={PERIODS}
          className="max-md:hidden"
        />
        <Segmented
          value={kind}
          onChange={setKind}
          options={KINDS}
          className="max-md:hidden"
        />
        <select
          aria-label="Format"
          value={format}
          onChange={(e) => setFormat(e.target.value)}
          className={FILTER_SELECT}
        >
          <option value="all">Any format</option>
          {Object.values(WorkoutFormat).map((f) => (
            <option key={f} value={f}>
              {formatLabel(f)}
            </option>
          ))}
        </select>
      </div>

      <Card className="overflow-hidden">
        <ResultsTable
          results={filtered}
          workouts={workoutMap}
          prs={prs}
          emptyHint="Nothing matches these filters."
        />
      </Card>
    </>
  );
}
