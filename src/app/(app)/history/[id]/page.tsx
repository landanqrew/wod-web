import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Trophy } from "lucide-react";
import { requireAthlete } from "@/lib/data/athlete";
import { getClassSessionResultContext, getPRs, getResult, getWorkout, hydrateWorkout } from "@/lib/data/training";
import { Card, PageHeader } from "@/components/ui/card";
import { Pill } from "@/components/ui/pill";
import { WorkoutCard } from "@/components/workout-card";
import { DeleteResultButton } from "./delete-result-button";
import { EditResultButton } from "./edit-result-button";
import { ScoreType } from "@/lib/domain/models/workout";
import type { WorkoutResult } from "@/lib/domain/models/workout-result";
import { formatDistance, formatPace } from "@/lib/domain/cardio/pace";
import { pastWorkoutMovements } from "@/lib/training/past-workout";
import { getMovement } from "@/lib/domain/movements/library";
import { EM_DASH, formatDate, formatMovementAmount, formatPRValue, formatScore, TIER_LABELS } from "@/lib/format";

export default async function ResultDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const athlete = await requireAthlete();
  const result = await getResult(athlete.id, id);
  if (!result) notFound();

  const [workout, prs, classContext] = await Promise.all([
    getWorkout(result.workoutId),
    getPRs(athlete.id),
    result.classSessionId ? getClassSessionResultContext(result.classSessionId) : null,
  ]);
  // The stored Workout keeps the lines as first typed; show them as since corrected.
  const performed =
    workout && result.isPastWorkout
      ? hydrateWorkout({ ...workout, movements: pastWorkoutMovements(workout.format, result.movementResults) })
      : workout;
  const isCardio = result.scoreType === ScoreType.Cardio;
  const earned = prs.filter((p) => p.workoutResultId === result.id);

  return (
    <>
      <Link href="/history" className="mb-3 inline-flex items-center gap-1.5 text-[13px] text-muted-fg hover:text-ink">
        <ArrowLeft size={14} /> History
      </Link>

      <PageHeader
        title={workout?.name ?? "Result"}
        subtitle={formatDate(result.performedAt)}
        action={
          <span className="flex flex-wrap items-center gap-2">
            {workout ? <EditResultButton workout={workout} result={result} /> : null}
            <DeleteResultButton resultId={result.id} />
          </span>
        }
      />

      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[1fr_360px] lg:items-start">
        {performed ? (
          <WorkoutCard workout={performed} />
        ) : (
          <Card className="p-5 text-sm text-subtle">This workout is no longer available.</Card>
        )}

        <div className="flex flex-col gap-3.5">
          <Card className="flex flex-col gap-3 p-5">
            <div className="flex flex-col gap-1">
              <span className="stat-key">{isCardio ? "Time" : "Score"}</span>
              <span className="stat-value">{formatScore(result)}</span>
            </div>
            {isCardio ? <CardioStats result={result} /> : null}
            <div className="flex flex-wrap gap-1.5">
              {isCardio ? null : result.rx ? (
                <Pill tone="rx">Rx</Pill>
              ) : (
                <Pill tone="scaled">{result.scalingTier ? TIER_LABELS[result.scalingTier] : "Scaled"}</Pill>
              )}
              {result.rpe ? <Pill tone="neutral">RPE {result.rpe}</Pill> : null}
              {earned.length > 0 ? <Pill tone="pr">PR</Pill> : null}
              {result.classSessionId ? (
                <Pill tone="neutral">
                  {classContext
                    ? `${classContext.gymName} · ${classContext.className}`
                    : `Class Session ${result.classSessionId}`}
                </Pill>
              ) : null}
            </div>
            {classContext ? (
              <p className="text-xs text-subtle">
                {new Intl.DateTimeFormat("en-US", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: classContext.timeZone,
                }).format(classContext.startsAt)}
              </p>
            ) : null}
            {result.notes ? (
              <p className="border-t border-border pt-3 text-[13px] text-muted-fg">{result.notes}</p>
            ) : null}
          </Card>

          {earned.length > 0 ? (
            <Card className="flex flex-col gap-2 p-5">
              <h3 className="flex items-center gap-2 text-[15px] font-bold text-primary">
                <Trophy size={15} /> Records set
              </h3>
              {earned.map((pr) => (
                <div key={pr.id} className="flex items-center justify-between gap-3 text-[13px]">
                  <span className="truncate">
                    {pr.referenceType === "movement"
                      ? (getMovement(pr.referenceId)?.name ?? pr.referenceId)
                      : (workout?.name ?? pr.referenceId)}
                  </span>
                  <span className="shrink-0 font-mono font-semibold">{formatPRValue(pr.value, pr.unit)}</span>
                </div>
              ))}
            </Card>
          ) : null}

          {isCardio ? null : (
            <Card className="p-5">
              <h3 className="mb-2 text-[15px] font-bold">Movement log</h3>
              {result.movementResults.length === 0 ? (
                <p className="text-xs text-subtle">Nothing recorded per movement.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="table-head-cell">Movement</th>
                      <th className="table-head-cell text-right">Sets</th>
                      <th className="table-head-cell text-right">Per set</th>
                      <th className="table-head-cell text-right">Load</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.movementResults.map((m, i) => (
                      <tr key={`${m.movementId}_${i}`} className="border-b border-border last:border-b-0">
                        <td className="px-3 py-1.5">{getMovement(m.movementId)?.name ?? m.movementId}</td>
                        <td className="px-3 py-1.5 text-right font-mono text-[13px]">
                          {m.sets ?? <span className="text-subtle">{EM_DASH}</span>}
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono text-[13px] whitespace-nowrap">
                          {formatMovementAmount(m)}
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono text-[13px]">
                          {m.load ? `${m.load} lb` : <span className="text-subtle">{EM_DASH}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

function CardioStats({ result }: { result: WorkoutResult }) {
  const { timeSeconds, totalDistance, averageHeartRate } = result;
  const movementId = result.movementResults[0]?.movementId ?? "";
  const stats = [
    ["Distance", totalDistance ? formatDistance(totalDistance, movementId) : EM_DASH],
    ["Avg pace", formatPace(movementId, timeSeconds, totalDistance) ?? EM_DASH],
    ["Avg heart rate", averageHeartRate ? `${averageHeartRate} bpm` : EM_DASH],
  ];
  return (
    <dl className="flex flex-col gap-1.5 text-[13px]">
      {stats.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-3">
          <dt className="text-muted-fg">{label}</dt>
          <dd className="font-mono font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
