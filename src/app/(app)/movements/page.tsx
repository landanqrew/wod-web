import { requireAthlete } from "@/lib/data/athlete";
import { MOVEMENT_LIBRARY } from "@/lib/domain/movements/library";
import { MovementsClient } from "./movements-client";

export default async function MovementsPage() {
  const athlete = await requireAthlete();
  return (
    <MovementsClient
      movements={MOVEMENT_LIBRARY}
      optedOutIds={[...(athlete.optedOutMovements ?? [])]}
    />
  );
}
