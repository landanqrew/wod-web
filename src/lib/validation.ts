import { z } from "zod";
import { MAX_SEGMENTS, WorkoutFormat, ScoreType, SessionBlockType } from "@/lib/domain/models/workout";
import { MAX_CARDIO_MINUTES } from "@/lib/domain/cardio/cardio";
import { MAX_DISTANCE_METERS, MAX_TIME_SECONDS } from "@/lib/domain/tracking/cardio-entry";
import { intervalDefaults, intervalMinutes, IntervalPreset } from "@/lib/domain/intervals";
import { Sex, TrainingExperience } from "@/lib/domain/models/athlete";
import { Equipment } from "@/lib/domain/models/equipment";
import { Joint, Modality, MovementPattern, Muscle } from "@/lib/domain/models/body";
import { DifficultyTier } from "@/lib/domain/models/movement";
import { MembershipRole } from "@/lib/domain/models/gym";
import {
  ImpedimentCategory,
  ImpedimentSeverity,
} from "@/lib/domain/models/impediment";

const enumOf = <T extends Record<string, string>>(e: T) =>
  z.enum(Object.values(e) as [string, ...string[]]);

const heartRateZoneSchema = z.literal([1, 2, 3, 4, 5]);

export const prescriptionSchema = z.object({
  movementId: z.string().min(1),
  reps: z.number().int().nonnegative().optional(),
  load: z.number().nonnegative().optional(),
  distance: z.number().nonnegative().optional(),
  duration: z.number().nonnegative().optional(),
  heartRateZone: heartRateZoneSchema.optional(),
  calories: z.number().nonnegative().optional(),
  percentOfMax: z.number().int().min(30).max(100).optional(),
  notes: z.string().max(400).optional(),
});

const segmentIndexSchema = z.number().int().min(0).max(MAX_SEGMENTS - 1).default(0);

/** Which of a Class Session's Segments to write: replace one, or add another. */
export const segmentTargetSchema = z.union([z.literal("append"), segmentIndexSchema]);

export const assignedWorkoutOverrideSchema = z
  .object({
    assignedWorkoutId: z.string().min(1),
    movementIndex: z.number().int().nonnegative().max(19),
    movementId: z.string().min(1).optional(),
    reps: z.number().int().nonnegative().max(10_000).optional(),
    load: z.number().nonnegative().max(2_000).optional(),
    duration: z.number().int().nonnegative().max(86_400).optional(),
  })
  .refine(
    ({ movementId, reps, load, duration }) =>
      movementId !== undefined ||
      reps !== undefined ||
      load !== undefined ||
      duration !== undefined,
    { message: "At least one override is required" },
  );

export const promoteLoadAdjustmentSchema = z.object({
  classSessionId: z.string().min(1),
  assignedWorkoutId: z.string().min(1),
  movementIndex: z.number().int().nonnegative().max(19),
  reason: z.enum(["capability", "injury"]),
  reviewAfterSessions: z.number().int().min(1).max(20).default(5),
});

const MAX_WORKOUT_MINUTES = 300;

export const workoutSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  format: enumOf(WorkoutFormat),
  movements: z.array(prescriptionSchema).max(20),
  timeCap: z.number().int().positive().max(240).optional(),
  rounds: z.number().int().positive().max(100).optional(),
  workInterval: z.number().int().positive().optional(),
  restInterval: z.number().int().nonnegative().optional(),
  emomMinutes: z.number().int().positive().max(120).optional(),
  scoreType: enumOf(ScoreType),
  description: z.string().max(1000).optional(),
  isBenchmark: z.boolean(),
  estimatedDuration: z.number().int().positive().max(MAX_WORKOUT_MINUTES).optional(),
});

export const segmentsSchema = z.array(workoutSchema).min(1).max(MAX_SEGMENTS);

const programmedPrescriptionSchema = prescriptionSchema.extend({
  rxLoad: z
    .object({
      male: z.number().nonnegative().max(2000),
      female: z.number().nonnegative().max(2000),
    })
    .optional(),
});

const programmedFormatFields: Record<
  WorkoutFormat,
  Array<"timeCap" | "rounds" | "workInterval" | "restInterval" | "emomMinutes">
> = {
  [WorkoutFormat.AMRAP]: ["timeCap"],
  [WorkoutFormat.EMOM]: ["emomMinutes", "rounds", "workInterval"],
  [WorkoutFormat.ForTime]: ["timeCap"],
  [WorkoutFormat.RoundsForTime]: ["rounds", "timeCap"],
  [WorkoutFormat.Tabata]: ["rounds", "workInterval", "restInterval"],
  [WorkoutFormat.Interval]: ["rounds", "workInterval", "restInterval"],
  [WorkoutFormat.Strength]: ["rounds"],
  [WorkoutFormat.Chipper]: ["timeCap"],
  [WorkoutFormat.Ladder]: ["timeCap"],
  [WorkoutFormat.Cardio]: [],
};

export const programmedWorkoutSchema = workoutSchema
  .extend({
    movements: z.array(programmedPrescriptionSchema).min(1).max(20),
  })
  .superRefine((workout, context) => {
    const required: Partial<
      Record<WorkoutFormat, Array<keyof typeof workout>>
    > = {
      [WorkoutFormat.AMRAP]: ["timeCap"],
      [WorkoutFormat.EMOM]: ["emomMinutes"],
      [WorkoutFormat.RoundsForTime]: ["rounds"],
      [WorkoutFormat.Tabata]: ["workInterval", "restInterval"],
      [WorkoutFormat.Interval]: ["workInterval", "restInterval"],
    };
    for (const field of required[workout.format as WorkoutFormat] ?? []) {
      if (workout[field] === undefined) {
        context.addIssue({
          code: "custom",
          path: [field],
          message: `${String(field)} is required for ${workout.format}`,
        });
      }
    }

    const allowed = new Set(
      programmedFormatFields[workout.format as WorkoutFormat] ?? [],
    );
    for (const field of [
      "timeCap",
      "rounds",
      "workInterval",
      "restInterval",
      "emomMinutes",
    ] as const) {
      if (!allowed.has(field) && workout[field] !== undefined) {
        context.addIssue({
          code: "custom",
          path: [field],
          message: `${field} does not apply to ${workout.format}`,
        });
      }
    }
  });

export const generateOptionsSchema = z
  .object({
    format: enumOf(WorkoutFormat),
    movementCount: z.number().int().min(1).max(10).optional(),
    modalities: z.array(enumOf(Modality)).optional(),
    movementPatterns: z.array(enumOf(MovementPattern)).optional(),
    timeCap: z.number().int().min(1).max(120).optional(),
    rounds: z.number().int().min(1).max(50).optional(),
    emomMinutes: z.number().int().min(1).max(90).optional(),
    workInterval: z.number().int().positive().max(3600).optional(),
    restInterval: z.number().int().nonnegative().max(3600).optional(),
    intervalPreset: enumOf(IntervalPreset).optional(),
    excludeMovements: z.array(z.string()).optional(),
    cardioMovementId: z.string().min(1).optional(),
    cardioMinutes: z.number().int().min(1).max(MAX_CARDIO_MINUTES).optional(),
    heartRateZone: heartRateZoneSchema.optional(),
  })
  .superRefine((options, context) => {
    const allowed = new Set(
      programmedFormatFields[options.format as WorkoutFormat] ?? [],
    );
    for (const field of [
      "timeCap",
      "rounds",
      "emomMinutes",
      "workInterval",
      "restInterval",
    ] as const) {
      if (!allowed.has(field) && options[field] !== undefined) {
        context.addIssue({
          code: "custom",
          path: [field],
          message: `${field} does not apply to ${options.format}`,
        });
      }
    }
    if (options.format !== WorkoutFormat.Interval) {
      if (options.intervalPreset) {
        context.addIssue({
          code: "custom",
          path: ["intervalPreset"],
          message: `intervalPreset does not apply to ${options.format}`,
        });
      }
      return;
    }
    const defaults = intervalDefaults(options.intervalPreset);
    const minutes = intervalMinutes({
      rounds: options.rounds ?? defaults.rounds,
      workInterval: options.workInterval ?? defaults.workInterval,
      restInterval: options.restInterval ?? defaults.restInterval,
    });
    if (minutes > MAX_WORKOUT_MINUTES) {
      context.addIssue({
        code: "custom",
        path: ["rounds"],
        message: `Intervals must total ${MAX_WORKOUT_MINUTES} minutes or less`,
      });
    }
  });

/** Solo generation's Segments in order: ones to generate, among ones already chosen. */
export const segmentPlansSchema = z
  .array(
    z.union([
      z.strictObject({ workout: workoutSchema }),
      z.strictObject({ options: generateOptionsSchema }),
    ]),
  )
  .min(1)
  .max(MAX_SEGMENTS);

export const movementResultSchema = z.object({
  movementId: z.string().min(1),
  load: z.number().nonnegative().max(2000).optional(),
  sets: z.number().int().positive().max(1000).optional(),
  reps: z.number().int().nonnegative().max(10000).optional(),
  calories: z.number().nonnegative().max(10_000).optional(),
  distance: z.number().nonnegative().max(MAX_DISTANCE_METERS).optional(),
  duration: z.number().nonnegative().max(MAX_TIME_SECONDS).optional(),
  heartRateZone: heartRateZoneSchema.optional(),
  rx: z.boolean(),
});

export const loadFeedbackSchema = z
  .array(
    z.object({
      movementId: z.string().min(1),
      feedback: z.enum(["too_light", "just_right", "too_heavy"]),
    }),
  )
  .max(20);

/** Optional onboarding / profile questions that seed load estimates. */
export const strengthBasicsSchema = z.object({
  bodyweight: z.number().int().min(60).max(600).optional(),
  experience: enumOf(TrainingExperience).optional(),
  keyLifts: z
    .array(
      z.object({
        movementId: z.enum(["back_squat", "deadlift", "bench_press", "strict_press"]),
        load: z.number().positive().max(2000),
        reps: z.number().int().min(1).max(10),
      }),
    )
    .max(4)
    .default([]),
});

export const logResultSchema = z.object({
  /** Persist the workout first when logging something freshly generated. */
  workout: workoutSchema.optional(),
  workoutId: z.string().min(1),
  /** Links the results of one solo session's Segments. */
  sessionGroupId: z.string().min(1).max(100).optional(),
  performedAt: z.string().min(4),
  scoreType: enumOf(ScoreType),
  timeSeconds: z.number().int().nonnegative().max(MAX_TIME_SECONDS).optional(),
  roundsCompleted: z.number().int().nonnegative().max(1000).optional(),
  partialReps: z.number().int().nonnegative().max(1000).optional(),
  peakLoad: z.number().int().nonnegative().max(2000).optional(),
  totalReps: z.number().int().nonnegative().max(100_000).optional(),
  totalCalories: z.number().int().nonnegative().max(10_000).optional(),
  totalDistance: z.number().int().nonnegative().max(MAX_DISTANCE_METERS).optional(),
  averageHeartRate: z.number().int().min(30).max(250).optional(),
  rpe: z.number().min(1).max(10).optional(),
  rx: z.boolean(),
  scalingTier: enumOf(DifficultyTier).optional(),
  movementResults: z.array(movementResultSchema).max(20),
  /** "Too light / just right / too heavy" per weighted movement. */
  loadFeedback: loadFeedbackSchema.optional(),
  notes: z.string().max(2000).optional(),
});

/** A workout done earlier and typed in from memory; the server builds its Workout. */
export const pastWorkoutSchema = logResultSchema
  .omit({
    workout: true,
    workoutId: true,
    sessionGroupId: true,
    scoreType: true,
    peakLoad: true,
    loadFeedback: true,
  })
  .extend({
    performedAt: z.iso.datetime(),
    format: enumOf(WorkoutFormat),
    timeCap: workoutSchema.shape.timeCap,
    rounds: workoutSchema.shape.rounds,
    workInterval: workoutSchema.shape.workInterval,
    restInterval: workoutSchema.shape.restInterval,
    emomMinutes: workoutSchema.shape.emomMinutes,
    intervalPreset: enumOf(IntervalPreset).optional(),
    movementResults: z.array(movementResultSchema).min(1).max(20),
  });

/** Everything about a logged result that can be corrected; its Workout stays as it was. */
export const editResultSchema = logResultSchema
  .omit({ workout: true, workoutId: true, scoreType: true })
  .extend({ performedAt: z.iso.datetime() });

/** Class lineage is resolved server-side from the athlete's Reservation. */
export const assignedWorkoutResultSchema = logResultSchema.omit({
  workout: true,
  workoutId: true,
  sessionGroupId: true,
}).extend({ assignedWorkoutId: z.string().min(1) });

const localDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use an ISO local date (YYYY-MM-DD)")
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`);
    return (
      !Number.isNaN(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === value
    );
  }, "Use a valid local date");

export const impedimentInputSchema = z
  .object({
    category: enumOf(ImpedimentCategory),
    severity: enumOf(ImpedimentSeverity),
    affectedMuscles: z.array(enumOf(Muscle)).max(24),
    affectedJoints: z.array(enumOf(Joint)).max(24),
    description: z.string().max(400).default(""),
    startDate: localDateSchema,
    endDate: localDateSchema.optional(),
    trimester: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
    weeksPostpartum: z.number().int().min(0).max(200).optional(),
  })
  .superRefine(({ startDate, endDate }, context) => {
    if (endDate !== undefined && endDate < startDate) {
      context.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "End date cannot be before start date",
      });
    }
  });

export const onboardingSchema = z.object({
  name: z.string().min(1).max(80),
  sex: enumOf(Sex),
  equipment: z.array(enumOf(Equipment)).min(1),
  preferredDuration: z.number().int().min(10).max(180),
  framework: z.string().max(40).optional(),
  impediments: z.array(impedimentInputSchema).max(6).default([]),
  /** Optional answers that seed starting loads. */
  strength: strengthBasicsSchema.optional(),
});

export const gymFloorEntrySchema = z.object({
  equipment: enumOf(Equipment).refine(
    (equipment) => equipment !== Equipment.None,
    "Bodyweight is not floor equipment",
  ),
  stationCount: z.number().int().positive().max(10_000).optional(),
});

export const gymInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  recoveryWindowHours: z.number().int().min(0).max(720).default(48),
  floor: z
    .array(gymFloorEntrySchema)
    .max(Object.values(Equipment).length)
    .refine(
      (entries) =>
        new Set(entries.map(({ equipment }) => equipment)).size ===
        entries.length,
      "Each equipment type can appear only once",
    ),
});

export const membershipGrantSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  role: z.enum([MembershipRole.Coach, MembershipRole.Member]),
});

const weeklyClassTimeSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  localTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
});

export const gymClassInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  coachAthleteId: z.string().min(1),
  weeklyTimes: z
    .array(weeklyClassTimeSchema)
    .min(1)
    .max(7)
    .refine(
      (times) => new Set(times.map(({ dayOfWeek }) => dayOfWeek)).size === times.length,
      "A Class can meet only once per weekday",
    ),
  timeZone: z.string().refine((timeZone) => {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone }).format();
      return true;
    } catch {
      return false;
    }
  }, "Use a valid IANA time zone"),
  capacity: z.number().int().positive().max(10_000),
});

export const sessionBlockSchema = z.object({
  type: enumOf(SessionBlockType),
  durationMinutes: z.number().int().positive().max(180),
  workout: workoutSchema.optional(),
  notes: z.string().max(2000).optional(),
});

export const saveSessionSchema = z.object({
  date: z.string().min(4),
  blocks: z.array(sessionBlockSchema).max(10),
  totalDurationMinutes: z.number().int().positive().max(300),
  notes: z.string().max(2000).optional(),
});

export type LogResultInput = z.infer<typeof logResultSchema>;
export type PastWorkoutInput = z.infer<typeof pastWorkoutSchema>;
export type OnboardingInput = z.infer<typeof onboardingSchema>;
export type GenerateOptionsInput = z.infer<typeof generateOptionsSchema>;
export type SaveSessionInput = z.infer<typeof saveSessionSchema>;
export type GymInput = z.infer<typeof gymInputSchema>;
export type MembershipGrantInput = z.infer<typeof membershipGrantSchema>;
export type GymClassInput = z.infer<typeof gymClassInputSchema>;

export const zone2TargetSchema = z.number().int().min(10).max(2000);

export const movementOptOutSchema = z.object({
  movementId: z.string().min(1),
  optedOut: z.boolean(),
});
