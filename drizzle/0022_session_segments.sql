DROP INDEX "assigned_workouts_reservation_idx";--> statement-breakpoint
DROP INDEX "programmed_workouts_session_idx";--> statement-breakpoint
ALTER TABLE "assigned_workouts" ADD COLUMN "segment_index" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "programmed_workouts" ADD COLUMN "segment_index" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "workout_results" ADD COLUMN "session_group_id" text;--> statement-breakpoint
CREATE UNIQUE INDEX "assigned_workouts_reservation_segment_idx" ON "assigned_workouts" USING btree ("reservation_id","segment_index");--> statement-breakpoint
CREATE UNIQUE INDEX "programmed_workouts_session_segment_idx" ON "programmed_workouts" USING btree ("class_session_id","segment_index");