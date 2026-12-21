import { pgTable, serial, text, timestamp, boolean, bigint, integer, index } from "drizzle-orm/pg-core";

export const announcements = pgTable("announcements", {
  id: serial().primaryKey(),
  message: text().notNull(),
  tone: text().notNull().default("info"),
  active: boolean().notNull().default(true),
  authorEmail: text("author_email").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const files = pgTable("files", {
  id: text().primaryKey(),
  userId: text("user_id").notNull(),
  name: text().notNull(),
  size: bigint({ mode: "number" }).notNull(),
  type: text().notNull().default(""),
  chunks: integer().notNull(),
  status: text().notNull().default("uploading"),
  starred: boolean().notNull().default(false),
  trashedAt: timestamp("trashed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [index("files_user_idx").on(t.userId)]);
