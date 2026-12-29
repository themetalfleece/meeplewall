CREATE TYPE "public"."bgg_game_link_kind" AS ENUM('expansion_for', 'has_expansion', 'reimplements', 'reimplemented_by', 'integrates_with');--> statement-breakpoint
CREATE TYPE "public"."bgg_game_type" AS ENUM('base_game', 'expansion');--> statement-breakpoint
CREATE TABLE "bgg_game_links" (
	"game_id" integer NOT NULL,
	"linked_id" integer NOT NULL,
	"linked_name" text NOT NULL,
	"kind" "bgg_game_link_kind" NOT NULL,
	CONSTRAINT "bgg_game_links_game_id_linked_id_kind_pk" PRIMARY KEY("game_id","linked_id","kind")
);
--> statement-breakpoint
ALTER TABLE "bgg_games" ADD COLUMN "type" "bgg_game_type" DEFAULT 'base_game' NOT NULL;--> statement-breakpoint
ALTER TABLE "bgg_game_links" ADD CONSTRAINT "bgg_game_links_game_id_bgg_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."bgg_games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bgg_game_links_linked_id_kind_index" ON "bgg_game_links" USING btree ("linked_id","kind");--> statement-breakpoint
CREATE INDEX "bgg_games_type_index" ON "bgg_games" USING btree ("type");