import * as React from "react";
import { Pill } from "@/components/ui/pill";
import { getMovement } from "@/lib/domain/movements/library";
import { describeZone } from "@/lib/domain/cardio/cardio";
import { formatInterval, formatLabel, titleCase } from "@/lib/format";
import { ScoreType, WorkoutFormat, type Workout } from "@/lib/domain/models/workout";
import { cn } from "@/lib/utils";

/**
 * The "whiteboard": one composed card holding the day's prescription.
 * Reps stay in a volt column so the eye lands on the work, not the chrome.
 */
export function WorkoutCard({
  workout,
  headerRight,
  footer,
  note,
  renderMovement,
  className,
}: {
  workout: Workout;
  headerRight?: React.ReactNode;
  footer?: React.ReactNode;
  note?: React.ReactNode;
  renderMovement?: (
    prescription: Workout["movements"][number],
    index: number,
  ) => React.ReactNode;
  className?: string;
}) {
  const zone = workout.movements[0]?.heartRateZone;
  return (
    <div className={cn("rounded-2xl border border-border bg-card shadow-soft", className)}>
      <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div className="min-w-0">
          <h2 className="text-lg font-extrabold tracking-tight md:truncate">{workout.name}</h2>
          <p className="mt-0.5 font-mono text-[11px] text-subtle max-md:hidden">{workout.id}</p>
        </div>
        {headerRight}
      </div>

      <div className="flex flex-wrap gap-1.5 px-5 pt-3.5">
        <Pill tone="format">{formatLabel(workout.format)}</Pill>
        {workout.rounds ? (
          <Pill tone="neutral">
            {workout.rounds} {workout.format === WorkoutFormat.Strength ? "sets" : "rounds"}
          </Pill>
        ) : null}
        {workout.timeCap ? <Pill tone="neutral">Cap {workout.timeCap}:00</Pill> : null}
        {workout.emomMinutes ? <Pill tone="neutral">{workout.emomMinutes} min</Pill> : null}
        {workout.workInterval ? (
          <Pill tone="neutral">
            {formatInterval(workout.workInterval)} on / {formatInterval(workout.restInterval ?? 0)} off
          </Pill>
        ) : null}
        {zone ? <Pill tone="neutral">Zone {zone}</Pill> : null}
        {workout.format === WorkoutFormat.Cardio ? null : (
          <Pill tone="neutral">
            Score: {workout.scoreType === ScoreType.None ? "Completion" : titleCase(workout.scoreType)}
          </Pill>
        )}
      </div>

      {zone ? <p className="px-5 pt-2.5 text-[13px] text-muted-fg">{describeZone(zone)}</p> : null}
      {workout.description ? (
        <p className="px-5 pt-2.5 text-[13px] text-muted-fg">{workout.description}</p>
      ) : null}

      <ul className="mt-3 divide-y divide-border border-y border-border">
        {workout.movements.map((p, i) => {
          if (renderMovement) {
            return (
              <li key={i} className="px-5 py-3">
                {renderMovement(p, i)}
              </li>
            );
          }
          const movement = p.movement ?? getMovement(p.movementId);
          const quantity =
            p.reps !== undefined
              ? String(p.reps)
              : p.calories !== undefined
                ? `${p.calories} cal`
                : p.distance !== undefined
                  ? `${p.distance} m`
                  : p.duration !== undefined
                    ? formatInterval(p.duration)
                    : "—";
          return (
            <li key={`${p.movementId}_${i}`} className="flex items-baseline gap-3 px-5 py-2.5">
              <span className="w-16 shrink-0 font-mono text-[15px] font-bold text-primary">
                {quantity}
              </span>
              <span className="min-w-0 flex-1">
                <b className="font-medium">{movement?.name ?? p.movementId}</b>
                {p.notes ? (
                  <small className="ml-2 text-[11px] text-subtle">{p.notes}</small>
                ) : null}
              </span>
              {p.load ? (
                <span className="shrink-0 font-mono text-[13px] text-muted-fg">
                  {p.load} lb
                  {p.percentOfMax !== undefined ? (
                    <span className="ml-1.5 text-subtle">@ {p.percentOfMax}%</span>
                  ) : null}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>

      {note ? <div className="px-5 pt-3">{note}</div> : null}
      {footer ? (
        <div className="flex flex-wrap items-center gap-2 px-5 py-3.5">{footer}</div>
      ) : null}
    </div>
  );
}
