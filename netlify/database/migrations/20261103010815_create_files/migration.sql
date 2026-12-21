CREATE TABLE "files" (
	"id" text PRIMARY KEY,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"size" bigint NOT NULL,
	"type" text DEFAULT '' NOT NULL,
	"chunks" integer NOT NULL,
	"status" text DEFAULT 'uploading' NOT NULL,
	"starred" boolean DEFAULT false NOT NULL,
	"trashed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "files_user_idx" ON "files" ("user_id");