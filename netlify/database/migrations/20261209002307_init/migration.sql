CREATE TABLE "classifications" (
	"event_id" integer PRIMARY KEY,
	"bucket" text NOT NULL,
	"confidence" real NOT NULL,
	"method" text NOT NULL,
	"reason" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "daily_checkins" (
	"id" serial PRIMARY KEY,
	"user_id" integer NOT NULL,
	"date" date NOT NULL,
	"kept_event_ids" jsonb DEFAULT '[]' NOT NULL,
	"note" text,
	"note_event_id" integer
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" serial PRIMARY KEY,
	"user_id" integer NOT NULL,
	"source_id" text NOT NULL,
	"kind" text NOT NULL,
	"repo_id" integer,
	"title" text NOT NULL,
	"url" text,
	"occurred_at" timestamp with time zone NOT NULL,
	"metadata" jsonb DEFAULT '{}' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "github_tokens" (
	"user_id" integer PRIMARY KEY,
	"access_token" text NOT NULL,
	"refresh_token" text,
	"access_expires_at" timestamp with time zone,
	"refresh_expires_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "receipts" (
	"id" serial PRIMARY KEY,
	"user_id" integer NOT NULL,
	"year" integer NOT NULL,
	"draft" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"writer" text NOT NULL,
	"model" text,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"cost_estimate" real DEFAULT 0 NOT NULL,
	"evidence_hash" text NOT NULL,
	"verification_report" jsonb NOT NULL,
	"edited_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "repos" (
	"id" serial PRIMARY KEY,
	"user_id" integer NOT NULL,
	"owner" text NOT NULL,
	"name" text NOT NULL,
	"is_private" boolean DEFAULT false NOT NULL,
	"primary_language" text
);
--> statement-breakpoint
CREATE TABLE "sync_runs" (
	"id" serial PRIMARY KEY,
	"user_id" integer NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"cursor" jsonb DEFAULT '{"phase":"prs","after":null}' NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"counts" jsonb DEFAULT '{"prs":0,"reviews":0,"issues":0,"commits":0,"repos":0}' NOT NULL,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "usage_ledger" (
	"id" serial PRIMARY KEY,
	"date" date DEFAULT CURRENT_DATE NOT NULL,
	"kind" text NOT NULL,
	"units" real NOT NULL,
	"estimated_credits" real NOT NULL,
	"user_id" integer,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY,
	"github_id" bigint NOT NULL UNIQUE,
	"login" text NOT NULL,
	"display_name" text,
	"avatar_url" text,
	"time_zone" text DEFAULT 'UTC' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX "daily_checkins_user_date" ON "daily_checkins" ("user_id","date");--> statement-breakpoint
CREATE UNIQUE INDEX "events_user_source" ON "events" ("user_id","source_id");--> statement-breakpoint
CREATE INDEX "events_user_time" ON "events" ("user_id","occurred_at");--> statement-breakpoint
CREATE INDEX "receipts_user_year" ON "receipts" ("user_id","year","generated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "repos_user_full_name" ON "repos" ("user_id","owner","name");--> statement-breakpoint
CREATE INDEX "sync_runs_user" ON "sync_runs" ("user_id","started_at");--> statement-breakpoint
CREATE INDEX "usage_ledger_date" ON "usage_ledger" ("date","kind");--> statement-breakpoint
ALTER TABLE "classifications" ADD CONSTRAINT "classifications_event_id_events_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "daily_checkins" ADD CONSTRAINT "daily_checkins_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "daily_checkins" ADD CONSTRAINT "daily_checkins_note_event_id_events_id_fkey" FOREIGN KEY ("note_event_id") REFERENCES "events"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_repo_id_repos_id_fkey" FOREIGN KEY ("repo_id") REFERENCES "repos"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "github_tokens" ADD CONSTRAINT "github_tokens_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "repos" ADD CONSTRAINT "repos_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "sync_runs" ADD CONSTRAINT "sync_runs_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;