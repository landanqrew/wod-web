// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MembershipRole } from "@/lib/domain/models/gym";
import type { ProgrammedWorkout } from "@/lib/domain/models/programmed-workout";
import { ScoreType, WorkoutFormat } from "@/lib/domain/models/workout";
import { buttons, click, render, selectOffering, type, unmount } from "../../../../test/render";
import { ClassesClient } from "./classes-client";

const generateGymDayAction = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => {
  const router = { refresh: vi.fn(), push: vi.fn() };
  return { useRouter: () => router };
});
vi.mock("@/lib/actions/training", () => ({}));
vi.mock("@/lib/actions/programmed-workout", () => ({
  generateGymDayAction,
  programGymDayAction: vi.fn(),
  programGymDayFromSourceAction: vi.fn(),
  removeSessionSegmentAction: vi.fn(),
  updateSessionProgrammedWorkoutAction: vi.fn(),
}));

const segment = (segmentIndex: number) =>
  ({
    id: `programmed_${segmentIndex}`,
    classSessionId: "session",
    segmentIndex,
    workout: {
      id: `wod_${segmentIndex}`,
      name: `Workout ${segmentIndex + 1}`,
      format: WorkoutFormat.AMRAP,
      movements: [],
      scoreType: ScoreType.RoundsAndReps,
      isBenchmark: false,
    },
  }) as unknown as ProgrammedWorkout;

function page(segmentCount: number) {
  return (
    <ClassesClient
      gyms={[
        { id: "gym", name: "Gym", recoveryWindowHours: 0, membershipRole: MembershipRole.Coach, floor: [] },
      ]}
      upcomingSessions={[
        {
          id: "session",
          classId: "class",
          className: "Evening",
          gymId: "gym",
          gymName: "Gym",
          startsAt: new Date(Date.now() + 86_400_000),
          localDate: "2099-01-01",
          timeZone: "UTC",
          coachName: null,
          capacity: 10,
          cancelled: false,
          reservationCount: 0,
          reserved: false,
          workoutPosted: true,
          resultLogged: false,
        },
      ]}
      programmedWorkoutsBySession={{
        session: Array.from({ length: segmentCount }, (_, index) => segment(index)),
      }}
      assignedWorkoutsBySession={{}}
      fatigueAdviceBySession={{}}
      classesByGym={{}}
      coachesByGym={{}}
      movementOptionsBySession={{}}
      libraryWorkoutsByGym={{}}
      globalBenchmarks={[]}
    />
  );
}

beforeEach(() => {
  generateGymDayAction
    .mockReset()
    .mockResolvedValue({ recoveringMuscles: [], warningMuscles: [], stationWarnings: [] });
});
afterEach(unmount);

it("asks which Segment to write once the day is full, instead of replacing the first", async () => {
  await render(page(3));
  await type(selectOffering("append"), "append");
  await click("Generate from floor");
  expect(generateGymDayAction.mock.calls[0][3]).toBe("append");

  await render(page(4));
  expect(buttons("Generate from floor")[0].disabled).toBe(true);
  expect(buttons("Write by hand")[0].disabled).toBe(true);

  await type(selectOffering("3"), "3");
  await click("Generate from floor");
  expect(generateGymDayAction.mock.calls[1][3]).toBe(3);
});
