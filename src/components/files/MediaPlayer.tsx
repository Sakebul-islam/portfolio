"use client";
import { useEffect, useRef, useState } from "react";
import { Gauge, Maximize, Minimize, Music, Pause, PictureInPicture2, Play, RotateCcw, RotateCw, Volume1, Volume2, VolumeX } from "lucide-react";

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

function fmt(t: number) {
  if (!Number.isFinite(t) || t < 0) return "0:00";
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = Math.floor(t % 60)
    .toString()
    .padStart(2, "0");
  return h ? `${h}:${m.toString().padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/**
 * Video / audio player: play-pause, ±10 s, seek bar with buffered range, time, volume + mute, speed,
 * picture-in-picture and full screen (video), and keyboard shortcuts (space/K, ←/→ or J/L, ↑/↓, M, F).
 */
export default function MediaPlayer({ src, kind, poster, title }: { src: string; kind: "video" | "audio"; poster?: string; title: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const media = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [full, setFull] = useState(false);
  const [idle, setIdle] = useState(false);
  const [error, setError] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const video = kind === "video";

  useEffect(() => {
    const el = media.current;
    if (el && el.readyState >= 1) el.dispatchEvent(new Event("loadedmetadata"));
  }, []);

  useEffect(() => {
    const onFs = () => setFull(document.fullscreenElement === wrap.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const m = () => media.current;
  const toggle = () => {
    const el = m();
    if (!el) return;
    if (el.paused) el.play().catch(() => {});
    else el.pause();
  };
  const seek = (t: number) => {
    const el = m();
    if (el && Number.isFinite(el.duration)) el.currentTime = Math.min(el.duration, Math.max(0, t));
  };
  const setVol = (v: number) => {
    const el = m();
    if (!el) return;
    el.volume = Math.min(1, Math.max(0, v));
    el.muted = el.volume === 0;
  };
  const fullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : wrap.current?.requestFullscreen());
  const pip = async () => {
    const el = media.current as HTMLVideoElement | null;
    if (!el) return;
    if (document.pictureInPictureElement) await document.exitPictureInPicture();
    else await el.requestPictureInPicture?.().catch(() => {});
  };
  const wake = () => {
    setIdle(false);
    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setIdle(true), 2500);
  };

  const onKey = (e: React.KeyboardEvent) => {
    const el = m();
    if (!el || (e.target as HTMLElement).tagName === "INPUT") return;
    const k = e.key.toLowerCase();
    if (k === " " || k === "k") toggle();
    else if (k === "arrowleft" || k === "j") seek(el.currentTime - (k === "j" ? 10 : 5));
    else if (k === "arrowright" || k === "l") seek(el.currentTime + (k === "l" ? 10 : 5));
    else if (k === "arrowup") setVol(el.volume + 0.1);
    else if (k === "arrowdown") setVol(el.volume - 0.1);
    else if (k === "m") el.muted = !el.muted;
    else if (k === "f" && video) fullscreen();
    else return;
    e.preventDefault();
    wake();
  };

  const pct = duration ? (time / duration) * 100 : 0;
  const VolIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  const showControls = !video || !playing || !idle || speedOpen;

  const controls = (
    <div className={`flex flex-col gap-2 transition-opacity duration-200 ${showControls ? "opacity-100" : "pointer-events-none opacity-0"}`}>
      {/* seek bar */}
      <div className="group/seek relative flex h-4 items-center">
        <div className="absolute inset-x-0 h-1 rounded-full bg-white/15 group-hover/seek:h-1.5">
          <div className="absolute inset-y-0 left-0 rounded-full bg-white/25" style={{ width: `${buffered}%` }} />
          <div className="absolute inset-y-0 left-0 rounded-full bg-volt" style={{ width: `${pct}%` }} />
        </div>
        <input
          type="range"
          min={0}
          max={duration || 0}
          step="any"
          value={time}
          onChange={(e) => seek(Number(e.target.value))}
          aria-label="Seek"
          className="absolute inset-0 w-full cursor-pointer opacity-0"
        />
      </div>
      <div className="flex items-center gap-1 text-paper">
        <button type="button" onClick={toggle} aria-label={playing ? "Pause" : "Play"} className="grid size-9 place-items-center rounded-md hover:bg-white/10">
          {playing ? <Pause className="size-5 fill-current" /> : <Play className="size-5 fill-current" />}
        </button>
        <button type="button" onClick={() => seek(time - 10)} aria-label="Back 10 seconds" className="grid size-9 place-items-center rounded-md hover:bg-white/10">
          <RotateCcw className="size-4" />
        </button>
        <button type="button" onClick={() => seek(time + 10)} aria-label="Forward 10 seconds" className="grid size-9 place-items-center rounded-md hover:bg-white/10">
          <RotateCw className="size-4" />
        </button>
        <div className="group/vol flex items-center">
          <button
            type="button"
            onClick={() => {
              const el = m();
              if (el) el.muted = !el.muted;
            }}
            aria-label={muted ? "Unmute" : "Mute"}
            className="grid size-9 place-items-center rounded-md hover:bg-white/10"
          >
            <VolIcon className="size-4" />
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            onChange={(e) => setVol(Number(e.target.value))}
            aria-label="Volume"
            className="w-0 cursor-pointer accent-volt opacity-0 transition-all group-hover/vol:w-20 group-hover/vol:opacity-100 focus:w-20 focus:opacity-100"
          />
        </div>
        <span className="ml-2 font-mono text-xs text-paper/80 tabular-nums">
          {fmt(time)} / {fmt(duration)}
        </span>
        <div className="relative ml-auto">
          <button
            type="button"
            onClick={() => setSpeedOpen((o) => !o)}
            aria-label="Playback speed"
            aria-expanded={speedOpen}
            className="flex h-9 items-center gap-1 rounded-md px-2 text-xs hover:bg-white/10"
          >
            <Gauge className="size-4" /> {speed}×
          </button>
          {speedOpen && (
            <div className="absolute right-0 bottom-11 z-10 min-w-24 overflow-hidden rounded-lg border border-line bg-ink-2 py-1 text-xs shadow-xl">
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    if (m()) m()!.playbackRate = s;
                    setSpeedOpen(false);
                  }}
                  className={`block w-full px-3 py-1.5 text-left hover:bg-ink-3 ${s === speed ? "text-volt" : ""}`}
                >
                  {s === 1 ? "Normal" : `${s}×`}
                </button>
              ))}
            </div>
          )}
        </div>
        {video && (
          <>
            <button type="button" onClick={pip} aria-label="Picture in picture" className="hidden size-9 place-items-center rounded-md hover:bg-white/10 sm:grid">
              <PictureInPicture2 className="size-4" />
            </button>
            <button type="button" onClick={fullscreen} aria-label={full ? "Exit full screen" : "Full screen"} className="grid size-9 place-items-center rounded-md hover:bg-white/10">
              {full ? <Minimize className="size-4" /> : <Maximize className="size-4" />}
            </button>
          </>
        )}
      </div>
    </div>
  );

  const events = {
    onPlay: () => setPlaying(true),
    onPause: () => setPlaying(false),
    onTimeUpdate: (e: React.SyntheticEvent<HTMLMediaElement>) => setTime(e.currentTarget.currentTime),
    onLoadedMetadata: (e: React.SyntheticEvent<HTMLMediaElement>) => setDuration(e.currentTarget.duration),
    onDurationChange: (e: React.SyntheticEvent<HTMLMediaElement>) => setDuration(e.currentTarget.duration),
    onProgress: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      const el = e.currentTarget;
      if (el.buffered.length && el.duration) setBuffered((el.buffered.end(el.buffered.length - 1) / el.duration) * 100);
    },
    onVolumeChange: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      setVolume(e.currentTarget.volume);
      setMuted(e.currentTarget.muted);
    },
    onRateChange: (e: React.SyntheticEvent<HTMLMediaElement>) => setSpeed(e.currentTarget.playbackRate),
    onWaiting: () => setWaiting(true),
    onPlaying: () => setWaiting(false),
    onCanPlay: () => setWaiting(false),
    onError: () => setError(true),
  };

  if (error)
    return <div className="rounded-xl border border-line bg-ink-2 p-10 text-center text-sm text-dim">This {kind} couldn&apos;t be played in your browser. You can still download it.</div>;

  if (!video)
    return (
      <div tabIndex={0} onKeyDown={onKey} className="mx-auto max-w-2xl rounded-2xl border border-line bg-ink-2 p-6 outline-none focus-visible:border-volt/50">
        <audio ref={media} src={src} preload="metadata" {...events} />
        <div className="mb-5 flex items-center gap-4">
          <button
            type="button"
            onClick={toggle}
            aria-label={playing ? "Pause" : "Play"}
            className="grid size-16 shrink-0 place-items-center rounded-full bg-volt text-ink transition hover:scale-105"
          >
            {playing ? <Pause className="size-7 fill-current" /> : <Play className="ml-1 size-7 fill-current" />}
          </button>
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs text-dim">
              <Music className="size-3.5" /> Audio
            </p>
            <p className="truncate font-medium" title={title}>
              {title}
            </p>
          </div>
          <div className="ml-auto hidden h-10 items-end gap-0.5 sm:flex" aria-hidden>
            {Array.from({ length: 24 }, (_, i) => (
              <span
                key={i}
                className={`w-1 rounded-full bg-volt/60 ${playing ? "animate-pulse" : ""}`}
                style={{ height: `${20 + ((i * 37) % 80)}%`, animationDelay: `${(i % 6) * 120}ms` }}
              />
            ))}
          </div>
        </div>
        {controls}
      </div>
    );

  return (
    <div
      ref={wrap}
      tabIndex={0}
      onKeyDown={onKey}
      onMouseMove={wake}
      onMouseLeave={() => playing && setIdle(true)}
      className={`group relative overflow-hidden bg-black outline-none ${full ? "h-screen w-screen" : "rounded-xl border border-line"} ${showControls ? "" : "cursor-none"}`}
    >
      <video
        ref={media}
        src={src}
        poster={poster}
        playsInline
        preload="metadata"
        onClick={toggle}
        onDoubleClick={fullscreen}
        className={`mx-auto block w-full ${full ? "h-full object-contain" : "max-h-[78vh]"}`}
        {...events}
      />
      {(!playing || waiting) && (
        <button
          type="button"
          onClick={toggle}
          aria-label="Play"
          className="absolute top-1/2 left-1/2 grid size-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-volt/90 text-ink shadow-xl transition hover:scale-105"
        >
          {waiting && playing ? <span className="size-6 animate-spin rounded-full border-2 border-ink border-t-transparent" /> : <Play className="ml-1 size-7 fill-current" />}
        </button>
      )}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-3 pt-10 pb-2">{controls}</div>
    </div>
  );
}
