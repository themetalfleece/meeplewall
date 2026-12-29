CREATE TYPE "public"."collection_sync_failure" AS ENUM('bgg_unavailable', 'fetch_failed');--> statement-breakpoint
CREATE TABLE "blocked_usernames" (
	"username" text PRIMARY KEY NOT NULL,
	"blocked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ip_sync_requests" (
	"ip_hash" text NOT NULL,
	"username" text NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ip_sync_requests_ip_hash_username_pk" PRIMARY KEY("ip_hash","username")
);
--> statement-breakpoint
CREATE TABLE "not_found_usernames" (
	"username" text PRIMARY KEY NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "image_jobs" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "refresh_log" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "image_jobs" CASCADE;--> statement-breakpoint
DROP TABLE "refresh_log" CASCADE;--> statement-breakpoint
DROP INDEX "collection_syncs_claim_index";--> statement-breakpoint
ALTER TABLE "collection_syncs" ALTER COLUMN "started_at" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "collection_syncs" ALTER COLUMN "started_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "user_collections" ALTER COLUMN "fetched_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "bgg_users" ADD COLUMN "last_viewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "collection_syncs" ADD COLUMN "priority" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "collection_syncs" ADD COLUMN "failure_reason" "collection_sync_failure";--> statement-breakpoint
ALTER TABLE "collection_syncs" ADD COLUMN "queued_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "collection_syncs" ADD COLUMN "fetched_items" jsonb;--> statement-breakpoint
ALTER TABLE "collection_syncs" ADD COLUMN "awaited_batch_keys" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "collection_syncs" ADD COLUMN "expected_count" integer;--> statement-breakpoint
ALTER TABLE "collection_syncs" ADD COLUMN "stored_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "ip_sync_requests_requested_at_index" ON "ip_sync_requests" USING btree ("requested_at");--> statement-breakpoint
ALTER TABLE "collection_syncs" DROP COLUMN "attempts";--> statement-breakpoint
ALTER TABLE "collection_syncs" DROP COLUMN "locked_by";--> statement-breakpoint
ALTER TABLE "collection_syncs" DROP COLUMN "locked_until";--> statement-breakpoint
DROP TYPE "public"."image_job_status";--> statement-breakpoint
DROP TYPE "public"."refresh_status";--> statement-breakpoint
-- A sync still running has no job on the new queue, so it would never finish: fail it.
UPDATE "collection_syncs" SET "status" = 'failed', "failure_reason" = 'fetch_failed', "finished_at" = now() WHERE "status" = 'running';