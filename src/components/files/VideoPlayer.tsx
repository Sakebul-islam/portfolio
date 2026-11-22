"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Gauge,
  Link2,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RectangleHorizontal,
  Repeat,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Volume1,
  Volume2,
  VolumeX,
  Clock,
} from "lucide-react";

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const QUALITIES = [1080, 720, 480, 360, 240];
const RED = "#f00";

function fmt(t: number) {
  if (!Number.isFinite(t) || t < 0) t = 0;
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = Math.floor(t % 60).toString().padStart(2, "0");
  return h ? `${h}:${m.toString().padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** A Cloudinary video URL with a transformation inserted (resize, still frame, …). */
const transform = (src: string, t: string) => src.replace("/video/upload/", `/video/upload/${t}/`);

type Flash = { key: number; icon?: React.ReactNode; text?: string };
type Menu = null | "main" | "speed" | "quality";

/**
 * Full-featured video player in the familiar online-video style: auto-hiding controls over a gradient,
 * red progress bar with buffered range, hover time + frame preview and drag-to-scrub, play/pause and
 * seek flashes, expanding volume slider, settings menu (speed, quality), theater mode, picture-in-picture,
 * full screen, right-click menu (loop, copy link, copy link at current time), ?t= start links,
 * double-tap left/right to skip on touch screens, and the usual keyboard shortcuts.
 */
export default function VideoPlayer({ src, poster, title }: { src: string; poster?: string; title: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [ended, setEnded] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [quality, setQuality] = useState<number | "auto">("auto");
  const [maxHeight, setMaxHeight] = useState(0);
  const [loop, setLoop] = useState(false);
  const [full, setFull] = useState(false);
  const [theater, setTheater] = useState(false);
  const [idle, setIdle] = useState(false);
  const [menu, setMenu] = useState<Menu>(null);
  const [ctx, setCtx] = useState<{ x: number; y: number } | null>(null);
  const [hover, setHover] = useState<{ x: number; t: number; w: number } | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [ripple, setRipple] = useState<{ side: "l" | "r"; key: number; secs: number } | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState(false);
  const [toast, setToast] = useState("");
  const idleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const resume = useRef<{ t: number; play: boolean; tries: number } | null>(null);
  const lastTap = useRef<{ t: number; x: number }>({ t: 0, x: 0 });
  const tapTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const currentSrc = quality === "auto" ? src : transform(src, `h_${quality},c_limit,q_auto`);
  const v = () => video.current;

  const showFlash = (icon?: React.ReactNode, text?: string) => setFlash({ key: Date.now(), icon, text });
  const wake = useCallback(() => {
    setIdle(false);
    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setIdle(true), 3000);
  }, []);

  const toggle = useCallback(() => {
    const el = v();
    if (!el) return;
    if (el.paused || el.ended) {
      el.play().catch(() => {});
      showFlash(<Play className="size-8 fill-current" />);
    } else {
      el.pause();
      showFlash(<Pause className="size-8 fill-current" />);
    }
  }, []);
  const seekTo = useCallback((t: number) => {
    const el = v();
    if (el && Number.isFinite(el.duration)) {
      el.currentTime = Math.min(el.duration, Math.max(0, t));
      setTime(el.currentTime);
    }
  }, []);
  const skip = useCallback(
    (d: number, flashIt = true) => {
      const el = v();
      if (!el) return;
      seekTo(el.currentTime + d);
      if (flashIt) showFlash(d < 0 ? <ChevronLeft className="size-8" /> : <ChevronRight className="size-8" />, `${Math.abs(d)} seconds`);
    },
    [seekTo],
  );
  const setVol = useCallback((x: number) => {
    const el = v();
    if (!el) return;
    el.volume = Math.round(Math.min(1, Math.max(0, x)) * 100) / 100;
    el.muted = el.volume === 0;
  }, []);
  const toggleMute = useCallback(() => {
    const el = v();
    if (!el) return;
    el.muted = !el.muted;
    if (!el.muted && el.volume === 0) el.volume = 0.5;
  }, []);
  const fullscreen = useCallback(() => (document.fullscreenElement ? document.exitFullscreen() : wrap.current?.requestFullscreen()), []);
  const pip = useCallback(async () => {
    const el = v();
    if (!el) return;
    if (document.pictureInPictureElement) await document.exitPictureInPicture().catch(() => {});
    else await el.requestPictureInPicture?.().catch(() => {});
  }, []);
  const changeSpeed = useCallback((s: number) => {
    const el = v();
    if (el) el.playbackRate = s;
  }, []);
  const copy = (text: string, msg: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setToast(msg);
      setTimeout(() => setToast(""), 2000);
    });
  };
  /** After a quality switch, keep trying to return to the old position until the new copy allows it. */
  const retryResume = (el: HTMLVideoElement) => {
    const r = resume.current;
    if (!r) return;
    if (Math.abs(el.currentTime - r.t) < 1) resume.current = null;
    else if (el.seekable.length && el.seekable.end(el.seekable.length - 1) >= r.t) el.currentTime = r.t;
  };
  const pageUrl = () => `${location.origin}${location.pathname}`;

  // The video may finish loading its metadata before this component hydrates — pick it up then.
  useEffect(() => {
    const el = v();
    if (el && el.readyState >= 1) el.dispatchEvent(new Event("loadedmetadata"));
  }, []);

  // Full screen state, close menus on outside click.
  useEffect(() => {
    const onFs = () => setFull(document.fullscreenElement === wrap.current);
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest?.("[data-menu]")) {
        setMenu(null);
        setCtx(null);
      }
    };
    document.addEventListener("fullscreenchange", onFs);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      document.removeEventListener("mousedown", onDown);
    };
  }, []);

  // Keyboard shortcuts (anywhere on the page, except while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = v();
      const t = e.target as HTMLElement;
      if (!el || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) return;
      const k = e.key;
      if (k === " " || k === "k" || k === "K") toggle();
      else if (k === "ArrowLeft") skip(-5);
      else if (k === "ArrowRight") skip(5);
      else if (k === "j" || k === "J") skip(-10);
      else if (k === "l" || k === "L") skip(10);
      else if (k === "ArrowUp" || k === "ArrowDown") {
        setVol(el.volume + (k === "ArrowUp" ? 0.05 : -0.05));
        el.muted = false;
        const nv = Math.round(Math.min(1, Math.max(0, el.volume)) * 100);
        showFlash(nv === 0 ? <VolumeX className="size-8" /> : <Volume2 className="size-8" />, `${nv}%`);
      } else if (k === "m" || k === "M") {
        toggleMute();
        showFlash(el.muted ? <VolumeX className="size-8" /> : <Volume2 className="size-8" />);
      } else if (k === "f" || k === "F") fullscreen();
      else if (k === "t" || k === "T") setTheater((x) => !x);
      else if (k === "i" || k === "I") pip();
      else if (k === "Home") seekTo(0);
      else if (k === "End") seekTo(el.duration);
      else if (/^[0-9]$/.test(k)) seekTo((el.duration * Number(k)) / 10);
      else if (k === ">" || k === "<") {
        const i = SPEEDS.indexOf(el.playbackRate);
        const next = SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, (i === -1 ? 3 : i) + (k === ">" ? 1 : -1)))];
        changeSpeed(next);
        showFlash(undefined, `${next}x`);
      } else if ((k === "," || k === ".") && el.paused) seekTo(el.currentTime + (k === "." ? 1 / 30 : -1 / 30));
      else if (k === "Escape") {
        setMenu(null);
        setCtx(null);
        return;
      } else return;
      e.preventDefault();
      wake();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle, skip, setVol, toggleMute, fullscreen, pip, seekTo, changeSpeed, wake]);

  // Progress bar: hover preview and drag-to-scrub.
  const fracAt = (clientX: number) => {
    const r = bar.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - r.left) / r.width));
  };
  const onBarMove = (e: React.PointerEvent) => {
    if (!duration) return;
    const f = fracAt(e.clientX);
    setHover({ x: f * bar.current!.clientWidth, t: f * duration, w: bar.current!.clientWidth });
    if (scrubbing) seekTo(f * duration);
  };

  // Touch: tap shows/hides controls, double-tap on the left/right third skips 10 s.
  const onSurfaceTouch = (e: React.PointerEvent) => {
    if (e.pointerType !== "touch") return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - r.left;
    const now = Date.now();
    if (now - lastTap.current.t < 300) {
      clearTimeout(tapTimer.current);
      const side = x < r.width / 3 ? "l" : x > (r.width * 2) / 3 ? "r" : null;
      if (side) {
        skip(side === "l" ? -10 : 10, false);
        setRipple((p) => ({ side, key: now, secs: p && p.side === side && now - p.key < 900 ? p.secs + 10 : 10 }));
      } else fullscreen();
      lastTap.current = { t: 0, x };
      return;
    }
    lastTap.current = { t: now, x };
    tapTimer.current = setTimeout(() => {
      if (idle || !playing) wake();
      else setIdle(true);
    }, 300);
  };

  const pct = duration ? (time / duration) * 100 : 0;
  const VolIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  const controlsVisible = !playing || !idle || !!menu || scrubbing || ended;
  const thumbStep = duration > 0 ? Math.max(1, Math.ceil(duration / 60)) : 1; // at most ~60 distinct preview frames
  const hoverFrame = hover && duration ? transform(src, `so_${Math.floor(hover.t / thumbStep) * thumbStep},w_160,h_90,c_pad,b_black`).replace(/\.[a-z0-9]+$/i, ".jpg") : "";
  const qualities = QUALITIES.filter((q) => !maxHeight || q <= maxHeight);

  if (error)
    return (
      <div className="grid aspect-video place-items-center rounded-xl bg-black text-center text-sm text-white/70">
        <p>
          This video can&apos;t be played in your browser.
          <br />
          You can still download it.
        </p>
      </div>
    );

  return (
    <div className={theater && !full ? "relative left-1/2 w-screen -translate-x-1/2 bg-black" : ""}>
      <style>{`
        @keyframes vp-flash { 0% { opacity: .9; transform: translate(-50%,-50%) scale(.6) } 100% { opacity: 0; transform: translate(-50%,-50%) scale(1.3) } }
        @keyframes vp-ripple { 0% { opacity: 1 } 70% { opacity: 1 } 100% { opacity: 0 } }
      `}</style>
      <div
        ref={wrap}
        onMouseMove={wake}
        onMouseLeave={() => playing && !menu && setIdle(true)}
        onContextMenu={(e) => {
          e.preventDefault();
          const r = wrap.current!.getBoundingClientRect();
          setMenu(null);
          setCtx({ x: Math.min(e.clientX - r.left, r.width - 260), y: Math.min(e.clientY - r.top, r.height - 170) });
        }}
        style={{ fontFamily: "Roboto, Arial, sans-serif" }}
        className={`relative mx-auto overflow-hidden bg-black text-white select-none ${
          full ? "h-screen w-screen" : theater ? "aspect-video max-h-[calc(100vh-120px)] w-full" : "aspect-video w-full rounded-xl"
        } ${controlsVisible ? "" : "cursor-none"}`}
      >
        <video
          ref={video}
          src={currentSrc}
          poster={poster}
          playsInline
          preload="metadata"
          loop={loop}
          onClick={(e) => {
            if ((e.nativeEvent as PointerEvent).pointerType === "touch") return;
            toggle();
          }}
          onDoubleClick={fullscreen}
          onPointerUp={onSurfaceTouch}
          onPlay={() => {
            setPlaying(true);
            setStarted(true);
            setEnded(false);
            wake();
          }}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setEnded(true);
            setPlaying(false);
          }}
          onTimeUpdate={(e) => !scrubbing && setTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => {
            const el = e.currentTarget;
            setDuration(el.duration);
            if (quality === "auto" && el.videoHeight) setMaxHeight(el.videoHeight);
            el.playbackRate = speed;
            if (resume.current) {
              // A freshly made quality copy may not be seekable yet — retryResume() finishes the jump.
              el.currentTime = resume.current.t;
              if (resume.current.play) el.play().catch(() => {});
              retryResume(el);
              // Cloudinary creates a new quality copy on first request, without seeking support; once it's
              // made (a moment later) a reload can jump straight back to where the viewer was.
              if (resume.current && resume.current.tries < 6)
                setTimeout(() => {
                  const r = resume.current;
                  if (r && Math.abs(el.currentTime - r.t) >= 1 && !(el.seekable.length && el.seekable.end(el.seekable.length - 1) >= r.t)) {
                    r.tries++;
                    el.load();
                  }
                }, 1500);
            } else {
              const t = Number(new URLSearchParams(location.search).get("t")?.replace(/s$/, ""));
              if (t > 0 && t < el.duration) el.currentTime = t;
            }
          }}
          onDurationChange={(e) => setDuration(e.currentTarget.duration)}
          onProgress={(e) => {
            const el = e.currentTarget;
            retryResume(el);
            if (el.buffered.length && el.duration) {
              let end = 0;
              for (let i = 0; i < el.buffered.length; i++) if (el.buffered.start(i) <= el.currentTime + 0.5) end = el.buffered.end(i);
              setBuffered((end / el.duration) * 100);
            }
          }}
          onVolumeChange={(e) => {
            setVolume(e.currentTarget.volume);
            setMuted(e.currentTarget.muted);
          }}
          onRateChange={(e) => setSpeed(e.currentTarget.playbackRate)}
          onWaiting={() => setWaiting(true)}
          onPlaying={() => setWaiting(false)}
          onCanPlay={(e) => {
            setWaiting(false);
            retryResume(e.currentTarget);
          }}
          onError={() => {
            if (quality !== "auto") {
              // That size couldn't be made — fall back to the original file.
              resume.current = { t: time, play: playing, tries: 0 };
              setQuality("auto");
            } else setError(true);
          }}
          className="size-full object-contain"
        />

        {/* Big play button before the first play */}
        {!started && (
          <button
            type="button"
            onClick={toggle}
            aria-label="Play"
            className="absolute top-1/2 left-1/2 grid h-12 w-[68px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-2xl bg-[#212121]/80 transition-colors hover:bg-[#f00]"
          >
            <Play className="size-6 fill-white text-white" />
          </button>
        )}

        {/* Buffering spinner */}
        {waiting && playing && (
          <div className="pointer-events-none absolute top-1/2 left-1/2 size-16 -translate-x-1/2 -translate-y-1/2 animate-spin rounded-full border-4 border-white/25 border-t-white" />
        )}

        {/* Play / pause / seek / volume flash */}
        {flash && (
          <div
            key={flash.key}
            className="pointer-events-none absolute top-1/2 left-1/2 flex flex-col items-center gap-1"
            style={{ animation: "vp-flash .6s ease-out forwards" }}
            onAnimationEnd={() => setFlash(null)}
          >
            {flash.icon && <div className="grid size-[52px] place-items-center rounded-full bg-black/60">{flash.icon}</div>}
            {flash.text && <div className="rounded bg-black/60 px-3 py-1 text-sm font-medium">{flash.text}</div>}
          </div>
        )}

        {/* Double-tap skip ripple */}
        {ripple && (
          <div
            key={ripple.key}
            onAnimationEnd={() => setRipple(null)}
            style={{ animation: "vp-ripple .9s ease-out forwards" }}
            className={`pointer-events-none absolute inset-y-0 grid w-2/5 place-items-center bg-white/10 ${ripple.side === "l" ? "left-0 rounded-r-[50%]" : "right-0 rounded-l-[50%]"}`}
          >
            <span className="flex flex-col items-center text-sm font-medium">
              {ripple.side === "l" ? <ChevronLeft className="size-7" /> : <ChevronRight className="size-7" />}
              {ripple.secs} seconds
            </span>
          </div>
        )}

        {/* Title bar */}
        <div
          className={`pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/70 to-transparent px-4 pt-3 pb-10 transition-opacity duration-200 ${
            controlsVisible && (full || theater || !started || !playing) ? "opacity-100" : "opacity-0"
          }`}
        >
          <p className="truncate text-lg">{title}</p>
        </div>

        {/* Bottom controls */}
        <div className={`absolute inset-x-0 bottom-0 transition-opacity duration-200 ${controlsVisible ? "opacity-100" : "opacity-0"}`}>
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />

          {/* Progress bar */}
          <div className="relative mx-3">
            <div
              ref={bar}
              className="group/bar relative flex h-4 cursor-pointer items-center touch-none"
              onPointerMove={onBarMove}
              onPointerLeave={() => !scrubbing && setHover(null)}
              onPointerDown={(e) => {
                if (!duration) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                setScrubbing(true);
                seekTo(fracAt(e.clientX) * duration);
              }}
              onPointerUp={(e) => {
                setScrubbing(false);
                if (e.pointerType !== "mouse") setHover(null);
              }}
              role="slider"
              aria-label="Seek"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration)}
              aria-valuenow={Math.round(time)}
              aria-valuetext={`${fmt(time)} of ${fmt(duration)}`}
            >
              <div className={`relative w-full bg-white/20 transition-[height] duration-100 ${scrubbing ? "h-[5px]" : "h-[3px] group-hover/bar:h-[5px]"}`}>
                <div className="absolute inset-y-0 left-0 bg-white/40" style={{ width: `${buffered}%` }} />
                {hover && <div className="absolute inset-y-0 left-0 bg-white/50" style={{ width: hover.x }} />}
                <div className="absolute inset-y-0 left-0" style={{ width: `${pct}%`, background: RED }} />
              </div>
              <div
                className={`absolute size-[13px] -translate-x-1/2 rounded-full transition-transform duration-100 ${scrubbing ? "scale-100" : "scale-0 group-hover/bar:scale-100"}`}
                style={{ left: `${pct}%`, background: RED }}
              />
            </div>
            {hover && duration > 0 && (
              <div
                className="pointer-events-none absolute bottom-6 flex -translate-x-1/2 flex-col items-center gap-1.5"
                style={{ left: Math.min(Math.max(hover.x, 82), hover.w - 82) }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={hoverFrame} alt="" width={160} height={90} className="hidden h-[90px] w-40 rounded-lg border-2 border-white bg-black object-cover sm:block" />
                <span className="rounded px-1 text-[13px] font-medium [text-shadow:0_0_4px_rgba(0,0,0,.8)]">{fmt(hover.t)}</span>
              </div>
            )}
          </div>

          {/* Buttons row */}
          <div className="relative flex h-12 items-center px-1.5">
            <Btn tip={ended ? "Replay" : playing ? "Pause (k)" : "Play (k)"} onClick={toggle}>
              {ended ? <RotateCcw className="size-6" /> : playing ? <Pause className="size-6 fill-current" /> : <Play className="size-6 fill-current" />}
            </Btn>
            <div className="group/vol flex items-center">
              <Btn tip={muted ? "Unmute (m)" : "Mute (m)"} onClick={toggleMute}>
                <VolIcon className="size-6" />
              </Btn>
              <div className="relative flex h-12 w-0 items-center overflow-hidden transition-[width] duration-200 group-focus-within/vol:w-[60px] group-hover/vol:w-[60px] sm:group-hover/vol:w-[64px]">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={muted ? 0 : volume}
                  onChange={(e) => {
                    setVol(Number(e.target.value));
                    if (v()) v()!.muted = Number(e.target.value) === 0;
                  }}
                  aria-label="Volume"
                  className="h-1 w-[52px] cursor-pointer appearance-none rounded-full bg-white/30 accent-white [&::-moz-range-thumb]:size-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white [&::-webkit-slider-thumb]:size-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white"
                  style={{ background: `linear-gradient(to right, #fff ${(muted ? 0 : volume) * 100}%, rgba(255,255,255,.3) 0)` }}
                />
              </div>
            </div>
            <span className="px-2 text-[13px] whitespace-nowrap tabular-nums">
              {fmt(time)} <span className="text-white/70">/ {fmt(duration)}</span>
            </span>

            <div className="ml-auto flex items-center">
              <div className="relative" data-menu>
                <Btn tip="Settings" onClick={() => setMenu((m) => (m ? null : "main"))}>
                  <Settings className={`size-[22px] transition-transform duration-200 ${menu ? "rotate-[30deg]" : ""}`} />
                </Btn>
                {speed !== 1 || quality !== "auto" ? (
                  <span className="pointer-events-none absolute top-2.5 right-1.5 rounded-sm px-[3px] text-[9px] leading-[13px] font-bold" style={{ background: RED }}>
                    {quality !== "auto" ? (quality >= 720 ? "HD" : `${quality}`) : `${speed}x`}
                  </span>
                ) : null}
                {menu && (
                  <div className="absolute right-0 bottom-14 z-20 w-72 max-w-[calc(100vw-24px)] overflow-hidden rounded-xl bg-[#1c1c1c]/90 py-2 text-sm shadow-2xl backdrop-blur-md">
                    {menu === "main" && (
                      <>
                        <MenuRow icon={<Gauge className="size-5" />} label="Playback speed" value={speed === 1 ? "Normal" : `${speed}`} onClick={() => setMenu("speed")} />
                        <MenuRow
                          icon={<SlidersHorizontal className="size-5" />}
                          label="Quality"
                          value={quality === "auto" ? `Auto${maxHeight ? ` (${maxHeight}p)` : ""}` : `${quality}p`}
                          onClick={() => setMenu("quality")}
                        />
                        <MenuRow icon={<Repeat className="size-5" />} label="Loop" value={loop ? "On" : "Off"} onClick={() => setLoop((l) => !l)} chevron={false} />
                      </>
                    )}
                    {menu === "speed" && (
                      <>
                        <SubHeader label="Playback speed" onBack={() => setMenu("main")} />
                        {SPEEDS.map((s) => (
                          <Choice key={s} selected={s === speed} label={s === 1 ? "Normal" : `${s}`} onClick={() => (changeSpeed(s), setMenu(null))} />
                        ))}
                      </>
                    )}
                    {menu === "quality" && (
                      <>
                        <SubHeader label="Quality" onBack={() => setMenu("main")} />
                        {qualities.map((q) => (
                          <Choice
                            key={q}
                            selected={quality === q}
                            label={`${q}p`}
                            badge={q >= 720 ? "HD" : undefined}
                            onClick={() => {
                              const el = v();
                              resume.current = { t: el?.currentTime ?? 0, play: !!el && !el.paused, tries: 0 };
                              setQuality(q);
                              setMenu(null);
                            }}
                          />
                        ))}
                        <Choice
                          selected={quality === "auto"}
                          label={`Auto${maxHeight ? ` (${maxHeight}p)` : ""}`}
                          onClick={() => {
                            const el = v();
                            if (quality !== "auto") resume.current = { t: el?.currentTime ?? 0, play: !!el && !el.paused, tries: 0 };
                            setQuality("auto");
                            setMenu(null);
                          }}
                        />
                      </>
                    )}
                  </div>
                )}
              </div>
              <Btn tip="Miniplayer (i)" onClick={pip} className="hidden sm:grid">
                <PictureInPicture2 className="size-[22px]" />
              </Btn>
              {!full && (
                <Btn tip={theater ? "Default view (t)" : "Theater mode (t)"} onClick={() => setTheater((t) => !t)} className="hidden md:grid">
                  <RectangleHorizontal className={`size-[22px] ${theater ? "scale-x-75" : ""}`} />
                </Btn>
              )}
              <Btn tip={full ? "Exit full screen (f)" : "Full screen (f)"} onClick={fullscreen}>
                {full ? <Minimize className="size-[22px]" /> : <Maximize className="size-[22px]" />}
              </Btn>
            </div>
          </div>
        </div>

        {/* Right-click menu */}
        {ctx && (
          <div data-menu className="absolute z-30 w-64 overflow-hidden rounded-lg bg-[#1c1c1c]/95 py-2 text-sm shadow-2xl" style={{ left: ctx.x, top: ctx.y }}>
            <MenuRow icon={<Repeat className="size-5" />} label="Loop" value={loop ? "✓" : ""} chevron={false} onClick={() => (setLoop((l) => !l), setCtx(null))} />
            <MenuRow icon={<Link2 className="size-5" />} label="Copy video URL" chevron={false} onClick={() => (copy(pageUrl(), "Link copied"), setCtx(null))} />
            <MenuRow
              icon={<Clock className="size-5" />}
              label="Copy video URL at current time"
              chevron={false}
              onClick={() => (copy(`${pageUrl()}?t=${Math.floor(time)}`, "Link copied"), setCtx(null))}
            />
            <MenuRow icon={<PictureInPicture2 className="size-5" />} label="Miniplayer" chevron={false} onClick={() => (pip(), setCtx(null))} />
          </div>
        )}

        {toast && <div className="pointer-events-none absolute bottom-20 left-1/2 -translate-x-1/2 rounded bg-[#1c1c1c]/90 px-3 py-2 text-sm">{toast}</div>}
      </div>
    </div>
  );
}

function Btn({ tip, onClick, children, className = "" }: { tip: string; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={tip} className={`group/btn relative grid h-12 w-12 place-items-center opacity-90 hover:opacity-100 ${className}`}>
      {children}
      <span className="pointer-events-none absolute bottom-14 left-1/2 hidden -translate-x-1/2 rounded bg-[#1c1c1c]/90 px-2 py-1 text-xs font-medium whitespace-nowrap text-white group-hover/btn:block">
        {tip}
      </span>
    </button>
  );
}

function MenuRow({ icon, label, value, onClick, chevron = true }: { icon: React.ReactNode; label: string; value?: string; onClick: () => void; chevron?: boolean }) {
  return (
    <button type="button" onClick={onClick} className="flex h-10 w-full items-center gap-4 px-4 text-left hover:bg-white/10">
      {icon}
      <span className="flex-1 whitespace-nowrap">{label}</span>
      {value && <span className="text-white/80">{value}</span>}
      {chevron && <ChevronRight className="size-4 text-white/80" />}
    </button>
  );
}

function SubHeader({ label, onBack }: { label: string; onBack: () => void }) {
  return (
    <button type="button" onClick={onBack} className="mb-1 flex h-11 w-full items-center gap-3 border-b border-white/15 px-3 text-left font-medium hover:bg-white/10">
      <ChevronLeft className="size-5" /> {label}
    </button>
  );
}

function Choice({ label, selected, onClick, badge }: { label: string; selected: boolean; onClick: () => void; badge?: string }) {
  return (
    <button type="button" onClick={onClick} className="flex h-10 w-full items-center gap-3 px-4 text-left hover:bg-white/10">
      <span className="w-5">{selected && <Check className="size-5" />}</span>
      <span>{label}</span>
      {badge && <sup className="text-[9px] font-bold" style={{ color: RED }}>{badge}</sup>}
    </button>
  );
}
