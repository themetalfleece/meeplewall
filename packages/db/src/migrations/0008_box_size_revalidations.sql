CREATE TABLE "box_size_revalidations" (
	"bgg_game_id" integer PRIMARY KEY NOT NULL
);
--> statement-breakpoint
ALTER TABLE "box_size_revalidations" ADD CONSTRAINT "box_size_revalidations_bgg_game_id_bgg_games_id_fk" FOREIGN KEY ("bgg_game_id") REFERENCES "public"."bgg_games"("id") ON DELETE cascade ON UPDATE no action;