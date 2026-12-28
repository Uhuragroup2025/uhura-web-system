/** Avance de la capacitación en Equipo & Accesos (§42): acciones para varias personas y videos de cada una. */
import React, { useState } from 'react';
import { Bell, Check, GraduationCap, X } from 'lucide-react';
import type { UserItem } from '../types';
import { canAccessModule } from '../auth/permissions';
import {
  hasPendingVideos, isWatched, ProgressByVideo, remindedToday, requiredTopics, topicProgress, topicsFor, TrainingEnrollment, trainingStatus, TrainingTopic
} from './trainingRules';

export interface TeamTraining {
  topics: TrainingTopic[];
  progress: Record<string, ProgressByVideo>;
  enrollments: Record<string, TrainingEnrollment>;
  /** Habilitar o quitar la capacitación: solo quien administra. */
  canManage: boolean;
  onAssign: (userIds: string[]) => void;
  /** Avisa en la campana a quien tiene videos por ver. */
  onRemind: (userIds: string[]) => void;
  onUnassign: (userId: string) => void;
}

const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }) : '');

export const statusOf = (data: TeamTraining, user: UserItem) => trainingStatus(topicsFor(data.topics, user), data.progress[user.id], data.enrollments[user.id]);
/** Sin nivel de acceso todavía no puede abrir Capacitación: no se le recuerda. */
export const canRemind = (data: TeamTraining, user: UserItem) => canAccessModule(user, 'capacitacion') && hasPendingVideos(topicsFor(data.topics, user), data.progress[user.id], data.enrollments[user.id]);
export const newLabel = (n: number) => `${n} ${n === 1 ? 'video nuevo' : 'videos nuevos'} por ver`;

const btn = 'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#e2e8f0] bg-white text-[#0f172a] text-xs font-bold hover:bg-[#f8fafc] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

/** Resumen sobre la tabla: habilitar a varias personas y recordar a quienes tienen videos por ver. */
export const TrainingBar: React.FC<{ data: TeamTraining; users: UserItem[] }> = ({ data, users }) => {
  const [open, setOpen] = useState(false);
  if (!data.canManage) return null;
  const team = users.filter((u) => u.status !== 'Inactive');
  const missing = team.filter((u) => !data.enrollments[u.id]);
  const pending = team.filter((u) => canRemind(data, u));
  const toRemind = pending.filter((u) => !remindedToday(data.enrollments[u.id]));
  return (
    <section aria-label="Capacitación del equipo" className="bg-white rounded-2xl border border-[#e5e7eb] px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
      <p className="flex items-center gap-2 text-xs text-[#475569] sm:mr-auto" aria-live="polite">
        <GraduationCap className="w-4 h-4 text-[#501f92] shrink-0" />
        <span><strong className="text-[#0f172a]">Capacitación:</strong> {missing.length} sin habilitar · {pending.length} con videos por ver</span>
      </p>
      <div className="flex flex-wrap gap-2">
        {pending.length > 0 && (
          <button type="button" disabled={!toRemind.length} onClick={() => data.onRemind(toRemind.map((u) => u.id))} className={btn}>
            <Bell className="w-3.5 h-3.5" />{toRemind.length ? `Recordar a pendientes (${toRemind.length})` : 'Ya se les avisó hoy'}
          </button>
        )}
        {missing.length > 0 && <button type="button" onClick={() => setOpen(true)} className={btn}>Habilitar a varias personas</button>}
      </div>
      {open && <AssignDialog people={missing} onClose={() => setOpen(false)} onAssign={(ids) => { data.onAssign(ids); setOpen(false); }} />}
    </section>
  );
};

const AssignDialog: React.FC<{ people: UserItem[]; onAssign: (ids: string[]) => void; onClose: () => void }> = ({ people, onAssign, onClose }) => {
  const [picked, setPicked] = useState<string[]>([]);
  const all = picked.length === people.length;
  return (
    <div
      role="dialog" aria-modal="true" aria-labelledby="cap-habilitar"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}
      className="!m-0 fixed inset-0 z-[900] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
    >
      <div className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] flex flex-col shadow-2xl border border-[#e5e7eb]">
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-[#f1f5f9]">
          <div>
            <h3 id="cap-habilitar" className="text-base font-bold text-[#0f172a]">Habilitar capacitación</h3>
            <p className="text-xs text-[#64748b] mt-1">Elige quién la debe ver. A cada persona le llega un aviso y le aparece en Mi Día.</p>
          </div>
          <button type="button" autoFocus onClick={onClose} aria-label="Cerrar" className="p-1.5 rounded-lg text-[#64748b] hover:bg-[#f1f5f9] cursor-pointer"><X className="w-5 h-5" /></button>
        </div>
        <div className="px-6 py-3 overflow-y-auto">
          <label className="flex items-center gap-3 py-2.5 border-b border-[#f1f5f9] text-sm font-bold text-[#0f172a] cursor-pointer">
            <input type="checkbox" checked={all} onChange={() => setPicked(all ? [] : people.map((u) => u.id))} className="w-4 h-4 accent-[#501f92]" />Todas ({people.length})
          </label>
          {people.map((u) => (
            <label key={u.id} className="flex items-center gap-3 py-2.5 text-sm cursor-pointer">
              <input
                type="checkbox" checked={picked.includes(u.id)} className="w-4 h-4 accent-[#501f92]"
                onChange={() => setPicked((p) => (p.includes(u.id) ? p.filter((id) => id !== u.id) : [...p, u.id]))}
              />
              <span className="min-w-0"><span className="block font-medium text-[#0f172a]">{u.name}</span><span className="block text-xs text-[#64748b]">{u.officialRole || u.jobTitle}</span></span>
            </label>
          ))}
        </div>
        <div className="flex justify-end gap-2 px-6 py-4 border-t border-[#f1f5f9]">
          <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-semibold text-[#64748b] hover:bg-[#f1f5f9] rounded-xl cursor-pointer">Cancelar</button>
          <button type="button" disabled={!picked.length} onClick={() => onAssign(picked)} className="px-5 py-2 text-xs font-bold text-white bg-[#501f92] hover:bg-[#381566] rounded-xl cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
            {picked.length ? `Habilitar a ${picked.length} ${picked.length === 1 ? 'persona' : 'personas'}` : 'Habilitar'}
          </button>
        </div>
      </div>
    </div>
  );
};

/** Los videos obligatorios por tema, con lo que ya vio la persona. */
export const TrainingVideoList: React.FC<{ data: TeamTraining; user: UserItem }> = ({ data, user }) => {
  const progress = data.progress[user.id] || {};
  return (
    <div className="mt-3 space-y-4">
      {requiredTopics(topicsFor(data.topics, user)).map((t) => {
        const tp = topicProgress(t, progress);
        return (
          <section key={t.id}>
            <h5 className="text-xs font-bold text-[#0f172a] mb-1.5">{t.title} <span className="font-normal text-[#64748b]">· {t.roles?.length ? 'Para su rol · ' : ''}{tp.done} de {tp.total}</span></h5>
            <ul className="space-y-1.5">
              {t.videos.map((v) => {
                const p = progress[v.id];
                const seen = isWatched(p);
                return (
                  <li key={v.id} className="flex items-center gap-2 text-xs">
                    {seen ? <Check className="w-3.5 h-3.5 shrink-0 text-[#15803d]" aria-hidden /> : <span className="w-3.5 h-3.5 shrink-0 rounded-full border border-[#cbd5e1]" />}
                    <span className={`min-w-0 ${seen ? 'text-[#64748b]' : 'text-[#0f172a]'}`}>{v.title}</span>
                    <span className="ml-auto text-[#64748b] whitespace-nowrap">
                      {seen ? `${v.source.kind === 'link' ? 'Marcado por la persona' : 'Visto'} · ${day(p?.completedAt)}` : p ? `Va en ${Math.min(99, Math.round((p.furthestSeconds / v.durationSeconds) * 100))} %` : 'Sin ver'}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {data.canManage && statusOf(data, user).state !== 'done' && (
        <button type="button" onClick={() => data.onUnassign(user.id)} title="No se borra lo que ya vio" className="text-xs text-[#64748b] underline underline-offset-2 cursor-pointer">Quitar capacitación</button>
      )}
    </div>
  );
};
