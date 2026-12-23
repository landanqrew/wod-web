"use client";

import * as React from "react";
import Link from "next/link";
import { Card, PageHeader } from "@/components/ui/card";
import { Input, Segmented } from "@/components/ui/field";
import { Pill } from "@/components/ui/pill";
import type { Movement } from "@/lib/domain/models/movement";
import { Modality } from "@/lib/domain/models/body";
import { EM_DASH, titleCase } from "@/lib/format";
import { MovementOptOutToggle } from "@/components/movement-opt-out-toggle";

type Inclusion = "all" | "included" | "opted_out";

export function MovementsClient({
  movements,
  optedOutIds,
}: {
  movements: Movement[];
  optedOutIds: string[];
}) {
  const [query, setQuery] = React.useState("");
  const [modality, setModality] = React.useState<string>("all");
  const [inclusion, setInclusion] = React.useState<Inclusion>("all");
  const [optedOut, setOptedOut] = React.useState(() => new Set(optedOutIds));

  const setMovementOptedOut = (movementId: string, value: boolean) =>
    setOptedOut((current) => {
      const next = new Set(current);
      if (value) next.add(movementId);
      else next.delete(movementId);
      return next;
    });

  const filtered = movements.filter((m) => {
    if (modality !== "all" && m.modality !== modality) return false;
    if (inclusion === "included" && optedOut.has(m.id)) return false;
    if (inclusion === "opted_out" && !optedOut.has(m.id)) return false;
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      m.name.toLowerCase().includes(q) ||
      m.primaryMuscles.some((muscle) => muscle.includes(q)) ||
      m.secondaryMuscles.some((muscle) => muscle.includes(q)) ||
      m.movementPatterns.some((g) => g.includes(q)) ||
      m.equipment.some((e) => e.includes(q))
    );
  });

  return (
    <>
      <PageHeader
        title="Movements"
        subtitle={`${filtered.length} of ${movements.length}${
          optedOut.size > 0 ? ` · ${optedOut.size} opted out` : ""
        }`}
      />
      <p className="mb-3.5 max-w-2xl text-[13px] text-muted-fg">
        Turn off a movement to opt out of it. Generated workouts won&apos;t include it, and
        class workouts swap it for a substitute.
      </p>

      <div className="mb-3.5 flex flex-wrap items-center gap-2">
        <Input
          placeholder="Search movements, Muscles, Patterns, equipment…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-9 max-w-xs rounded-full py-0"
        />
        <Segmented
          value={modality}
          onChange={setModality}
          options={[
            { value: "all", label: "All" },
            ...Object.values(Modality).map((m) => ({ value: m, label: titleCase(m) })),
          ]}
        />
        <Segmented
          value={inclusion}
          onChange={setInclusion}
          options={[
            { value: "all", label: "All" },
            { value: "included", label: "In my workouts" },
            { value: "opted_out", label: "Opted out" },
          ]}
        />
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="table-head-cell">Movement</th>
                <th className="table-head-cell">Modality</th>
                <th className="table-head-cell">Movement Patterns</th>
                <th className="table-head-cell">Equipment</th>
                <th className="table-head-cell">Tier</th>
                <th className="table-head-cell text-right">Rx load</th>
                <th className="table-head-cell text-right">In my workouts</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((m) => (
                <tr key={m.id} className={optedOut.has(m.id) ? "data-row opacity-60" : "data-row"}>
                  <td className="px-3 py-1.5">
                    <Link href={`/movements/${m.id}`} className="block font-medium">
                      {m.name}
                    </Link>
                  </td>
                  <td className="px-3 py-1.5 text-muted-fg">{titleCase(m.modality)}</td>
                  <td className="px-3 py-1.5 text-muted-fg">
                    {m.movementPatterns.map(titleCase).join(", ") || EM_DASH}
                  </td>
                  <td className="px-3 py-1.5 font-mono text-[12px] text-subtle">
                    {m.equipment.map((e) => e.replace(/_/g, " ")).join(", ")}
                  </td>
                  <td className="px-3 py-1.5">
                    <Pill tone="format">{m.difficulty.replace("_", "+")}</Pill>
                  </td>
                  <td className="px-3 py-1.5 text-right font-mono text-[13px]">
                    {m.defaultLoadMale ? (
                      `${m.defaultLoadMale} / ${m.defaultLoadFemale ?? EM_DASH}`
                    ) : (
                      <span className="text-subtle">{EM_DASH}</span>
                    )}
                  </td>
                  <td className="px-3 py-1.5">
                    <span className="flex justify-end">
                      <MovementOptOutToggle
                        compact
                        movementId={m.id}
                        movementName={m.name}
                        optedOut={optedOut.has(m.id)}
                        onChange={(value) => setMovementOptedOut(m.id, value)}
                      />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filtered.length === 0 ? (
          <p className="px-6 py-12 text-center text-xs text-subtle">No movements match.</p>
        ) : null}
      </Card>
    </>
  );
}
