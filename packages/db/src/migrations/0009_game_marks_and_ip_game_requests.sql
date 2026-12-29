CREATE TYPE "public"."not_found_game_kind" AS ENUM('unknown', 'not_board_game', 'unavailable');--> statement-breakpoint
CREATE TABLE "ip_game_requests" (
	"ip_hash" text NOT NULL,
	"bgg_id" integer NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "not_found_games" (
	"bgg_id" integer PRIMARY KEY NOT NULL,
	"kind" "not_found_game_kind" NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "ip_game_requests_ip_hash_requested_at_index" ON "ip_game_requests" USING btree ("ip_hash","requested_at");--> statement-breakpoint
CREATE INDEX "ip_game_requests_requested_at_index" ON "ip_game_requests" USING btree ("requested_at");