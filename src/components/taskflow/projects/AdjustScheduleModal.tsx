import React, { useMemo, useState } from 'react';
import type { ProjectSummaryItem, ScheduleChangeCause, TaskItem } from '../types';
import { addBusinessDays } from '../health/projectHealthEngine';
import { toBusinessDay, todayLocalIso, type CapacityContext } from '../schedule/scheduleEngine';
import { businessDaysAfter, minShift, planDaysShift, type ChosenEnds, type ScheduleShift } from '../schedule/scheduleShift';
import { ScheduleShiftModal } from './ScheduleShiftModal';

const field = 'mt-1 w-full h-11 px-3 rounded-xl border border-[#cbd5e1] bg-white text-[#0f172a] focus:outline-none focus:border-[#501f92]';

/**
 * «Ajustar cronograma» de un proyecto único que ya empezó: la única puerta para mover sus fechas (§69.5).
 * Lo de todos los días es cambiar la entrega; el inicio, las semanas y las aprobaciones están a un clic (`onOpenPlan`).
 */
export const AdjustScheduleModal: React.FC<{
  project: ProjectSummaryItem;
  tasks: TaskItem[];
  capacityOf?: (moving: TaskItem[]) => CapacityContext;
  onApply: (shift: ScheduleShift, meta: { cause: ScheduleChangeCause; note?: string }) => void;
  onOpenPlan: () => void;
  onClose: () => void;
}> = ({ project, tasks, capacityOf, onApply, onOpenPlan, onClose }) => {
  const [ends, setEnds] = useState<ChosenEnds>({});
  const [cause, setCause] = useState<ScheduleChangeCause>('scope_change');
  const [note, setNote] = useState('');
  const todayIso = todayLocalIso();
  const deliveryNow = (project.forecastEndDate || project.endDate || '').slice(0, 10);
  const minDelivery = deliveryNow ? addBusinessDays(deliveryNow, minShift(project, tasks, todayIso).days) : '';
  const delivery = ends.delivery || minDelivery;
  const shift = useMemo(
    () => (deliveryNow ? planDaysShift({ project, tasks, todayIso, capacityOf }, businessDaysAfter(deliveryNow, toBusinessDay(delivery))) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [delivery, project, tasks, todayIso]
  );
  return (
    <ScheduleShiftModal
      title="Ajustar cronograma"
      description="Elige la nueva entrega. Lo pendiente se corre los mismos días y lo terminado no cambia."
      shift={shift}
      ends={ends}
      onChangeEnds={setEnds}
      minEnds={{ delivery: minDelivery }}
      confirmLabel="Guardar ajuste"
      onConfirm={() => { if (shift) onApply(shift, { cause, note: note.trim() || undefined }); }}
      onCancel={onClose}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
        <label className="block text-[#475569]">
          Motivo
          <select value={cause} onChange={(e) => setCause(e.target.value as ScheduleChangeCause)} className={field}>
            <option value="scope_change">Cambió el alcance</option>
            <option value="client_approval_delay">El cliente tardó en aprobar</option>
            <option value="client_input_delay">Faltan insumos del cliente</option>
            <option value="internal_rework">Ajustes internos</option>
            <option value="internal_execution_delay">Tomó más tiempo del previsto</option>
            <option value="other">Otro motivo</option>
          </select>
        </label>
        <label className="block text-[#475569]">
          Nota (opcional)
          <input type="text" value={note} onChange={(e) => setNote(e.target.value)} className={field} />
        </label>
      </div>
      <button type="button" onClick={onOpenPlan} className="min-h-11 text-left text-sm font-medium text-[#501f92] hover:underline underline-offset-2 cursor-pointer">
        Cambiar el inicio, las semanas o las aprobaciones
      </button>
    </ScheduleShiftModal>
  );
};
