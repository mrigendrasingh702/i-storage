import { getStore } from "@netlify/blobs";
import { and, eq } from "drizzle-orm";
import { db } from "./index.js";
import { files } from "./schema.js";

// File contents live in Netlify Blobs under "<userId>/<fileId>/<chunk>".
export const fileStore = () => getStore({ name: "user-files", consistency: "strong" });

async function deletePrefix(prefix: string) {
  const s = fileStore();
  const { blobs } = await s.list({ prefix });
  await Promise.all(blobs.map((b) => s.delete(b.key)));
}

export async function deleteFileData(userId: string, fileId: string) {
  await deletePrefix(`${userId}/${fileId}/`);
  await db.delete(files).where(and(eq(files.id, fileId), eq(files.userId, userId)));
}

export async function deleteAllUserFiles(userId: string) {
  await deletePrefix(`${userId}/`);
  await db.delete(files).where(eq(files.userId, userId));
}
