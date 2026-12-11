import { afterEach, describe, expect, it, vi } from "vitest";
import { makeLinearTracker } from "./linear";

/** A fake Linear: GraphQL plus the asset PUT, which fails for `badPut` files. */
function fakeLinear(badPut: string[] = []) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: { method?: string; body: unknown }) => {
      if (init.method === "PUT") return new Response("", { status: badPut.some((f) => url.endsWith(f)) ? 500 : 200 });
      const { query, variables } = JSON.parse(String(init.body));
      const json = (data: unknown) => new Response(JSON.stringify({ data }), { status: 200 });
      if (query.includes("FileUpload")) {
        const f = variables.filename as string;
        return json({ fileUpload: { success: true, uploadFile: { uploadUrl: `https://put/${f}`, assetUrl: `https://uploads.linear.app/${f}`, headers: [] } } });
      }
      if (query.includes("TeamsWithMeta")) {
        return json({ teams: { nodes: [{ id: "t1", name: "Eng", key: "ENG", description: null, states: { nodes: [] }, labels: { nodes: [] }, projects: { nodes: [] } }] }, issueLabels: { nodes: [] } });
      }
      if (query.includes("IssueCreate")) {
        return json({ issueCreate: { success: true, issue: { id: "i1", identifier: "ENG-1", url: "https://linear.app/x/ENG-1", title: "t" } } });
      }
      return json({});
    }),
  );
}

afterEach(() => vi.unstubAllGlobals());

const file = (filename: string, contentType = "image/png") => ({ filename, contentType, bytes: Buffer.from("x") });
const base = { targetId: "t1", title: "Checkout 500", descriptionMarkdown: "body" };

describe("Linear evidence copies", () => {
  it("reports every file Linear took, and not the one whose upload failed", async () => {
    fakeLinear(["b.png"]);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await makeLinearTracker({ token: "tok" }).fileIssue({
      ...base,
      evidence: [file("a.png"), file("b.png"), file("recording.webm", "video/webm")],
    });
    expect(r.copiedEvidence).toEqual(["a.png", "recording.webm"]);
  });

  it("reports none when the agent's own Linear links stood in for ours", async () => {
    fakeLinear();
    const r = await makeLinearTracker({ token: "tok" }).fileIssue({
      ...base,
      descriptionMarkdown: "![x](https://uploads.linear.app/old.png)",
      evidence: [file("a.png")],
    });
    expect(r.copiedEvidence).toEqual([]);
  });
});
