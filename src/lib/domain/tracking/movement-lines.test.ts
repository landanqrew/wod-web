import { describe, expect, it } from "vitest";
import { movementResultVolume } from "./movement-results";
import { ScoreType, WorkoutFormat, type Workout } from "../models/workout";
import {
  createMovementLine,
  createPickedLine,
  duplicateLine,
  impliedSets,
  linesFromResults,
  linesFromWorkout,
  linesToResults,
  retimeLines,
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

  it("reopens a logged result and saves it back unchanged", () => {
    const logged = [
      { movementId: "back_squat", sets: 3, reps: 5, load: 185.5, rx: true },
      { movementId: "back_squat", sets: 1, reps: 0, load: 225, rx: true },
      { movementId: "row", sets: 4, distance: 500, rx: true },
      { movementId: "push_up", duration: 45, rx: true },
      { movementId: "run", reps: 3, rx: true },
      { movementId: "burpee", rx: true },
    ];
    // JSON drops the undefined keys, as saving does.
    const saved = JSON.parse(JSON.stringify(linesToResults(linesFromResults(logged), true)));
    expect(saved).toEqual(logged);
  });

  it("lets reopened sets follow a corrected number of rounds, except typed ones", () => {
    const lines = linesFromResults(
      [
        { movementId: "push_up", sets: 7, reps: 10, rx: true },
        { movementId: "pull_up", sets: 3, reps: 5, rx: true },
      ],
      7,
    );
    expect(linesToResults(lines, true, 8).map(({ sets }) => sets)).toEqual([8, 3]);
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

  describe("lines prefilled from interval timing", () => {
    const before = { rounds: 4, workInterval: 240 };
    const after = { rounds: 5, workInterval: 180 };

    it("follow a change of timing, whichever was chosen first", () => {
      const row = createPickedLine("row", before);
      expect(retimeLines([row], before, after)).toMatchObject([
        { key: row.key, sets: "5", measure: "duration", amount: "3:00" },
      ]);
      const blank = createPickedLine("row");
      expect(retimeLines([blank], undefined, before)).toMatchObject([{ sets: "4", amount: "4:00" }]);
      expect(retimeLines([row], before, undefined)).toMatchObject([
        { sets: "", measure: "calories", amount: "" },
      ]);
    });

    it("survive the field being cleared while typing", () => {
      const cleared = { ...before, workInterval: 0 };
      const lines = retimeLines([createPickedLine("row", before)], before, cleared);
      expect(retimeLines(lines, cleared, after)).toMatchObject([{ sets: "5", amount: "3:00" }]);
    });

    it("leave hand-edited lines and lifts alone", () => {
      const lines = [
        { ...createPickedLine("row", before), measure: "distance" as const, amount: "1100" },
        createPickedLine("push_up", before),
      ];
      expect(retimeLines(lines, before, after)).toMatchObject([
        { sets: "4", measure: "distance", amount: "1100" },
        { sets: "", measure: "reps", amount: "" },
      ]);
    });
  });

  it("logs a timed lift by time without inventing volume", () => {
    const line = createMovementLine("thruster", { duration: 240, load: 95 }, 4);
    expect(line).toMatchObject({ measure: "duration", amount: "4:00", measures: ["reps", "duration"] });
    const [result] = linesToResults([line], true);
    expect(result).toMatchObject({ sets: 4, duration: 240, load: 95 });
    expect(movementResultVolume(result)).toBe(0);
    expect(movementResultVolume({ movementId: "farmers_carry", load: 50, sets: 2, duration: 30, rx: true })).toBe(100);
  });
});
