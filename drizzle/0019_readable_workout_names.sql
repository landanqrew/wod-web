-- Generated names used to carry the raw format id: "FOR_TIME: Run, V-Up".
UPDATE "workouts" SET "name" = regexp_replace("name", '^FOR_TIME: ', 'FOR TIME: ') WHERE "name" LIKE 'FOR\_TIME: %';--> statement-breakpoint
UPDATE "workouts" SET "name" = regexp_replace("name", '^ROUNDS_FOR_TIME: ', 'ROUNDS FOR TIME: ') WHERE "name" LIKE 'ROUNDS\_FOR\_TIME: %';
