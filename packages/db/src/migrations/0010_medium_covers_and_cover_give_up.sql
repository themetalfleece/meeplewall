ALTER TYPE "public"."image_kind" ADD VALUE 'medium';--> statement-breakpoint
ALTER TABLE "bgg_games" ADD COLUMN "cover_gave_up_at" timestamp with time zone;