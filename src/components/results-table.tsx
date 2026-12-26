import Link from "next/link";
import { Pill } from "@/components/ui/pill";
import { EmptyState } from "@/components/ui/card";
import { EM_DASH, formatLabel, formatScore, formatShortDate } from "@/lib/format";
import { ScoreType, type Workout } from "@/lib/domain/models/workout";
import type { PersonalRecord, WorkoutResult } from "@/lib/domain/models/workout-result";

export function ResultsTable({
  results,
  workouts,
  prs,
  emptyHint,
}: {
  results: WorkoutResult[];
  workouts: Map<string, Workout>;
  prs: PersonalRecord[];
  emptyHint?: string;
}) {
  const prResultIds = new Set(prs.map((p) => p.workoutResultId).filter(Boolean));

  if (results.length === 0) {
    return (
      <EmptyState
        title="No results logged yet"
        hint={emptyHint ?? "Generate a workout, then log what you actually did."}
      />
    );
  }

  return (
    <>
      <ul className="divide-y divide-border md:hidden">
        {results.map((result) => {
          const workout = workouts.get(result.workoutId);
          return (
            <li key={result.id}>
              <Link
                href={`/history/${result.id}`}
                className="flex items-center gap-3 px-4 py-3 active:bg-primary/6"
              >
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-[15px] font-semibold">
                    {workout?.name ?? "Workout"}
                  </b>
                  <span className="mt-0.5 block text-xs text-muted-fg">
                    {[
                      workout ? formatLabel(workout.format) : null,
                      formatShortDate(result.performedAt),
                      result.rpe ? `RPE ${result.rpe}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <span className="font-mono text-[15px] font-semibold">{formatScore(result)}</span>
                  <ResultTags result={result} isPR={prResultIds.has(result.id)} />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="overflow-x-auto max-md:hidden">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-border">
              <th className="table-head-cell">Workout</th>
              <th className="table-head-cell">Format</th>
              <th className="table-head-cell">Date</th>
              <th className="table-head-cell text-right">Score</th>
              <th className="table-head-cell text-right">RPE</th>
              <th className="table-head-cell">Tags</th>
            </tr>
          </thead>
          <tbody>
            {results.map((result) => {
              const workout = workouts.get(result.workoutId);
              return (
                <tr key={result.id} className="data-row group">
                  <td className="px-3 py-1.5">
                    <Link href={`/history/${result.id}`} className="block font-medium">
                      {workout?.name ?? "Workout"}
                    </Link>
                  </td>
                  <td className="px-3 py-1.5">
                    {workout ? (
                      <Pill tone="format">{formatLabel(workout.format)}</Pill>
                    ) : (
                      <span className="text-subtle">{EM_DASH}</span>
                    )}
                  </td>
                  <td className="px-3 py-1.5 font-mono text-[13px] text-muted-fg">
                    {formatShortDate(result.performedAt)}
                  </td>
                  <td className="px-3 py-1.5 text-right font-mono text-[13px] font-semibold">
                    {formatScore(result)}
                  </td>
                  <td className="px-3 py-1.5 text-right font-mono text-[13px] text-muted-fg">
                    {result.rpe ?? <span className="text-subtle">{EM_DASH}</span>}
                  </td>
                  <td className="px-3 py-1.5">
                    <ResultTags result={result} isPR={prResultIds.has(result.id)} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function ResultTags({ result, isPR }: { result: WorkoutResult; isPR: boolean }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {result.scoreType === ScoreType.Cardio ? null : result.rx ? (
        <Pill tone="rx">Rx</Pill>
      ) : (
        <Pill tone="scaled">{result.scalingTier ? formatTier(result.scalingTier) : "Scaled"}</Pill>
      )}
      {isPR ? <Pill tone="pr">PR</Pill> : null}
    </span>
  );
}

function formatTier(tier: string) {
  return tier === "rx_plus" ? "Rx+" : tier.charAt(0).toUpperCase() + tier.slice(1);
}
