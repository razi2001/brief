import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { listAll, sweepStaleMedia } from "./storage-sweep";

/** A fake bucket: `tree` maps a folder to its entries (a folder entry has no id). */
function fakeAdmin(rows: Array<Record<string, unknown>>, tree: Record<string, Array<{ name: string; id: string | null }>>) {
  const calls = { filters: [] as unknown[][], removed: [] as string[], updates: [] as Array<{ id: unknown; patch: unknown }> };
  const q: Record<string, unknown> = {};
  for (const op of ["select", "not", "is", "or", "limit"]) {
    q[op] = (...a: unknown[]) => {
      calls.filters.push([op, ...a]);
      return op === "limit" ? Promise.resolve({ data: rows, error: null }) : q;
    };
  }
  const admin = {
    from: () => ({
      ...q,
      update: (patch: unknown) => ({ eq: async (_c: string, id: unknown) => void calls.updates.push({ id, patch }) }),
    }),
    storage: {
      from: () => ({
        list: async (prefix: string) => ({ data: tree[prefix] ?? [], error: null }),
        remove: async (paths: string[]) => {
          calls.removed.push(...paths);
          return { error: null };
        },
      }),
    },
  } as unknown as SupabaseClient;
  return { admin, calls };
}

const TREE = {
  "u/b1": [{ name: "brief.json", id: "1" }, { name: "recording.webm", id: "2" }, { name: "screenshots", id: null }],
  "u/b1/screenshots": [{ name: "s1.png", id: "3" }],
};

describe("storage sweep", () => {
  it("lists files inside folders", async () => {
    const { admin } = fakeAdmin([], TREE);
    expect(await listAll(admin.storage.from("briefs"), "u/b1")).toEqual([
      "u/b1/brief.json",
      "u/b1/recording.webm",
      "u/b1/screenshots/s1.png",
    ]);
  });

  it("deletes a stale unfiled brief's media, archives it and marks it swept", async () => {
    const now = Date.parse("2026-12-11T00:00:00Z");
    const { admin, calls } = fakeAdmin([{ id: "b1", storage_prefix: "u/b1", archived_at: null }], TREE);
    const r = await sweepStaleMedia(admin, now);
    expect(r).toEqual({ briefs: 1, files: 3 });
    expect(calls.removed).toHaveLength(3);
    expect(calls.updates[0]).toEqual({
      id: "b1",
      patch: { media_swept_at: "2026-12-11T00:00:00.000Z", archived_at: "2026-12-11T00:00:00.000Z" },
    });
    // never a filed brief, never one being filed, never twice
    expect(calls.filters).toContainEqual(["not", "status", "in", "(filed,processing)"]);
    expect(calls.filters).toContainEqual(["is", "ticket_url", null]);
    expect(calls.filters).toContainEqual(["is", "media_swept_at", null]);
    expect(calls.filters).toContainEqual(["or", "updated_at.lt.2026-11-11T00:00:00.000Z,archived_at.lt.2026-12-04T00:00:00.000Z"]);
  });

  it("keeps an already-archived brief's archive date", async () => {
    const { admin, calls } = fakeAdmin([{ id: "b2", storage_prefix: "u/none", archived_at: "2026-11-01T00:00:00Z" }], {});
    await sweepStaleMedia(admin, Date.parse("2026-12-11T00:00:00Z"));
    expect(calls.updates[0].patch).toEqual({ media_swept_at: "2026-12-11T00:00:00.000Z" });
  });

  it("leaves a brief unmarked when deleting fails, so it is tried again", async () => {
    const { admin, calls } = fakeAdmin([{ id: "b1", storage_prefix: "u/b1", archived_at: null }], TREE);
    (admin.storage.from("briefs") as unknown as { remove: unknown }).remove = undefined;
    const bucket = { list: async () => ({ data: TREE["u/b1"].slice(0, 1), error: null }), remove: async () => ({ error: { message: "402" } }) };
    (admin as unknown as { storage: unknown }).storage = { from: () => bucket };
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await sweepStaleMedia(admin);
    expect(r.briefs).toBe(0);
    expect(calls.updates).toHaveLength(0);
  });
});
