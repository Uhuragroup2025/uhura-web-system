/** «Tus primeros pasos» en Mi Día (§42.6): la misma lista que ve Administración, con un solo botón para seguir. */
import React from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { FirstStepKey, FIRST_STEP_LABEL } from './firstSteps';

export interface FirstStepsCardProps {
  steps: { key: FirstStepKey; done: boolean }[];
  /** Lo que sigue: «la guía de Proyectos», «el video «Mi Día y tus tareas»». */
  next: string;
  /** Ya había terminado y hay videos nuevos: no son primeros pasos. */
  onlyNewVideos: boolean;
  onContinue: () => void;
}

export const FirstStepsCard: React.FC<FirstStepsCardProps> = ({ steps, next, onlyNewVideos, onContinue }) => (
  <section aria-labelledby="tus-primeros-pasos" className="bg-white rounded-2xl p-5 border border-[#ddd6fe] shadow-xs flex flex-col sm:flex-row sm:items-center gap-4">
    <div className="flex-1 min-w-0">
      <h2 id="tus-primeros-pasos" className="text-base font-bold text-[#0f172a]">{onlyNewVideos ? 'Hay contenido nuevo para ti' : 'Tus primeros pasos'}</h2>
      {!onlyNewVideos && (
        <ol className="flex flex-wrap gap-x-5 gap-y-2 mt-3">
          {steps.map((s) => (
            <li key={s.key} className={`flex items-center gap-2 text-sm ${s.done ? 'text-[#64748b]' : 'font-semibold text-[#0f172a]'}`}>
              <span className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${s.done ? 'bg-[#dcfce7] text-[#15803d]' : 'border-2 border-[#cbd5e1]'}`}>
                {s.done && <Check className="w-3 h-3" aria-label="Listo" />}
              </span>
              {FIRST_STEP_LABEL[s.key]}
            </li>
          ))}
        </ol>
      )}
      <p className="text-xs text-[#64748b] mt-3">Sigue {next}</p>
    </div>
    <button type="button" onClick={onContinue} className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#501f92] text-white text-xs font-bold hover:bg-[#381566] cursor-pointer">
      Seguir<ArrowRight className="w-3.5 h-3.5" />
    </button>
  </section>
);
