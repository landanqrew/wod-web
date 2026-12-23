"use client";

import * as React from "react";
import { Toggle } from "@/components/ui/field";
import { setMovementOptOutAction } from "@/lib/actions/athlete";

/** "In my workouts" switch: off opts the athlete out of the movement. */
export function MovementOptOutToggle({
  movementId,
  movementName,
  optedOut,
  compact,
  onChange,
}: {
  movementId: string;
  movementName: string;
  optedOut: boolean;
  /** Hide the visible label, for table rows under a labelled column. */
  compact?: boolean;
  onChange?: (optedOut: boolean) => void;
}) {
  const [pending, startTransition] = React.useTransition();
  const [optimistic, setOptimistic] = React.useOptimistic(optedOut);
  const [error, setError] = React.useState<string | null>(null);

  return (
    <span className="inline-flex items-center gap-2">
      <Toggle
        checked={!optimistic}
        disabled={pending}
        hideLabel={compact}
        label={compact ? `Include ${movementName} in my workouts` : "In my workouts"}
        onChange={(include) =>
          startTransition(async () => {
            setError(null);
            setOptimistic(!include);
            try {
              await setMovementOptOutAction({ movementId, optedOut: !include });
              onChange?.(!include);
            } catch {
              setError("Couldn't save");
            }
          })
        }
      />
      {error ? <span className="text-xs text-danger">{error}</span> : null}
    </span>
  );
}
