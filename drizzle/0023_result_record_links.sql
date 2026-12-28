ALTER TABLE "workout_results" ADD COLUMN "load_feedback" jsonb;--> statement-breakpoint
ALTER TABLE "workout_results" ADD COLUMN "is_past_workout" boolean;--> statement-breakpoint
-- Past workouts never earned whole-workout PRs, so a result with one is certainly not one.
UPDATE "workout_results" SET "is_past_workout" = false WHERE EXISTS (
  SELECT 1 FROM "personal_records"
  WHERE "personal_records"."workout_result_id" = "workout_results"."id"
    AND "personal_records"."reference_type" = 'workout'
);
