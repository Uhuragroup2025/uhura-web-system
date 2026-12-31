import React, { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import type { ProjectDeliverable, ProjectSummaryItem, TaskItem } from '../types';
import { formatWorkedTime } from '../../../utils/formatters';
import { meetingPlaces, meetingWhen, type TeamMeeting } from './teamMeetings';

const Dialog: React.FC<{ id: string; title: string; onClose: () => void; children: React.ReactNode }> = ({ id, title, onClose, children }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-labelledby={id} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#090513]/70 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-5 sm:p-6 text-[#0f172a] space-y-5">
        <div className="flex items-start justify-between gap-3">
          <h3 id={id} className="text-lg font-semibold tracking-tight">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="w-11 h-11 -mr-2 -mt-2.5 shrink-0 inline-flex items-center justify-center rounded-xl text-[#64748b] hover:bg-[#f1f5f9] cursor-pointer"><X className="w-5 h-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
};

const primary = 'min-h-11 px-5 rounded-xl bg-[#501f92] hover:bg-[#3f1873] disabled:opacity-50 text-white text-sm font-medium cursor-pointer disabled:cursor-default';
const label = 'block mb-1.5 text-sm font-medium';
const select = 'w-full h-11 bg-white border border-[#cbd5e1] px-3 rounded-xl text-sm focus:outline-none focus:border-[#501f92] focus:ring-1 focus:ring-[#501f92] cursor-pointer';
const plain = 'min-h-11 px-4 rounded-xl text-sm font-medium text-[#475569] hover:bg-[#f1f5f9] cursor-pointer';

/** «Conectar mi calendario» (§63.1): qué ve ECO y qué no, y un solo botón. */
export const ConnectCalendarDialog: React.FC<{ connected: boolean; onConnect: () => void; onDisconnect: () => void; onClose: () => void }> = ({ connected, onConnect, onDisconnect, onClose }) => (
  <Dialog id="calendar-title" title={connected ? 'Tu calendario está conectado' : 'Conectar mi calendario'} onClose={onClose}>
    <ul className="space-y-2.5 text-sm text-[#334155]">
      {[
        'Las reuniones que aceptes salen en Mi Día, con su hora y el botón para unirte.',
        'Lo que tengas como privado sale como «Ocupado», sin nombre.',
        'ECO solo lee: no crea, cambia ni borra nada en tu calendario.'
      ].map((t) => <li key={t} className="flex gap-2.5"><Check className="w-4 h-4 mt-0.5 shrink-0 text-[#059669]" aria-hidden="true" />{t}</li>)}
    </ul>
    <div className="flex flex-wrap justify-end gap-2">
      {connected
        ? <><button type="button" onClick={onDisconnect} className={plain}>Desconectar</button><button type="button" onClick={onClose} className={primary}>Listo</button></>
        : <button type="button" onClick={onConnect} className={primary}>Conectar con Google</button>}
    </div>
    {!connected && <p className="text-xs text-[#5b6779]">Prototipo: no abre Google, muestra reuniones de ejemplo.</p>}
  </Dialog>
);

/** Dónde va la reunión (§63.4): proyecto y entregable, como una tarea. Se responde una vez y vale para toda la serie. */
export const MeetingProjectDialog: React.FC<{ meeting: TeamMeeting; projects: ProjectSummaryItem[]; suggested: ProjectSummaryItem | null; tasks: TaskItem[]; /** Decide qué entregables hay ese mes. */ day: string; /** Viene de «Cargar»: el botón lo dice. */ saveLabel?: string; /** Ya tenía uno y se eligió mal. */ correcting?: boolean; /** Horas que ya se cargaron en ella. */ loggedHours?: number; onSave: (project: ProjectSummaryItem | null, deliverable?: ProjectDeliverable) => void; onClose: () => void }> = ({ meeting, projects, suggested, tasks, day, saveLabel, correcting, loggedHours = 0, onSave, onClose }) => {
  // Ya tiene proyecto: solo falta el entregable
  const current = projects.find((p) => p.id === meeting.projectId);
  const known = correcting ? undefined : current;
  const [id, setId] = useState(current?.id || suggested?.id || '');
  const [deliverableId, setDeliverableId] = useState((correcting && meeting.deliverableId) || '');
  const project = projects.find((p) => p.id === id);
  const { deliverables, monthName } = project ? meetingPlaces(project, tasks, day) : { deliverables: [], monthName: '' };
  const deliverable = monthName ? undefined : deliverables.length === 1 ? deliverables[0] : deliverables.find((d) => d.id === deliverableId);
  const mustChoose = !monthName && deliverables.length > 1;
  const clients = Array.from(new Set(projects.map((p) => p.clientName))).sort((a, b) => a.localeCompare(b, 'es'));
  return (
    <Dialog id="meeting-project-title" title={correcting ? 'Cambiar proyecto' : known ? '¿En qué entregable va?' : '¿Dónde va esta reunión?'} onClose={onClose}>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (project && (!mustChoose || deliverable)) onSave(project, deliverable); }}>
        <div className="text-sm">
          <p className="font-medium">{meeting.title}</p>
          <p className="text-[#475569]">{meetingWhen(meeting)}</p>
        </div>
        {!known && <label className="block">
          <span className={label}>Proyecto</span>
          <select autoFocus value={id} onChange={(e) => { setId(e.target.value); setDeliverableId(''); }} className={select}>
            <option value="">Elige el proyecto</option>
            {clients.map((c) => <optgroup key={c} label={c}>{projects.filter((p) => p.clientName === c).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>)}
          </select>
        </label>}
        {mustChoose && (
          <label className="block">
            <span className={label}>Entregable</span>
            <select autoFocus={Boolean(known)} value={deliverable?.id || ''} onChange={(e) => setDeliverableId(e.target.value)} className={select}>
              <option value="">Elige el entregable</option>
              {deliverables.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </label>
        )}
        {project && (monthName || (deliverable && !mustChoose)) && <p className="text-sm text-[#475569]">Va en el entregable «{monthName || deliverable!.name}».</p>}
        {correcting && loggedHours > 0 && <p className="text-sm text-[#475569]">El tiempo ya cargado ({formatWorkedTime(loggedHours)}) pasa al nuevo proyecto. Las tareas que salieron de la reunión se quedan donde están.</p>}
        {(correcting || !meeting.deliverableId) && meeting.repeat !== 'once' && <p className="text-sm text-[#475569]">Vale para todas las de esta serie y para todos los invitados.</p>}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {!known && !loggedHours && <button type="button" onClick={() => onSave(null)} className={`${plain} -ml-4 mr-auto`}>No es de un proyecto</button>}
          <button type="submit" disabled={!project || (mustChoose && !deliverable)} className={primary}>{saveLabel || 'Guardar'}</button>
        </div>
      </form>
    </Dialog>
  );
};
