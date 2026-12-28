// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Sex } from "@/lib/domain/models/athlete";
import { ScoreType, WorkoutFormat, type Workout } from "@/lib/domain/models/workout";
import type { SegmentPlan } from "@/lib/domain/generator/workout-generator";
import { buttons, click, render, unmount } from "../../../../test/render";
import { GenerateClient } from "./generate-client";

const actions = vi.hoisted(() => ({ generateSegmentsAction: vi.fn(), logResultAction: vi.fn() }));
vi.mock("@/lib/actions/training", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

let made = 0;
const generated = (): Workout => ({
  id: `wod_${++made}`,
  name: `Workout ${made}`,
  format: WorkoutFormat.AMRAP,
  movements: [],
  scoreType: ScoreType.None,
  isBenchmark: false,
});
const fromPlans = async (plans: SegmentPlan[]) =>
  plans.map((plan) => ("workout" in plan ? plan.workout : generated()));
const loggedGroups = () =>
  actions.logResultAction.mock.calls.map(([input]) => input.sessionGroupId);

beforeEach(async () => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: false });
  actions.generateSegmentsAction.mockReset().mockImplementation(fromPlans);
  actions.logResultAction.mockReset().mockResolvedValue({ prs: [] });
  await render(
    <GenerateClient
      benchmarks={[]}
      constraintNote={null}
      defaultDuration={60}
      athleteSex={Sex.Male}
      allowedMovementIds={[]}
      cardioMovementIds={[]}
      optedOutCount={0}
    />,
  );
});
afterEach(unmount);

it("links a Segment added after the first was logged", async () => {
  await click("Generate workout");
  await click("Log result");
  await click("Save result");
  await click("Add segment");
  await click("Generate new segments");
  await click("Log session");
  await click("Save result");
  const [first, second] = loggedGroups();
  expect(first).toBeTruthy();
  expect(second).toBe(first);
});

it("links the Segment left after a logged one is removed, even once regenerated", async () => {
  await click("Add segment");
  await click("Generate workout");
  await click("Log");
  await click("Save result");
  await click("Remove segment 1");
  await click("Regenerate");
  await click("Log result");
  await click("Save result");
  const [first, second] = loggedGroups();
  expect(second).toBe(first);
});

it("starts a new session once a lone workout has been logged", async () => {
  await click("Generate workout");
  await click("Log result");
  await click("Save result");
  await click("Generate again");
  await click("Log result");
  await click("Save result");
  const [first, second] = loggedGroups();
  expect(second).not.toBe(first);
});

it("holds off logging and editing while a Segment regenerates", async () => {
  await click("Add segment");
  await click("Generate workout");
  let finish = () => {};
  actions.generateSegmentsAction.mockImplementation(
    (plans: SegmentPlan[]) =>
      new Promise((resolve) => {
        finish = () => resolve(fromPlans(plans));
      }),
  );
  await click("Regenerate", 1);
  const held = [...buttons("Log"), ...buttons("Log session"), ...buttons("Edit movements")];
  expect(held.length).toBeGreaterThan(0);
  expect(held.every(({ disabled }) => disabled)).toBe(true);
  await act(async () => finish());
  expect(buttons("Log")[0].disabled).toBe(false);
});
