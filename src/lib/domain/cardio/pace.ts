export type DistanceUnit = "mi" | "km" | "m";

export const METERS_PER_UNIT: Record<DistanceUnit, number> = { mi: 1609.344, km: 1000, m: 1 };

type Pace =
  /** Time to cover a set distance, e.g. 9:30 /mi */
  | { kind: "split"; meters: number; label: string }
  /** Distance covered per hour, how cyclists read effort */
  | { kind: "speed"; metersPerUnit: number; label: string };

interface MovementUnits {
  distance: DistanceUnit;
  pace: Pace;
}

const PER_MILE: Pace = { kind: "split", meters: METERS_PER_UNIT.mi, label: "/mi" };
const PER_500M: Pace = { kind: "split", meters: 500, label: "/500 m" };
const MPH: Pace = { kind: "speed", metersPerUnit: METERS_PER_UNIT.mi, label: "mph" };

/** The units each machine or sport reports; anything unlisted reads like a run. */
const UNITS: Record<string, MovementUnits> = {
  row: { distance: "m", pace: PER_500M },
  ski_erg: { distance: "m", pace: PER_500M },
  bike_erg: { distance: "m", pace: { kind: "split", meters: 1000, label: "/1000 m" } },
  swim: { distance: "m", pace: { kind: "split", meters: 100, label: "/100 m" } },
  bike: { distance: "mi", pace: MPH },
  assault_bike: { distance: "mi", pace: MPH },
};

function unitsFor(movementId: string): MovementUnits {
  return UNITS[movementId] ?? { distance: "mi", pace: PER_MILE };
}

export function defaultDistanceUnit(movementId: string): DistanceUnit {
  return unitsFor(movementId).distance;
}

/** "5.1 mi" or "8,047 m", in the movement's usual unit. */
export function formatDistance(meters: number, movementId: string): string {
  const unit = defaultDistanceUnit(movementId);
  const value = meters / METERS_PER_UNIT[unit];
  return `${value.toLocaleString("en-US", { maximumFractionDigits: unit === "m" ? 0 : 2 })} ${unit}`;
}

/** Average pace, or undefined until there is both a time and a distance. */
export function formatPace(
  movementId: string,
  seconds: number | undefined,
  meters: number | undefined,
): string | undefined {
  if (!seconds || !meters) return undefined;
  const { pace } = unitsFor(movementId);
  if (pace.kind === "speed") {
    return `${(meters / pace.metersPerUnit / (seconds / 3600)).toFixed(1)} ${pace.label}`;
  }
  const split = Math.round((seconds / meters) * pace.meters);
  return `${Math.floor(split / 60)}:${String(split % 60).padStart(2, "0")} ${pace.label}`;
}
