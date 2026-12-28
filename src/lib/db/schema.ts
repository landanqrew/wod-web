import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type {
  MovementPrescription,
  SessionBlock,
  Workout,
} from "@/lib/domain/models/workout";
import type { MovementLoadFeedback, MovementResult } from "@/lib/domain/models/workout-result";
import type { MovementConstraint } from "@/lib/domain/models/impediment";
import type { WeeklyClassTime } from "@/lib/domain/scheduling/expand-class-schedule";
import type {
  AssignedMovementProvenance,
} from "@/lib/domain/models/assigned-workout";
import type { PersonalisationChange } from "@/lib/domain/personalisation";

/* ── auth (better-auth) ─────────────────────────────────────────────── */

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
});

export const accounts = pgTable("accounts", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const verifications = pgTable("verifications", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/* ── training domain ────────────────────────────────────────────────── */

export const athletes = pgTable(
  "athletes",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sex: text("sex").notNull(),
    /** Equipment slugs; hydrated into a Set by the mapper. */
    equipment: jsonb("equipment").$type<string[]>().notNull().default([]),
    preferredDuration: integer("preferred_duration"),
    framework: text("framework"),
    /** Pounds; optional, only used to estimate starting loads. */
    bodyweight: integer("bodyweight"),
    /** TrainingExperience; optional, only used to estimate starting loads. */
    experience: text("experience"),
    /** Weekly Zone 2 minutes; null means the default target. */
    zone2Target: integer("zone2_target"),
    notes: text("notes"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("athletes_user_id_idx").on(t.userId)]
);

/**
 * Constraints are recomputed from the canonical fields at read time. The stored
 * snapshot is retained for migration compatibility and inspection.
 */
export const impediments = pgTable(
  "impediments",
  {
    id: text("id").primaryKey(),
    athleteId: text("athlete_id")
      .notNull()
      .references(() => athletes.id, { onDelete: "cascade" }),
    category: text("category").notNull(),
    severity: text("severity").notNull(),
    affectedMuscles: jsonb("affected_muscles").$type<string[]>().notNull().default([]),
    affectedJoints: jsonb("affected_joints").$type<string[]>().notNull().default([]),
    description: text("description").notNull().default(""),
    startDate: text("start_date").notNull(),
    endDate: text("end_date"),
    trimester: integer("trimester"),
    weeksPostpartum: integer("weeks_postpartum"),
    constraints: jsonb("constraints").$type<MovementConstraint>().notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("impediments_athlete_idx").on(t.athleteId)]
);

export const workouts = pgTable(
  "workouts",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    format: text("format").notNull(),
    movements: jsonb("movements").$type<MovementPrescription[]>().notNull().default([]),
    timeCap: integer("time_cap"),
    rounds: integer("rounds"),
    workInterval: integer("work_interval"),
    restInterval: integer("rest_interval"),
    emomMinutes: integer("emom_minutes"),
    scoreType: text("score_type").notNull(),
    description: text("description"),
    isBenchmark: boolean("is_benchmark").notNull().default(false),
    /** Benchmark grouping: girl | hero | open | custom */
    benchmarkCategory: text("benchmark_category"),
    estimatedDuration: integer("estimated_duration"),
    createdBy: text("created_by").references(() => athletes.id, {
      onDelete: "set null",
    }),
    gymId: text("gym_id").references(() => gyms.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("workouts_created_by_idx").on(t.createdBy),
    index("workouts_gym_idx").on(t.gymId),
  ]
);

export const gyms = pgTable(
  "gyms",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    recoveryWindowHours: integer("recovery_window_hours").notNull().default(48),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check(
      "gyms_recovery_window_hours_check",
      sql`${t.recoveryWindowHours} >= 0 AND ${t.recoveryWindowHours} <= 720`,
    ),
  ],
);

export const memberships = pgTable(
  "memberships",
  {
    gymId: text("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    athleteId: text("athlete_id")
      .notNull()
      .references(() => athletes.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.gymId, t.athleteId] }),
    index("memberships_athlete_idx").on(t.athleteId),
  ],
);

export const gymEquipment = pgTable(
  "gym_equipment",
  {
    gymId: text("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    equipment: text("equipment").notNull(),
    stationCount: integer("station_count"),
  },
  (t) => [primaryKey({ columns: [t.gymId, t.equipment] })],
);

export const gymClasses = pgTable(
  "classes",
  {
    id: text("id").primaryKey(),
    gymId: text("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    coachAthleteId: text("coach_athlete_id").references(() => athletes.id, {
      onDelete: "set null",
    }),
    weeklyTimes: jsonb("weekly_times").$type<WeeklyClassTime[]>().notNull(),
    timeZone: text("time_zone").notNull(),
    capacity: integer("capacity").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("classes_gym_idx").on(t.gymId)],
);

export const classSessions = pgTable(
  "class_sessions",
  {
    id: text("id").primaryKey(),
    classId: text("class_id")
      .notNull()
      .references(() => gymClasses.id, { onDelete: "cascade" }),
    coachAthleteId: text("coach_athlete_id").references(() => athletes.id, {
      onDelete: "set null",
    }),
    localDate: text("local_date").notNull(),
    timeZone: text("time_zone").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("class_sessions_class_starts_idx").on(t.classId, t.startsAt),
    index("class_sessions_starts_idx").on(t.startsAt),
  ],
);

export const programmedWorkouts = pgTable(
  "programmed_workouts",
  {
    id: text("id").primaryKey(),
    classSessionId: text("class_session_id")
      .notNull()
      .references(() => classSessions.id, { onDelete: "cascade" }),
    /** Position among the Class Session's Segments, from 0 (ADR-0015). */
    segmentIndex: integer("segment_index").notNull().default(0),
    workout: jsonb("workout").$type<Workout>().notNull(),
    sourceWorkoutId: text("source_workout_id").references(() => workouts.id, {
      onDelete: "set null",
    }),
    programmedByAthleteId: text("programmed_by_athlete_id").references(
      () => athletes.id,
      { onDelete: "set null" },
    ),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("programmed_workouts_session_segment_idx").on(t.classSessionId, t.segmentIndex),
    index("programmed_workouts_source_idx").on(t.sourceWorkoutId),
  ],
);

export const reservations = pgTable(
  "reservations",
  {
    id: text("id").primaryKey(),
    classSessionId: text("class_session_id")
      .notNull()
      .references(() => classSessions.id, { onDelete: "cascade" }),
    athleteId: text("athlete_id")
      .notNull()
      .references(() => athletes.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("reservations_session_athlete_idx").on(
      t.classSessionId,
      t.athleteId,
    ),
    index("reservations_athlete_idx").on(t.athleteId),
  ],
);

export const assignedWorkouts = pgTable(
  "assigned_workouts",
  {
    id: text("id").primaryKey(),
    reservationId: text("reservation_id")
      .notNull()
      .references(() => reservations.id, { onDelete: "cascade" }),
    /** The Programmed Workout this personalises, by position. */
    segmentIndex: integer("segment_index").notNull().default(0),
    workout: jsonb("workout").$type<Workout>().notNull(),
    provenance: jsonb("provenance")
      .$type<AssignedMovementProvenance[]>()
      .notNull(),
    changes: jsonb("changes").$type<PersonalisationChange[]>().notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("assigned_workouts_reservation_segment_idx").on(t.reservationId, t.segmentIndex),
  ],
);

export const loadAdjustments = pgTable(
  "load_adjustments",
  {
    id: text("id").primaryKey(),
    athleteId: text("athlete_id")
      .notNull()
      .references(() => athletes.id, { onDelete: "cascade" }),
    movementId: text("movement_id").notNull(),
    ratio: numeric("ratio", { precision: 5, scale: 4 }).notNull(),
    reviewAfterSessions: integer("review_after_sessions").notNull().default(5),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("load_adjustments_active_movement_idx")
      .on(t.athleteId, t.movementId)
      .where(sql`${t.revokedAt} is null`),
    index("load_adjustments_athlete_idx").on(t.athleteId),
    check(
      "load_adjustments_ratio_check",
      sql`${t.ratio} > 0 and ${t.ratio} <= 1`,
    ),
    check(
      "load_adjustments_review_sessions_check",
      sql`${t.reviewAfterSessions} > 0`,
    ),
  ],
);

export const workoutResults = pgTable(
  "workout_results",
  {
    id: text("id").primaryKey(),
    athleteId: text("athlete_id")
      .notNull()
      .references(() => athletes.id, { onDelete: "cascade" }),
    workoutId: text("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    assignedWorkoutId: text("assigned_workout_id").references(
      () => assignedWorkouts.id,
      { onDelete: "set null" },
    ),
    sourceWorkoutId: text("source_workout_id"),
    classSessionId: text("class_session_id"),
    /** Shared by the results of one solo session's Segments. */
    sessionGroupId: text("session_group_id"),
    performedAt: timestamp("performed_at", { withTimezone: true }).notNull(),
    scoreType: text("score_type").notNull(),
    timeSeconds: integer("time_seconds"),
    roundsCompleted: integer("rounds_completed"),
    partialReps: integer("partial_reps"),
    peakLoad: integer("peak_load"),
    totalReps: integer("total_reps"),
    totalCalories: integer("total_calories"),
    totalDistance: integer("total_distance"),
    averageHeartRate: integer("average_heart_rate"),
    rpe: numeric("rpe", { precision: 3, scale: 1 }),
    rx: boolean("rx").notNull().default(false),
    scalingTier: text("scaling_tier"),
    movementResults: jsonb("movement_results").$type<MovementResult[]>().notNull().default([]),
    /** Kept so estimates can be worked out again; null when it was never asked. */
    loadFeedback: jsonb("load_feedback").$type<MovementLoadFeedback[]>(),
    /** Null on results from before this was recorded: they may be either kind. */
    isPastWorkout: boolean("is_past_workout"),
    notes: text("notes"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("workout_results_athlete_performed_idx").on(t.athleteId, t.performedAt),
    uniqueIndex("workout_results_assigned_idx")
      .on(t.assignedWorkoutId)
      .where(sql`${t.assignedWorkoutId} IS NOT NULL`),
    index("workout_results_source_session_idx").on(t.sourceWorkoutId, t.classSessionId),
  ]
);

export const personalRecords = pgTable(
  "personal_records",
  {
    id: text("id").primaryKey(),
    athleteId: text("athlete_id")
      .notNull()
      .references(() => athletes.id, { onDelete: "cascade" }),
    referenceId: text("reference_id").notNull(),
    referenceType: text("reference_type").notNull(),
    category: text("category").notNull(),
    value: numeric("value", { precision: 12, scale: 2 }).notNull(),
    unit: text("unit").notNull(),
    achievedAt: timestamp("achieved_at", { withTimezone: true }).notNull(),
    workoutResultId: text("workout_result_id").references(() => workoutResults.id, {
      onDelete: "set null",
    }),
    previousValue: numeric("previous_value", { precision: 12, scale: 2 }),
  },
  (t) => [index("personal_records_athlete_idx").on(t.athleteId, t.achievedAt)]
);

export const trainingSessions = pgTable(
  "training_sessions",
  {
    id: text("id").primaryKey(),
    athleteId: text("athlete_id")
      .notNull()
      .references(() => athletes.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    blocks: jsonb("blocks").$type<SessionBlock[]>().notNull().default([]),
    totalDurationMinutes: integer("total_duration_minutes").notNull(),
    notes: text("notes"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("training_sessions_athlete_idx").on(t.athleteId, t.date)]
);

/**
 * One Rep Max history per Athlete per Movement (ADR-0010, ADR-0012). The current value
 * is the latest record that is less than a year old. Records with a workout result are
 * rebuilt when it changes; the rest are never rewritten.
 */
export const oneRepMaxes = pgTable(
  "one_rep_maxes",
  {
    id: text("id").primaryKey(),
    athleteId: text("athlete_id")
      .notNull()
      .references(() => athletes.id, { onDelete: "cascade" }),
    movementId: text("movement_id").notNull(),
    /** Pounds; per implement for dumbbell and kettlebell lifts. */
    value: integer("value").notNull(),
    /** OneRepMaxSource: reported | logged | feedback */
    source: text("source").notNull(),
    workoutResultId: text("workout_result_id").references(() => workoutResults.id, {
      onDelete: "set null",
    }),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    index("one_rep_maxes_athlete_movement_idx").on(t.athleteId, t.movementId, t.recordedAt),
    check("one_rep_maxes_value_check", sql`${t.value} > 0`),
    check(
      "one_rep_maxes_source_check",
      sql`${t.source} in ('reported', 'logged', 'feedback')`,
    ),
  ],
);

/**
 * Movements an athlete never wants assigned. Standing and reasonless: present
 * means opted out, absent means opted in (ADR-0013).
 */
export const movementOptOuts = pgTable(
  "movement_opt_outs",
  {
    athleteId: text("athlete_id")
      .notNull()
      .references(() => athletes.id, { onDelete: "cascade" }),
    movementId: text("movement_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.athleteId, t.movementId] })],
);
