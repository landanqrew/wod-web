import { describe, expect, it } from "vitest";
import { ScoreType, WorkoutFormat, type Workout } from "../models/workout";
import {
  createMovementLine,
  duplicateLine,
  impliedSets,
  linesFromWorkout,
  linesToResults,
} from "./movement-lines";

const workout = (overrides: Partial<Workout>): Workout => ({
  id: "wod_1",
  name: "Test",
  format: WorkoutFormat.AMRAP,
  movements: [],
  scoreType: ScoreType.RoundsAndReps,
  isBenchmark: false,
  ...overrides,
});

describe("movement lines", () => {
  it.each([
    ["push_up", "reps", false],
    ["back_squat", "reps", true],
    ["assault_bike", "calories", false],
    ["run", "distance", false],
    ["plank", "duration", false],
    ["farmers_carry", "distance", true],
  ])("asks %s for %s", (movementId, measure, takesLoad) => {
    expect(createMovementLine(movementId)).toMatchObject({ measure, takesLoad });
  });

  it("starts from the prescription and saves edits in the movement's own unit", () => {
    const lines = linesFromWorkout(
      workout({
        movements: [
          { movementId: "push_up", reps: 15 },
          { movementId: "row", calories: 12 },
          { movementId: "plank", duration: 90 },
        ],
      }),
    );
    expect(lines.map(({ amount }) => amount)).toEqual(["15", "12", "1:30"]);

    lines[0].amount = "20";
    expect(linesToResults(lines, true)).toEqual([
      { movementId: "push_up", reps: 20, rx: true },
      { movementId: "row", calories: 12, rx: true },
      { movementId: "plank", duration: 90, rx: true },
    ]);
  });

  it("prefills a strength workout's sets", () => {
    const [line] = linesFromWorkout(
      workout({
        format: WorkoutFormat.Strength,
        rounds: 5,
        movements: [{ movementId: "back_squat", reps: 5, load: 185 }],
      }),
    );
    expect(line).toMatchObject({ sets: "5", amount: "5", load: "185" });
  });

  it("duplicates a line below itself so each copy can change alone", () => {
    const lines = [
      createMovementLine("back_squat", { reps: 5, load: 185 }, 3),
      createMovementLine("push_up", { reps: 10 }),
    ];
    const copied = duplicateLine(lines, lines[0].key);
    copied[1] = { ...copied[1], load: "205", amount: "3" };

    expect(new Set(copied.map(({ key }) => key)).size).toBe(3);
    expect(linesToResults(copied, true)).toMatchObject([
      { movementId: "back_squat", sets: 3, reps: 5, load: 185 },
      { movementId: "back_squat", sets: 3, reps: 3, load: 205 },
      { movementId: "push_up", reps: 10 },
    ]);
  });

  it("counts every round when sets are left blank, unless the athlete says otherwise", () => {
    expect(impliedSets(WorkoutFormat.RoundsForTime, { rounds: 5 })).toBe(5);
    expect(impliedSets(WorkoutFormat.AMRAP, { roundsCompleted: 7 })).toBe(7);
    expect(impliedSets(WorkoutFormat.ForTime, { rounds: 5 })).toBeUndefined();

    const blank = createMovementLine("push_up", { reps: 10 });
    const results = linesToResults([blank, { ...blank, sets: "2" }], true, 5);
    expect(results.map(({ sets }) => sets)).toEqual([5, 2]);
  });

  it.each([
    [{ amount: "2.5" }, /reps/],
    [{ sets: "0" }, /sets/],
    [{ sets: "-1" }, /sets/],
  ])("refuses unreadable input %o", (patch, message) => {
    const line = { ...createMovementLine("push_up", { reps: 10 }), ...patch };
    expect(() => linesToResults([line], true)).toThrow(message);
  });

  it("refuses an unreadable time instead of dropping it", () => {
    const line = { ...createMovementLine("plank"), amount: "a while" };
    expect(() => linesToResults([line], true)).toThrow(/m:ss/);
  });
});
