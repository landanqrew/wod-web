"use client";

import { ChipToggle, Label } from "@/components/ui/field";
import { IntervalPreset } from "@/lib/domain/intervals";

export function IntervalPresetPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: IntervalPreset | undefined;
  onChange: (preset: IntervalPreset | undefined) => void;
  /** Disables the presets; custom timing always works. */
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label>Intervals</Label>
      <div className="flex flex-wrap gap-1.5">
        <ChipToggle active={!value} onClick={() => onChange(undefined)}>
          Custom
        </ChipToggle>
        <ChipToggle
          active={value === IntervalPreset.Norwegian4x4}
          onClick={() => onChange(IntervalPreset.Norwegian4x4)}
          disabled={disabled}
        >
          Norwegian 4x4
        </ChipToggle>
      </div>
    </div>
  );
}
