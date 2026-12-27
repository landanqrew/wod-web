import { describe, expect, it } from "vitest";
import { formatScore, intervalLine, prescriptionLine } from "@/lib/format";
import { buildPastWorkoutLog } from "@/lib/training/past-workout";
import {
  generateOptionsSchema,
  pastWorkoutSchema,
  programmedWorkoutSchema,
  type PastWorkoutInput,
} from "@/lib/validation";
import { IntervalPreset, isSustainedCardio, NORWEGIAN_4X4_DESCRIPTION } from "./intervals";
import { replaceWorkoutMovement } from "./generator/edit-workout";
import { generateWorkout } from "./generator/workout-generator";
import { createAthlete, Sex } from "./models/athlete";
import { Equipment } from "./models/equipment";
import { ScoreType, WorkoutFormat, type Workout } from "./models/workout";
import type { WorkoutResult } from "./models/workout-result";
import { getMovementOrThrow } from "./movements";
import { personaliseWorkout } from "./personalisation";
import { programWorkout, type ProgramOptions } from "./programming";
import {
  applyNorwegian4x4,
  changeProgrammedWorkoutFormat,
  createManualProgrammedWorkout,
  updateProgrammedTiming,
} from "./programming/manual-workout";
import { linesFromWorkout } from "./tracking/movement-lines";

const NORWEGIAN = {
  format: WorkoutFormat.Interval,
  intervalPreset: IntervalPreset.Norwegian4x4,
};

function program(options: Partial<ProgramOptions> = {}, equipment = Object.values(Equipment)) {
  return programWorkout(
    { floor: { availableEquipment: new Set(equipment) }, avoidedMuscles: new Set() },
    { ...NORWEGIAN, ...options },
  );
}

const rowing: Workout = {
  ...applyNorwegian4x4(createManualProgrammedWorkout()),
  movements: [{ movementId: "row", duration: 240 }],
};

describe("programming a Norwegian 4x4", () => {
  it("is one cardio movement for 4 × 4:00 on / 3:00 off, timed and unscored", () => {
    for (let attempt = 0; attempt < 25; attempt++) {
      const workout = program({ movementCount: 5 });
      expect(workout).toMatchObject({
        rounds: 4,
        workInterval: 240,
        restInterval: 180,
        estimatedDuration: 28,
        scoreType: ScoreType.None,
        description: NORWEGIAN_4X4_DESCRIPTION,
      });
      expect(workout.name).toMatch(/^NORWEGIAN 4X4: /);
      expect(workout.movements).toHaveLength(1);
      const [{ movement, ...line }] = workout.movements;
      expect(isSustainedCardio(line.movementId)).toBe(true);
      expect(line).toEqual({ movementId: movement!.id, duration: 240 });
    }
  });

  it("uses only what the floor has", () => {
    expect(program({}, [Equipment.None]).movements[0].movementId).toBe("run");
  });

  it("refuses to substitute a non-cardio movement when no cardio is available", () => {
    expect(() => program({ excludeMovements: ["run"] }, [Equipment.None, Equipment.Barbell])).toThrow(
      /Norwegian 4x4/,
    );
  });

  it("follows edited timing without keeping the 4x4 name", () => {
    const workout = program({ rounds: 5, workInterval: 180, restInterval: 0 });
    expect(workout).toMatchObject({ rounds: 5, restInterval: 0, estimatedDuration: 15 });
    expect(workout.movements[0].duration).toBe(180);
    expect(workout.name).toMatch(/^INTERVAL: /);
  });
});

it("applies custom timing to an ordinary interval and leaves its movements mixed", () => {
  const workout = program({ intervalPreset: undefined, rounds: 6, workInterval: 90, restInterval: 30 });
  expect(workout).toMatchObject({ rounds: 6, workInterval: 90, restInterval: 30, estimatedDuration: 12 });
  expect(workout.movements).toHaveLength(2);
  expect(workout.description).toBeUndefined();
});

describe("generate options", () => {
  const accepts = (options: object) => generateOptionsSchema.safeParse(options).success;

  it("accepts interval timing and the preset on Interval only", () => {
    expect(accepts({ ...NORWEGIAN, rounds: 4, workInterval: 240, restInterval: 0 })).toBe(true);
    expect(accepts({ ...NORWEGIAN, format: WorkoutFormat.AMRAP })).toBe(false);
    expect(accepts({ format: WorkoutFormat.AMRAP, workInterval: 240 })).toBe(false);
  });

  it.each([{ workInterval: 0 }, { restInterval: -1 }, { workInterval: 3601 }, { intervalPreset: "nope" }])(
    "rejects %o",
    (patch) => expect(accepts({ format: WorkoutFormat.Interval, ...patch })).toBe(false),
  );

  it("caps the total at what a saved workout can last", () => {
    const hour = { format: WorkoutFormat.Interval, workInterval: 3600, restInterval: 0 };
    expect(accepts({ ...hour, rounds: 5 })).toBe(true);
    expect(accepts({ ...hour, rounds: 6 })).toBe(false);
  });
});

describe("replacing a timed effort", () => {
  it("keeps the time and the name when an athlete swaps cardio", () => {
    const edited = replaceWorkoutMovement(rowing, 0, getMovementOrThrow("bike_erg"), Sex.Male);
    expect(edited.name).toBe("NORWEGIAN 4X4: Bike Erg");
    expect(edited.movements[0]).toMatchObject({ duration: 240 });
    expect(edited.movements[0].calories).toBeUndefined();
  });

  it("keeps the time when Personalisation substitutes for missing equipment", () => {
    const { workout } = personaliseWorkout(rowing, {
      sex: Sex.Female,
      equipment: new Set([Equipment.None]),
      impediments: [],
      optedOutMovements: new Set(),
    });
    const [line] = workout.movements;
    expect(line.movementId).not.toBe("row");
    expect(line.duration).toBe(240);
    expect([line.reps, line.distance, line.calories]).toEqual([undefined, undefined, undefined]);
  });

  it("still gives an untimed interval its usual quantity", () => {
    const untimed = { ...rowing, movements: [{ movementId: "row", calories: 15 }] };
    const edited = replaceWorkoutMovement(untimed, 0, getMovementOrThrow("run"), Sex.Male);
    expect(edited.movements[0]).toMatchObject({ distance: 400 });
    expect(edited.movements[0].duration).toBeUndefined();
  });
});

it("treats a plank as a hold, not an effort that fills the interval", () => {
  const plank = { ...rowing, workInterval: 30, movements: [{ movementId: "plank", duration: 30 }] };
  const edited = replaceWorkoutMovement(plank, 0, getMovementOrThrow("burpee"), Sex.Male);
  expect(edited.movements[0]).toMatchObject({ reps: 10 });
  expect(edited.movements[0].duration).toBeUndefined();
  expect(updateProgrammedTiming(plank, "workInterval", 60).movements[0].duration).toBe(30);
});

it("shows heart-rate guidance only while the timed effort is cardio", () => {
  const lift = replaceWorkoutMovement(rowing, 0, getMovementOrThrow("thruster"), Sex.Male);
  expect(lift.description).toBeUndefined();
  const cardio = replaceWorkoutMovement(lift, 0, getMovementOrThrow("run"), Sex.Male);
  expect(cardio.description).toBe(NORWEGIAN_4X4_DESCRIPTION);
});

it("respects opt-outs and equipment in solo generation", () => {
  const athlete = {
    ...createAthlete("a", "A", Sex.Male, []),
    equipment: new Set([Equipment.None, Equipment.Rower]),
    optedOutMovements: new Set(["run"]),
  };
  expect(generateWorkout(athlete, NORWEGIAN).movements[0]).toMatchObject({
    movementId: "row",
    duration: 240,
  });
});

describe("a Coach's draft", () => {
  it("fills in a server-valid 4x4 without renaming a named workout", () => {
    expect(programmedWorkoutSchema.safeParse(rowing).success).toBe(true);
    expect(rowing.name).toBe("Norwegian 4x4");
    expect(applyNorwegian4x4({ ...rowing, name: "Tuesday engine" }).name).toBe("Tuesday engine");
  });

  it("keeps the effort and duration in step with edited timing", () => {
    expect(updateProgrammedTiming(rowing, "workInterval", 180)).toMatchObject({
      movements: [{ movementId: "row", duration: 180 }],
      estimatedDuration: 24,
    });
  });

  it("keeps its automatic name only while it is a 4x4", () => {
    const five = updateProgrammedTiming(rowing, "rounds", 5);
    expect(five.name).toBe("Untitled workout");
    expect(updateProgrammedTiming(five, "rounds", 4).name).toBe("Norwegian 4x4");
    expect(changeProgrammedWorkoutFormat(rowing, WorkoutFormat.AMRAP).name).toBe("Untitled workout");
    expect(updateProgrammedTiming({ ...rowing, name: "Engine" }, "rounds", 5).name).toBe("Engine");
  });

  it("drops the 4x4 guidance when the format changes", () => {
    const amrap = changeProgrammedWorkoutFormat(rowing, WorkoutFormat.AMRAP);
    expect(amrap.description).toBeUndefined();
    expect(amrap.estimatedDuration).toBeUndefined();
  });
});

describe("logging a 4x4", () => {
  const past: PastWorkoutInput = {
    performedAt: "2026-06-09T12:00:00.000Z",
    format: WorkoutFormat.Interval,
    intervalPreset: IntervalPreset.Norwegian4x4,
    rounds: 4,
    workInterval: 240,
    restInterval: 180,
    rpe: 9,
    notes: "1:52/500m",
    rx: true,
    movementResults: [{ movementId: "row", sets: 4, duration: 240, rx: true }],
  };

  it("starts from four 4:00 efforts", () => {
    expect(linesFromWorkout(rowing)).toMatchObject([{ sets: "4", measure: "duration", amount: "4:00" }]);
  });

  it("stores a past one as completed, with RPE and notes instead of a score", () => {
    const log = buildPastWorkoutLog(past, "wod_past");
    expect(log).toMatchObject({ scoreType: ScoreType.None, rpe: 9, notes: "1:52/500m" });
    expect(log).not.toHaveProperty("intervalPreset");
    expect(log.workout?.name).toBe("NORWEGIAN 4X4: Row");
    expect(formatScore({ scoreType: ScoreType.None } as WorkoutResult)).toBe("Completed");
  });

  it("still scores other past intervals by reps", () => {
    const log = buildPastWorkoutLog({ ...past, intervalPreset: undefined, workInterval: 60 }, "wod_past");
    expect(log.scoreType).toBe(ScoreType.Reps);
  });
});

it("accepts a past effort longer than an hour", () => {
  expect(
    pastWorkoutSchema.safeParse({
      performedAt: "2026-06-09T12:00:00.000Z",
      format: WorkoutFormat.Interval,
      rounds: 1,
      workInterval: 5400,
      restInterval: 0,
      rx: true,
      movementResults: [{ movementId: "run", duration: 5400, rx: true }],
    }).success,
  ).toBe(true);
});

it("writes interval timing on one line", () => {
  expect(intervalLine(rowing)).toBe("4 × 4:00 on / 3:00 off");
  expect(intervalLine({ rounds: 5 })).toBeUndefined();
});

it("writes long efforts as minutes", () => {
  expect(prescriptionLine({ movementId: "row", duration: 240 })).toBe("4:00 Row");
  expect(prescriptionLine({ movementId: "plank", duration: 30 })).toBe("30s Plank Hold");
});
