import { requireAthlete } from "@/lib/data/athlete";
import { getLocalToday } from "@/lib/data/local-date";
import { getActiveLoadAdjustmentsForAthlete } from "@/lib/training/load-adjustment";
import { getStrengthProfile } from "@/lib/training/strength";
import { getMovement } from "@/lib/domain/movements/library";
import { estimateOneRepMax, KEY_LIFTS } from "@/lib/domain/strength/one-rep-max";
import { impedimentStatusOn } from "@/lib/domain/models/impediment";
import { AdjustmentsClient } from "./adjustments-client";
import { StartingWeightsCard } from "./starting-weights-card";

const BASIS: Record<string, string> = {
  record: "yours",
  key_lift: "estimated",
  standards: "estimated",
};

export default async function AdjustmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ newImpediment?: string }>;
}) {
  const athlete = await requireAthlete();
  const [adjustments, strength, today] = await Promise.all([
    getActiveLoadAdjustmentsForAthlete(athlete.id),
    getStrengthProfile(athlete),
    getLocalToday(),
  ]);
  const query = await searchParams;
  const now = new Date();
  const estimates = KEY_LIFTS.flatMap((lift) => {
    const estimate = estimateOneRepMax(lift, strength, now);
    return estimate
      ? [{ name: getMovement(lift)?.name ?? lift, value: estimate.value, basis: BASIS[estimate.basis] }]
      : [];
  });
  return (
    <>
      <AdjustmentsClient
        adjustments={adjustments}
        impediments={athlete.impediments.map((impediment) => ({
          ...impediment,
          status: impedimentStatusOn(impediment, today),
        }))}
        showImpedimentForm={query.newImpediment === "1"}
      />
      <StartingWeightsCard
        experience={athlete.experience}
        bodyweight={athlete.bodyweight}
        estimates={estimates}
      />
    </>
  );
}
