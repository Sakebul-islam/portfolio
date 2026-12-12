"use client";
import { Suspense, useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * Page-view beacon, without cookies. What is stored is listed in /api/track and the page_views table.
 * Sends one beacon per route change; pages that load prerendered or in a background tab are only
 * counted once they are actually shown.
 */

/** localStorage flag: visits from this browser aren't recorded. Set on the Privacy page, or from Admin → Analytics for the owner. */
export const ANALYTICS_OPT_OUT_KEY = "sk:analytics-optout";
const ENTRY_KEY = "sk:analytics-entry"; // sessionStorage: referrer already sent this session
const ENDPOINT = "/api/track";

type Payload = { id: string; path: string; ref?: string; lang?: string; screen?: string; utm?: { source: string; medium: string; campaign: string } };

/** The current page view: its id, and engagement (visible time + deepest scroll) measured while it's open. */
type View = { id: string; path: string; at: number; visibleMs: number; visibleSince: number | null; scroll: number };
let current: View | null = null;
let entrySent = false; // fallback when sessionStorage is blocked

/** The visitor (Privacy page) or the owner (admin) switched recording off in this browser. */
const optedOut = () => {
  try {
    return store("localStorage")?.getItem(ANALYTICS_OPT_OUT_KEY) === "1";
  } catch {
    return false;
  }
};

function store(kind: "localStorage" | "sessionStorage"): Storage | null {
  try {
    return window[kind];
  } catch {
    return null;
  }
}

function newId() {
  try {
    return crypto.randomUUID();
  } catch {
    // Older browsers: RFC 4122 v4 from getRandomValues.
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
}

function post(data: object) {
  const json = JSON.stringify(data);
  try {
    if (navigator.sendBeacon?.(ENDPOINT, new Blob([json], { type: "application/json" }))) return;
  } catch {}
  fetch(ENDPOINT, { method: "POST", body: json, headers: { "content-type": "application/json" }, keepalive: true, credentials: "omit" }).catch(() => {});
}

function scrollPct() {
  const el = document.documentElement;
  const total = el.scrollHeight - window.innerHeight;
  if (total <= 40) return 100; // the whole page fits on screen
  return Math.min(100, Math.round(((window.scrollY + window.innerHeight) / el.scrollHeight) * 100));
}

/** Report engagement for the current view (safe to call many times — the server keeps the max). */
function flush() {
  const v = current;
  if (!v || optedOut()) return;
  const ms = v.visibleMs + (v.visibleSince !== null ? performance.now() - v.visibleSince : 0);
  if (ms < 500) return;
  post({ type: "engage", id: v.id, ms: Math.round(ms), scroll: v.scroll });
}

function start(path: string): View {
  // Same view firing twice (React Strict Mode, duplicate visibility events): keep the same view.
  if (current && current.path === path && Date.now() - current.at < 2000) return current;
  flush();
  const view: View = { id: newId(), path, at: Date.now(), visibleMs: 0, visibleSince: performance.now(), scroll: scrollPct() };
  current = view;

  // The external referrer only counts for the first view of the session.
  let first = !entrySent;
  entrySent = true;
  try {
    const ss = store("sessionStorage");
    if (ss?.getItem(ENTRY_KEY)) first = false;
    ss?.setItem(ENTRY_KEY, "1");
  } catch {}

  const body: Payload = { id: view.id, path, lang: navigator.language, screen: `${window.screen.width}x${window.screen.height}` };
  if (first && document.referrer) body.ref = document.referrer.slice(0, 1000);
  const q = new URLSearchParams(window.location.search);
  const source = q.get("utm_source") ?? "";
  const medium = q.get("utm_medium") ?? "";
  const campaign = q.get("utm_campaign") ?? "";
  if (source || medium || campaign) body.utm = { source: source.slice(0, 100), medium: medium.slice(0, 40), campaign: campaign.slice(0, 60) };
  post(body);
  return view;
}

function Beacon() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname) return;
    if (optedOut()) return;

    const doc = document as Document & { prerendering?: boolean };
    const shown = () => !doc.prerendering && doc.visibilityState === "visible";
    let view: View | null = null;
    let raf = 0;

    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (view) view.scroll = Math.max(view.scroll, scrollPct());
      });
    };
    const onVisibility = () => {
      if (!view) {
        if (shown()) begin(); // prerendered / background tab: count it once someone actually sees it
        return;
      }
      if (doc.visibilityState === "hidden") {
        if (view.visibleSince !== null) view.visibleMs += performance.now() - view.visibleSince;
        view.visibleSince = null;
        flush(); // the reader may never come back — report now
      } else if (view.visibleSince === null) {
        view.visibleSince = performance.now();
      }
    };
    const begin = () => {
      view = start(pathname);
      window.addEventListener("scroll", onScroll, { passive: true });
    };

    if (shown()) begin();
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("prerenderingchange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("prerenderingchange", onVisibility);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [pathname]);

  return null;
}

/** Mount once in the public site layout. Renders nothing. */
export default function Tracker() {
  // usePathname suspends during prerender on routes with unknown dynamic params (Cache Components).
  return (
    <Suspense fallback={null}>
      <Beacon />
    </Suspense>
  );
}
