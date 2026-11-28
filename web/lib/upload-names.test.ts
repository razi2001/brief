import { describe, expect, it } from "vitest";
import { checkUploadNames, isUploadName, MAX_UPLOAD_NAMES } from "./upload-names";

describe("upload names", () => {
  it("takes every name the extension sends", () => {
    for (const n of [
      "brief.json",
      "audio.webm",
      "recording.webm",
      "recording.mp4",
      "recording.mov",
      "replay.json",
      "replay.webm",
      "replay-voice.webm",
      "screenshot.png",
      "screenshots/mx0rppyo-d1atgx.png",
      "keyframes/keyframe-000.png",
      "keyframes/keyframe-039.png",
      "replay-frames/frame-01.jpg",
    ]) expect(isUploadName(n), n).toBe(true);
  });

  it("refuses anything that leaves the brief's folder or isn't evidence", () => {
    for (const n of [
      "../../../../../../bucket/briefs/empty",
      "../../victim/brief/screenshots/x.png",
      "screenshots/../../x.png",
      "screenshots/a/b.png",
      "/etc/passwd",
      "screenshots/x.svg",
      "recording.html",
      "brief.json ",
      "",
      42,
      null,
    ]) expect(isUploadName(n), String(n)).toBe(false);
  });

  it("checks a whole list, and its length", () => {
    expect(checkUploadNames(["brief.json", "recording.webm"])).toEqual(["brief.json", "recording.webm"]);
    expect(checkUploadNames(["brief.json", "../x"])).toBeNull();
    expect(checkUploadNames("brief.json")).toBeNull();
    expect(checkUploadNames(Array(MAX_UPLOAD_NAMES + 1).fill("brief.json"))).toBeNull();
    expect(checkUploadNames([])).toEqual([]);
  });
});
