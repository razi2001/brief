"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import BrandMark from "./BrandMark";
import StandalonePage, { SHEET } from "./StandalonePage";
import { TrackerLogo } from "./TrackerLogo";
import { NOT_AVAILABLE, TRACKER_DEFS, useTrackerConnect } from "./useTrackerConnect";
import { REASONS, ROLES, SOURCES } from "@/lib/onboarding-options";
import { CHROME_STORE_URL } from "@/lib/chrome-store";
import { useExtensionPaired } from "./ExtensionTokenSync";
import ReplaySites from "./ReplaySites";
import { sendEvent } from "./usage";
import { effectiveReplaySites, type ReplayMode } from "@/lib/replay-sites";

type Step = "you" | "tracker" | "extension" | "replay" | "tryit";
const STEP_ORDER: Step[] = ["you", "tracker", "extension", "replay", "tryit"];

/** The Replay sites as Settings shows them: the team's (with a team) and the user's own. */
export type OnboardingReplay = {
  team: { name: string; sites: string[]; members: number } | null;
  mine: string[];
  mode: ReplayMode;
};

// The two-bug demo from get-brief.app: only fetched once someone reaches it.
// Its stand-in has the demo window's height, so the page doesn't jump.
const TryItDemo = dynamic(() => import("./onboarding/TryItDemo"), {
  ssr: false,
  loading: () => <div className="h-[600px] rounded-2xl bg-surface-2 min-[1100px]:h-[610px]" />,
});

/** Fire-and-await settings write; failures surface as a return value. */
async function saveSettings(body: Record<string, unknown>): Promise<boolean> {
  try {
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(body),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function Check({ size = 9 }: { size?: number }) {
  return (
    <svg viewBox="0 0 12 12" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 6.2 5 8.5l4.5-5" />
    </svg>
  );
}

function StepRail({
  current,
  trackerDone,
  extensionDone,
  replayDone,
}: {
  current: Step;
  trackerDone: boolean;
  extensionDone: boolean;
  replayDone: boolean;
}) {
  const labels: Record<Step, string> = {
    you: "You",
    tracker: "Tracker",
    extension: "Extension",
    replay: "Replay",
    tryit: "Try it",
  };
  const currentIdx = STEP_ORDER.indexOf(current);
  return (
    // The separators stretch and shrink, so five labels fit the card at any width.
    <ol aria-label="Setup steps" className="flex w-full items-center gap-2">
      {STEP_ORDER.map((s, i) => {
        const done =
          i < currentIdx ||
          (s === "tracker" && trackerDone && currentIdx > 0) ||
          (s === "extension" && extensionDone) ||
          (s === "replay" && replayDone);
        const active = s === current;
        return (
          <li key={s} className={`flex items-center gap-2 ${i > 0 ? "min-w-0 flex-auto" : "shrink-0"}`}>
            {i > 0 && <span aria-hidden="true" className="h-px min-w-2 flex-1 bg-hairline" />}
            <span className="flex shrink-0 items-center gap-1.5">
              <span
                aria-hidden="true"
                className={`flex h-[18px] w-[18px] items-center justify-center rounded-full text-[10px] font-semibold tabular-nums transition-colors ${
                  done
                    ? "bg-accent/12 text-accent"
                    : active
                      ? "bg-accent text-white"
                      : "border hairline bg-surface text-muted"
                }`}
              >
                {done ? <Check /> : i + 1}
              </span>
              {/* Five labels don't fit a phone: there, only the current one shows. */}
              <span
                className={`whitespace-nowrap text-[13px] ${
                  active ? "font-medium text-ink" : `${done ? "text-ink-2" : "text-muted"} max-sm:sr-only`
                }`}
              >
                {labels[s]}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** A labelled set of single-select chips. They wrap at their own width, so three questions fit one screen. */
function ChipGrid({
  label,
  options,
  selected,
  onSelect,
}: {
  label: string;
  options: { label: string; icon?: string }[];
  selected: string;
  onSelect: (v: string) => void;
}) {
  return (
    <div>
      <p className="text-[13px] font-medium text-ink-2">{label}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {options.map((o) => {
          const active = selected === o.label;
          return (
            <button
              key={o.label}
              type="button"
              onClick={() => onSelect(active ? "" : o.label)}
              aria-pressed={active}
              className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-left text-[13px] transition-colors ${
                active
                  ? "border-accent/50 bg-accent/[0.06] text-ink shadow-[0_0_0_1px_rgba(221,105,54,.2)]"
                  : "hairline bg-surface text-ink-2 hover:bg-surface-2 hover:text-ink"
              }`}
            >
              {o.icon && (
                <span
                  aria-hidden="true"
                  className={`flex h-4 w-4 shrink-0 items-center justify-center text-[11px] ${
                    active ? "text-accent" : "text-muted"
                  }`}
                >
                  {o.icon}
                </span>
              )}
              <span className="min-w-0 leading-snug">{o.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * The first-run onboarding experience - a dedicated full page (/welcome), not
 * a dashboard widget. New sign-ups land here straight from Clerk (no hop
 * through "/"). Five steps: about you (role + how you heard) → connect a
 * tracker (inline Clerk OAuth) → install the extension → Replay sites (the
 * Settings editor, team or own) → try it (the get-brief.app two-bug demo).
 * Finishing or skipping stamps privateMetadata.onboardedAt and heads to the
 * dashboard, or to the Guide from the demo's end.
 */
export default function Onboarding({
  initialRole,
  initialSource,
  initialReason = "",
  greetingName,
  replay,
}: {
  initialRole: string;
  initialSource: string;
  initialReason?: string;
  greetingName: string;
  replay: OnboardingReplay;
}) {
  const router = useRouter();
  const { isLoaded, busy, errors, notice, lastError, isConnected, isAvailable, pendingError, connect } =
    useTrackerConnect("/welcome");
  const trackerConnected = TRACKER_DEFS.some(isConnected);
  // Paired by the setup tab, or (installed before signing up) by
  // ExtensionTokenSync as soon as this account existed.
  const extensionPaired = useExtensionPaired(useUser().user?.id);
  // From the server: a save on the Replay step refreshes the page's data.
  const replayOn =
    effectiveReplaySites({ hasTeam: !!replay.team, mode: replay.mode, team: replay.team?.sites ?? [], mine: replay.mine })
      .length > 0;

  // `rawStep` is null until the user manually navigates; before that the step
  // is DERIVED from real state. This matters because returning from the
  // tracker's OAuth is a full page reload (in-memory step is lost): if a
  // tracker is now connected we resume at "extension", if the role was already
  // saved we resume at "tracker", otherwise we start at "you".
  const [rawStep, setStep] = useState<Step | null>(null);
  const [role, setRole] = useState(initialRole);
  const [source, setSource] = useState(initialSource);
  const [reason, setReason] = useState(initialReason);
  const [savingYou, setSavingYou] = useState(false);
  const [finishing, setFinishing] = useState(false);

  const autoStep: Step = trackerConnected ? "extension" : initialRole ? "tracker" : "you";
  const step: Step = rawStep ?? autoStep;

  // The activity log's onboarding steps: where a new user stops. Not while
  // the connections load, when the derived step is still a guess.
  const stepKnown = isLoaded || rawStep !== null;
  useEffect(() => {
    if (stepKnown) sendEvent("onboarding.step", { step });
  }, [step, stepKnown]);

  // The demo is tall: on Try it, scroll just enough to show all of it and the
  // footer under it.
  const footerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (step !== "tryit") return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    footerRef.current?.scrollIntoView?.({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [step]);

  // The demo is drawn at a fixed size; on a short screen it is scaled down
  // (to 60% at most) so the whole step fits without scrolling.
  const demoRef = useRef<HTMLDivElement>(null);
  const [demoZoom, setDemoZoom] = useState(1);
  useEffect(() => {
    if (step !== "tryit") return;
    function fit() {
      const el = demoRef.current;
      if (!el) return;
      el.style.zoom = "1";
      const over = document.documentElement.scrollHeight - window.innerHeight;
      const natural = el.offsetHeight;
      const z = natural > 0 ? Math.min(1, Math.max(0.6, (natural - Math.max(0, over)) / natural)) : 1;
      el.style.zoom = String(z);
      setDemoZoom(z);
    }
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [step]);

  async function submitYou() {
    if (savingYou) return;
    setSavingYou(true);
    // Persist whatever's filled; all optional. Best-effort - advance regardless.
    await saveSettings({ role, source, reason });
    setSavingYou(false);
    setStep("tracker");
  }

  // Saving onboardedAt first matters for the Guide too: without it the
  // dashboard would later send the user back here.
  async function finish(to: "/dashboard" | "/guide" = "/dashboard") {
    if (finishing) return;
    setFinishing(true);
    await saveSettings({ onboardedAt: true });
    router.replace(to);
  }

  // The step is derived from the connections, and the owned ones need a round
  // trip: until they're in, a user back from connecting Asana would see the
  // tracker step flash before the extension step.
  if (!isLoaded && rawStep === null) {
    return (
      <StandalonePage>
        <div className={`${SHEET} w-full max-w-[560px] overflow-hidden`} aria-busy="true">
          <div className="px-6 pb-5 pt-7 sm:px-8 sm:pt-8">
            <div className="h-8 w-60 max-w-full rounded-md bg-surface-2" />
            <div className="mt-2.5 h-3 w-72 max-w-full rounded bg-surface-2" />
            <div className="mt-6 h-[18px] w-64 max-w-full rounded bg-surface-2" />
          </div>
          <div className="h-[420px] border-t hairline" />
        </div>
      </StandalonePage>
    );
  }

  // One connect at a time: each one navigates away.
  const anyBusy = Object.values(busy).some(Boolean);

  const stepTitle: Record<Step, string> = {
    you: "Tell us about you",
    tracker: "Connect your tracker",
    extension: extensionPaired ? "Extension connected" : "Install the extension",
    replay: replayOn ? "Replay is on" : "Turn on Replay",
    tryit: "Try it",
  };
  const stepSub: Record<Step, string> = {
    you: "Brief uses this to write tickets the way your team expects them.",
    tracker: "To join your team, connect the tracker your team uses.",
    extension: "This is how you capture a bug: record, talk, done.",
    replay: "Brief keeps the last minute on your app. Talk over it, and the ticket uses what you say.",
    tryit: "Report two bugs. About a minute.",
  };

  const backLink = "text-[13px] text-muted no-underline transition-colors hover:text-ink";

  return (
    <StandalonePage tight>
      {/* Try it narrows with its scaled-down demo, so the demo keeps its shape. */}
      <div
        className={`w-full ${step === "tryit" ? "" : "max-w-[600px]"}`}
        style={step === "tryit" ? { maxWidth: Math.max(600, Math.round(880 * demoZoom)) } : undefined}
      >
        <div className={`${SHEET} overflow-hidden`}>
          {/* Greeting + where you are */}
          <div className="px-6 pb-5 pt-7 sm:px-8 sm:pt-8">
            <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink">
              Welcome, {greetingName}
            </h1>
            <p className="mt-1 text-[13px] text-muted">
              Two minutes of setup, then your bugs file themselves.
            </p>
            <div className="mt-5">
              <StepRail current={step} trackerDone={trackerConnected} extensionDone={extensionPaired} replayDone={replayOn} />
            </div>
          </div>

          <div className="animate-rise border-t hairline px-6 py-6 sm:px-8 sm:py-7" key={step}>
            <h2 className="text-[15px] font-semibold text-ink">{stepTitle[step]}</h2>
            <p className="mt-1 text-[13px] text-muted">{stepSub[step]}</p>

            {/* ---- Step 1: you (role + reason + source) ---- */}
            {step === "you" && (
              <div className="mt-5 flex flex-col gap-5">
                <ChipGrid
                  label="What do you do?"
                  options={ROLES}
                  selected={role}
                  onSelect={setRole}
                />
                <ChipGrid
                  label="Why do you want to use Brief?"
                  options={REASONS.map((r) => ({ label: r }))}
                  selected={reason}
                  onSelect={setReason}
                />
                <ChipGrid
                  label="How'd you hear about Brief?"
                  options={SOURCES.map((s) => ({ label: s }))}
                  selected={source}
                  onSelect={setSource}
                />
              </div>
            )}

            {/* ---- Step 2: tracker ---- */}
            {step === "tracker" && (
              <div className="mt-5 flex flex-col gap-2">
                {notice && <p className="px-1 text-xs text-[#b54328]">{notice}</p>}
                {/* Two columns of compact tiles: ten trackers stay five rows, so the step fits one screen. */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {TRACKER_DEFS.filter((d) => isAvailable(d)).map((t) => {
                  const isBusy = !!busy[t.key];
                  // A click-time error wins; otherwise show why the LAST
                  // attempt didn't finish (Clerk's real verification error).
                  const clicked = errors[t.key] === NOT_AVAILABLE ? "" : errors[t.key];
                  const error = clicked || (t.providerMatch ? pendingError(t.providerMatch) : "");
                  // The provider's own words, when the server had them.
                  const detail = clicked && lastError?.provider === t.key ? lastError.detail : undefined;
                  return (
                    // A tile with an error takes the full width, so the message reads.
                    <div key={t.key} className={error ? "sm:col-span-2" : undefined}>
                      <button
                        type="button"
                        onClick={() => connect(t)}
                        disabled={!isLoaded || anyBusy}
                        title={t.caption}
                        className="group flex w-full cursor-pointer items-center gap-2.5 rounded-lg border hairline bg-surface px-2.5 py-2 text-left transition-colors hover:bg-surface-2 disabled:cursor-default disabled:opacity-60 disabled:hover:bg-surface"
                      >
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border hairline bg-surface-2">
                          <TrackerLogo kind={t.key} size={15} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-medium text-ink">{t.name}</span>
                          <span className="block truncate text-[11.5px] text-muted">{t.caption}</span>
                        </span>
                        <span className="shrink-0 text-[12.5px] font-medium text-accent opacity-70 transition-opacity group-hover:opacity-100">
                          {isBusy ? "Connecting…" : "Connect"}
                        </span>
                      </button>
                      {error && (
                        <p className="mt-1.5 px-1 text-xs text-[#b54328]">{error}</p>
                      )}
                      {detail && (
                        <p className="mt-0.5 line-clamp-3 break-words px-1 text-[11px] text-muted" title={detail}>
                          {detail}
                        </p>
                      )}
                    </div>
                  );
                })}
                </div>
                {/* The rest are one quiet line, not a column of greyed-out rows. */}
                {TRACKER_DEFS.some((d) => !isAvailable(d)) && (
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5 px-1 text-xs text-muted">
                    <span>Soon:</span>
                    {TRACKER_DEFS.filter((d) => !isAvailable(d)).map((t) => (
                      <span key={t.key} className="inline-flex items-center gap-1 opacity-70">
                        <TrackerLogo kind={t.key} size={12} />
                        {t.name}
                      </span>
                    ))}
                  </p>
                )}
              </div>
            )}

            {/* ---- Step 3: extension ---- */}
            {step === "extension" && (
              <div className="mt-5 flex flex-col gap-4">
                {trackerConnected && (
                  <span className="pill w-fit border-[rgba(46,125,50,.3)] bg-[rgba(46,125,50,.08)] text-[#2e7d32]">
                    <Check size={10} />
                    Tracker connected
                  </span>
                )}

                {/* Install card - groups the store action with its setup steps
                    so the button doesn't float in empty space. Once the
                    extension is paired only pinning is left. */}
                <div className="overflow-hidden rounded-xl border hairline bg-surface">
                  <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div className="flex items-center gap-3">
                      <BrandMark size={36} className="shrink-0" />
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-ink">Brief for Chrome</p>
                        <p className="mt-0.5 text-xs text-muted">Free · Chrome Web Store</p>
                      </div>
                    </div>
                    {extensionPaired ? (
                      <span className="pill shrink-0 border-[rgba(46,125,50,.3)] bg-[rgba(46,125,50,.08)] text-[#2e7d32]">
                        <Check size={10} />
                        Connected
                      </span>
                    ) : (
                      <a
                        href={CHROME_STORE_URL}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-accent shrink-0 no-underline"
                      >
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                          <polyline points="7 10 12 15 17 10" />
                          <line x1="12" y1="3" x2="12" y2="15" />
                        </svg>
                        Add to Chrome
                      </a>
                    )}
                  </div>

                  <ol className="flex flex-col gap-2.5 border-t hairline bg-surface-2/60 px-4 py-3.5">
                    {[
                      ...(extensionPaired
                        ? []
                        : [
                            <>
                              In the tab that opens, click{" "}
                              <span className="font-medium text-ink">Grant microphone access</span>.
                              Brief connects to this account on its own.
                            </>,
                          ]),
                      <>Pin Brief to your toolbar so it&apos;s one click away.</>,
                    ].map((text, i, all) => (
                      <li key={i} className="flex items-start gap-2.5 text-[13px] text-ink-2">
                        {all.length > 1 && (
                          <span className="mt-px flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border hairline bg-surface text-[10px] font-semibold tabular-nums text-muted">
                            {i + 1}
                          </span>
                        )}
                        <span>{text}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            )}

            {/* ---- Step 4: Replay sites ---- */}
            {step === "replay" && (
              <div className="mt-5 flex flex-col gap-4">
                {replayOn && (
                  <span className="pill w-fit border-[rgba(46,125,50,.3)] bg-[rgba(46,125,50,.08)] text-[#2e7d32]">
                    <Check size={10} />
                    Replay on
                  </span>
                )}
                <ReplaySites team={replay.team} mine={replay.mine} mode={replay.mode} />
              </div>
            )}

            {/* ---- Step 5: try it ---- */}
            {step === "tryit" && (
              <div ref={demoRef} className="mt-5" style={{ zoom: demoZoom }}>
                <TryItDemo onOpenGuide={() => finish("/guide")} />
              </div>
            )}
          </div>

          {/* Footer: back on the left, the step's forward action on the right */}
          <div ref={footerRef} className="flex items-center justify-between gap-3 border-t hairline bg-surface-2/60 px-6 py-3.5 sm:px-8">
            {step === "you" && (
              <>
                <span />
                <button
                  type="button"
                  onClick={submitYou}
                  disabled={savingYou}
                  className="btn-accent cursor-pointer disabled:opacity-60"
                >
                  {savingYou ? "Saving…" : "Continue"}
                </button>
              </>
            )}
            {step === "tracker" && (
              <>
                <button type="button" onClick={() => setStep("you")} className={backLink}>
                  Back
                </button>
                <button type="button" onClick={() => setStep("extension")} className="btn cursor-pointer">
                  I&apos;ll connect it later
                </button>
              </>
            )}
            {step === "extension" && (
              <>
                {/* With a tracker connected the tracker step has nothing left to
                    do (and would immediately bounce forward) - hide "back". */}
                {trackerConnected ? (
                  <span />
                ) : (
                  <button type="button" onClick={() => setStep("tracker")} className={backLink}>
                    Back
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setStep("replay")}
                  className={`${extensionPaired ? "btn-accent" : "btn"} cursor-pointer`}
                >
                  Continue
                </button>
              </>
            )}
            {step === "replay" && (
              <>
                <button type="button" onClick={() => setStep("extension")} className={backLink}>
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep("tryit")}
                  className={`${replayOn ? "btn-accent" : "btn"} cursor-pointer`}
                >
                  {replayOn ? "Continue" : "Not now"}
                </button>
              </>
            )}
            {step === "tryit" && (
              <>
                <button type="button" onClick={() => setStep("replay")} className={backLink}>
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => finish()}
                  disabled={finishing}
                  className="btn cursor-pointer disabled:opacity-60"
                >
                  {finishing ? "Saving…" : "All set, take me home"}
                </button>
              </>
            )}
          </div>
        </div>

      </div>
    </StandalonePage>
  );
}
