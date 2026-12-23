CREATE TABLE "one_rep_maxes" (
	"id" text PRIMARY KEY NOT NULL,
	"athlete_id" text NOT NULL,
	"movement_id" text NOT NULL,
	"value" integer NOT NULL,
	"source" text NOT NULL,
	"workout_result_id" text,
	"recorded_at" timestamp with time zone NOT NULL,
	CONSTRAINT "one_rep_maxes_value_check" CHECK ("one_rep_maxes"."value" > 0),
	CONSTRAINT "one_rep_maxes_source_check" CHECK ("one_rep_maxes"."source" in ('reported', 'logged', 'feedback'))
);
--> statement-breakpoint
ALTER TABLE "athletes" ADD COLUMN "bodyweight" integer;--> statement-breakpoint
ALTER TABLE "athletes" ADD COLUMN "experience" text;--> statement-breakpoint
ALTER TABLE "one_rep_maxes" ADD CONSTRAINT "one_rep_maxes_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "one_rep_maxes" ADD CONSTRAINT "one_rep_maxes_workout_result_id_workout_results_id_fk" FOREIGN KEY ("workout_result_id") REFERENCES "public"."workout_results"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "one_rep_maxes_athlete_movement_idx" ON "one_rep_maxes" USING btree ("athlete_id","movement_id","recorded_at");