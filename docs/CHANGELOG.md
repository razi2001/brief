# Changelog

The extension's version is in `extension/manifest.json`. The web app deploys from `main`.

## 1.8.6 (2026-12-01)

- **Upload is a way of its own:** a box beside Record and talk, Screenshot and Last minute (images join the screenshots, a video becomes the recording). The paperclip in the text box is gone; pasting an image still works.
- **The ways are a 2x2 grid of slim buttons**, icon and name, no line under it. Screenshot's time delay is a chevron at its right end.
- **"Add evidence" is a dashed row** under the evidence, easier to find than the "+ Add" in the header.
- **Shorter placeholder:** "What went wrong?"

## 1.8.4 (2026-11-23)

- **Enter sends the brief** from the description box (Shift+Enter is a new line).
- **The screenshot editor works on every page:** over the page's own pop-up dialogs, framesets, shadow-DOM overlays, page CSS on iframes and apps that rebuild the page. The recording bar stays on top of the same pages.

## 1.8.3 (2026-11-18)

Brief is open source.

- **Renamed** from Brief Cloud to Brief.
- **Admin views can't read tickets:** they read a fixed list of columns with no ticket content, pinned by tests. Owners come from `BRIEF_OWNER_EMAILS`.
- **What we see:** a page where every user sees their own row exactly as the admin does.
- **Row level security** on every database table.
- **Self-hosting:** `docker compose up`, a migration runner, a script that points the extension at your server, and a setup prompt for coding agents ([SELF_HOSTING.md](SELF_HOSTING.md)).
- **Anonymous telemetry** from self-hosted copies, counts only, off with `BRIEF_TELEMETRY=off` ([TELEMETRY.md](TELEMETRY.md)).
- **Audit prompt** for coding agents ([AUDIT.md](AUDIT.md)).
