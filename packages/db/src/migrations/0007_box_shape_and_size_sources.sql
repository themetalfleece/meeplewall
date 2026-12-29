CREATE TABLE "box_estimate_runs" (
	"version" integer PRIMARY KEY NOT NULL,
	"finished_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bgg_games" ADD COLUMN "families" jsonb;--> statement-breakpoint
ALTER TABLE "bgg_games" ADD COLUMN "package_shape" text;--> statement-breakpoint
ALTER TABLE "bgg_games" ADD COLUMN "package_shape_params" jsonb;--> statement-breakpoint
ALTER TABLE "bgg_games" ADD COLUMN "package_shape_source" text;--> statement-breakpoint
ALTER TABLE "bgg_games" ADD COLUMN "box_size_source" text;--> statement-breakpoint
ALTER TABLE "bgg_games" ADD CONSTRAINT "bgg_games_package_shape_check" CHECK ("bgg_games"."package_shape" in ('box', 'rect-tin', 'round-tin', 'tube', 'foil-bag', 'pouch'));--> statement-breakpoint
ALTER TABLE "bgg_games" ADD CONSTRAINT "bgg_games_package_shape_source_check" CHECK ("bgg_games"."package_shape_source" in ('bgg', 'manual'));--> statement-breakpoint
ALTER TABLE "bgg_games" ADD CONSTRAINT "bgg_games_box_size_source_check" CHECK ("bgg_games"."box_size_source" in ('measured', 'estimated', 'manual'));--> statement-breakpoint
ALTER TABLE "bgg_games" ADD CONSTRAINT "bgg_games_box_width_mm_check" CHECK ("bgg_games"."box_width_mm" > 0);--> statement-breakpoint
ALTER TABLE "bgg_games" ADD CONSTRAINT "bgg_games_box_height_mm_check" CHECK ("bgg_games"."box_height_mm" > 0);--> statement-breakpoint
ALTER TABLE "bgg_games" ADD CONSTRAINT "bgg_games_box_depth_mm_check" CHECK ("bgg_games"."box_depth_mm" > 0);