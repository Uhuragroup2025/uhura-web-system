import React, { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import type { ProjectSummaryItem } from '../types';
import { meetingWhen, type TeamMeeting } from './teamMeetings';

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

/** «¿De qué proyecto es?» (§63.4): se responde una vez y vale para toda la serie. */
export const MeetingProjectDialog: React.FC<{ meeting: TeamMeeting; projects: ProjectSummaryItem[]; suggested: ProjectSummaryItem | null; /** Viene de «Cargar»: el botón lo dice. */ saveLabel?: string; onSave: (project: ProjectSummaryItem | null) => void; onClose: () => void }> = ({ meeting, projects, suggested, saveLabel, onSave, onClose }) => {
  const [id, setId] = useState(suggested?.id || '');
  const clients = Array.from(new Set(projects.map((p) => p.clientName))).sort((a, b) => a.localeCompare(b, 'es'));
  return (
    <Dialog id="meeting-project-title" title="¿De qué proyecto es?" onClose={onClose}>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); const p = projects.find((x) => x.id === id); if (p) onSave(p); }}>
        <div className="text-sm">
          <p className="font-medium">{meeting.title}</p>
          <p className="text-[#475569]">{meetingWhen(meeting)}</p>
        </div>
        <label className="block">
          <span className="sr-only">Proyecto</span>
          <select autoFocus value={id} onChange={(e) => setId(e.target.value)} className="w-full h-11 bg-white border border-[#cbd5e1] px-3 rounded-xl text-sm focus:outline-none focus:border-[#501f92] focus:ring-1 focus:ring-[#501f92] cursor-pointer">
            <option value="">Elige el proyecto</option>
            {clients.map((c) => <optgroup key={c} label={c}>{projects.filter((p) => p.clientName === c).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>)}
          </select>
          {meeting.repeat !== 'once' && <span className="block mt-2 text-sm text-[#475569]">Vale para todas las de esta serie y para todos los invitados.</span>}
        </label>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button type="button" onClick={() => onSave(null)} className={`${plain} -ml-4 mr-auto`}>No es de un proyecto</button>
          <button type="submit" disabled={!id} className={primary}>{saveLabel || 'Guardar'}</button>
        </div>
      </form>
    </Dialog>
  );
};
