import { describe, expect, it } from "vitest";
import { createAthlete, Sex } from "../models/athlete";
import { Equipment, EQUIPMENT_PRESETS } from "../models/equipment";
import { SessionBlockType, WorkoutFormat, type Workout } from "../models/workout";
import { getMovementOrThrow } from "../movements";
import { getBenchmark } from "./benchmark-library";
import { buildSession } from "./session-builder";
import { generateSegments } from "./workout-generator";

const RUNS = 50;
const athlete = createAthlete("a", "A", Sex.Male, [...EQUIPMENT_PRESETS.fullGym]);
const strength = { options: { format: WorkoutFormat.Strength, movementCount: 2 } };
const emom = { options: { format: WorkoutFormat.EMOM, movementCount: 3 } };

const movementIds = ({ movements }: Workout) => movements.map(({ movementId }) => movementId);
const primaryMuscles = (workout: Workout) =>
  movementIds(workout).flatMap((id) => getMovementOrThrow(id).primaryMuscles);

describe("generateSegments", () => {
  it("returns one workout per plan, in order", () => {
    const formats = generateSegments(athlete, [
      strength,
      emom,
      { options: { format: WorkoutFormat.Cardio, cardioMinutes: 15 } },
    ]).map(({ format }) => format);
    expect(formats).toEqual([WorkoutFormat.Strength, WorkoutFormat.EMOM, WorkoutFormat.Cardio]);
  });

  it("neither repeats a movement nor reloads the muscles just lifted with", () => {
    for (let run = 0; run < RUNS; run += 1) {
      const [lifting, metcon] = generateSegments(athlete, [strength, emom]);
      expect(movementIds(metcon).filter((id) => movementIds(lifting).includes(id))).toEqual([]);
      const lifted = new Set(primaryMuscles(lifting));
      expect(primaryMuscles(metcon).filter((muscle) => lifted.has(muscle))).toEqual([]);
    }
  });

  it("steers clear of a chosen workout, wherever it sits, and leaves it untouched", () => {
    const fran = getBenchmark("fran")!;
    for (let run = 0; run < RUNS; run += 1) {
      const [generated, chosen] = generateSegments(athlete, [emom, { workout: fran }]);
      expect(chosen).toBe(fran);
      expect(movementIds(generated).filter((id) => movementIds(fran).includes(id))).toEqual([]);
    }
  });

  it("repeats work rather than coming up short when little is available", () => {
    const sparse = createAthlete("b", "B", Sex.Male, [
      Equipment.Barbell,
      Equipment.Plates,
      Equipment.SquatRack,
    ]);
    const big = { options: { format: WorkoutFormat.Strength, movementCount: 10 } };
    const [alone] = generateSegments(sparse, [big]);
    const [, second] = generateSegments(sparse, [big, big]);
    expect(second.movements).toHaveLength(alone.movements.length);
  });
});

describe("a session of several segments", () => {
  it("wraps them in one warm-up and cool-down", () => {
    const segments = generateSegments(athlete, [strength, emom]);
    const { session } = buildSession(athlete, { segments });
    expect(session.blocks.map(({ type }) => type)).toEqual([
      SessionBlockType.WarmUp,
      SessionBlockType.Strength,
      SessionBlockType.Metcon,
      SessionBlockType.CoolDown,
    ]);
    expect(session.blocks.slice(1, 3).map(({ workout }) => workout)).toEqual(segments);
  });
});
