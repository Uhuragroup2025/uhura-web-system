/**
 * Carga de la capacitación (§42): crear y editar un tema, y agregar o cambiar un video.
 * El video se sube como archivo (ECO mide solo si lo vieron) o se pega un enlace (la persona marca «Ya lo vi»).
 */
import React, { useRef, useState } from 'react';
import { FileVideo, Link2, Upload, X } from 'lucide-react';
import { useDiscardGuard } from '../ui/useDiscardGuard';
import { STANDARD_UHURA_ROLES, type StandardUhuraRole, type UserItem } from '../types';
import { embedUrl, formatLength, rolesOf, TrainingSource, TrainingTopic, TrainingVideo } from './trainingRules';

const MAX_FILE_MB = 500;
const input = 'w-full px-3.5 py-2.5 bg-white border border-[#cbd5e1] rounded-xl text-sm text-[#0f172a] placeholder:text-[#7C8AA0] focus:outline-none focus:border-[#501f92] focus:ring-2 focus:ring-[#8a4dff]/20';
const labelCls = 'block text-xs font-semibold text-[#334155] mb-1';

const Shell: React.FC<{
  title: string; saveLabel: string; missing: string[]; onSave: () => void; onClose: () => void; discardTitle: string; children: React.ReactNode;
}> = ({ title, saveLabel, missing, onSave, onClose, discardTitle, children }) => {
  const guard = useDiscardGuard({ isOpen: true, onClose, title: discardTitle, discardLabel: 'Salir sin guardar' });
  return (
    <>
      <div
        role="dialog" aria-modal="true" aria-label={title}
        onClick={(e) => { if (e.target === e.currentTarget) guard.requestClose(); }}
        onKeyDown={(e) => { if (e.key === 'Escape') guard.requestClose(); }}
        className="!m-0 fixed inset-0 z-[900] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      >
        <form
          onChangeCapture={guard.markDirty}
          onSubmit={(e) => { e.preventDefault(); if (!missing.length) onSave(); }}
          className="bg-white rounded-2xl max-w-lg w-full max-h-[90dvh] flex flex-col shadow-2xl border border-[#e5e7eb]"
        >
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#f1f5f9]">
            <h3 className="text-base font-bold text-[#0f172a]">{title}</h3>
            <button type="button" onClick={guard.requestClose} aria-label="Cerrar" className="p-1.5 rounded-lg text-[#64748b] hover:bg-[#f1f5f9] cursor-pointer"><X className="w-5 h-5" /></button>
          </div>
          <div className="px-6 py-5 space-y-4 overflow-y-auto">{children}</div>
          <div className="flex flex-wrap items-center justify-end gap-3 px-6 py-4 border-t border-[#f1f5f9]">
            {missing.length > 0 && <p className="mr-auto text-xs text-[#64748b]">Falta: {missing.join(', ')}</p>}
            <button type="button" onClick={guard.requestClose} className="px-4 py-2 text-xs font-semibold text-[#64748b] hover:bg-[#f1f5f9] rounded-xl cursor-pointer">Cancelar</button>
            <button type="submit" disabled={missing.length > 0} className="px-5 py-2 text-xs font-bold text-white bg-[#501f92] hover:bg-[#381566] rounded-xl cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">{saveLabel}</button>
          </div>
        </form>
      </div>
      {guard.dialog}
    </>
  );
};

const Check: React.FC<{ checked: boolean; onChange: (v: boolean) => void; title: string; hint: string }> = ({ checked, onChange, title, hint }) => (
  <label className="flex items-start gap-3 p-3 rounded-xl border border-[#e2e8f0] cursor-pointer hover:bg-[#f8fafc]">
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 w-4 h-4 accent-[#501f92]" />
    <span><span className="block text-sm font-semibold text-[#0f172a]">{title}</span><span className="block text-xs text-[#64748b] mt-0.5">{hint}</span></span>
  </label>
);

/** «Para quién es»: todo el equipo o uno o varios roles, con cuántas personas tiene cada uno. */
const Audience: React.FC<{ roles: StandardUhuraRole[] | null; people: UserItem[]; onChange: (roles: StandardUhuraRole[] | null) => void }> = ({ roles, people, onChange }) => {
  const [names] = useState(() => [...STANDARD_UHURA_ROLES].sort((a, b) => a.localeCompare(b, 'es')));
  const withRole = (r: StandardUhuraRole) => people.filter((u) => rolesOf(u).includes(r)).length;
  const reached = roles ? people.filter((u) => rolesOf(u).some((r) => roles.includes(r as StandardUhuraRole))).length : 0;
  const option = (on: boolean) => `flex-1 px-3 py-2 rounded-lg text-xs font-bold cursor-pointer ${on ? 'bg-white text-[#0f172a] shadow-xs' : 'text-[#64748b] hover:text-[#0f172a]'}`;
  return (
    <fieldset>
      <legend className={labelCls}>Para quién es</legend>
      <div className="flex bg-[#f1f5f9] p-1 rounded-xl">
        <button type="button" aria-pressed={!roles} onClick={() => onChange(null)} className={option(!roles)}>Todo el equipo</button>
        <button type="button" aria-pressed={Boolean(roles)} onClick={() => onChange(roles || [])} className={option(Boolean(roles))}>Algunos roles</button>
      </div>
      {roles && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 mt-2">
            {names.map((r) => {
              const n = withRole(r);
              return (
                <label key={r} className="flex items-center gap-2.5 py-2 text-xs text-[#0f172a] cursor-pointer">
                  <input
                    type="checkbox" checked={roles.includes(r)} className="w-4 h-4 shrink-0 accent-[#501f92]"
                    onChange={() => onChange(roles.includes(r) ? roles.filter((x) => x !== r) : [...roles, r])}
                  />
                  <span className="min-w-0">{r}</span>
                  <span className="ml-auto text-[#64748b]" title={`${n} ${n === 1 ? 'persona' : 'personas'}`}>{n}</span>
                </label>
              );
            })}
          </div>
          <p className="text-xs text-[#64748b] mt-2" aria-live="polite">
            {roles.length ? `Es para ${reached} ${reached === 1 ? 'persona' : 'personas'}. ` : ''}Los demás lo pueden ver, pero no les cuenta ni les avisa.
          </p>
        </>
      )}
    </fieldset>
  );
};

export const TopicEditor: React.FC<{ topic?: TrainingTopic; people: UserItem[]; onSave: (t: TrainingTopic) => void; onClose: () => void }> = ({ topic, people, onSave, onClose }) => {
  const [title, setTitle] = useState(topic?.title || '');
  const [description, setDescription] = useState(topic?.description || '');
  const [required, setRequired] = useState(topic?.required ?? true);
  const [published, setPublished] = useState(topic?.published ?? false);
  const [roles, setRoles] = useState<StandardUhuraRole[] | null>(topic?.roles?.length ? topic.roles : null);
  return (
    <Shell
      title={topic ? 'Editar tema' : 'Nuevo tema'} saveLabel={topic ? 'Guardar' : 'Crear tema'} discardTitle="¿Salir sin guardar el tema?"
      missing={[...(title.trim() ? [] : ['el nombre']), ...(required && roles?.length === 0 ? ['al menos un rol'] : [])]} onClose={onClose}
      onSave={() => onSave({
        id: topic?.id || `cap-${Date.now()}`, title: title.trim(), description: description.trim() || undefined,
        required, roles: required && roles?.length ? roles : undefined, published, videos: topic?.videos || []
      })}
    >
      <div>
        <label htmlFor="tema-nombre" className={labelCls}>Nombre del tema</label>
        <input id="tema-nombre" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ej.: Trabajo con clientes" className={input} />
      </div>
      <div>
        <label htmlFor="tema-desc" className={labelCls}>De qué trata <span className="font-normal text-[#64748b]">(opcional)</span></label>
        <textarea id="tema-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Una línea para saber qué va a aprender" className={input} />
      </div>
      <Check checked={required} onChange={setRequired} title="Obligatorio" hint="Cuenta para terminar la capacitación. Sin marcar, queda de consulta para todo el equipo." />
      {required && <Audience roles={roles} people={people} onChange={setRoles} />}
      <Check checked={published} onChange={setPublished} title="Publicado" hint="El equipo lo ve. Sin marcar, queda en borrador y solo lo ves tú y quien administra." />
    </Shell>
  );
};

/** Lee la duración del archivo sin subirlo. */
const readDuration = (url: string) =>
  new Promise<number>((resolve, reject) => {
    const el = document.createElement('video');
    el.preload = 'metadata';
    el.onloadedmetadata = () => (Number.isFinite(el.duration) && el.duration > 0 ? resolve(el.duration) : reject(new Error('sin duración')));
    el.onerror = () => reject(new Error('no se pudo leer'));
    el.src = url;
  });

export const VideoEditor: React.FC<{ video?: TrainingVideo; topicTitle: string; onSave: (v: TrainingVideo) => void; onClose: () => void }> = ({ video, topicTitle, onSave, onClose }) => {
  const [title, setTitle] = useState(video?.title || '');
  const [description, setDescription] = useState(video?.description || '');
  const [mode, setMode] = useState<'file' | 'link'>(video?.source.kind === 'link' ? 'link' : 'file');
  const [file, setFile] = useState<{ url: string; fileName: string; seconds: number } | null>(
    video?.source.kind === 'file' ? { url: video.source.url, fileName: video.source.fileName, seconds: video.durationSeconds } : null
  );
  const [link, setLink] = useState(video?.source.kind === 'link' ? video.source.url : '');
  const [minutes, setMinutes] = useState(video?.source.kind === 'link' ? String(Math.max(1, Math.round(video.durationSeconds / 60))) : '');
  const [error, setError] = useState('');
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  const pick = async (f?: File | null) => {
    if (!f) return;
    setError('');
    if (!f.type.startsWith('video/')) { setError('Ese archivo no es un video. Sube un MP4, MOV o WebM.'); return; }
    if (f.size > MAX_FILE_MB * 1024 * 1024) { setError(`El video pesa más de ${MAX_FILE_MB} MB. Comprímelo o pega un enlace.`); return; }
    const url = URL.createObjectURL(f);
    try {
      const seconds = await readDuration(url);
      setFile({ url, fileName: f.name, seconds });
      setTitle((t) => t || f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '));
    } catch {
      URL.revokeObjectURL(url);
      setError('Este video no se puede ver en el navegador. Conviértelo a MP4 y vuelve a subirlo.');
    }
  };

  const linkOk = Boolean(embedUrl(link));
  const mins = Number(minutes.replace(',', '.'));
  const keepsSample = video?.source.kind === 'sample' && mode === 'file' && !file;
  const missing = [
    ...(title.trim() ? [] : ['el título']),
    ...(mode === 'file' ? (file || keepsSample ? [] : ['el video']) : [...(linkOk ? [] : ['un enlace válido']), ...(mins > 0 ? [] : ['la duración'])])
  ];
  const save = () => {
    const source: TrainingSource = mode === 'link'
      ? { kind: 'link', url: link.trim() }
      : file ? { kind: 'file', url: file.url, fileName: file.fileName } : { kind: 'sample' };
    onSave({
      id: video?.id || `vid-${Date.now()}`, title: title.trim(), description: description.trim() || undefined, source,
      durationSeconds: mode === 'link' ? mins * 60 : file ? file.seconds : video!.durationSeconds
    });
  };
  const tab = (on: boolean) => `flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold cursor-pointer ${on ? 'bg-white text-[#0f172a] shadow-xs' : 'text-[#64748b] hover:text-[#0f172a]'}`;

  return (
    <Shell title={video ? 'Editar video' : `Agregar video a «${topicTitle}»`} saveLabel={video ? 'Guardar' : 'Agregar video'} discardTitle="¿Salir sin guardar el video?" missing={missing} onSave={save} onClose={onClose}>
      <div className="flex bg-[#f1f5f9] p-1 rounded-xl">
        <button type="button" aria-pressed={mode === 'file'} onClick={() => setMode('file')} className={tab(mode === 'file')}><Upload className="w-3.5 h-3.5" />Subir archivo</button>
        <button type="button" aria-pressed={mode === 'link'} onClick={() => setMode('link')} className={tab(mode === 'link')}><Link2 className="w-3.5 h-3.5" />Pegar enlace</button>
      </div>

      {mode === 'file' ? (
        <div>
          <input ref={picker} type="file" accept="video/*" aria-label="Archivo de video" className="sr-only" tabIndex={-1} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
          <button
            type="button" onClick={() => picker.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); void pick(e.dataTransfer.files?.[0]); }}
            className={`w-full flex flex-col items-center gap-1.5 px-4 py-6 rounded-xl border-2 border-dashed cursor-pointer transition-colors ${over ? 'border-[#8a4dff] bg-[#f5f3ff]' : 'border-[#cbd5e1] hover:border-[#8a4dff] hover:bg-[#faf8ff]'}`}
          >
            <FileVideo className="w-6 h-6 text-[#8a4dff]" />
            {file ? (
              <><span className="text-sm font-semibold text-[#0f172a] break-all">{file.fileName}</span><span className="text-xs text-[#64748b]">{formatLength(file.seconds)} · toca para cambiarlo</span></>
            ) : (
              <><span className="text-sm font-semibold text-[#0f172a]">{keepsSample ? 'Reemplaza el video de muestra' : 'Arrastra el video o toca para elegirlo'}</span><span className="text-xs text-[#64748b]">MP4, MOV o WebM · hasta {MAX_FILE_MB} MB</span></>
            )}
          </button>
          <p className="text-xs text-[#64748b] mt-2">Recomendado: ECO sabe solo si la persona lo vio completo.</p>
        </div>
      ) : (
        <div className="space-y-3">
          <div>
            <label htmlFor="video-enlace" className={labelCls}>Enlace del video</label>
            <input id="video-enlace" type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="YouTube, Vimeo, Loom o Google Drive" className={input} />
            {link.trim() && !linkOk && <p role="alert" className="text-xs text-[#b91c1c] mt-1">Usa un enlace directo a un video de YouTube, Vimeo, Loom o Google Drive.</p>}
          </div>
          <div>
            <label htmlFor="video-min" className={labelCls}>Duración (minutos)</label>
            <input id="video-min" inputMode="decimal" value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder="5" className={`${input} max-w-28`} />
          </div>
          <p className="text-xs text-[#64748b]">Con un enlace, ECO no puede saber si lo vieron: la persona marca «Ya lo vi». Revisa que el equipo tenga permiso para abrirlo.</p>
        </div>
      )}
      {error && <p role="alert" className="text-xs text-[#b91c1c]">{error}</p>}

      <div>
        <label htmlFor="video-titulo" className={labelCls}>Título</label>
        <input id="video-titulo" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ej.: Cómo llega una solicitud" className={input} />
      </div>
      <div>
        <label htmlFor="video-desc" className={labelCls}>Qué va a aprender <span className="font-normal text-[#64748b]">(opcional)</span></label>
        <textarea id="video-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className={input} />
      </div>
    </Shell>
  );
};
