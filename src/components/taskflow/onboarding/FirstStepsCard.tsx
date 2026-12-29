/** «Tus primeros pasos» en Mi Día (§42.6): la misma lista que ve Administración, con un botón para seguir. */
import React from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { RowAction } from '../TaskLook';
import { FirstStepKey, FIRST_STEP_LABEL } from './firstSteps';

export interface FirstStepsCardProps {
  steps: { key: FirstStepKey; done: boolean }[];
  /** Lo que sigue: «la guía de Proyectos», «el video «Mi Día y tus tareas»». */
  next: string;
  /** Ya había terminado y hay videos nuevos: no son primeros pasos. */
  onlyNewVideos: boolean;
  onContinue: () => void;
}

/** Una franja de una línea (§51): acompaña, no compite con la tarea de ahora. */
export const FirstStepsCard: React.FC<FirstStepsCardProps> = ({ steps, next, onlyNewVideos, onContinue }) => (
  <section aria-labelledby="tus-primeros-pasos" data-testid="first-steps" className="bg-white rounded-2xl pl-4 sm:pl-5 pr-2 py-1 border border-[#e2e8f0] flex flex-wrap items-center gap-x-6">
    <h2 id="tus-primeros-pasos" className="min-w-0 flex-1 lg:flex-none text-sm font-medium text-[#0f172a]">
      {onlyNewVideos ? <>Hay contenido nuevo para ti<span className="font-normal text-[#475569]">: {next}</span></> : 'Tus primeros pasos'}
    </h2>
    {!onlyNewVideos && (
      <ol className="order-last lg:order-none w-full lg:w-auto lg:flex-1 flex flex-wrap items-center gap-x-5 gap-y-1 max-lg:pb-2">
        {steps.map((s) => (
          <li key={s.key} className={`flex items-center gap-1.5 text-sm ${s.done ? 'text-[#475569]' : 'text-[#0f172a]'}`}>
            <span className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${s.done ? 'bg-[#dcfce7] text-[#15803d]' : 'border-2 border-[#cbd5e1]'}`}>
              {s.done && <Check className="w-3 h-3" aria-label="Listo" />}
            </span>
            {FIRST_STEP_LABEL[s.key]}
          </li>
        ))}
      </ol>
    )}
    <RowAction onClick={onContinue} label={`Seguir con ${next}`} title={`Sigue ${next}`}>
      Seguir <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
    </RowAction>
  </section>
);
