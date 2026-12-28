// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ScoreType, WorkoutFormat, type Workout } from "@/lib/domain/models/workout";
import type { WorkoutResult } from "@/lib/domain/models/workout-result";
import { click, render, type, unmount } from "../../test/render";
import { EditResultPane } from "./edit-result-pane";

const actions = vi.hoisted(() => ({ updateResultAction: vi.fn() }));
vi.mock("@/lib/actions/training", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

beforeEach(() => void actions.updateResultAction.mockReset().mockResolvedValue({ prs: [] }));
afterEach(unmount);

const amrap: Workout = {
  id: "wod",
  name: "AMRAP",
  format: WorkoutFormat.AMRAP,
  movements: [{ movementId: "push_up", reps: 10 }],
  scoreType: ScoreType.RoundsAndReps,
  isBenchmark: false,
};
const logged = (patch: Partial<WorkoutResult> = {}): WorkoutResult => ({
  id: "res",
  athleteId: "ath",
  workoutId: "wod",
  performedAt: "2026-06-09T18:42:07.123Z",
  scoreType: ScoreType.RoundsAndReps,
  roundsCompleted: 7,
  partialReps: 3,
  rpe: 8,
  rx: true,
  movementResults: [{ movementId: "push_up", sets: 7, reps: 10, rx: true }],
  loadFeedback: [],
  notes: "Hot",
  ...patch,
});

const open = (result: WorkoutResult, workout = amrap) =>
  render(<EditResultPane workout={workout} result={result} onClose={() => {}} />);
const field = (index: number) => document.querySelectorAll<HTMLInputElement>("aside input")[index];
/** As the server receives it: undefined fields are dropped. */
const saved = () => JSON.parse(JSON.stringify(actions.updateResultAction.mock.calls[0][1]));
const editable = ({ id: _id, athleteId: _athlete, workoutId: _workout, ...rest }: WorkoutResult) => rest;

describe("editing a result", () => {
  it.each<[string, WorkoutResult, Workout]>([
    ["an AMRAP", logged(), amrap],
    [
      "an older AMRAP without sets or feedback",
      logged({ loadFeedback: undefined, movementResults: [{ movementId: "push_up", reps: 10, rx: true }] }),
      amrap,
    ],
    [
      "strength with feedback",
      logged({
        scoreType: ScoreType.Load,
        roundsCompleted: undefined,
        partialReps: undefined,
        peakLoad: 185,
        movementResults: [{ movementId: "back_squat", sets: 3, reps: 5, load: 185, rx: true }],
        loadFeedback: [{ movementId: "back_squat", feedback: "too_heavy" }],
      }),
      { ...amrap, format: WorkoutFormat.Strength, scoreType: ScoreType.Load, movements: [{ movementId: "back_squat" }] },
    ],
    [
      "cardio",
      logged({
        scoreType: ScoreType.Cardio,
        roundsCompleted: undefined,
        partialReps: undefined,
        timeSeconds: 2712,
        totalDistance: 8047,
        averageHeartRate: 128,
        movementResults: [{ movementId: "run", duration: 2712, distance: 8047, heartRateZone: 2, rx: true }],
      }),
      { ...amrap, format: WorkoutFormat.Cardio, scoreType: ScoreType.Cardio, movements: [{ movementId: "run" }] },
    ],
  ])("saves %s back unchanged", async (_name, result, workout) => {
    await open(result, workout);
    await click("Save changes");
    expect(saved()).toEqual(JSON.parse(JSON.stringify(editable(result))));
  });

  it("carries corrected rounds into the sets, also when no score was logged", async () => {
    await open(logged({ roundsCompleted: undefined, partialReps: undefined, movementResults: [{ movementId: "push_up", reps: 10, rx: true }] }));
    await type(field(1), "8");
    await click("Save changes");
    expect(saved()).toMatchObject({ roundsCompleted: 8, movementResults: [{ sets: 8 }] });
  });

  it("refuses a date in the future", async () => {
    await open(logged());
    await type(field(0), "2999-01-01");
    await click("Save changes");
    expect(actions.updateResultAction).not.toHaveBeenCalled();
  });
});
