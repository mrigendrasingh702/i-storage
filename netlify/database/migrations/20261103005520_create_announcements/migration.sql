CREATE TABLE "announcements" (
	"id" serial PRIMARY KEY,
	"message" text NOT NULL,
	"tone" text DEFAULT 'info' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"author_email" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
