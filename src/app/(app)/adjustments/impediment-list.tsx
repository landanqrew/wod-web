"use client";

import * as React from "react";
import { toast } from "sonner";
import { removeImpediment } from "@/lib/actions/athlete";
import type { Impediment, ImpedimentStatus } from "@/lib/domain/models/impediment";
import { Button } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/card";
import { Pill } from "@/components/ui/pill";
import { titleCase } from "@/lib/format";
import { cn } from "@/lib/utils";

export type ListedImpediment = Impediment & { status: ImpedimentStatus };

const STATUS_ORDER: ImpedimentStatus[] = ["active", "upcoming", "expired"];
const STATUS_TONE = { active: "warn", upcoming: "rx", expired: "neutral" } as const;

export function ImpedimentList({ impediments }: { impediments: ListedImpediment[] }) {
  const [pending, startTransition] = React.useTransition();
  const sorted = [...impediments].sort(
    (a, b) =>
      STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) ||
      b.startDate.localeCompare(a.startDate),
  );

  function remove(impediment: ListedImpediment) {
    if (
      !window.confirm(
        `Remove the ${impedimentTitle(impediment)} Impediment? Workouts will stop working around it.`,
      )
    ) {
      return;
    }
    startTransition(async () => {
      try {
        await removeImpediment(impediment.id);
        toast.success("Impediment removed");
      } catch {
        toast.error("Could not remove that Impediment.");
      }
    });
  }

  return (
    <section className="mb-6">
      <h2 className="font-bold">Impediments</h2>
      <p className="mb-3 text-xs text-subtle">
        Temporary limits that workouts are built around while they are active.
      </p>
      {sorted.length === 0 ? (
        <Card>
          <EmptyState
            title="No Impediments recorded"
            hint="Record one when pain, injury or pregnancy should limit your workouts for a while."
          />
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {sorted.map((impediment) => (
            <Card
              key={impediment.id}
              className={cn(
                "flex flex-col gap-3 p-5",
                impediment.status === "expired" && "opacity-70",
              )}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-bold">{impedimentTitle(impediment)}</h3>
                  <Pill tone={STATUS_TONE[impediment.status]}>{titleCase(impediment.status)}</Pill>
                </div>
                <p className="text-sm text-muted-fg">{impedimentKind(impediment)}</p>
              </div>
              {impediment.description ? (
                <p className="text-sm break-words">{impediment.description}</p>
              ) : null}
              <p className="text-xs text-subtle">{dateRange(impediment)}</p>
              <Button
                variant="danger"
                className="mt-auto"
                disabled={pending}
                onClick={() => remove(impediment)}
              >
                Remove Impediment
              </Button>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}

/** The affected area, or the category when none applies (e.g. pregnancy). */
function impedimentTitle({ affectedMuscles, affectedJoints, category }: Impediment): string {
  const areas = [...new Set([...affectedJoints, ...affectedMuscles])];
  return (areas.length > 0 ? areas : [category]).map(titleCase).join(", ");
}

function impedimentKind({ category, severity, trimester, weeksPostpartum }: Impediment): string {
  return [
    titleCase(category),
    titleCase(severity),
    trimester === undefined ? null : `Trimester ${trimester}`,
    weeksPostpartum === undefined ? null : `${weeksPostpartum} weeks postpartum`,
  ]
    .filter(Boolean)
    .join(" · ");
}

function dateRange({ startDate, endDate }: Impediment): string {
  return endDate === undefined
    ? `From ${formatLocalDate(startDate)}, no end date`
    : `${formatLocalDate(startDate)} to ${formatLocalDate(endDate)}`;
}

/** A calendar date has no time zone; format it in UTC so it never shifts a day. */
function formatLocalDate(localDate: string): string {
  return new Date(`${localDate}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
