import type { Config, Context } from "@netlify/functions";
import { admin, getUser, verifyRequestOrigin } from "@netlify/identity";
import { desc, eq } from "drizzle-orm";
import { db } from "../../db/index.js";
import { announcements } from "../../db/schema.js";
import { deleteAllUserFiles } from "../../db/storage.js";

const json = (data: unknown, status = 200) => Response.json(data, { status });
// Only this account can use the admin panel.
const ADMIN_EMAIL = "mrigendrasingh702@gmail.com";
const isOwnerEmail = (email?: string | null) => (email ?? "").trim().toLowerCase() === ADMIN_EMAIL;
const isAdmin = (u: { email?: string } | null) => !!u && isOwnerEmail(u.email);

const publicUser = (u: any) => ({
  id: u.id,
  email: u.email,
  name: u.name ?? u.userMetadata?.full_name ?? "",
  isAdmin: isOwnerEmail(u.email),
  confirmed: !!u.confirmedAt,
  createdAt: u.createdAt ?? null,
  lastSignInAt: u.lastSignInAt ?? null,
});

async function allUsers() {
  const out: any[] = [];
  for (let page = 1; page <= 50; page++) {
    const batch = await admin.listUsers({ page, perPage: 100 });
    out.push(...batch);
    if (batch.length < 100) break;
  }
  return out;
}

export default async (req: Request, context: Context) => {
  const me = await getUser();
  if (!me) return json({ error: "Please sign in." }, 401);
  if (!isAdmin(me)) return json({ error: "Admins only." }, 403);
  if (req.method !== "GET") {
    try { verifyRequestOrigin(req); } catch { return json({ error: "Bad origin." }, 403); }
  }

  const { resource, id } = context.params;

  try {
    if (resource === "stats" && req.method === "GET") {
      const users = await allUsers();
      const week = Date.now() - 7 * 864e5;
      const [ann] = await db.select().from(announcements).where(eq(announcements.active, true)).orderBy(desc(announcements.createdAt)).limit(1);
      const byDay: Record<string, number> = {};
      for (let i = 13; i >= 0; i--) byDay[new Date(Date.now() - i * 864e5).toISOString().slice(0, 10)] = 0;
      for (const u of users) {
        const d = u.createdAt?.slice(0, 10);
        if (d && d in byDay) byDay[d]++;
      }
      return json({
        totalUsers: users.length,
        confirmedUsers: users.filter((u) => u.confirmedAt).length,
        newThisWeek: users.filter((u) => u.createdAt && Date.parse(u.createdAt) >= week).length,
        activeThisWeek: users.filter((u) => u.lastSignInAt && Date.parse(u.lastSignInAt) >= week).length,
        signupsByDay: Object.entries(byDay).map(([date, count]) => ({ date, count })),
        activeAnnouncement: ann ?? null,
      });
    }

    if (resource === "users") {
      if (req.method === "GET" && !id) {
        const users = await allUsers();
        users.sort((a, b) => Date.parse(b.createdAt ?? "0") - Date.parse(a.createdAt ?? "0"));
        return json(users.map(publicUser));
      }
      if (!id) return json({ error: "Missing user id." }, 400);
      if (id === me.id) return json({ error: "You can’t delete the admin account." }, 400);
      if (req.method === "DELETE") {
        const target = await admin.getUser(id);
        if (isOwnerEmail(target.email)) return json({ error: "You can’t delete the admin account." }, 400);
        await admin.deleteUser(id);
        // Remove the user's stored files too.
        await deleteAllUserFiles(id).catch((err) => console.error("File cleanup failed", err));
        return json({ ok: true });
      }
    }

    if (resource === "announcements") {
      if (req.method === "GET" && !id) {
        return json(await db.select().from(announcements).orderBy(desc(announcements.createdAt)).limit(50));
      }
      if (req.method === "POST" && !id) {
        const body = await req.json().catch(() => ({}));
        const message = String(body.message ?? "").trim();
        const tone = ["info", "success", "warning"].includes(body.tone) ? body.tone : "info";
        if (!message || message.length > 500) return json({ error: "Message must be 1–500 characters." }, 400);
        // Only one announcement is live at a time.
        await db.update(announcements).set({ active: false }).where(eq(announcements.active, true));
        const [row] = await db.insert(announcements).values({ message, tone, authorEmail: me.email ?? "admin" }).returning();
        return json(row, 201);
      }
      const num = Number(id);
      if (!Number.isInteger(num)) return json({ error: "Invalid id." }, 400);
      if (req.method === "PATCH") {
        const { active } = await req.json().catch(() => ({}));
        if (typeof active !== "boolean") return json({ error: "Invalid request." }, 400);
        if (active) await db.update(announcements).set({ active: false }).where(eq(announcements.active, true));
        const [row] = await db.update(announcements).set({ active }).where(eq(announcements.id, num)).returning();
        return row ? json(row) : json({ error: "Not found." }, 404);
      }
      if (req.method === "DELETE") {
        await db.delete(announcements).where(eq(announcements.id, num));
        return json({ ok: true });
      }
    }
    return json({ error: "Not found." }, 404);
  } catch (err) {
    console.error(err);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
};

export const config: Config = {
  path: ["/api/admin/:resource", "/api/admin/:resource/:id"],
};
