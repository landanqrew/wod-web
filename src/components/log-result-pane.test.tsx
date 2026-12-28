// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ScoreType, WorkoutFormat, type Workout } from "@/lib/domain/models/workout";
import { DifficultyTier } from "@/lib/domain/models/movement";
import { click, render, type, unmount } from "../../test/render";
import { LogResultPane, type LoggableSegment } from "./log-result-pane";

const actions = vi.hoisted(() => ({
  logResultAction: vi.fn(),
  logAssignedWorkoutResultAction: vi.fn(),
}));
vi.mock("@/lib/actions/training", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const workout = (id: string): Workout => ({
  id,
  name: id,
  format: WorkoutFormat.Strength,
  movements: [{ movementId: "back_squat", reps: 5, load: 100 }],
  rounds: 5,
  scoreType: ScoreType.Load,
  isBenchmark: false,
});
/** New objects every time, as a page refresh delivers them. */
const classSegments = (logged: boolean[] = [false, false]): LoggableSegment[] => [
  { id: "assigned_1", workout: workout("first"), logged: logged[0] },
  { id: "assigned_2", workout: workout("second"), logged: logged[1] },
];
const field = (selector: string, index = 0) =>
  document.querySelectorAll<HTMLInputElement>(`aside ${selector}`)[index];

beforeEach(() => {
  actions.logResultAction.mockReset().mockResolvedValue({ prs: [] });
  actions.logAssignedWorkoutResultAction.mockReset().mockResolvedValue({ prs: [] });
});
afterEach(unmount);

describe("logging a class", () => {
  it("keeps what was typed when one Segment saves and the next fails", async () => {
    const selection = [0, 1];
    const pane = (segments: LoggableSegment[]) => (
      <LogResultPane selection={selection} onClose={() => {}} segments={segments} classSessionId="class" />
    );
    await render(pane(classSegments()));
    await type(field("textarea", 1), "felt heavy");
    actions.logAssignedWorkoutResultAction
      .mockResolvedValueOnce({ prs: [] })
      .mockRejectedValueOnce(new Error("offline"));
    await click("Save 2 results");
    expect(field("textarea").value).toBe("felt heavy");

    await render(pane(classSegments([true, false])));
    expect(field("textarea").value).toBe("felt heavy");

    await click("Save result");
    expect(
      actions.logAssignedWorkoutResultAction.mock.calls.map(([, input]) => input.assignedWorkoutId),
    ).toEqual(["assigned_1", "assigned_2", "assigned_2"]);
  });

  it("starts over when a coach changed the Segment", async () => {
    const selection = [1];
    const pane = (segments: LoggableSegment[]) => (
      <LogResultPane selection={selection} onClose={() => {}} segments={segments} classSessionId="class" />
    );
    await render(pane(classSegments()));
    await type(field("textarea"), "old");
    const changed = classSegments();
    changed[1].workout.rounds = 3;
    await render(pane(changed));
    expect(field("textarea").value).toBe("");
  });
});

describe("logging solo", () => {
  it("links a lone result, in case the session gains a Segment later", async () => {
    await render(
      <LogResultPane
        selection={[0]}
        onClose={() => {}}
        segments={[{ id: "only", workout: workout("only"), persistWorkout: true }]}
        sessionGroupId="group"
      />,
    );
    await click("Save result");
    expect(actions.logResultAction).toHaveBeenCalledWith(
      expect.objectContaining({ sessionGroupId: "group", workoutId: "only" }),
    );
  });

  it("files a scaled benchmark under the benchmark, as scaled", async () => {
    await render(
      <LogResultPane
        selection={[0]}
        onClose={() => {}}
        segments={[
          {
            id: "only",
            workout: workout("benchmark_fran_scaled"),
            resultWorkoutId: "benchmark_fran",
            scalingTier: DifficultyTier.Intermediate,
          },
        ]}
      />,
    );
    await click("Save result");
    expect(actions.logResultAction).toHaveBeenCalledWith(
      expect.objectContaining({
        workoutId: "benchmark_fran",
        workout: undefined,
        rx: false,
        scalingTier: DifficultyTier.Intermediate,
      }),
    );
  });
});
