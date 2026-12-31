/**
 * Capacitación (§42): los temas con sus videos. La persona nueva ve por dónde seguir y cuánto le falta;
 * quien administra crea temas y carga videos en la misma pantalla.
 */
import React, { useEffect, useState } from 'react';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, CheckCircle2, Clock, GraduationCap, Pencil, Play, Plus, Trash2, Users
} from 'lucide-react';
import type { UserItem } from '../types';
import { PageHeader } from '../PageHeader';
import { DoneCheck } from '../EcoNotice';
import { playDoneSound } from '../notificationSound';
import { TrainingPlayer } from './TrainingPlayer';
import { TopicEditor, VideoEditor } from './TrainingEditors';
import {
  embedUrl, formatLength, isWatched, nextVideo, ProgressByVideo, publishedTopics, topicLength, topicProgress, topicsFor,
  TrainingEnrollment, trainingStatus, TrainingTopic, TrainingVideo, VideoProgress
} from './trainingRules';

interface TrainingViewProps {
  /** Quien mira la pantalla: su rol decide qué temas le cuentan. */
  user: UserItem;
  /** Equipo activo, para saber cuántas personas tiene cada rol. */
  people: UserItem[];
  topics: TrainingTopic[];
  progress: ProgressByVideo;
  enrollment?: TrainingEnrollment;
  canManage: boolean;
  onSaveProgress: (videoId: string, progress: VideoProgress) => void;
  onChangeTopics: (topics: TrainingTopic[]) => void;
  /** Abre Equipo & Accesos para ver quién terminó. */
  onOpenTeam?: () => void;
  /** Video con el que abre, por ejemplo desde Mi Día (§62). */
  startVideoId?: string | null;
}

const Bar: React.FC<{ value: number; label: string; className?: string }> = ({ value, label, className = '' }) => (
  <div role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label={label} className={`h-2 rounded-full bg-[#ede9fe] overflow-hidden ${className}`}>
    <div className={`h-full rounded-full transition-[width] duration-300 ${value === 100 ? 'bg-[#16a34a]' : 'bg-[#501f92]'}`} style={{ width: `${value}%` }} />
  </div>
);
const videosLabel = (n: number) => `${n} ${n === 1 ? 'video' : 'videos'}`;
const iconBtn = 'p-2 rounded-lg text-[#64748b] hover:text-[#501f92] hover:bg-[#f5f3ff] cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed';
const primary = 'inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#501f92] text-white text-xs font-bold hover:bg-[#381566] cursor-pointer';
const secondary = 'inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#e2e8f0] bg-white text-[#0f172a] text-xs font-bold hover:bg-[#f8fafc] cursor-pointer';

type Editor =
  | { kind: 'topic'; topic?: TrainingTopic }
  | { kind: 'video'; topicId: string; video?: TrainingVideo }
  | { kind: 'delete-topic'; topic: TrainingTopic }
  | { kind: 'delete-video'; topicId: string; video: TrainingVideo }
  | null;

export const TrainingView: React.FC<TrainingViewProps> = ({
  user, people, topics, progress, enrollment, canManage, onSaveProgress, onChangeTopics, onOpenTeam, startVideoId
}) => {
  const [open, setOpen] = useState<{ topicId: string; videoId?: string } | null>(() => {
    const start = startVideoId && topics.find((t) => t.videos.some((v) => v.id === startVideoId));
    return start ? { topicId: start.id, videoId: startVideoId } : null;
  });
  const [editor, setEditor] = useState<Editor>(null);
  /** El video que acaba de terminar: su aviso felicita. Si lo vuelve a abrir después, solo dice que ya lo terminó. */
  const [justDone, setJustDone] = useState<string | null>(null);
  const save = (videoId: string, p: VideoProgress) => {
    if (isWatched(p) && !isWatched(progress[videoId])) { setJustDone(videoId); playDoneSound(); }
    onSaveProgress(videoId, p);
  };
  const mine = topicsFor(topics, user);
  const visible = canManage ? topics : publishedTopics(mine);
  const status = trainingStatus(mine, progress, enrollment);
  const next = nextVideo(mine, progress);
  const topic = open ? visible.find((t) => t.id === open.topicId) : undefined;
  const video = topic?.videos.find((v) => v.id === open?.videoId) || topic?.videos[0];

  useEffect(() => { document.getElementById('capacitacion-inicio')?.scrollIntoView({ block: 'nearest' }); }, [open?.topicId, open?.videoId]);

  const patchTopic = (id: string, fn: (t: TrainingTopic) => TrainingTopic) => onChangeTopics(topics.map((t) => (t.id === id ? fn(t) : t)));
  const swap = <T,>(list: T[], i: number, j: number) => { const copy = [...list]; [copy[i], copy[j]] = [copy[j], copy[i]]; return copy; };
  const openTopic = (t: TrainingTopic) =>
    setOpen({ topicId: t.id, videoId: (t.videos.find((v) => !isWatched(progress[v.id])) || t.videos[0])?.id });

  const dialogs = (
    <>
      {editor?.kind === 'topic' && (
        <TopicEditor
          topic={editor.topic} people={people} onClose={() => setEditor(null)}
          onSave={(t) => {
            if (editor.topic) patchTopic(t.id, () => t);
            else { onChangeTopics([...topics, t]); setOpen({ topicId: t.id }); }
            setEditor(null);
          }}
        />
      )}
      {editor?.kind === 'video' && (
        <VideoEditor
          video={editor.video} topicTitle={topics.find((t) => t.id === editor.topicId)?.title || ''} onClose={() => setEditor(null)}
          onSave={(v) => {
            patchTopic(editor.topicId, (t) => ({ ...t, videos: editor.video ? t.videos.map((x) => (x.id === v.id ? v : x)) : [...t.videos, v] }));
            setOpen({ topicId: editor.topicId, videoId: v.id });
            setEditor(null);
          }}
        />
      )}
      {(editor?.kind === 'delete-topic' || editor?.kind === 'delete-video') && (
        <div role="alertdialog" aria-modal="true" aria-labelledby="cap-eliminar" className="!m-0 fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-sm w-full border border-[#e2e8f0] shadow-2xl p-5 space-y-3 text-xs">
            <h3 id="cap-eliminar" className="font-extrabold text-base text-[#0f172a]">¿Eliminar «{editor.kind === 'delete-topic' ? editor.topic.title : editor.video.title}»?</h3>
            <p className="text-[#475569] leading-relaxed">
              {editor.kind === 'delete-topic' && editor.topic.videos.length > 0 ? `Se elimina con ${editor.topic.videos.length === 1 ? 'su video' : `sus ${editor.topic.videos.length} videos`}. ` : ''}
              No se puede deshacer. Quien ya terminó la capacitación sigue como terminado.
              {editor.kind === 'delete-topic' ? ' Si solo quieres ocultarlo, edítalo y quita «Publicado».' : ''}
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" autoFocus onClick={() => setEditor(null)} className="px-4 py-2 rounded-xl border border-[#e2e8f0] bg-white text-[#64748b] font-semibold cursor-pointer">Cancelar</button>
              <button
                type="button" className="px-4 py-2 rounded-xl bg-[#b91c1c] hover:bg-[#991b1b] text-white font-bold cursor-pointer"
                onClick={() => {
                  if (editor.kind === 'delete-topic') { onChangeTopics(topics.filter((t) => t.id !== editor.topic.id)); setOpen(null); }
                  else { patchTopic(editor.topicId, (t) => ({ ...t, videos: t.videos.filter((v) => v.id !== editor.video.id) })); setOpen({ topicId: editor.topicId }); }
                  setEditor(null);
                }}
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );

  // ---------- Un tema abierto: reproductor y lista de videos ----------
  if (topic) {
    const index = video ? topic.videos.findIndex((v) => v.id === video.id) : -1;
    const tp = topicProgress(topic, progress);
    const following = topic.videos[index + 1];
    const topicIndex = visible.findIndex((t) => t.id === topic.id);
    const nextTopic = visible.slice(topicIndex + 1).find((t) => t.published && t.videos.length > 0 && !topicProgress(t, progress).complete);
    const seen = video ? isWatched(progress[video.id]) : false;
    return (
      <div id="capacitacion-inicio" className="space-y-5 animate-in fade-in duration-150 scroll-mt-24">
        <div>
          <button type="button" onClick={() => setOpen(null)} className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#501f92] hover:underline mb-2 cursor-pointer">
            <ArrowLeft className="w-3.5 h-3.5" />Todos los temas
          </button>
          <PageHeader
            title={topic.title} description={topic.description}
            actions={canManage ? (
              <>
                <button type="button" onClick={() => setEditor({ kind: 'topic', topic })} className={secondary}><Pencil className="w-3.5 h-3.5" />Editar tema</button>
                <button type="button" onClick={() => setEditor({ kind: 'video', topicId: topic.id })} className={primary}><Plus className="w-4 h-4" />Agregar video</button>
              </>
            ) : undefined}
          />
          {!topic.published && <p className="mt-2 text-xs text-[#92400e]">En borrador: el equipo todavía no lo ve.</p>}
        </div>

        {!video ? (
          <div className="bg-white rounded-2xl border border-[#e2e8f0] p-10 text-center space-y-3">
            <p className="text-sm font-semibold text-[#0f172a]">Este tema todavía no tiene videos</p>
            <p className="text-xs text-[#64748b]">El equipo lo verá cuando tenga al menos uno y esté publicado.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-5 items-start">
            <div className="space-y-4 min-w-0">
              <TrainingPlayer
                key={`${video.id}-${video.source.kind}-${video.source.kind === 'sample' ? '' : video.source.url}`}
                video={video} progress={progress[video.id]} onSave={(p) => save(video.id, p)}
              />
              {seen && (
                <div role="status" className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-[#f0fdf4] border border-[#bbf7d0]">
                  <DoneCheck className="w-9 h-9 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#166534]">
                      {justDone !== video.id ? 'Ya terminaste este video' : tp.complete ? `¡Terminaste el tema «${topic.title}»!` : '¡Listo! Terminaste este video'}
                    </p>
                    <p className="text-xs text-[#475569]">{tp.complete ? (tp.total === 1 ? 'Era el único video del tema.' : `Viste los ${tp.total} videos del tema.`) : `Llevas ${tp.done} de ${videosLabel(tp.total)} del tema.`}</p>
                  </div>
                </div>
              )}
              <div className="bg-white rounded-2xl border border-[#e2e8f0] p-5 space-y-4">
                <div>
                  <p className="text-xs text-[#64748b]">Video {index + 1} de {topic.videos.length} · {formatLength(video.durationSeconds)}</p>
                  <h2 className="text-lg font-bold text-[#0f172a] mt-0.5">{video.title}</h2>
                  {video.description && <p className="text-sm text-[#475569] mt-1">{video.description}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {seen ? (
                    <span className="mr-auto" />
                  ) : video.source.kind === 'link' && embedUrl(video.source.url) ? (
                    <button
                      type="button" className={`${primary} mr-auto`}
                      onClick={() => save(video.id, { furthestSeconds: video.durationSeconds, lastPosition: 0, completedAt: new Date().toISOString() })}
                    >
                      <Check className="w-4 h-4" />Ya lo vi
                    </button>
                  ) : (
                    <span className="text-xs text-[#64748b] mr-auto">Se marca solo cuando lo veas completo.</span>
                  )}
                  {index > 0 && <button type="button" onClick={() => setOpen({ topicId: topic.id, videoId: topic.videos[index - 1].id })} className={secondary}>Anterior</button>}
                  {following ? (
                    <button type="button" onClick={() => setOpen({ topicId: topic.id, videoId: following.id })} className={seen ? primary : secondary}>Siguiente<ArrowRight className="w-3.5 h-3.5" /></button>
                  ) : nextTopic && seen ? (
                    <button type="button" onClick={() => openTopic(nextTopic)} className={primary}>Seguir con «{nextTopic.title}»<ArrowRight className="w-3.5 h-3.5" /></button>
                  ) : null}
                </div>
              </div>
            </div>

            <aside className="bg-white rounded-2xl border border-[#e2e8f0] overflow-hidden">
              <div className="p-4 border-b border-[#f1f5f9] space-y-2">
                {tp.complete
                  ? <p className="flex items-center gap-1.5 text-xs font-bold text-[#15803d]"><CheckCircle2 className="w-4 h-4" />Tema terminado</p>
                  : <p className="text-xs font-semibold text-[#334155]">{tp.done} de {videosLabel(tp.total)}</p>}
                <Bar value={Math.round((tp.done / tp.total) * 100)} label={`Avance de ${topic.title}`} />
              </div>
              <ol className="divide-y divide-[#f1f5f9]">
                {topic.videos.map((v, i) => {
                  const current = v.id === video.id;
                  const done = isWatched(progress[v.id]);
                  return (
                    <li key={v.id} className={current ? 'bg-[#f5f3ff]' : ''}>
                      <button type="button" onClick={() => setOpen({ topicId: topic.id, videoId: v.id })} aria-current={current ? 'true' : undefined} className="w-full flex items-start gap-3 px-4 py-3 text-left hover:bg-[#faf8ff] cursor-pointer">
                        <span className={`mt-0.5 w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${done ? 'bg-[#16a34a] text-white' : current ? 'bg-[#501f92] text-white' : 'bg-[#f1f5f9] text-[#475569]'}`}>
                          {done ? <Check className="w-4 h-4" strokeWidth={3} aria-hidden="true" /> : i + 1}
                        </span>
                        <span className="min-w-0">
                          <span className={`block text-sm ${current ? 'font-bold text-[#501f92]' : 'font-medium text-[#0f172a]'}`}>{v.title}</span>
                          <span className="block text-xs text-[#64748b]">{formatLength(v.durationSeconds)}{done && <span className="font-semibold text-[#15803d]"> · Terminado</span>}</span>
                        </span>
                      </button>
                      {canManage && current && (
                        <div className="flex items-center gap-1 px-3 pb-2">
                          <button type="button" className={iconBtn} disabled={i === 0} aria-label={`Subir «${v.title}»`} title="Subir" onClick={() => patchTopic(topic.id, (t) => ({ ...t, videos: swap(t.videos, i, i - 1) }))}><ArrowUp className="w-4 h-4" /></button>
                          <button type="button" className={iconBtn} disabled={i === topic.videos.length - 1} aria-label={`Bajar «${v.title}»`} title="Bajar" onClick={() => patchTopic(topic.id, (t) => ({ ...t, videos: swap(t.videos, i, i + 1) }))}><ArrowDown className="w-4 h-4" /></button>
                          <button type="button" className={iconBtn} aria-label={`Editar «${v.title}»`} title="Editar" onClick={() => setEditor({ kind: 'video', topicId: topic.id, video: v })}><Pencil className="w-4 h-4" /></button>
                          <button type="button" className={iconBtn} aria-label={`Eliminar «${v.title}»`} title="Eliminar" onClick={() => setEditor({ kind: 'delete-video', topicId: topic.id, video: v })}><Trash2 className="w-4 h-4" /></button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            </aside>
          </div>
        )}
        {dialogs}
      </div>
    );
  }

  // ---------- Todos los temas ----------
  const assigned = status.state !== 'not_assigned';
  return (
    <div id="capacitacion-inicio" className="space-y-6 animate-in fade-in duration-150">
      <PageHeader
        title="Capacitación"
        description={canManage ? 'Los videos que ve cada persona nueva, organizados por tema.' : 'Aprende cómo trabajamos, un tema a la vez.'}
        actions={canManage ? (
          <>
            {onOpenTeam && <button type="button" onClick={onOpenTeam} className={secondary}><Users className="w-3.5 h-3.5" />Ver quién terminó</button>}
            <button type="button" onClick={() => setEditor({ kind: 'topic' })} className={primary}><Plus className="w-4 h-4" />Nuevo tema</button>
          </>
        ) : undefined}
      />

      {assigned && status.state === 'done' && (
        <section className="flex items-center gap-3 bg-[#f0fdf4] border border-[#bbf7d0] rounded-2xl p-5">
          <CheckCircle2 className="w-6 h-6 text-[#15803d] shrink-0" />
          <div>
            <h2 className="text-base font-bold text-[#0f172a]">¡Terminaste tu capacitación!</h2>
            <p className="text-xs text-[#475569] mt-0.5">Puedes volver a ver cualquier video cuando lo necesites.</p>
          </div>
        </section>
      )}
      {assigned && next && (
        <section className="bg-white border border-[#ddd6fe] rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-5">
          <div className="flex-1 min-w-0 space-y-3">
            <div>
              <p className="text-xs font-semibold text-[#501f92]">{status.newVideos > 0 ? (status.newVideos === 1 ? 'Hay un video nuevo para ti' : `Hay ${status.newVideos} videos nuevos para ti`) : status.done === 0 ? 'Empieza por aquí' : 'Sigue donde ibas'}</p>
              <h2 className="text-lg font-bold text-[#0f172a] mt-0.5">{next.video.title}</h2>
              <p className="text-xs text-[#64748b]">{next.topic.title} · {formatLength(next.video.durationSeconds)}</p>
            </div>
            {status.state !== 'done' && <div className="flex items-center gap-3 max-w-md">
              <Bar value={status.percent} label="Avance de tu capacitación" className="flex-1" />
              <span className="text-xs font-semibold text-[#334155] whitespace-nowrap">{status.done} de {videosLabel(status.total)}</span>
            </div>}
          </div>
          <button type="button" onClick={() => setOpen({ topicId: next.topic.id, videoId: next.video.id })} className={`${primary} sm:px-6 sm:py-3`}>
            <Play className="w-4 h-4 fill-current" />{status.newVideos > 0 ? 'Ver ahora' : status.done === 0 ? 'Empezar' : 'Continuar'}
          </button>
        </section>
      )}

      {visible.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-10 text-center">
          <GraduationCap className="w-8 h-8 text-[#8a4dff] mx-auto mb-2" />
          <p className="text-sm font-semibold text-[#0f172a]">Todavía no hay temas</p>
          <p className="text-xs text-[#64748b] mt-1">{canManage ? 'Crea el primero con «Nuevo tema» y agrégale sus videos.' : 'Cuando se publiquen, los verás aquí.'}</p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {visible.map((t) => {
            const tp = topicProgress(t, progress);
            const i = topics.findIndex((x) => x.id === t.id);
            return (
              <li key={t.id} className="bg-white rounded-2xl border border-[#e2e8f0] shadow-xs flex flex-col overflow-hidden hover:border-[#c4b5fd] transition-colors">
                <button type="button" onClick={() => openTopic(t)} className="flex-1 flex flex-col justify-start text-left p-5 space-y-3 cursor-pointer">
                  <div className="flex items-center gap-2 text-[11px] font-semibold">
                    <span className={`px-2 py-0.5 rounded-full ${t.required ? 'bg-[#f5f3ff] text-[#501f92]' : 'bg-[#f1f5f9] text-[#475569]'}`}>{t.required ? 'Obligatorio' : 'De consulta'}</span>
                    {t.required && Boolean(t.roles?.length) && (
                      <span className="text-[#475569] truncate" title={t.roles!.join(', ')}>{!canManage ? 'Para tu rol' : t.roles!.length === 1 ? t.roles![0] : `${t.roles!.length} roles`}</span>
                    )}
                    {!t.published && <span className="px-2 py-0.5 rounded-full bg-[#fffbeb] text-[#92400e]">Borrador</span>}
                    {tp.complete && (
                      <span className="ml-auto inline-flex items-center gap-1.5 text-xs font-bold text-[#15803d]">
                        <span className="w-5 h-5 rounded-full bg-[#16a34a] text-white flex items-center justify-center"><Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden="true" /></span>Terminado
                      </span>
                    )}
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[#0f172a]">{t.title}</h3>
                    {t.description && <p className="text-xs text-[#64748b] mt-1 leading-relaxed">{t.description}</p>}
                  </div>
                  <p className="flex items-center gap-1.5 text-xs text-[#475569]">
                    <Clock className="w-3.5 h-3.5" />
                    {tp.total === 0 ? 'Sin videos' : `${videosLabel(tp.total)} · ${formatLength(topicLength(t))}`}
                    {tp.done > 0 && !tp.complete && <span className="ml-auto font-semibold text-[#501f92]">{tp.done} de {tp.total}</span>}
                  </p>
                  {tp.done > 0 && !tp.complete && <Bar value={Math.round((tp.done / tp.total) * 100)} label={`Avance de ${t.title}`} />}
                </button>
                {canManage && (
                  <div className="flex items-center gap-1 px-3 py-2 border-t border-[#f1f5f9]">
                    <button type="button" className={iconBtn} disabled={i === 0} aria-label={`Mover antes «${t.title}»`} title="Mover antes" onClick={() => onChangeTopics(swap(topics, i, i - 1))}><ArrowLeft className="w-4 h-4" /></button>
                    <button type="button" className={iconBtn} disabled={i === topics.length - 1} aria-label={`Mover después «${t.title}»`} title="Mover después" onClick={() => onChangeTopics(swap(topics, i, i + 1))}><ArrowRight className="w-4 h-4" /></button>
                    <button type="button" className={iconBtn} aria-label={`Editar «${t.title}»`} title="Editar" onClick={() => setEditor({ kind: 'topic', topic: t })}><Pencil className="w-4 h-4" /></button>
                    <button type="button" className={iconBtn} aria-label={`Eliminar «${t.title}»`} title="Eliminar" onClick={() => setEditor({ kind: 'delete-topic', topic: t })}><Trash2 className="w-4 h-4" /></button>
                    <button type="button" onClick={() => setEditor({ kind: 'video', topicId: t.id })} className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-[#501f92] hover:bg-[#f5f3ff] cursor-pointer"><Plus className="w-3.5 h-3.5" />Video</button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {dialogs}
    </div>
  );
};
