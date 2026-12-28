/**
 * Reproductor de la capacitación (§42). Mide hasta dónde llegó la persona sin saltarse partes y retoma donde quedó.
 * Con un enlace (YouTube, Vimeo, Loom o Drive) ECO no puede medirlo: la persona marca «Ya lo vi».
 */
import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { advanceProgress, embedUrl, formatClock, SKIP_TOLERANCE_SECONDS, TrainingVideo, VideoProgress } from './trainingRules';

interface TrainingPlayerProps {
  video: TrainingVideo;
  progress?: VideoProgress;
  onSave: (progress: VideoProgress) => void;
}

const SAVE_EVERY_MS = 5000;
/** El video de muestra avanza 30 veces más rápido, para probar sin esperar. */
const SAMPLE_SPEED = 30;

export const TrainingPlayer: React.FC<TrainingPlayerProps> = ({ video, progress, onSave }) => {
  const latest = useRef<VideoProgress | undefined>(progress);
  const dirty = useRef(false);
  const lastSave = useRef(0);
  const saveRef = useRef(onSave);
  saveRef.current = onSave;
  const [skippedFrom, setSkippedFrom] = useState<number | null>(null);

  const flush = () => {
    if (!dirty.current || !latest.current) return;
    dirty.current = false;
    lastSave.current = Date.now();
    saveRef.current(latest.current);
  };
  const read = (position: number, duration: number) => {
    const before = latest.current;
    const next = advanceProgress(before, position, duration, new Date().toISOString());
    latest.current = next;
    dirty.current = true;
    setSkippedFrom(!next.completedAt && position > next.furthestSeconds + SKIP_TOLERANCE_SECONDS ? next.furthestSeconds : null);
    const justFinished = Boolean(next.completedAt) && !before?.completedAt;
    if (justFinished || Date.now() - lastSave.current > SAVE_EVERY_MS) flush();
  };
  // Al cambiar de video o salir de la pantalla, guarda dónde quedó
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => flush(), []);

  // Retoma donde quedó; si ya lo había visto, empieza de nuevo
  const startAt = progress && !progress.completedAt ? progress.lastPosition : 0;
  const mediaRef = useRef<HTMLVideoElement>(null);
  const [samplePosition, setSamplePosition] = useState(startAt);
  const seekSample = useRef<(s: number) => void>(() => {});

  const goBack = () => {
    if (skippedFrom === null) return;
    if (video.source.kind === 'sample') seekSample.current(skippedFrom);
    else if (mediaRef.current) mediaRef.current.currentTime = skippedFrom;
    setSkippedFrom(null);
  };

  const frame = 'relative w-full aspect-video rounded-2xl overflow-hidden bg-[#0d0718]';

  return (
    <div className="space-y-2">
      {video.source.kind === 'sample' && (
        <SamplePlayer
          video={video} position={samplePosition} setPosition={setSamplePosition}
          onRead={read} onPause={flush} registerSeek={(fn) => { seekSample.current = fn; }}
        />
      )}
      {video.source.kind === 'file' && (
        <div className={frame}>
          <video
            ref={mediaRef} src={video.source.url} controls playsInline preload="metadata" aria-label={video.title}
            className="w-full h-full"
            onLoadedMetadata={(e) => { if (startAt > 0 && startAt < e.currentTarget.duration) e.currentTarget.currentTime = startAt; }}
            onTimeUpdate={(e) => read(e.currentTarget.currentTime, e.currentTarget.duration)}
            onPause={flush} onEnded={flush}
          />
        </div>
      )}
      {video.source.kind === 'link' && (
        <div className={frame}>
          <iframe
            src={embedUrl(video.source.url) || undefined} title={video.title} className="w-full h-full border-0"
            allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        </div>
      )}
      {skippedFrom !== null && (
        <p role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 rounded-xl bg-[#fffbeb] border border-[#fde68a] text-xs text-[#92400e]">
          Te saltaste una parte, así que el video todavía no cuenta como visto.
          <button type="button" onClick={goBack} className="font-bold underline underline-offset-2 cursor-pointer">
            Volver al minuto {formatClock(skippedFrom)}
          </button>
        </p>
      )}
    </div>
  );
};

const SamplePlayer: React.FC<{
  video: TrainingVideo;
  position: number;
  setPosition: (s: number) => void;
  onRead: (position: number, duration: number) => void;
  onPause: () => void;
  registerSeek: (fn: (s: number) => void) => void;
}> = ({ video, position, setPosition, onRead, onPause, registerSeek }) => {
  const [playing, setPlaying] = useState(false);
  const pos = useRef(position);
  const duration = video.durationSeconds;
  const move = (s: number) => {
    pos.current = Math.min(duration, Math.max(0, s));
    setPosition(pos.current);
    onRead(pos.current, duration);
  };
  registerSeek(move);
  const moveRef = useRef(move);
  moveRef.current = move;

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      moveRef.current(pos.current + SAMPLE_SPEED * 0.05);
      if (pos.current >= duration) setPlaying(false);
    }, 50);
    return () => window.clearInterval(id);
  }, [playing, duration]);
  useEffect(() => { if (!playing) onPause(); /* al pausar, guarda */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  const toggle = () => {
    if (!playing && pos.current >= duration) { pos.current = 0; setPosition(0); }
    setPlaying((p) => !p);
  };

  return (
    <div className="relative w-full aspect-video rounded-2xl overflow-hidden text-white" style={{ background: 'linear-gradient(135deg, #8945f0 0%, #501f92 100%)' }}>
      <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/40 text-[11px] font-semibold">Video de muestra · avanza rápido</span>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center pb-8">
        <button
          type="button" onClick={toggle} aria-label={playing ? 'Pausar' : 'Reproducir'}
          className="w-14 h-14 rounded-full bg-white text-[#501f92] flex items-center justify-center shadow-lg hover:scale-105 transition-transform cursor-pointer"
        >
          {playing ? <Pause className="w-6 h-6 fill-current" /> : <Play className="w-6 h-6 fill-current ml-0.5" />}
        </button>
        <p className="text-base sm:text-xl font-bold">{video.title}</p>
      </div>
      <div className="absolute inset-x-0 bottom-0 flex items-center gap-3 px-4 py-3 bg-black/35">
        <input
          type="range" min={0} max={duration} step={1} value={position} aria-label="Avance del video"
          onChange={(e) => move(Number(e.target.value))}
          className="flex-1 min-w-0 accent-[#e1ff64] cursor-pointer"
        />
        <span className="text-xs font-semibold tabular-nums">{formatClock(position)} / {formatClock(duration)}</span>
      </div>
    </div>
  );
};
