import { describe, expect, it } from "vitest";
import { createAthlete, Sex } from "../models/athlete";
import { Joint } from "../models/body";
import { Equipment } from "../models/equipment";
import {
  buildInjuryConstraints,
  ImpedimentCategory,
  ImpedimentSeverity,
  type Impediment,
} from "../models/impediment";
import { ScoreType, SessionBlockType, WorkoutFormat, type Workout } from "../models/workout";
import { getAllMovements, getMovementOrThrow } from "../movements";
import { replaceWorkoutMovement } from "../generator/edit-workout";
import { buildSession } from "../generator/session-builder";
import { generateWorkout } from "../generator/workout-generator";
import { personaliseWorkout } from "../personalisation";
import { generateOptionsSchema, workoutSchema } from "@/lib/validation";
import { cardioMinutes, getCardioMovements, parseCardioMinutes } from "./cardio";

const athlete = createAthlete("ath", "Test", Sex.Male, [Equipment.Rower]);
const kneeInjury: Impediment = {
  id: "imp",
  category: ImpedimentCategory.AcuteInjury,
  severity: ImpedimentSeverity.Moderate,
  affectedMuscles: [],
  affectedJoints: [Joint.Knees],
  description: "",
  startDate: "2026-01-01",
  constraints: buildInjuryConstraints(
    { muscles: [], joints: [Joint.Knees] },
    ImpedimentSeverity.Moderate,
  ),
};

function cardio(movementId?: string): Workout {
  return generateWorkout(athlete, {
    format: WorkoutFormat.Cardio,
    cardioMovementId: movementId,
    cardioMinutes: 45,
    heartRateZone: 2,
  });
}

describe("cardio movements", () => {
  it("covers running, biking and swimming, but not jump rope", () => {
    const ids = getCardioMovements().map(({ id }) => id);
    expect(ids).toEqual(expect.arrayContaining(["run", "walk", "bike", "swim", "row"]));
    expect(ids).not.toContain("double_under");
  });
});

describe("typed minutes", () => {
  it.each([
    ["45", 45],
    ["22.5", 23],
    ["200", 180],
    ["0", 1],
    ["-5", 1],
    ["", undefined],
    ["abc", undefined],
  ])("reads %j as %s", (text, minutes) => {
    expect(parseCardioMinutes(text)).toBe(minutes);
  });
});

describe("generating cardio", () => {
  it("prescribes one movement by time and zone", () => {
    const workout = cardio("run");
    expect(workout.movements).toHaveLength(1);
    expect(workout.movements[0]).toMatchObject({
      movementId: "run",
      duration: 2700,
      heartRateZone: 2,
    });
    expect(workout.movements[0].distance).toBeUndefined();
    expect(workout.scoreType).toBe(ScoreType.Cardio);
    expect(cardioMinutes(workout)).toBe(45);
  });

  it("lets the athlete choose a movement their equipment list doesn't cover", () => {
    expect(cardio("swim").movements[0].movementId).toBe("swim");
  });

  it("picks only from the athlete's equipment when left to choose", () => {
    for (let i = 0; i < 40; i++) {
      expect(["run", "walk", "row"]).toContain(cardio().movements[0].movementId);
    }
  });

  it("refuses a movement an impediment rules out", () => {
    expect(() =>
      generateWorkout(
        { ...athlete, impediments: [kneeInjury] },
        { format: WorkoutFormat.Cardio, cardioMovementId: "run" },
      ),
    ).toThrow();
  });

  it("never puts whole-workout movements into a WOD", () => {
    const equipped = createAthlete("all", "All", Sex.Male, Object.values(Equipment));
    for (let i = 0; i < 60; i++) {
      const { movements } = generateWorkout(equipped, {
        format: WorkoutFormat.Chipper,
        movementCount: 10,
      });
      for (const { movementId } of movements) {
        expect(getMovementOrThrow(movementId).tags).not.toContain("steady_cardio");
      }
    }
  });

  it("survives validation on the way to the server", () => {
    const { movement: _movement, ...prescription } = cardio("run").movements[0];
    const workout = { ...cardio("run"), movements: [prescription] };
    expect(workoutSchema.parse(workout).movements[0].heartRateZone).toBe(2);
    expect(
      generateOptionsSchema.safeParse({ format: "cardio", heartRateZone: 6 }).success,
    ).toBe(false);
  });
});

describe("swapping cardio", () => {
  it("replaces cardio only with cardio, keeping the time and zone", () => {
    const everything = new Set(Object.values(Equipment));
    for (const { id } of getCardioMovements()) {
      const { workout } = personaliseWorkout(cardio(id), {
        sex: Sex.Male,
        equipment: everything,
        impediments: [],
        optedOutMovements: new Set([id]),
      });
      const [swapped] = workout.movements;
      expect(swapped.movementId).not.toBe(id);
      expect(getCardioMovements().map((m) => m.id)).toContain(swapped.movementId);
      expect(swapped).toMatchObject({ duration: 2700, heartRateZone: 2 });
      expect(swapped.calories ?? swapped.distance).toBeUndefined();
    }
  });

  it("does not hand a WOD a walk or a swim", () => {
    const noCardio = new Set(
      getAllMovements()
        .filter((m) => ["run", "row", "bike_erg", "assault_bike"].includes(m.id))
        .map((m) => m.id),
    );
    const { workout } = personaliseWorkout(
      {
        ...cardio("run"),
        format: WorkoutFormat.ForTime,
        movements: [{ movementId: "run", distance: 400 }],
      },
      {
        sex: Sex.Male,
        equipment: new Set(Object.values(Equipment)),
        impediments: [],
        optedOutMovements: noCardio,
      },
    );
    expect(getMovementOrThrow(workout.movements[0].movementId).tags).not.toContain("steady_cardio");
  });

  it("keeps the time and zone through a hand edit", () => {
    const edited = replaceWorkoutMovement(cardio("run"), 0, getMovementOrThrow("row"), Sex.Male);
    expect(edited.name).toBe("CARDIO: Row");
    expect(edited.movements[0]).toMatchObject({ movementId: "row", duration: 2700, heartRateZone: 2 });
    expect(edited.movements[0].calories).toBeUndefined();
  });
});

describe("cardio in a session", () => {
  it("adds a finisher after the lifting and counts its time", () => {
    const strength = generateWorkout(
      createAthlete("a", "A", Sex.Male, [Equipment.Barbell, Equipment.Plates, Equipment.SquatRack]),
      { format: WorkoutFormat.Strength },
    );
    const { session } = buildSession(athlete, { workout: strength, finisher: cardio("run") });
    expect(session.blocks.map(({ type }) => type)).toEqual([
      SessionBlockType.WarmUp,
      SessionBlockType.Metcon,
      SessionBlockType.Cardio,
      SessionBlockType.CoolDown,
    ]);
    expect(session.blocks[2].durationMinutes).toBe(45);
    expect(session.totalDurationMinutes).toBe(
      session.blocks.reduce((sum, block) => sum + block.durationMinutes, 0),
    );
  });

  it("runs a standalone cardio workout for its prescribed time", () => {
    const { session } = buildSession(athlete, { workout: cardio("run") });
    expect(session.blocks[1]).toMatchObject({ type: SessionBlockType.Cardio, durationMinutes: 45 });
  });
});
