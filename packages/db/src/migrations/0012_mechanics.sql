CREATE TABLE "bgg_game_mechanics" (
	"game_id" integer NOT NULL,
	"mechanic_id" integer NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "bgg_game_mechanics_game_id_mechanic_id_pk" PRIMARY KEY("game_id","mechanic_id")
);
--> statement-breakpoint
CREATE TABLE "bgg_mechanics" (
	"id" integer PRIMARY KEY NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bgg_game_mechanics" ADD CONSTRAINT "bgg_game_mechanics_game_id_bgg_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."bgg_games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bgg_game_mechanics" ADD CONSTRAINT "bgg_game_mechanics_mechanic_id_bgg_mechanics_id_fk" FOREIGN KEY ("mechanic_id") REFERENCES "public"."bgg_mechanics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bgg_game_mechanics_mechanic_id_index" ON "bgg_game_mechanics" USING btree ("mechanic_id");--> statement-breakpoint
ALTER TABLE "bgg_games" DROP COLUMN "mechanics";