ALTER TABLE "bgg_games" ADD COLUMN "data_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "user_collections" ADD COLUMN "data_version" integer DEFAULT 1 NOT NULL;