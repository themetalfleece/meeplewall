ALTER TABLE "bgg_game_mechanics" RENAME TO "bgg_game_tags";--> statement-breakpoint
ALTER TABLE "bgg_mechanics" RENAME TO "bgg_tags";--> statement-breakpoint
ALTER TABLE "bgg_game_tags" RENAME COLUMN "mechanic_id" TO "tag_id";--> statement-breakpoint
ALTER TABLE "bgg_game_tags" DROP CONSTRAINT "bgg_game_mechanics_game_id_bgg_games_id_fk";
--> statement-breakpoint
ALTER TABLE "bgg_game_tags" DROP CONSTRAINT "bgg_game_mechanics_mechanic_id_bgg_mechanics_id_fk";
--> statement-breakpoint
DROP INDEX "bgg_game_mechanics_mechanic_id_index";--> statement-breakpoint
ALTER TABLE "bgg_game_tags" DROP CONSTRAINT "bgg_game_mechanics_game_id_mechanic_id_pk";--> statement-breakpoint
ALTER TABLE "bgg_game_tags" ADD CONSTRAINT "bgg_game_tags_game_id_tag_id_pk" PRIMARY KEY("game_id","tag_id");--> statement-breakpoint
ALTER TABLE "bgg_game_tags" ADD CONSTRAINT "bgg_game_tags_game_id_bgg_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."bgg_games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bgg_game_tags" ADD CONSTRAINT "bgg_game_tags_tag_id_bgg_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."bgg_tags"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bgg_game_tags_tag_id_index" ON "bgg_game_tags" USING btree ("tag_id");