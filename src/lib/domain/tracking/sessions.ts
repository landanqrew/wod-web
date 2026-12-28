import type { WorkoutResult } from "../models/workout-result";

type SessionLink = Pick<WorkoutResult, "id" | "classSessionId" | "sessionGroupId">;

function sessionKey({ id, classSessionId, sessionGroupId }: SessionLink): string {
  return classSessionId ?? sessionGroupId ?? id;
}

/** Gather results into the sessions they were done in, keeping the given order. */
export function groupBySession<T extends SessionLink>(results: readonly T[]): T[][] {
  const sessions = new Map<string, T[]>();
  for (const result of results) {
    const key = sessionKey(result);
    sessions.set(key, [...(sessions.get(key) ?? []), result]);
  }
  return [...sessions.values()];
}

export function countSessions(results: readonly SessionLink[]): number {
  return new Set(results.map(sessionKey)).size;
}

/** One result per session: its hardest-rated Segment, which stands for the session's effort. */
export function hardestPerSession(results: readonly WorkoutResult[]): WorkoutResult[] {
  return groupBySession(results).map((session) =>
    session.reduce((hardest, result) =>
      (result.rpe ?? 0) > (hardest.rpe ?? 0) ? result : hardest,
    ),
  );
}
