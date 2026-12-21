import type { Config, Context } from "@netlify/functions";
import { getUser, verifyRequestOrigin } from "@netlify/identity";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "../../db/index.js";
import { files } from "../../db/schema.js";
import { deleteFileData, fileStore as store } from "../../db/storage.js";

// Each user gets 20 GB. Files are sent in 3 MB pieces so every request stays
// well under the function request/response size limit.
const LIMIT = 20 * 1024 ** 3;
const CHUNK = 3 * 1024 * 1024;

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const chunkKey = (userId: string, fileId: string, n: number) => `${userId}/${fileId}/${n}`;

const publicFile = (f: typeof files.$inferSelect) => ({
  id: f.id,
  name: f.name,
  size: f.size,
  type: f.type,
  chunks: f.chunks,
  starred: f.starred,
  trashed: !!f.trashedAt,
  date: f.createdAt.getTime(),
});

async function usedBytes(userId: string) {
  const [row] = await db
    .select({ total: sql<string>`coalesce(sum(${files.size}), 0)` })
    .from(files)
    .where(eq(files.userId, userId));
  return Number(row?.total ?? 0);
}

export default async (req: Request, context: Context) => {
  const me = await getUser();
  if (!me) return json({ error: "Please sign in to use your storage." }, 401);
  if (req.method !== "GET") {
    try { verifyRequestOrigin(req); } catch { return json({ error: "Bad origin." }, 403); }
  }
  const userId = me.id;
  const { id, action, n } = context.params;

  try {
    // List files, or start a new upload.
    if (!id) {
      if (req.method === "GET") {
        const rows = await db.select().from(files).where(and(eq(files.userId, userId), eq(files.status, "ready")));
        return json({ files: rows.map(publicFile), used: await usedBytes(userId), limit: LIMIT });
      }
      if (req.method === "POST") {
        const body = await req.json().catch(() => ({}));
        const name = String(body.name ?? "").trim().slice(0, 255);
        const size = Number(body.size);
        const type = String(body.type ?? "").slice(0, 200);
        if (!name) return json({ error: "File name is missing." }, 400);
        if (!Number.isSafeInteger(size) || size < 0) return json({ error: "Invalid file size." }, 400);
        if ((await usedBytes(userId)) + size > LIMIT) return json({ error: "This upload exceeds the 20 GB free-plan limit." }, 413);
        const chunks = Math.max(1, Math.ceil(size / CHUNK));
        const fileId = crypto.randomUUID();
        await db.insert(files).values({ id: fileId, userId, name, size, type, chunks });
        return json({ id: fileId, chunkSize: CHUNK, chunks }, 201);
      }
      if (req.method === "DELETE" && new URL(req.url).searchParams.get("trash") === "1") {
        const rows = await db.select({ id: files.id }).from(files).where(and(eq(files.userId, userId), isNotNull(files.trashedAt)));
        for (const r of rows) await deleteFileData(userId, r.id);
        return json({ ok: true, deleted: rows.length });
      }
      return json({ error: "Method not allowed." }, 405);
    }

    const [file] = await db.select().from(files).where(and(eq(files.id, id), eq(files.userId, userId)));
    if (!file) return json({ error: "File not found." }, 404);

    if (action === "chunks") {
      const idx = Number(n);
      if (!Number.isInteger(idx) || idx < 0 || idx >= file.chunks) return json({ error: "Invalid chunk." }, 400);
      if (req.method === "PUT") {
        if (file.status !== "uploading") return json({ error: "Upload already finished." }, 409);
        const data = await req.arrayBuffer();
        const expected = idx < file.chunks - 1 ? CHUNK : file.size - CHUNK * (file.chunks - 1);
        if (data.byteLength !== expected) return json({ error: "Upload piece has the wrong size." }, 400);
        await store().set(chunkKey(userId, file.id, idx), data);
        return json({ ok: true });
      }
      if (req.method === "GET") {
        if (file.status !== "ready") return json({ error: "File is still uploading." }, 409);
        const data = await store().get(chunkKey(userId, file.id, idx), { type: "arrayBuffer" });
        if (!data) return json({ error: "File data is missing." }, 404);
        return new Response(data, { headers: { "Content-Type": "application/octet-stream", "Cache-Control": "private, no-store" } });
      }
      return json({ error: "Method not allowed." }, 405);
    }

    if (action === "complete" && req.method === "POST") {
      const { blobs } = await store().list({ prefix: `${userId}/${file.id}/` });
      if (blobs.length !== file.chunks) return json({ error: "Some parts of the file didn’t upload. Please try again." }, 409);
      const [row] = await db.update(files).set({ status: "ready" }).where(eq(files.id, file.id)).returning();
      return json(publicFile(row), 200);
    }

    if (!action && req.method === "PATCH") {
      const body = await req.json().catch(() => ({}));
      const patch: Partial<typeof files.$inferInsert> = {};
      if (typeof body.starred === "boolean") patch.starred = body.starred;
      if (typeof body.trashed === "boolean") patch.trashedAt = body.trashed ? new Date() : null;
      if (!Object.keys(patch).length) return json({ error: "Nothing to update." }, 400);
      const [row] = await db.update(files).set(patch).where(eq(files.id, file.id)).returning();
      return json(publicFile(row));
    }

    if (!action && req.method === "DELETE") {
      await deleteFileData(userId, file.id);
      return json({ ok: true });
    }

    return json({ error: "Not found." }, 404);
  } catch (err) {
    console.error(err);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
};

export const config: Config = {
  path: ["/api/files", "/api/files/:id", "/api/files/:id/:action", "/api/files/:id/:action/:n"],
};
