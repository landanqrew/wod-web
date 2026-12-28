"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { ChipToggle, FieldRow, Input, Select, Textarea } from "@/components/ui/field";
import { cancelClassSessionAction, createClassAction, updateClassAction } from "@/lib/actions/gym-class";
import { cancelReservationAction, reserveClassSessionAction } from "@/lib/actions/reservation";
import {
  generateGymDayAction,
  programGymDayAction,
  programGymDayFromSourceAction,
  removeSessionSegmentAction,
  updateSessionProgrammedWorkoutAction,
} from "@/lib/actions/programmed-workout";
import { overrideAssignedWorkoutAction } from "@/lib/actions/assigned-workout";
import { promoteLoadAdjustmentAction } from "@/lib/actions/load-adjustment";
import { getClassSessionRosterAction } from "@/lib/actions/roster";
import {
  saveGymLibraryWorkoutAction,
  updateGymLibraryWorkoutAction,
} from "@/lib/actions/gym-library";
import { MembershipRole, type Gym, type GymMember } from "@/lib/domain/models/gym";
import type { AssignedSegment } from "@/lib/data/assigned-workout";
import type { ProgrammedWorkout } from "@/lib/domain/models/programmed-workout";
import type { SegmentTarget } from "@/lib/training/programmed-workout";
import type { ClassSessionSummary, GymClass } from "@/lib/domain/models/gym-class";
import type { ClassSessionRoster } from "@/lib/domain/models/roster";
import type { GymLibraryWorkout } from "@/lib/domain/models/gym-library";
import { MAX_SEGMENTS, ScoreType, WorkoutFormat, type MovementPrescription, type Workout } from "@/lib/domain/models/workout";
import {
  applyNorwegian4x4,
  changeProgrammedWorkoutFormat,
  createManualProgrammedWorkout,
  updateProgrammedTiming,
} from "@/lib/domain/programming/manual-workout";
import type { WeeklyClassTime } from "@/lib/domain/scheduling/expand-class-schedule";
import { formatLabel, formatScore, intervalLine, prescriptionLine } from "@/lib/format";
import type { MuscleLoadAdvice } from "@/lib/domain/tracking/fatigue-tracker";
import { cn } from "@/lib/utils";
import { LogResultPane } from "@/components/log-result-pane";

// Cardio is for solo training for now.
const CLASS_FORMATS = Object.values(WorkoutFormat).filter((format) => format !== WorkoutFormat.Cardio);
const CLASS_SCORE_TYPES = Object.values(ScoreType).filter((type) => type !== ScoreType.Cardio);
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

type Draft = {
  id?: string;
  gymId: string;
  name: string;
  coachAthleteId: string;
  weeklyTimes: WeeklyClassTime[];
  timeZone: string;
  capacity: number;
};

type ProgrammingDraft = {
  gymId: string;
  sessionId?: string;
  localDate: string;
  /** The Segment being edited, when it's one session's rather than a whole gym-day's. */
  programmedWorkoutId?: string;
  /** The gym-day's Segment being written; null when only the Gym Library is. */
  target: SegmentTarget | null;
  workout: Workout;
  movementsJson: string;
  sourceWorkoutId?: string;
  libraryWorkoutId?: string;
};

type ProgrammingNumberField = "timeCap" | "rounds" | "workInterval" | "restInterval" | "emomMinutes";

type OverrideDraft = {
  sessionId: string;
  assignedWorkoutId: string;
  movementIndex: number;
  movementId: string;
  reps: string;
  load: string;
  duration: string;
  initial: {
    movementId: string;
    reps: string;
    load: string;
    duration: string;
  };
};

type PromotionPrompt = {
  sessionId: string;
  assignedWorkoutId: string;
  movementIndex: number;
  movementName: string;
  percent: number;
};

export function ClassesClient({
  gyms,
  upcomingSessions,
  programmedWorkoutsBySession,
  assignedWorkoutsBySession,
  fatigueAdviceBySession,
  classesByGym,
  coachesByGym,
  movementOptionsBySession,
  libraryWorkoutsByGym,
  globalBenchmarks,
}: {
  gyms: Gym[];
  upcomingSessions: ClassSessionSummary[];
  programmedWorkoutsBySession: Record<string, ProgrammedWorkout[] | undefined>;
  assignedWorkoutsBySession: Record<string, AssignedSegment[] | undefined>;
  fatigueAdviceBySession: Record<string, MuscleLoadAdvice[]>;
  classesByGym: Record<string, GymClass[]>;
  coachesByGym: Record<string, GymMember[]>;
  movementOptionsBySession: Record<string, Array<{ id: string; name: string; loadType: string; available: boolean }>>;
  libraryWorkoutsByGym: Record<string, GymLibraryWorkout[]>;
  globalBenchmarks: Workout[];
}) {
  const router = useRouter();
  const ownerGyms = gyms.filter(({ membershipRole }) => membershipRole === MembershipRole.Owner);
  const [selectedGymId, setSelectedGymId] = React.useState(gyms[0]?.id ?? "");
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [programmingDraft, setProgrammingDraft] = React.useState<ProgrammingDraft | null>(null);
  const [programmingDate, setProgrammingDate] = React.useState("");
  const [programmingTarget, setProgrammingTarget] = React.useState<SegmentTarget | null>(0);
  const [generateFormat, setGenerateFormat] = React.useState<WorkoutFormat>(WorkoutFormat.AMRAP);
  const [sourceSelection, setSourceSelection] = React.useState("");
  const [overrideDraft, setOverrideDraft] = React.useState<OverrideDraft | null>(null);
  const [promotionPrompt, setPromotionPrompt] = React.useState<PromotionPrompt | null>(null);
  const [logging, setLogging] = React.useState<{ sessionId: string; selection: number[] } | null>(
    null,
  );
  const [rosterSessionId, setRosterSessionId] = React.useState<string | null>(null);
  const [roster, setRoster] = React.useState<ClassSessionRoster | null>(null);
  const [pending, startTransition] = React.useTransition();
  const selectedGym = gyms.find(({ id }) => id === selectedGymId) ?? gyms[0];

  function refreshClasses() {
    setRosterSessionId(null);
    setRoster(null);
    router.refresh();
  }

  function toggleRoster(classSessionId: string) {
    if (rosterSessionId === classSessionId) {
      setRosterSessionId(null);
      setRoster(null);
      return;
    }
    startTransition(async () => {
      try {
        const nextRoster = await getClassSessionRosterAction(classSessionId);
        setRoster(nextRoster);
        setRosterSessionId(classSessionId);
      } catch {
        toast.error("Could not load that Coach Roster.");
      }
    });
  }

  function beginCreate() {
    const gym = ownerGyms.find(({ id }) => id === selectedGym?.id) ?? ownerGyms[0];
    if (!gym) return;
    const coach = coachesByGym[gym.id]?.[0];
    setDraft({
      gymId: gym.id,
      name: "",
      coachAthleteId: coach?.athleteId ?? "",
      weeklyTimes: [{ dayOfWeek: 1, localTime: "06:00" }],
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      capacity: 20,
    });
  }

  function beginEdit(gymClass: GymClass) {
    setDraft({
      id: gymClass.id,
      gymId: gymClass.gymId,
      name: gymClass.name,
      coachAthleteId: gymClass.coachAthleteId ?? "",
      weeklyTimes: gymClass.weeklyTimes,
      timeZone: gymClass.timeZone,
      capacity: gymClass.capacity,
    });
  }

  function save() {
    if (!draft) return;
    startTransition(async () => {
      try {
        if (draft.id) await updateClassAction(draft.id, draft);
        else await createClassAction(draft.gymId, draft);
        toast.success(draft.id ? "Class schedule updated" : "Class created");
        setSelectedGymId(draft.gymId);
        setDraft(null);
        refreshClasses();
      } catch {
        toast.error("Could not save the Class definition.");
      }
    });
  }

  function cancelSession(classSessionId: string) {
    startTransition(async () => {
      try {
        await cancelClassSessionAction(classSessionId);
        toast.success("Class Session cancelled");
        refreshClasses();
      } catch {
        toast.error("Could not cancel that Class Session.");
      }
    });
  }

  function toggleReservation(session: ClassSessionSummary) {
    startTransition(async () => {
      try {
        if (session.reserved) {
          let discardAssignedWorkout = false;
          if (assignedWorkoutsBySession[session.id]?.length) {
            discardAssignedWorkout = window.confirm(
              "Cancelling removes your Assigned Workout and any personal edits. Continue?",
            );
            if (!discardAssignedWorkout) return;
          }
          let result = await cancelReservationAction(session.id, discardAssignedWorkout);
          if (!result.cancelled) {
            discardAssignedWorkout = window.confirm(
              "A new Assigned Workout is now attached. Cancelling removes it and any personal edits. Continue?",
            );
            if (!discardAssignedWorkout) return;
            result = await cancelReservationAction(session.id, true);
          }
          if (!result.cancelled) throw new Error("Cancellation was not confirmed");
        } else await reserveClassSessionAction(session.id);
        toast.success(session.reserved ? "Reservation cancelled" : "Spot reserved");
        refreshClasses();
      } catch {
        toast.error("Could not update that Reservation. The Class may be full.");
      }
    });
  }

  function beginManualProgramming(localDate: string) {
    if (!selectedGym) return;
    const workout = createManualProgrammedWorkout();
    setProgrammingDraft({
      gymId: selectedGym.id,
      localDate,
      target: effectiveTarget,
      workout,
      movementsJson: JSON.stringify(workout.movements, null, 2),
    });
  }

  function beginFromSource(localDate: string) {
    if (!selectedGym || !sourceSelection) return;
    const source = [
      ...(libraryWorkoutsByGym[selectedGym.id] ?? [])
        .filter(({ sourceKind }) => sourceKind === "gym")
        .map(({ workout }) => workout),
      ...globalBenchmarks,
    ].find(({ id }) => id === sourceSelection);
    if (!source) return;
    setProgrammingDraft({
      gymId: selectedGym.id,
      localDate,
      target: effectiveTarget,
      sourceWorkoutId: source.id,
      workout: source,
      movementsJson: JSON.stringify(source.movements, null, 2),
    });
  }

  function beginLibraryEdit(workout: Workout) {
    if (!selectedGym) return;
    setProgrammingDraft({
      gymId: selectedGym.id,
      localDate: effectiveProgrammingDate,
      target: effectiveTarget,
      libraryWorkoutId: workout.id,
      workout,
      movementsJson: JSON.stringify(workout.movements, null, 2),
    });
  }

  function beginLibraryCreate() {
    if (!selectedGym) return;
    const workout = createManualProgrammedWorkout();
    setProgrammingDraft({
      gymId: selectedGym.id,
      localDate: effectiveProgrammingDate,
      target: effectiveTarget,
      workout,
      movementsJson: JSON.stringify(workout.movements, null, 2),
    });
  }

  function beginProgrammedWorkoutEdit(session: ClassSessionSummary, programmed: ProgrammedWorkout) {
    const { workout } = programmed;
    setProgrammingDraft({
      gymId: session.gymId,
      sessionId: session.id,
      localDate: session.localDate,
      programmedWorkoutId: programmed.id,
      target: programmed.segmentIndex,
      workout,
      movementsJson: JSON.stringify(
        workout.movements.map(({ movement: _movement, ...prescription }) => prescription),
        null,
        2,
      ),
    });
  }

  function saveProgrammedWorkout() {
    if (!programmingDraft || programmingDraft.target === null) return;
    const { sessionId, programmedWorkoutId, target } = programmingDraft;
    startTransition(async () => {
      try {
        const movements = JSON.parse(programmingDraft.movementsJson) as MovementPrescription[];
        const workout = { ...programmingDraft.workout, movements };
        const result = sessionId && programmedWorkoutId
          ? await updateSessionProgrammedWorkoutAction(sessionId, programmedWorkoutId, workout)
          : programmingDraft.sourceWorkoutId
            ? await programGymDayFromSourceAction(
                programmingDraft.gymId,
                programmingDraft.localDate,
                programmingDraft.sourceWorkoutId,
                workout,
                target,
              )
          : await programGymDayAction(
              programmingDraft.gymId,
              programmingDraft.localDate,
              workout,
              target,
            );
        toast.success(
          programmingDraft.sessionId ? "Class Session workout updated" : "Workout programmed for the gym-day",
        );
        if (result.warningMuscles.length > 0) {
          toast.warning(
            `Strength recovery warning: ${result.warningMuscles
              .map(formatLabel)
              .join(", ")} were loaded inside this Gym's recovery window.`,
          );
        }
        showStationWarnings(result.stationWarnings);
        setProgrammingDraft(null);
        refreshClasses();
      } catch {
        toast.error("Could not save that Programmed Workout. Check the prescription.");
      }
    });
  }

  function removeSegment(classSessionId: string, programmedWorkoutId: string) {
    if (!window.confirm("This removes the segment and every athlete's edits to it. Continue?")) return;
    startTransition(async () => {
      try {
        await removeSessionSegmentAction(classSessionId, programmedWorkoutId);
        toast.success("Segment removed");
        setProgrammingDraft(null);
        setOverrideDraft(null);
        setPromotionPrompt(null);
        refreshClasses();
      } catch {
        toast.error("Could not remove that segment. It may be logged or already gone.");
        refreshClasses();
      }
    });
  }

  function saveDraftToLibrary() {
    if (!programmingDraft) return;
    startTransition(async () => {
      try {
        const movements = JSON.parse(programmingDraft.movementsJson) as MovementPrescription[];
        const workout = {
          ...programmingDraft.workout,
          movements,
        };
        if (programmingDraft.libraryWorkoutId) {
          await updateGymLibraryWorkoutAction(
            programmingDraft.gymId,
            programmingDraft.libraryWorkoutId,
            workout,
          );
        } else {
          await saveGymLibraryWorkoutAction(programmingDraft.gymId, workout);
        }
        toast.success(
          programmingDraft.libraryWorkoutId
            ? "Gym Library Workout updated"
            : "Workout saved to the Gym Library",
        );
        setProgrammingDraft(null);
        refreshClasses();
      } catch {
        toast.error("Could not save that Gym Library Workout.");
      }
    });
  }

  function updateProgrammingNumber(field: ProgrammingNumberField, value: number) {
    if (!programmingDraft) return;
    let movements: MovementPrescription[];
    try {
      movements = JSON.parse(programmingDraft.movementsJson);
      if (!Array.isArray(movements)) throw new Error("Expected a list of movements");
    } catch {
      // Half-typed JSON: leave it for the Coach to finish.
      setProgrammingDraft({
        ...programmingDraft,
        workout: { ...programmingDraft.workout, [field]: value },
      });
      return;
    }
    const workout = updateProgrammedTiming(
      { ...programmingDraft.workout, movements },
      field,
      value,
    );
    setProgrammingDraft({
      ...programmingDraft,
      workout,
      movementsJson:
        workout.movements === movements
          ? programmingDraft.movementsJson
          : JSON.stringify(workout.movements, null, 2),
    });
  }

  function fillNorwegian4x4() {
    if (!programmingDraft) return;
    const workout = applyNorwegian4x4(programmingDraft.workout);
    setProgrammingDraft({
      ...programmingDraft,
      workout,
      movementsJson: JSON.stringify(workout.movements, null, 2),
    });
  }

  function generateGymDay(localDate: string) {
    if (!selectedGym || effectiveTarget === null) return;
    startTransition(async () => {
      try {
        const result = await generateGymDayAction(
          selectedGym.id,
          localDate,
          { format: generateFormat },
          effectiveTarget,
        );
        toast.success("Gym-floor workout programmed for the day");
        if (result.recoveringMuscles.length > 0) {
          toast.info(`Generation avoided recovering Muscles: ${result.recoveringMuscles.map(formatLabel).join(", ")}.`);
        }
        showStationWarnings(result.stationWarnings);
        refreshClasses();
      } catch {
        toast.error("Could not generate a Programmed Workout for that day.");
      }
    });
  }

  function showStationWarnings(
    warnings: Array<{
      classSessionId: string;
      movementName: string;
      equipment: string;
      reservedHeadcount: number;
      availableStations: number;
      shortfall: number;
    }>,
  ) {
    for (const warning of warnings) {
      const session = upcomingSessions.find(({ id }) => id === warning.classSessionId);
      const sessionLabel = session
        ? `${session.className} · ${new Intl.DateTimeFormat("en-US", {
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
            timeZone: session.timeZone,
            timeZoneName: "short",
          }).format(new Date(session.startsAt))}`
        : undefined;
      toast.warning(
        `${warning.movementName}${sessionLabel ? ` · ${sessionLabel}` : ""}: short ${warning.shortfall} ${formatLabel(
          warning.equipment,
        )} Station${warning.shortfall === 1 ? "" : "s"} for ${
          warning.reservedHeadcount
        } reservations (${warning.availableStations} available). Plan heats or rotations.`,
      );
    }
  }

  function beginOverride(
    sessionId: string,
    assignedWorkoutId: string,
    movementIndex: number,
    prescription: MovementPrescription,
  ) {
    const initial = {
      movementId: prescription.movementId,
      reps: prescription.reps?.toString() ?? "",
      load: prescription.load?.toString() ?? "",
      duration: prescription.duration?.toString() ?? "",
    };
    setOverrideDraft({
      sessionId,
      assignedWorkoutId,
      movementIndex,
      ...initial,
      initial,
    });
  }

  function saveOverride() {
    if (!overrideDraft) return;
    startTransition(async () => {
      try {
        const changedNumber = (field: "reps" | "load" | "duration") =>
          overrideDraft[field] === "" || overrideDraft[field] === overrideDraft.initial[field]
            ? undefined
            : Number(overrideDraft[field]);
        const result = await overrideAssignedWorkoutAction(overrideDraft.sessionId, {
          assignedWorkoutId: overrideDraft.assignedWorkoutId,
          movementIndex: overrideDraft.movementIndex,
          movementId:
            overrideDraft.movementId === overrideDraft.initial.movementId ? undefined : overrideDraft.movementId,
          reps: changedNumber("reps"),
          load: changedNumber("load"),
          duration: changedNumber("duration"),
        });
        if (result.loadAdjustmentOffer) {
          setPromotionPrompt({
            sessionId: overrideDraft.sessionId,
            assignedWorkoutId: overrideDraft.assignedWorkoutId,
            movementIndex: overrideDraft.movementIndex,
            movementName: result.loadAdjustmentOffer.movementName,
            percent: result.loadAdjustmentOffer.percent,
          });
        } else setPromotionPrompt(null);
        toast.success("Assigned Workout updated");
        setOverrideDraft(null);
        refreshClasses();
      } catch {
        toast.error("Could not apply that override. Check the Movement and Gym floor.");
      }
    });
  }

  function answerPromotion(reason: "capability" | "injury") {
    if (!promotionPrompt) return;
    startTransition(async () => {
      try {
        const result = await promoteLoadAdjustmentAction({
          classSessionId: promotionPrompt.sessionId,
          assignedWorkoutId: promotionPrompt.assignedWorkoutId,
          movementIndex: promotionPrompt.movementIndex,
          reason,
          reviewAfterSessions: 5,
        });
        if (result.status === "impediment_required") {
          toast.info("Record a dated Impediment so the injury restriction can expire.");
          setPromotionPrompt(null);
          router.push("/adjustments?newImpediment=1");
          return;
        } else {
          toast.success("Load Adjustment will apply to future programmed loads");
        }
        setPromotionPrompt(null);
        refreshClasses();
      } catch {
        toast.error("Could not create that Load Adjustment.");
      }
    });
  }

  function supportsOverrideField(field: "reps" | "load" | "duration") {
    if (!overrideDraft) return false;
    const loadType = movementOptionsBySession[overrideDraft.sessionId]?.find(
      ({ id }) => id === overrideDraft.movementId,
    )?.loadType;
    if (field === "reps") {
      return loadType === "weighted" || loadType === "bodyweight";
    }
    return loadType === field;
  }

  function toggleDay(dayOfWeek: number) {
    if (!draft) return;
    const existing = draft.weeklyTimes.some((time) => time.dayOfWeek === dayOfWeek);
    setDraft({
      ...draft,
      weeklyTimes: existing
        ? draft.weeklyTimes.filter((time) => time.dayOfWeek !== dayOfWeek)
        : [...draft.weeklyTimes, { dayOfWeek, localTime: "06:00" }],
    });
  }

  const selectedClasses = selectedGym ? (classesByGym[selectedGym.id] ?? []) : [];
  const selectedSessions = selectedGym ? upcomingSessions.filter(({ gymId }) => gymId === selectedGym.id) : [];
  const selectedDates = [
    ...new Set(
      selectedSessions
        .filter(({ startsAt }) => !sessionHasStarted(startsAt))
        .map(({ localDate }) => localDate),
    ),
  ];
  const effectiveProgrammingDate = selectedDates.includes(programmingDate) ? programmingDate : (selectedDates[0] ?? "");
  // Sessions on one day can differ, so offer every Segment any of them has.
  const daySegments = selectedSessions
    .filter(({ localDate }) => localDate === effectiveProgrammingDate)
    .map(({ id }) => programmedWorkoutsBySession[id] ?? [])
    .reduce((longest, segments) => (segments.length > longest.length ? segments : longest), []);
  const isTargetOffered =
    programmingTarget === "append"
      ? daySegments.length < MAX_SEGMENTS
      : programmingTarget !== null && programmingTarget < daySegments.length;
  // When the chosen Segment isn't there to write, ask again rather than overwrite another.
  const chosenTarget = isTargetOffered ? programmingTarget : null;
  const effectiveTarget: SegmentTarget | null = daySegments.length === 0 ? 0 : chosenTarget;
  const loggingSegments = logging ? (assignedWorkoutsBySession[logging.sessionId] ?? []) : [];
  const canProgram =
    selectedGym?.membershipRole === MembershipRole.Owner || selectedGym?.membershipRole === MembershipRole.Coach;

  return (
    <>
      <PageHeader
        title="Classes"
        subtitle={selectedGym ? `Viewing ${selectedGym.name}` : "Upcoming Class Sessions"}
        action={ownerGyms.length > 0 ? <Button onClick={beginCreate}>Create Class</Button> : null}
      />

      {gyms.length > 1 ? (
        <div className="mb-4 flex flex-wrap gap-2">
          {gyms.map((gym) => (
            <ChipToggle
              key={gym.id}
              active={gym.id === selectedGym?.id}
              onClick={() => {
                setSelectedGymId(gym.id);
                setSourceSelection("");
              }}
            >
              {gym.name}
            </ChipToggle>
          ))}
        </div>
      ) : null}

      {draft ? (
        <Card className="mb-4 flex flex-col gap-4 p-5">
          {!draft.id ? (
            <FieldRow label="Gym">
              <Select
                value={draft.gymId}
                onChange={(event) => {
                  const gymId = event.target.value;
                  setDraft({
                    ...draft,
                    gymId,
                    coachAthleteId: coachesByGym[gymId]?.[0]?.athleteId ?? "",
                  });
                }}
              >
                {ownerGyms.map((gym) => (
                  <option key={gym.id} value={gym.id}>
                    {gym.name}
                  </option>
                ))}
              </Select>
            </FieldRow>
          ) : null}
          <div className="grid gap-3 md:grid-cols-2">
            <FieldRow label="Class name">
              <Input
                value={draft.name}
                maxLength={120}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              />
            </FieldRow>
            <FieldRow label="Coach">
              <Select
                value={draft.coachAthleteId}
                onChange={(event) => setDraft({ ...draft, coachAthleteId: event.target.value })}
              >
                {(coachesByGym[draft.gymId] ?? []).map((coach) => (
                  <option key={coach.athleteId} value={coach.athleteId}>
                    {coach.name} · {coach.role}
                  </option>
                ))}
              </Select>
            </FieldRow>
            <FieldRow label="Time zone">
              <Input
                value={draft.timeZone}
                onChange={(event) => setDraft({ ...draft, timeZone: event.target.value })}
              />
            </FieldRow>
            <FieldRow label="Capacity">
              <Input
                type="number"
                min={1}
                value={draft.capacity}
                onChange={(event) => setDraft({ ...draft, capacity: Number(event.target.value) })}
              />
            </FieldRow>
          </div>
          <FieldRow label="Weekly days">
            <div className="flex flex-wrap gap-1.5">
              {DAYS.map((day, dayOfWeek) => (
                <ChipToggle
                  key={day}
                  active={draft.weeklyTimes.some((time) => time.dayOfWeek === dayOfWeek)}
                  onClick={() => toggleDay(dayOfWeek)}
                >
                  {day}
                </ChipToggle>
              ))}
            </div>
          </FieldRow>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[...draft.weeklyTimes]
              .sort((left, right) => left.dayOfWeek - right.dayOfWeek)
              .map((weeklyTime) => (
                <FieldRow key={weeklyTime.dayOfWeek} label={DAYS[weeklyTime.dayOfWeek]}>
                  <Input
                    type="time"
                    value={weeklyTime.localTime}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        weeklyTimes: draft.weeklyTimes.map((time) =>
                          time.dayOfWeek === weeklyTime.dayOfWeek ? { ...time, localTime: event.target.value } : time,
                        ),
                      })
                    }
                  />
                </FieldRow>
              ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" disabled={pending} onClick={save}>
              Save Class
            </Button>
            <Button disabled={pending} onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
        </Card>
      ) : null}

      {canProgram && effectiveProgrammingDate ? (
        <Card className="mb-4 flex flex-col gap-3 p-5">
          <div>
            <h2 className="text-lg font-bold">Programme a gym-day</h2>
            <p className="text-xs text-subtle">
              One save publishes an independent copy to every Class Session that day.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <FieldRow label="Class date" className="min-w-44">
              <Select value={effectiveProgrammingDate} onChange={(event) => setProgrammingDate(event.target.value)}>
                {selectedDates.map((localDate) => (
                  <option key={localDate} value={localDate}>
                    {localDate}
                  </option>
                ))}
              </Select>
            </FieldRow>
            {daySegments.length > 0 ? (
              <FieldRow label="Segment" className="min-w-56">
                <Select
                  value={String(effectiveTarget ?? "")}
                  onChange={(event) =>
                    setProgrammingTarget(
                      event.target.value === "append" ? "append" : Number(event.target.value),
                    )
                  }
                >
                  {effectiveTarget === null ? (
                    <option value="" disabled>
                      Choose a segment
                    </option>
                  ) : null}
                  {daySegments.map(({ workout }, index) => (
                    <option key={index} value={index}>
                      Replace {index + 1} · {workout.name}
                    </option>
                  ))}
                  {daySegments.length < MAX_SEGMENTS ? (
                    <option value="append">Add a segment</option>
                  ) : null}
                </Select>
              </FieldRow>
            ) : null}
            <FieldRow label="Library source" className="min-w-56">
              <Select value={sourceSelection} onChange={(event) => setSourceSelection(event.target.value)}>
                <option value="">Choose a saved or global workout</option>
                {(libraryWorkoutsByGym[selectedGym.id] ?? [])
                  .filter(({ sourceKind }) => sourceKind === "gym")
                  .map(({ workout }) => (
                  <option key={workout.id} value={workout.id}>Gym · {workout.name}</option>
                  ))}
                {globalBenchmarks.map((workout) => (
                  <option key={workout.id} value={workout.id}>Global · {workout.name}</option>
                ))}
              </Select>
            </FieldRow>
            <Button disabled={pending || effectiveTarget === null || !sourceSelection} onClick={() => beginFromSource(effectiveProgrammingDate)}>
              Use source
            </Button>
            <FieldRow label="Format to generate" className="min-w-40">
              <Select
                value={generateFormat}
                onChange={(event) => setGenerateFormat(event.target.value as WorkoutFormat)}
              >
                {CLASS_FORMATS.map((format) => (
                  <option key={format} value={format}>
                    {formatLabel(format)}
                  </option>
                ))}
              </Select>
            </FieldRow>
            <Button variant="primary" disabled={pending || effectiveTarget === null} onClick={() => generateGymDay(effectiveProgrammingDate)}>
              Generate from floor
            </Button>
            <Button disabled={pending || effectiveTarget === null} onClick={() => beginManualProgramming(effectiveProgrammingDate)}>
              Write by hand
            </Button>
          </div>
        </Card>
      ) : null}

      {programmingDraft ? (
        <Card className="mb-4 flex flex-col gap-4 p-5">
          <div>
            <h2 className="text-lg font-bold">
              {programmingDraft.sessionId
                ? `Edit segment ${Number(programmingDraft.target) + 1} of this Class Session`
                : programmingDraft.libraryWorkoutId
                  ? "Edit Gym Library Workout"
                  : programmingDraft.localDate
                    ? `Write ${programmingDraft.localDate} by hand`
                    : "Create Gym Library Workout"}
            </h2>
            <p className="text-xs text-subtle">
              Weighted movements use <code>rxLoad</code> with male and female values.
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <FieldRow label="Workout name">
              <Input
                value={programmingDraft.workout.name}
                onChange={(event) =>
                  setProgrammingDraft({
                    ...programmingDraft,
                    workout: {
                      ...programmingDraft.workout,
                      name: event.target.value,
                    },
                  })
                }
              />
            </FieldRow>
            <FieldRow label="Format">
              <Select
                value={programmingDraft.workout.format}
                onChange={(event) =>
                  setProgrammingDraft({
                    ...programmingDraft,
                    workout: changeProgrammedWorkoutFormat(
                      programmingDraft.workout,
                      event.target.value as WorkoutFormat,
                    ),
                  })
                }
              >
                {CLASS_FORMATS.map((format) => (
                  <option key={format} value={format}>
                    {formatLabel(format)}
                  </option>
                ))}
              </Select>
            </FieldRow>
            <FieldRow label="Score type">
              <Select
                value={programmingDraft.workout.scoreType}
                onChange={(event) =>
                  setProgrammingDraft({
                    ...programmingDraft,
                    workout: {
                      ...programmingDraft.workout,
                      scoreType: event.target.value as ScoreType,
                    },
                  })
                }
              >
                {CLASS_SCORE_TYPES.map((scoreType) => (
                  <option key={scoreType} value={scoreType}>
                    {formatLabel(scoreType)}
                  </option>
                ))}
              </Select>
            </FieldRow>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {programmingDraft.workout.timeCap !== undefined ? (
              <FieldRow label="Time cap (minutes)">
                <Input
                  type="number"
                  min={1}
                  value={programmingDraft.workout.timeCap}
                  onChange={(event) => updateProgrammingNumber("timeCap", Number(event.target.value))}
                />
              </FieldRow>
            ) : null}
            {programmingDraft.workout.rounds !== undefined ? (
              <FieldRow label="Rounds / sets">
                <Input
                  type="number"
                  min={1}
                  value={programmingDraft.workout.rounds}
                  onChange={(event) => updateProgrammingNumber("rounds", Number(event.target.value))}
                />
              </FieldRow>
            ) : null}
            {programmingDraft.workout.emomMinutes !== undefined ? (
              <FieldRow label="EMOM minutes">
                <Input
                  type="number"
                  min={1}
                  value={programmingDraft.workout.emomMinutes}
                  onChange={(event) => updateProgrammingNumber("emomMinutes", Number(event.target.value))}
                />
              </FieldRow>
            ) : null}
            {programmingDraft.workout.workInterval !== undefined ? (
              <FieldRow label="Work seconds">
                <Input
                  type="number"
                  min={1}
                  key={programmingDraft.workout.workInterval}
                  defaultValue={programmingDraft.workout.workInterval}
                  // On blur: half-typed values must not reach the movements' durations.
                  onBlur={(event) => updateProgrammingNumber("workInterval", Number(event.target.value))}
                />
              </FieldRow>
            ) : null}
            {programmingDraft.workout.restInterval !== undefined ? (
              <FieldRow label="Rest seconds">
                <Input
                  type="number"
                  min={0}
                  value={programmingDraft.workout.restInterval}
                  onChange={(event) => updateProgrammingNumber("restInterval", Number(event.target.value))}
                />
              </FieldRow>
            ) : null}
          </div>
          {programmingDraft.workout.format === WorkoutFormat.Interval ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={fillNorwegian4x4}>
                Fill in Norwegian 4x4
              </Button>
              <span className="text-xs text-subtle">
                Replaces the timing and movements with 4 rounds of 4:00 on / 3:00 off.
              </span>
            </div>
          ) : null}
          <FieldRow
            label="Movement prescriptions (JSON)"
            hint='Example: [{"movementId":"thruster","reps":15,"rxLoad":{"male":95,"female":65}}]'
          >
            <Textarea
              className="min-h-40 font-mono text-sm"
              value={programmingDraft.movementsJson}
              onChange={(event) =>
                setProgrammingDraft({
                  ...programmingDraft,
                  movementsJson: event.target.value,
                })
              }
            />
          </FieldRow>
          <div className="flex flex-wrap gap-2">
            {!programmingDraft.libraryWorkoutId && programmingDraft.localDate ? (
              <Button variant="primary" disabled={pending || programmingDraft.target === null} onClick={saveProgrammedWorkout}>
                {programmingDraft.sessionId
                  ? "Save this Session"
                  : programmingDraft.target === "append"
                    ? "Add to gym-day"
                    : "Publish gym-day"}
              </Button>
            ) : null}
            {!programmingDraft.sessionId ? (
              <Button disabled={pending} onClick={saveDraftToLibrary}>
                {programmingDraft.libraryWorkoutId ? "Update Gym Library" : "Save to Gym Library"}
              </Button>
            ) : null}
            <Button disabled={pending} onClick={() => setProgrammingDraft(null)}>
              Cancel
            </Button>
          </div>
        </Card>
      ) : null}

      {canProgram && selectedGym ? (
        <Card className="mb-4 flex flex-col gap-3 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">Workout sources</h2>
              <p className="text-xs text-subtle">Gym-owned templates remain separate from shared global benchmarks.</p>
            </div>
            <Button size="sm" disabled={pending} onClick={beginLibraryCreate}>Create Gym Workout</Button>
          </div>
          {(libraryWorkoutsByGym[selectedGym.id] ?? []).map(({ sourceKind, workout, lastRunAt, programmedRunCount, results }) => (
            <div key={workout.id} className="rounded-xl border border-border p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">
                  {workout.name} <span className="text-xs font-normal text-subtle">· {sourceKind === "gym" ? "Gym Library" : "Global benchmark"}</span>
                </p>
                {sourceKind === "gym" ? (
                  <Button size="sm" disabled={pending} onClick={() => beginLibraryEdit(workout)}>Edit</Button>
                ) : null}
              </div>
              <p className="text-xs text-subtle">
                {lastRunAt ? `Last run ${new Date(lastRunAt).toLocaleDateString()}` : "Never programmed"}
                {` · ${programmedRunCount} programmed run${programmedRunCount === 1 ? "" : "s"}`}
              </p>
              {results.length > 0 ? (
                <p className="mt-1 text-xs text-subtle">
                  Result trend: {[...results].reverse().map((result) => formatScore(result)).join(" → ")}
                </p>
              ) : null}
            </div>
          ))}
        </Card>
      ) : null}

      {selectedGym?.membershipRole === MembershipRole.Owner && selectedClasses.length > 0 ? (
        <Card className="mb-4 flex flex-col gap-3 p-5">
          <h2 className="text-lg font-bold">Class definitions</h2>
          {selectedClasses.map((gymClass) => (
            <div key={gymClass.id} className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">{gymClass.name}</p>
                <p className="text-xs text-subtle">
                  {gymClass.coachName ?? "Coach unassigned"} · {gymClass.capacity} capacity
                </p>
              </div>
              <Button size="sm" onClick={() => beginEdit(gymClass)}>
                Edit schedule
              </Button>
            </div>
          ))}
        </Card>
      ) : null}

      {selectedSessions.length === 0 ? (
        <Card>
          <EmptyState
            title="No upcoming Class Sessions"
            hint="Class definitions automatically expand into dated sessions."
          />
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {selectedSessions.map((session) => (
            <Card key={session.id} className="flex flex-col gap-3 p-5">
              <div>
                <h2 className="font-bold">{session.className}</h2>
                <p className="text-xs text-subtle">{session.gymName}</p>
              </div>
              <p className="text-sm">
                {new Intl.DateTimeFormat("en-US", {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                  timeZone: session.timeZone,
                  timeZoneName: "short",
                }).format(new Date(session.startsAt))}
              </p>
              <p className="text-xs text-subtle">
                Coach {session.coachName ?? "TBD"} · capacity {session.capacity}
              </p>
              {programmedWorkoutsBySession[session.id]?.map((programmed, segmentIndex, all) => (
                <div key={programmed.id} className="rounded-xl border border-border bg-app p-3">
                  <p className="text-sm font-semibold">
                    {all.length > 1 ? (
                      <span className="mr-2 font-mono text-subtle">{segmentIndex + 1}</span>
                    ) : null}
                    {programmed.workout.name}
                  </p>
                  <IntervalLine workout={programmed.workout} />
                  <p className="mt-1 text-xs text-subtle">
                    {programmed.workout.movements.map(prescriptionLine).join(" · ")}
                  </p>
                  {!sessionHasStarted(session.startsAt) && canProgram ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        disabled={pending}
                        onClick={() => beginProgrammedWorkoutEdit(session, programmed)}
                      >
                        {all.length > 1 ? "Edit segment" : "Edit this Session workout"}
                      </Button>
                      {all.length > 1 ? (
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={pending}
                          onClick={() => removeSegment(session.id, programmed.id)}
                        >
                          Remove
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ))}
              {assignedWorkoutsBySession[session.id]?.length ? (
                <div className="rounded-xl border border-primary/30 bg-primary/5 p-3">
                  <p className="text-sm font-semibold">Your Assigned Workout</p>
                  {assignedWorkoutsBySession[session.id]?.map((assigned, segmentIndex, all) => (
                    <div
                      key={assigned.id}
                      className={cn(segmentIndex > 0 && "mt-3 border-t border-primary/20 pt-3")}
                    >
                      {all.length > 1 ? (
                        <p className="mt-1 text-xs font-semibold">
                          <span className="mr-2 font-mono text-subtle">{segmentIndex + 1}</span>
                          {formatLabel(assigned.workout.format)}
                        </p>
                      ) : null}
                      <IntervalLine workout={assigned.workout} />
                      <div className="mt-2 space-y-2">
                        {assigned.workout.movements.map((prescription, movementIndex) => (
                          <div
                            key={`${movementIndex}-${prescription.movementId}`}
                            className="flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="text-subtle">{prescriptionLine(prescription)}</span>
                            {!assigned.resultLogged ? (
                              <Button
                                size="sm"
                                disabled={pending}
                                onClick={() =>
                                  beginOverride(session.id, assigned.id, movementIndex, prescription)
                                }
                              >
                                Edit
                              </Button>
                            ) : null}
                          </div>
                        ))}
                      </div>
                      {assigned.changes.length > 0 ? (
                        <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-subtle">
                          {assigned.changes.map((change) => (
                            <li key={`${change.movementIndex}-${change.personalisedMovementId}`}>
                              {change.explanations.join(" · ")}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-xs text-subtle">
                          Matches the programmed version after Rx resolution.
                        </p>
                      )}
                      {assigned.resultLogged ? (
                        <p className="mt-2 text-xs text-subtle">Result logged</p>
                      ) : sessionHasStarted(session.startsAt) && unloggedSegments(all).length > 1 ? (
                        <Button
                          size="sm"
                          disabled={pending}
                          onClick={() =>
                            setLogging({ sessionId: session.id, selection: [segmentIndex] })
                          }
                          className="mt-2"
                        >
                          Log this segment
                        </Button>
                      ) : null}
                    </div>
                  ))}
                  {(fatigueAdviceBySession[session.id]?.length ?? 0) > 0 ? (
                    <div className="mt-2 rounded-lg border border-warn/30 bg-warn/8 p-2 text-xs text-warn">
                      <p className="font-semibold">Fatigue advisory only</p>
                      {fatigueAdviceBySession[session.id].slice(0, 4).map((advice) => (
                        <p key={advice.muscle}>
                          This loads {formatLabel(advice.muscle)}; trained {advice.trainedDays} of the last {advice.windowDays} days.
                        </p>
                      ))}
                    </div>
                  ) : null}
                  {sessionHasStarted(session.startsAt) &&
                  unloggedSegments(assignedWorkoutsBySession[session.id]).length > 0 ? (
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={pending}
                      onClick={() =>
                        setLogging({
                          sessionId: session.id,
                          selection: unloggedSegments(assignedWorkoutsBySession[session.id]),
                        })
                      }
                      className="mt-3"
                    >
                      {unloggedSegments(assignedWorkoutsBySession[session.id]).length > 1
                        ? "Log session"
                        : "Log result"}
                    </Button>
                  ) : null}
                </div>
              ) : null}
              {overrideDraft?.sessionId === session.id ? (
                <div className="grid gap-2 rounded-xl border border-border p-3 sm:grid-cols-2">
                  <FieldRow label="Movement">
                    <Select
                      value={overrideDraft.movementId}
                      onChange={(event) =>
                        setOverrideDraft({
                          ...overrideDraft,
                          movementId: event.target.value,
                          reps: "",
                          load: "",
                          duration: "",
                        })
                      }
                    >
                      {(movementOptionsBySession[session.id] ?? []).map((movement) => (
                        <option key={movement.id} value={movement.id} disabled={!movement.available}>
                          {movement.name}
                          {movement.available ? "" : " (unavailable)"}
                        </option>
                      ))}
                    </Select>
                  </FieldRow>
                  {(["reps", "load", "duration"] as const).filter(supportsOverrideField).map((field) => (
                    <FieldRow key={field} label={formatLabel(field)}>
                      <Input
                        type="number"
                        min={0}
                        value={overrideDraft[field]}
                        onChange={(event) =>
                          setOverrideDraft({
                            ...overrideDraft,
                            [field]: event.target.value,
                          })
                        }
                      />
                    </FieldRow>
                  ))}
                  <div className="flex flex-wrap gap-2 sm:col-span-2">
                    <Button variant="primary" disabled={pending} onClick={saveOverride}>
                      Apply override
                    </Button>
                    <Button disabled={pending} onClick={() => setOverrideDraft(null)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : null}
              {promotionPrompt?.sessionId === session.id ? (
                <div className="rounded-xl border border-primary/30 bg-primary/10 p-3 text-sm">
                  <p className="font-semibold">
                    Keep {promotionPrompt.movementName} at {promotionPrompt.percent}% for future workouts?
                  </p>
                  <p className="mt-1 text-xs text-subtle">
                    The ratio follows each Coach-programmed load and never changes reps.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={pending}
                      onClick={() => answerPromotion("capability")}
                    >
                      Keep for future
                    </Button>
                    <Button size="sm" disabled={pending} onClick={() => answerPromotion("injury")}>
                      This is pain or injury
                    </Button>
                    <Button size="sm" disabled={pending} onClick={() => setPromotionPrompt(null)}>
                      Just today
                    </Button>
                  </div>
                </div>
              ) : null}
              <p className="text-xs text-subtle">
                {session.workoutPosted ? "Workout posted" : "Workout not posted yet"}
                {selectedGym?.membershipRole !== MembershipRole.Member ? ` · ${session.reservationCount} reserved` : ""}
              </p>
              {rosterSessionId === session.id && roster ? (
                <div className="space-y-3 rounded-xl border border-border bg-app p-3">
                  <div>
                    <p className="text-sm font-semibold">Coach Roster</p>
                    <p className="text-xs text-subtle">Informational only · athlete changes never require approval</p>
                  </div>
                  {roster.scalingPatterns.length > 0 ? (
                    <div className="rounded-lg border border-primary/30 bg-primary/5 p-2">
                      <p className="text-xs font-semibold">Class-wide patterns</p>
                      {roster.scalingPatterns.map((pattern) => (
                        <p key={pattern.programmedMovementId} className="mt-1 text-xs text-subtle">
                          {pattern.programmedMovementName} changed for {pattern.athleteCount} athletes
                        </p>
                      ))}
                    </div>
                  ) : null}
                  {roster.athletes.length === 0 ? (
                    <p className="text-xs text-subtle">No athletes reserved yet.</p>
                  ) : (
                    roster.athletes.map((rosterAthlete) => (
                      <div key={rosterAthlete.athleteId} className="space-y-2 rounded-lg border border-border p-2">
                        <p className="text-sm font-semibold">{rosterAthlete.athleteName}</p>
                        {rosterAthlete.activeImpediments.length > 0 ? (
                          <div className="space-y-1">
                            {rosterAthlete.activeImpediments.map((impediment) => (
                              <p key={impediment.id} className="text-xs text-subtle">
                                {formatLabel(impediment.category)} · {formatLabel(impediment.severity)}
                                {impediment.description ? ` · ${impediment.description}` : ""}
                                {[...impediment.affectedMuscles, ...impediment.affectedJoints].length > 0
                                  ? ` · ${[...impediment.affectedMuscles, ...impediment.affectedJoints]
                                      .map(formatLabel)
                                      .join(", ")}`
                                  : ""}
                              </p>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs text-subtle">No active Impediments.</p>
                        )}
                        {rosterAthlete.segments.map((segment, segmentIndex, all) => (
                          <div key={segmentIndex} className="space-y-1">
                            {all.length > 1 ? (
                              <p className="text-xs font-semibold">
                                {segmentIndex + 1} · {roster.programmedWorkouts[segmentIndex]?.name}
                              </p>
                            ) : null}
                            {segment.assignedWorkout ? (
                              <p className="text-xs text-subtle">
                                {segment.assignedWorkout.workout.movements.map(prescriptionLine).join(" · ")}
                              </p>
                            ) : (
                              <p className="text-xs text-subtle">Assigned Workout is not materialised yet.</p>
                            )}
                            {!segment.assignedWorkout ? null : segment.diffs.length > 0 ? (
                              <div className="space-y-1">
                                {segment.diffs.flatMap((diff) =>
                                  diff.fields.map((field) => (
                                    <p key={`${diff.movementIndex}-${field.field}`} className="text-xs">
                                      {field.field === "movementId"
                                        ? `${diff.programmedMovementName} → ${diff.assignedMovementName}`
                                        : `${diff.programmedMovementName} ${formatLabel(
                                            field.field,
                                          )}: ${field.programmedValue ?? "—"} → ${field.assignedValue ?? "—"}`}
                                      <span className="text-subtle">{` · ${formatLabel(field.provenance)}`}</span>
                                    </p>
                                  )),
                                )}
                              </div>
                            ) : (
                              <p className="text-xs text-subtle">
                                Matches the programmed prescription after Rx resolution.
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    ))
                  )}
                </div>
              ) : null}
              {!sessionHasStarted(session.startsAt) ? (
                <Button
                  size="sm"
                  variant={session.reserved ? "danger" : "primary"}
                  disabled={pending || (!session.reserved && session.reservationCount >= session.capacity)}
                  onClick={() => toggleReservation(session)}
                >
                  {session.reserved
                    ? "Cancel Reservation"
                    : session.reservationCount >= session.capacity
                      ? "Class full"
                      : "Reserve spot"}
                </Button>
              ) : null}
              {!sessionHasStarted(session.startsAt) && selectedGym?.membershipRole === MembershipRole.Owner ? (
                <Button size="sm" variant="danger" disabled={pending} onClick={() => cancelSession(session.id)}>
                  Cancel Session
                </Button>
              ) : null}
              {canProgram ? (
                <Button size="sm" disabled={pending} onClick={() => toggleRoster(session.id)}>
                  {rosterSessionId === session.id ? "Hide Roster" : "View Roster"}
                </Button>
              ) : null}
            </Card>
          ))}
        </div>
      )}
      {logging && loggingSegments.length > 0 ? (
        <LogResultPane
          key={logging.sessionId}
          selection={logging.selection}
          onClose={() => setLogging(null)}
          segments={loggingSegments.map(({ id, workout, resultLogged }) => ({
            id,
            workout,
            logged: resultLogged,
          }))}
          classSessionId={logging.sessionId}
        />
      ) : null}
    </>
  );
}

/** Positions of the Segments without a result yet. */
function unloggedSegments(segments: AssignedSegment[] = []): number[] {
  return segments.flatMap(({ resultLogged }, index) => (resultLogged ? [] : [index]));
}

function sessionHasStarted(startsAt: Date): boolean {
  return startsAt <= new Date();
}

function IntervalLine({ workout }: { workout: Workout | null | undefined }) {
  const line = workout && intervalLine(workout);
  return line ? <p className="mt-1 text-xs font-medium">{line}</p> : null;
}
