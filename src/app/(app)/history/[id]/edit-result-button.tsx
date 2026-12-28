"use client";

import * as React from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LogResultPane } from "@/components/log-result-pane";
import type { Workout } from "@/lib/domain/models/workout";
import type { WorkoutResult } from "@/lib/domain/models/workout-result";

export function EditResultButton({ workout, result }: { workout: Workout; result: WorkoutResult }) {
  const [editing, setEditing] = React.useState(false);

  return (
    <>
      <Button size="sm" onClick={() => setEditing(true)}>
        <Pencil size={14} /> Edit
      </Button>
      {/* Mounted per edit, so it always opens on what is saved. */}
      {editing ? (
        <LogResultPane open onClose={() => setEditing(false)} workout={workout} result={result} />
      ) : null}
    </>
  );
}
