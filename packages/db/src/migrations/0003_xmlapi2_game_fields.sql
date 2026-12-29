ALTER TABLE "bgg_games" ADD COLUMN "rank" integer;--> statement-breakpoint
ALTER TABLE "bgg_games" ADD COLUMN "designers" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "bgg_games" ADD COLUMN "artists" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "bgg_games" ADD COLUMN "publishers" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "bgg_games" ADD COLUMN "best_player_counts" integer[];--> statement-breakpoint
ALTER TABLE "bgg_games" ADD COLUMN "best_players_summary" text;--> statement-breakpoint
ALTER TABLE "bgg_games" ADD COLUMN "player_count_poll" jsonb;--> statement-breakpoint
ALTER TABLE "bgg_games" DROP COLUMN "publisher";