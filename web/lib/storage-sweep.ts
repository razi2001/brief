import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Storage is the cost that grows: the free plan's 1 GB filled on 2026-12-11
 * and took the service down. Filed briefs shed what the tracker copied (see
 * run-processing); this sweeps briefs that were never filed - their media is
 * deleted and the brief archived once it sat untouched past UNFILED_DAYS, or
 * archived past ARCHIVED_DAYS. Filed briefs are never swept.
 */
export const UNFILED_DAYS = 30;
export const ARCHIVED_DAYS = 7;
const BATCH = 50;
const DAY = 24 * 60 * 60 * 1000;

type Bucket = ReturnType<SupabaseClient["storage"]["from"]>;

/** Every file under a prefix, folders followed (the API lists one level). */
export async function listAll(bucket: Bucket, prefix: string, depth = 0): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await bucket.list(prefix, { limit: 1000, offset });
    if (error) throw new Error(error.message);
    for (const o of data ?? []) {
      const path = `${prefix}/${o.name}`;
      // A folder comes back with no id.
      if (o.id === null || o.id === undefined) {
        if (depth < 3) out.push(...(await listAll(bucket, path, depth + 1)));
      } else out.push(path);
    }
    if (!data || data.length < 1000) return out;
  }
}

export async function sweepStaleMedia(admin: SupabaseClient, now = Date.now()): Promise<{ briefs: number; files: number }> {
  const unfiledBefore = new Date(now - UNFILED_DAYS * DAY).toISOString();
  const archivedBefore = new Date(now - ARCHIVED_DAYS * DAY).toISOString();
  const { data, error } = await admin
    .from("briefs")
    .select("id, storage_prefix, archived_at")
    .not("status", "in", "(filed,processing)")
    .is("ticket_url", null)
    .is("media_swept_at", null)
    .or(`updated_at.lt.${unfiledBefore},archived_at.lt.${archivedBefore}`)
    .limit(BATCH);
  if (error) throw new Error(error.message);

  const bucket = admin.storage.from("briefs");
  let files = 0;
  let briefs = 0;
  for (const b of data ?? []) {
    const prefix = b.storage_prefix as string | null;
    try {
      if (prefix && prefix !== "pending") {
        const paths = await listAll(bucket, prefix);
        for (let i = 0; i < paths.length; i += 100) {
          const { error: e } = await bucket.remove(paths.slice(i, i + 100));
          if (e) throw new Error(e.message);
        }
        files += paths.length;
      }
      const stamp = new Date(now).toISOString();
      await admin
        .from("briefs")
        .update({ media_swept_at: stamp, ...(b.archived_at ? {} : { archived_at: stamp }) })
        .eq("id", b.id);
      briefs += 1;
    } catch (e) {
      // Left unmarked, so the next sweep tries again.
      console.warn(`[storage-sweep] brief ${b.id}:`, e instanceof Error ? e.message : e);
    }
  }
  return { briefs, files };
}

/** Sweep a minute after boot, then every six hours, a batch at a time. */
export function startStorageSweep(admin: () => SupabaseClient): void {
  const run = async () => {
    try {
      for (let i = 0; i < 20; i++) {
        const r = await sweepStaleMedia(admin());
        if (r.briefs) console.log(`[storage-sweep] swept ${r.briefs} brief(s), ${r.files} file(s)`);
        if (r.briefs < BATCH) break;
      }
    } catch (e) {
      console.warn("[storage-sweep] failed:", e instanceof Error ? e.message : e);
    }
  };
  setTimeout(run, 60_000).unref?.();
  setInterval(run, 6 * 60 * 60 * 1000).unref?.();
}
