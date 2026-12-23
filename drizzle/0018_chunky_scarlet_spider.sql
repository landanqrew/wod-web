CREATE TABLE "movement_opt_outs" (
	"athlete_id" text NOT NULL,
	"movement_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "movement_opt_outs_athlete_id_movement_id_pk" PRIMARY KEY("athlete_id","movement_id")
);
--> statement-breakpoint
ALTER TABLE "movement_opt_outs" ADD CONSTRAINT "movement_opt_outs_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE cascade ON UPDATE no action;