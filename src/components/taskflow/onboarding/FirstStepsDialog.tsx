/** Detalle de «Primeros pasos» (§42.4): una fila por proceso, con su estado y una sola acción. */
import React, { useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import type { UserItem } from '../types';
import { canRemind, newLabel, statusOf, TeamTraining, TrainingVideoList } from '../training/TrainingTeam';
import { remindedToday } from '../training/trainingRules';
import { FirstStepKey, FIRST_STEP_LABEL, missingLabel } from './firstSteps';

interface FirstStepsDialogProps {
  user: UserItem;
  missing: FirstStepKey[];
  guides: { done: number; total: number; pending: string[] };
  training?: TeamTraining;
  /** Marcar o desmarcar la inducción. Sin permiso, no llega. */
  onSetInduction?: (completedAt: string | null) => void;
  onClose: () => void;
}

const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }) : '');
const action = 'shrink-0 px-3 py-1.5 rounded-lg border border-[#e2e8f0] bg-white text-xs font-bold text-[#501f92] hover:bg-[#f5f3ff] cursor-pointer';

const Step: React.FC<{ name: string; done: boolean; detail: React.ReactNode; action?: React.ReactNode; children?: React.ReactNode }> = ({ name, done, detail, action: act, children }) => (
  <li className="py-4">
    <div className="flex items-center gap-3">
      <span className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${done ? 'bg-[#dcfce7] text-[#15803d]' : 'border-2 border-[#cbd5e1]'}`}>
        {done && <Check className="w-3.5 h-3.5" aria-label="Listo" />}
      </span>
      <div className="flex-1 min-w-0">
        <h4 className="text-sm font-bold text-[#0f172a]">{name}</h4>
        <p className="text-xs text-[#64748b] mt-0.5">{detail}</p>
      </div>
      {act}
    </div>
    {children}
  </li>
);

export const FirstStepsDialog: React.FC<FirstStepsDialogProps> = ({ user, missing, guides, training, onSetInduction, onClose }) => {
  const [showVideos, setShowVideos] = useState(false);
  const t = training && statusOf(training, user);
  const inductionDone = !missing.includes('induction');
  const enrolled = Boolean(t && t.state !== 'not_assigned');
  const pendingGuides = guides.pending.length > 3 ? `${guides.pending.slice(0, 3).join(', ')} y ${guides.pending.length - 3} más` : guides.pending.join(', ');

  const trainingDetail = !t ? '' : !enrolled ? 'Sin habilitar'
    : t.state !== 'done' && t.total === 0 ? 'Todavía no hay videos para su rol'
    : t.newVideos > 0 ? newLabel(t.newVideos)
    : t.state === 'done' ? `Terminada el ${day(t.completedAt)}`
    : `${t.done} de ${t.total} videos vistos`;
  const trainingAction = !training?.canManage ? null : !enrolled ? (
    <button type="button" className={action} onClick={() => training.onAssign([user.id])}>Habilitar</button>
  ) : !canRemind(training, user) ? null : remindedToday(training.enrollments[user.id]) ? (
    <span className="shrink-0 text-xs text-[#64748b]">Avisado hoy</span>
  ) : (
    <button type="button" className={action} onClick={() => training.onRemind([user.id])}>Recordar</button>
  );

  return (
    <div
      role="dialog" aria-modal="true" aria-labelledby="primeros-pasos"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}
      className="!m-0 fixed inset-0 z-[900] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
    >
      <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90dvh] flex flex-col shadow-2xl border border-[#e5e7eb]">
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-[#f1f5f9]">
          <div>
            <h3 id="primeros-pasos" className="text-base font-bold text-[#0f172a]">Primeros pasos de {user.name}</h3>
            <p className="text-xs text-[#64748b] mt-1" aria-live="polite">{missingLabel(missing.length)}</p>
          </div>
          <button type="button" autoFocus onClick={onClose} aria-label="Cerrar" className="p-1.5 rounded-lg text-[#64748b] hover:bg-[#f1f5f9] cursor-pointer"><X className="w-5 h-5" /></button>
        </div>
        <ul className="px-6 divide-y divide-[#f1f5f9] overflow-y-auto">
          <Step
            name={FIRST_STEP_LABEL.welcome} done={!missing.includes('welcome')}
            detail={missing.includes('welcome') ? 'La ve al entrar a ECO' : user.welcomeCompletedAt ? `Vista el ${day(user.welcomeCompletedAt)}` : 'Lista'}
          />
          <Step
            name={FIRST_STEP_LABEL.induction} done={inductionDone}
            detail={inductionDone ? (user.inductionCompletedAt ? `Completa el ${day(user.inductionCompletedAt)}` : 'Completa') : `${guides.done} de ${guides.total} guías${pendingGuides ? `. Faltan: ${pendingGuides}` : ''}`}
            action={onSetInduction && (
              <button type="button" className={action} onClick={() => onSetInduction(inductionDone ? null : new Date().toISOString())}>
                {inductionDone ? 'Desmarcar' : 'Marcar completa'}
              </button>
            )}
          />
          {training && t && (
            <Step name={FIRST_STEP_LABEL.training} done={enrolled && !missing.includes('training')} detail={trainingDetail} action={trainingAction}>
              {enrolled && (
                <div className="pl-9 mt-2">
                  <button type="button" aria-expanded={showVideos} onClick={() => setShowVideos((v) => !v)} className="inline-flex items-center gap-1 text-xs font-semibold text-[#501f92] cursor-pointer">
                    {showVideos ? 'Ocultar videos' : 'Ver videos'}<ChevronDown className={`w-3.5 h-3.5 transition-transform ${showVideos ? 'rotate-180' : ''}`} />
                  </button>
                  {showVideos && <TrainingVideoList data={training} user={user} />}
                </div>
              )}
            </Step>
          )}
        </ul>
      </div>
    </div>
  );
};
