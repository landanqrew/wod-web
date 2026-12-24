"use client";

import * as React from "react";
import { Copy, X } from "lucide-react";
import { Input, Label, Select } from "@/components/ui/field";
import { getMovement } from "@/lib/domain/movements/library";
import {
  duplicateLine,
  MAX_MOVEMENT_LINES,
  measuresFor,
  type Measure,
  type MovementLine,
} from "@/lib/domain/tracking/movement-lines";

const MEASURE_LABELS: Record<Measure, string> = {
  reps: "Reps",
  calories: "Cal",
  distance: "Meters",
  duration: "Time",
};

const FIELD = "px-2 py-1.5 text-center font-mono text-[13px]";

/** What was actually done, one row per movement and weight. */
export function MovementLinesEditor({
  lines,
  onChange,
  impliedSets,
  renderExtra,
}: {
  lines: MovementLine[];
  onChange: (lines: MovementLine[]) => void;
  /** Shown in blank Sets fields, which are saved as this many. */
  impliedSets?: number;
  /** Extra controls under a movement's first line. */
  renderExtra?: (movementId: string) => React.ReactNode;
}) {
  const update = (key: string, patch: Partial<MovementLine>) =>
    onChange(lines.map((line) => (line.key === key ? { ...line, ...patch } : line)));

  return (
    <ul className="flex flex-col gap-2">
      {lines.map((line, index) => {
        const movement = getMovement(line.movementId);
        const name = movement?.name ?? line.movementId;
        const measures = measuresFor(movement);
        const isFirst = lines.findIndex((l) => l.movementId === line.movementId) === index;
        return (
          <li key={line.key} className="flex flex-col gap-2 rounded-xl border border-border p-3">
            <div className="flex items-center gap-1">
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{name}</span>
              <IconButton
                label={`Duplicate ${name} line`}
                disabled={lines.length >= MAX_MOVEMENT_LINES}
                onClick={() => onChange(duplicateLine(lines, line.key))}
              >
                <Copy size={14} />
              </IconButton>
              <IconButton
                label={`Remove ${name} line`}
                onClick={() => onChange(lines.filter(({ key }) => key !== line.key))}
              >
                <X size={15} />
              </IconButton>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <LineField label="Sets">
                <Input
                  aria-label={`${name} sets`}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  placeholder={String(impliedSets ?? 1)}
                  value={line.sets}
                  onChange={(e) => update(line.key, { sets: e.target.value })}
                  className={FIELD}
                />
              </LineField>
              <LineField
                label={
                  measures.length > 1 ? (
                    <Select
                      aria-label={`${name} measured in`}
                      value={line.measure}
                      onChange={(e) =>
                        update(line.key, { measure: e.target.value as Measure, amount: "" })
                      }
                      className="h-5 w-auto rounded border-0 bg-transparent p-0 text-[11px] font-semibold uppercase text-primary max-md:text-base max-md:normal-case"
                    >
                      {measures.map((measure) => (
                        <option key={measure} value={measure}>
                          {MEASURE_LABELS[measure]}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    MEASURE_LABELS[line.measure]
                  )
                }
              >
                <Input
                  aria-label={`${name} ${MEASURE_LABELS[line.measure].toLowerCase()}`}
                  type={line.measure === "duration" ? "text" : "number"}
                  inputMode={line.measure === "duration" ? "text" : "numeric"}
                  min={0}
                  placeholder={line.measure === "duration" ? "m:ss" : undefined}
                  value={line.amount}
                  onChange={(e) => update(line.key, { amount: e.target.value })}
                  className={FIELD}
                />
              </LineField>
              {line.takesLoad ? (
                <LineField label="Weight (lb)">
                  <Input
                    aria-label={`${name} weight in pounds`}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    value={line.load}
                    onChange={(e) => update(line.key, { load: e.target.value })}
                    className={FIELD}
                  />
                </LineField>
              ) : null}
            </div>
            {isFirst ? renderExtra?.(line.movementId) : null}
          </li>
        );
      })}
    </ul>
  );
}

function LineField({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="flex h-5 items-center">
        {typeof label === "string" ? <Label className="truncate">{label}</Label> : label}
      </span>
      {children}
    </div>
  );
}

function IconButton({
  label,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full text-muted-fg transition hover:bg-muted hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 max-md:h-11 max-md:w-11"
      {...props}
    />
  );
}
