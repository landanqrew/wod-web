"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { setZone2TargetAction } from "@/lib/actions/athlete";

/** Zone 2 minutes over the last 7 days against the athlete's own weekly target. */
export function Zone2Card({
  minutes,
  target,
  className,
}: {
  minutes: number;
  target: number;
  className?: string;
}) {
  const router = useRouter();
  const [draft, setDraft] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();
  const left = target - minutes;

  function save(event: React.FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      try {
        await setZone2TargetAction(Number(draft));
        setDraft(null);
        router.refresh();
      } catch {
        toast.error("Enter a target between 10 and 2,000 minutes");
      }
    });
  }

  return (
    <Card className={className}>
      <div className="flex flex-col gap-2.5 px-5 py-4">
        <div className="flex min-h-8 items-center justify-between gap-3">
          <span className="stat-key">Zone 2 · 7 days</span>
          {draft === null ? (
            <Button size="sm" variant="quiet" onClick={() => setDraft(String(target))}>
              Change target
            </Button>
          ) : (
            <form onSubmit={save} className="flex items-center gap-2">
              <Input
                autoFocus
                aria-label="Weekly Zone 2 target in minutes"
                type="number"
                min={10}
                max={2000}
                required
                className="w-24 py-1 font-mono"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
              />
              <Button size="sm" type="submit" disabled={pending}>
                Save
              </Button>
            </form>
          )}
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <span className="stat-value text-[22px]">
            {minutes} <small className="text-[13px] text-subtle">of {target} min</small>
          </span>
          <span className="text-xs text-muted-fg">
            {left > 0 ? `${left} min to go` : "Target reached"}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="Zone 2 minutes"
          aria-valuemin={0}
          aria-valuemax={target}
          aria-valuenow={Math.min(minutes, target)}
          className="h-2 overflow-hidden rounded-full bg-muted"
        >
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${Math.min(100, (minutes / target) * 100)}%` }}
          />
        </div>
      </div>
    </Card>
  );
}
