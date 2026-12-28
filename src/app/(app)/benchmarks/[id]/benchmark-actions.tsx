"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { LogResultPane } from "@/components/log-result-pane";
import type { Workout } from "@/lib/domain/models/workout";

export function BenchmarkActions({ workout }: { workout: Workout }) {
  const [logging, setLogging] = React.useState<number[] | null>(null);

  return (
    <>
      <Button variant="primary" size="sm" onClick={() => setLogging([0])}>
        Log attempt
      </Button>
      <LogResultPane
        selection={logging}
        onClose={() => setLogging(null)}
        segments={[{ id: workout.id, workout, persistWorkout: true }]}
      />
    </>
  );
}
