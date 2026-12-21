import type { Config } from "@netlify/functions";
import { desc, eq } from "drizzle-orm";
import { db } from "../../db/index.js";
import { announcements } from "../../db/schema.js";

export default async () => {
  try {
    const [row] = await db
      .select({ id: announcements.id, message: announcements.message, tone: announcements.tone, createdAt: announcements.createdAt })
      .from(announcements)
      .where(eq(announcements.active, true))
      .orderBy(desc(announcements.createdAt))
      .limit(1);
    return Response.json(row ?? null, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error(err);
    return Response.json(null);
  }
};

export const config: Config = { path: "/api/announcement" };
