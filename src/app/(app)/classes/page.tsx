import { impedimentsActiveOn } from "@/lib/domain/models/impediment";
import { requireAthlete } from "@/lib/data/athlete";
import { getClassesForGym, getUpcomingClassSessionsForAthlete } from "@/lib/data/gym-class";
import { getGymMembers, getGymsForAthlete } from "@/lib/data/gym";
import { getProgrammedWorkoutsForSession } from "@/lib/data/programmed-workout";
import { getAssignedWorkoutsForAthlete } from "@/lib/data/assigned-workout";
import { getGymLibrary } from "@/lib/data/gym-library";
import { getBenchmarkWorkouts, getResults } from "@/lib/data/training";
import { MembershipRole } from "@/lib/domain/models/gym";
import { getAllMovements } from "@/lib/domain/movements/library";
import { checkMovement, mergeConstraints } from "@/lib/domain/scaling/constraint-engine";
import { ensureUpcomingClassSessions } from "@/lib/training/gym-class";
import { ensureAssignedWorkoutsForAthlete } from "@/lib/training/assigned-workout";
import { toProgrammedSourceWorkout } from "@/lib/training/programmed-workout";
import { muscleLoadAdvice } from "@/lib/domain/tracking/fatigue-tracker";
import { ClassesClient } from "./classes-client";

export default async function ClassesPage() {
  const athlete = await requireAthlete();
  const now = new Date();
  const visibleFrom = new Date(now);
  visibleFrom.setDate(visibleFrom.getDate() - 7);
  await ensureUpcomingClassSessions(athlete.id);
  await ensureAssignedWorkoutsForAthlete(athlete.id);
  const gyms = await getGymsForAthlete(athlete.id);
  const ownerGyms = gyms.filter(({ membershipRole }) => membershipRole === MembershipRole.Owner);
  const programmingGyms = gyms.filter(
    ({ membershipRole }) => membershipRole === MembershipRole.Owner || membershipRole === MembershipRole.Coach
  );
  const [upcomingSessions, ownerData, libraryData, globalBenchmarks, results] = await Promise.all([
    getUpcomingClassSessionsForAthlete(athlete.id, visibleFrom),
    Promise.all(
      ownerGyms.map(async (gym) => ({
        gymId: gym.id,
        classes: await getClassesForGym(gym.id, athlete.id),
        coaches: (await getGymMembers(gym.id, athlete.id)).filter(
          ({ role }) => role === MembershipRole.Owner || role === MembershipRole.Coach
        ),
      }))
    ),
    Promise.all(programmingGyms.map(async (gym) => [gym.id, await getGymLibrary(gym.id, athlete.id)] as const)),
    getBenchmarkWorkouts(),
    getResults(athlete.id),
  ]);
  const programmedWorkouts = await Promise.all(
    upcomingSessions
      .filter(({ workoutPosted, reserved, gymId }) => {
        const role = gyms.find((gym) => gym.id === gymId)?.membershipRole;
        return workoutPosted && (reserved || role === MembershipRole.Owner || role === MembershipRole.Coach);
      })
      .map(
        async (session) =>
          [
            session.id,
            (await getProgrammedWorkoutsForSession(session.id, athlete.id)).map(({ workout }) => workout),
          ] as const
      )
  );
  const assignedWorkouts = await Promise.all(
    upcomingSessions
      .filter(({ reserved }) => reserved)
      .map(async (session) => [session.id, await getAssignedWorkoutsForAthlete(session.id, athlete.id)] as const)
  );
  const assignedWorkoutsBySession = Object.fromEntries(assignedWorkouts);
  const assignedMovementsFor = (sessionId: string) =>
    (assignedWorkoutsBySession[sessionId] ?? []).flatMap(({ workout }) => workout.movements);
  const fatigueAdviceBySession = Object.fromEntries(
    upcomingSessions.map((session) => [
      session.id,
      muscleLoadAdvice(
        { movements: assignedMovementsFor(session.id) },
        results,
        session.localDate,
        4,
        session.timeZone
      ),
    ])
  );
  const movementOptionsBySession = Object.fromEntries(
    upcomingSessions.map((session) => {
      const floor = new Set(gyms.find(({ id }) => id === session.gymId)?.floor.map(({ equipment }) => equipment) ?? []);
      const activeImpediments = impedimentsActiveOn(athlete.impediments, session.localDate);
      const constraints = mergeConstraints(activeImpediments);
      const assignedMovementIds = new Set(
        assignedMovementsFor(session.id).map(({ movementId }) => movementId)
      );
      return [
        session.id,
        getAllMovements()
          .map((movement) => ({
            ...movement,
            available: checkMovement(movement, constraints, floor, athlete.optedOutMovements).allowed,
          }))
          .filter(({ id, available }) => available || assignedMovementIds.has(id))
          .map(({ id, name, loadType, available }) => ({
            id,
            name,
            loadType,
            available,
          })),
      ];
    })
  );

  return (
    <ClassesClient
      gyms={gyms}
      upcomingSessions={upcomingSessions}
      programmedWorkoutsBySession={Object.fromEntries(programmedWorkouts)}
      assignedWorkoutsBySession={assignedWorkoutsBySession}
      fatigueAdviceBySession={fatigueAdviceBySession}
      classesByGym={Object.fromEntries(ownerData.map(({ gymId, classes }) => [gymId, classes]))}
      coachesByGym={Object.fromEntries(ownerData.map(({ gymId, coaches }) => [gymId, coaches]))}
      movementOptionsBySession={movementOptionsBySession}
      libraryWorkoutsByGym={Object.fromEntries(libraryData)}
      globalBenchmarks={globalBenchmarks.map(toProgrammedSourceWorkout)}
    />
  );
}
