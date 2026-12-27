"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { revokeLoadAdjustmentAction } from "@/lib/actions/load-adjustment";
import { addImpediment } from "@/lib/actions/athlete";
import { Joint, Muscle } from "@/lib/domain/models/body";
import {
  ImpedimentCategory,
  ImpedimentSeverity,
} from "@/lib/domain/models/impediment";
import type { ActiveLoadAdjustment } from "@/lib/training/load-adjustment";
import { ImpedimentList, type ListedImpediment } from "./impediment-list";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { FieldRow, Input, Select, Textarea } from "@/components/ui/field";
import { formatLabel } from "@/lib/format";
import { localDateInTimeZone } from "@/lib/domain/scheduling/expand-class-schedule";

export function AdjustmentsClient({
  adjustments,
  impediments,
  showImpedimentForm,
}: {
  adjustments: ActiveLoadAdjustment[];
  impediments: ListedImpediment[];
  showImpedimentForm: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [editingImpediment, setEditingImpediment] =
    React.useState(showImpedimentForm);
  const [areaType, setAreaType] = React.useState<"joint" | "muscle">("joint");
  const [area, setArea] = React.useState<string>(Joint.Shoulders);
  const [severity, setSeverity] = React.useState(ImpedimentSeverity.Moderate);
  const [description, setDescription] = React.useState("");
  const [startDate, setStartDate] = React.useState(() =>
    localDateInTimeZone(
      new Date(),
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    ),
  );
  const [endDate, setEndDate] = React.useState("");

  function revoke(adjustment: ActiveLoadAdjustment) {
    if (
      !window.confirm(
        `Revoke the ${adjustment.percent}% ${adjustment.movementName} adjustment? Future Assigned Workouts may become heavier.`,
      )
    ) {
      return;
    }
    startTransition(async () => {
      try {
        await revokeLoadAdjustmentAction(adjustment.id);
        toast.success("Load Adjustment revoked");
        router.refresh();
      } catch {
        toast.error("Could not revoke that Load Adjustment.");
      }
    });
  }

  function saveImpediment() {
    startTransition(async () => {
      try {
        await addImpediment({
          category: ImpedimentCategory.AcuteInjury,
          severity,
          affectedMuscles: areaType === "muscle" ? [area] : [],
          affectedJoints: areaType === "joint" ? [area] : [],
          description,
          startDate,
          endDate: endDate || undefined,
        });
        toast.success("Impediment recorded and future assignments reconciled");
        setEditingImpediment(false);
        router.replace("/adjustments");
        router.refresh();
      } catch {
        toast.error("Could not record that Impediment.");
      }
    });
  }

  function cancelImpediment() {
    setEditingImpediment(false);
    router.replace("/adjustments");
  }

  return (
    <>
      <PageHeader
        title="Adjustments"
        subtitle="What holds your training back for now, and the loads you have chosen to lower."
        action={
          <Button onClick={() => setEditingImpediment(true)}>
            Record Impediment
          </Button>
        }
      />
      {editingImpediment ? (
        <Card className="mb-4 flex flex-col gap-4 p-5">
          <div>
            <h2 className="font-bold">Record a dated Impediment</h2>
            <p className="text-xs text-subtle">
              Use this for pain or injury. Unlike a standing Load Adjustment, it can expire.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <FieldRow label="Affected area type">
              <Select
                value={areaType}
                onChange={(event) => {
                  const next = event.target.value as "joint" | "muscle";
                  setAreaType(next);
                  setArea(
                    next === "joint"
                      ? Joint.Shoulders
                      : Muscle.Shoulders,
                  );
                }}
              >
                <option value="joint">Joint</option>
                <option value="muscle">Muscle</option>
              </Select>
            </FieldRow>
            <FieldRow label="Affected area">
              <Select value={area} onChange={(event) => setArea(event.target.value)}>
                {(areaType === "joint"
                  ? Object.values(Joint)
                  : Object.values(Muscle)
                ).map((value) => (
                  <option key={value} value={value}>
                    {formatLabel(value)}
                  </option>
                ))}
              </Select>
            </FieldRow>
            <FieldRow label="Severity">
              <Select
                value={severity}
                onChange={(event) =>
                  setSeverity(event.target.value as ImpedimentSeverity)
                }
              >
                {Object.values(ImpedimentSeverity).map((value) => (
                  <option key={value} value={value}>
                    {formatLabel(value)}
                  </option>
                ))}
              </Select>
            </FieldRow>
            <FieldRow label="Start date">
              <Input
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
              />
            </FieldRow>
            <FieldRow label="End date" hint="Optional">
              <Input
                type="date"
                value={endDate}
                min={startDate}
                onChange={(event) => setEndDate(event.target.value)}
              />
            </FieldRow>
          </div>
          <FieldRow label="What is going on?">
            <Textarea
              value={description}
              maxLength={400}
              onChange={(event) => setDescription(event.target.value)}
            />
          </FieldRow>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" disabled={pending} onClick={saveImpediment}>
              Save Impediment
            </Button>
            <Button disabled={pending} onClick={cancelImpediment}>
              Cancel
            </Button>
          </div>
        </Card>
      ) : null}
      <ImpedimentList impediments={impediments} />
      <h2 className="font-bold">Load Adjustments</h2>
      <p className="mb-3 text-xs text-subtle">
        Standing movement-specific load policies. Nothing increases automatically.
      </p>
      {adjustments.length === 0 ? (
        <Card>
          <EmptyState
            title="No active Load Adjustments"
            hint="After lowering a weighted Movement in an Assigned Workout, you can choose to carry that ratio forward."
          />
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {adjustments.map((adjustment) => (
            <Card key={adjustment.id} className="flex flex-col gap-3 p-5">
              <div>
                <h2 className="font-bold">{adjustment.movementName}</h2>
                <p className="text-sm text-muted-fg">
                  {adjustment.percent}% of each programmed load · reference {adjustment.referenceLoad} lb
                </p>
              </div>
              {adjustment.reviewDue ? (
                <p className="rounded-lg border border-primary/30 bg-primary/10 p-3 text-sm">
                  You have hit this load cleanly {adjustment.cleanSessionRun} sessions running. Review whether you still need this adjustment.
                </p>
              ) : (
                <p className="text-xs text-subtle">
                  {adjustment.cleanSessionRun}/{adjustment.reviewAfterSessions} clean sessions toward review
                </p>
              )}
              <Button
                variant="danger"
                disabled={pending}
                onClick={() => revoke(adjustment)}
              >
                Revoke adjustment
              </Button>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
