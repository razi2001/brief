/**
 * The file names the extension may upload into a brief's folder. The names
 * are put after `<userId>/<briefId>/` to sign an upload URL, and storage does
 * not clean the path: a `../` in one reached other users' folders and the
 * storage API itself (emptying the bucket was one request). So a name is
 * accepted only if it is one the extension really sends.
 */
const NAME = new RegExp(
  "^(?:" +
    [
      "brief\\.json",
      "audio\\.webm",
      "recording\\.(?:webm|mp4|mov)",
      "replay\\.(?:json|webm)",
      "replay-voice\\.webm",
      "screenshot\\.png",
      "screenshots/[A-Za-z0-9_-]{1,64}\\.png",
      "keyframes/keyframe-\\d{3}\\.png",
      "replay-frames/frame-\\d{2}\\.jpg",
    ].join("|") +
    ")$",
);

/** At most this many files in one request (a recording has up to ~40 keyframes). */
export const MAX_UPLOAD_NAMES = 120;

export function isUploadName(name: unknown): name is string {
  return typeof name === "string" && NAME.test(name);
}

/** The names, if every one is allowed and there are not too many; otherwise null. */
export function checkUploadNames(files: unknown): string[] | null {
  if (!Array.isArray(files) || files.length > MAX_UPLOAD_NAMES) return null;
  return files.every(isUploadName) ? (files as string[]) : null;
}
