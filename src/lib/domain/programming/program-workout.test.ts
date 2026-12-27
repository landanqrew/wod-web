import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { Equipment, EQUIPMENT_PRESETS } from "../models/equipment";
import { Muscle } from "../models/body";
import { WorkoutFormat, type RxPair } from "../models/workout";
import type { Athlete } from "../models/athlete";
import { getAllMovements, getMovementOrThrow } from "../movements";
import { isLoadedStrength } from "../strength/strength-movements";
import {
  programWorkout,
  type ProgrammingContext,
} from "./program-workout";

describe("programWorkout", () => {
  it("cannot be called with an Athlete context", () => {
    expectTypeOf<Athlete>().not.toMatchTypeOf<ProgrammingContext>();
  });

  it("only programmes Movements available on the floor", () => {
    const workout = programWorkout(
      {
        floor: {
          availableEquipment: EQUIPMENT_PRESETS.bodyweight,
          stationCounts: { [Equipment.None]: 20 },
        },
        avoidedMuscles: new Set(),
      },
      { format: WorkoutFormat.AMRAP, movementCount: 3 },
    );

    expect(workout.movements).toHaveLength(3);
    for (const prescription of workout.movements) {
      expect(
        prescription.movement?.equipment.every(
          (equipment) => equipment === Equipment.None,
        ),
      ).toBe(true);
    }
  });

  it("names workouts without raw format ids", () => {
    const workout = programWorkout(
      {
        floor: { availableEquipment: EQUIPMENT_PRESETS.fullGym, stationCounts: {} },
        avoidedMuscles: new Set(),
      },
      { format: WorkoutFormat.RoundsForTime, movementCount: 3 },
    );

    expect(workout.name).toMatch(/^ROUNDS FOR TIME: /);
  });

  it("treats equipment with zero declared Stations as unavailable", () => {
    const workout = programWorkout(
      {
        floor: {
          availableEquipment: new Set([Equipment.Rower]),
          stationCounts: { [Equipment.Rower]: 0 },
        },
        avoidedMuscles: new Set(),
      },
      {
        format: WorkoutFormat.AMRAP,
        movementCount: 1,
        excludeMovements: getAllMovements()
          .filter(({ id }) => id !== "row")
          .map(({ id }) => id),
      },
    );

    expect(workout.movements).toEqual([]);
  });

  it("never programmes isolation Movements", () => {
    const isolationIds = getAllMovements()
      .filter(({ tags }) => tags.includes("isolation"))
      .map(({ id }) => id);
    expect(isolationIds.length).toBeGreaterThan(0);

    const workout = programWorkout(
      {
        floor: { availableEquipment: EQUIPMENT_PRESETS.fullGym },
        avoidedMuscles: new Set(),
      },
      {
        format: WorkoutFormat.Chipper,
        movementCount: 6,
        excludeMovements: getAllMovements()
          .filter(({ id, tags }) => !tags.includes("isolation") && id !== "row")
          .map(({ id }) => id),
      },
    );

    expect(workout.movements.map(({ movementId }) => movementId)).toEqual([
      "row",
    ]);
  });

  it("omits Movements loading an avoided Muscle", () => {
    const workout = programWorkout(
      {
        floor: { availableEquipment: EQUIPMENT_PRESETS.fullGym },
        avoidedMuscles: new Set([Muscle.Quads]),
      },
      { format: WorkoutFormat.Chipper, movementCount: 10 },
    );

    expect(workout.movements).toHaveLength(10);
    for (const prescription of workout.movements) {
      expect([
        ...prescription.movement!.primaryMuscles,
        ...prescription.movement!.secondaryMuscles,
      ]).not.toContain(Muscle.Quads);
    }
  });

  it("writes distinct Rx Pairs only on weighted Movements", () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0);

    try {
      const workout = programWorkout(
        {
          floor: { availableEquipment: EQUIPMENT_PRESETS.fullGym },
          avoidedMuscles: new Set(),
        },
        { format: WorkoutFormat.AMRAP, movementCount: 3 },
      );
      const weighted = workout.movements.filter(
        ({ movement }) => movement?.loadType === "weighted",
      );
      const unweighted = workout.movements.filter(
        ({ movement }) => movement?.loadType !== "weighted",
      );

      expect(weighted.length).toBeGreaterThan(0);
      expect(unweighted.length).toBeGreaterThan(0);
      for (const prescription of weighted) {
        expect(prescription.rxLoad).toEqual({
          male: prescription.movement?.defaultLoadMale,
          female: prescription.movement?.defaultLoadFemale,
        });
        expect(prescription.load).toBeUndefined();
      }
      for (const prescription of unweighted) {
        expect(prescription.rxLoad).toBeUndefined();
      }
      expectTypeOf<number>().not.toMatchTypeOf<RxPair>();
    } finally {
      random.mockRestore();
    }
  });

  it("emits coherent timing fields for interval formats", () => {
    const context: ProgrammingContext = {
      floor: { availableEquipment: EQUIPMENT_PRESETS.bodyweight },
      avoidedMuscles: new Set(),
    };

    expect(programWorkout(context, { format: WorkoutFormat.Tabata })).toMatchObject({
      rounds: 8,
      workInterval: 20,
      restInterval: 10,
    });
    expect(programWorkout(context, { format: WorkoutFormat.Interval })).toMatchObject({
      rounds: 5,
      workInterval: 60,
      restInterval: 60,
    });
    expect(
      programWorkout(context, {
        format: WorkoutFormat.AMRAP,
        rounds: 5,
        emomMinutes: 12,
      }),
    ).toMatchObject({
      timeCap: 12,
      rounds: undefined,
      emomMinutes: undefined,
      estimatedDuration: 12,
    });
    expect(
      programWorkout(context, {
        format: WorkoutFormat.EMOM,
        timeCap: 99,
        emomMinutes: 12,
      }),
    ).toMatchObject({
      timeCap: undefined,
      emomMinutes: 12,
      estimatedDuration: 12,
    });
  });
});

describe("programWorkout: Strength", () => {
  function strength(
    movementCount: number,
    availableEquipment = EQUIPMENT_PRESETS.fullGym,
  ) {
    return programWorkout(
      { floor: { availableEquipment }, avoidedMuscles: new Set() },
      { format: WorkoutFormat.Strength, movementCount },
    );
  }

  it("only picks loaded Movements that can be progressively overloaded", () => {
    for (let run = 0; run < 30; run += 1) {
      for (const { movement } of strength(5).movements) {
        expect(movement?.loadType).toBe("weighted");
        expect(movement?.tags).not.toContain("conditioning");
      }
    }
  });

  it("spreads the session across movement patterns", () => {
    for (let run = 0; run < 30; run += 1) {
      const patterns = strength(4).movements.map(
        ({ movement }) => movement?.movementPatterns[0],
      );
      expect(new Set(patterns).size).toBe(4);
    }
  });

  it("comes back shorter instead of padding with bodyweight work", () => {
    for (let run = 0; run < 30; run += 1) {
      const { movements } = programWorkout(
        { floor: { availableEquipment: EQUIPMENT_PRESETS.fullGym }, avoidedMuscles: new Set() },
        {
          format: WorkoutFormat.Strength,
          movementCount: 3,
          excludeMovements: getAllMovements()
            .filter(({ id, loadType }) => loadType === "weighted" && id !== "hip_thrust")
            .map(({ id }) => id),
        },
      );
      expect(movements.map(({ movementId }) => movementId)).toEqual(["hip_thrust"]);
    }
  });

  it("keeps thrusters, Olympic lifts and Turkish get-ups eligible", () => {
    for (const id of ["thruster", "snatch", "clean_and_jerk", "turkish_get_up"]) {
      expect(isLoadedStrength(getMovementOrThrow(id))).toBe(true);
    }
  });

  it("falls back to bodyweight strength work, never cardio, without equipment", () => {
    for (let run = 0; run < 30; run += 1) {
      for (const { movement } of strength(3, EQUIPMENT_PRESETS.bodyweight).movements) {
        expect(movement?.modality).toBe("gymnastics");
        expect(movement?.tags).not.toContain("high_impact");
        expect(movement?.tags).not.toContain("plyometric");
      }
    }
  });
});

describe("programWorkout: Strength prescriptions", () => {
  it("programmes 5 × 5 at 75% with the Rx Pair as fallback", () => {
    const workout = programWorkout(
      { floor: { availableEquipment: EQUIPMENT_PRESETS.fullGym }, avoidedMuscles: new Set() },
      { format: WorkoutFormat.Strength, movementCount: 3 },
    );
    expect(workout.rounds).toBe(5);
    for (const prescription of workout.movements) {
      expect(prescription.reps).toBe(5);
      expect(prescription.percentOfMax).toBe(75);
      expect(prescription.rxLoad).toBeDefined();
    }
  });
});
