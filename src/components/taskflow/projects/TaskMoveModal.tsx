import React from 'react';
import { formatDate, formatDayMonth } from '../../../utils/formatters';
import { todayLocalIso } from '../schedule/scheduleEngine';
import { businessDaysAfter, type ScheduleShift } from '../schedule/scheduleShift';
import { ScheduleShiftModal } from './ScheduleShiftModal';

/**
 * Una tarea se movió para más tarde (§52.6). La tarea ya quedó con su fecha: aquí se decide si también se corren las que
 * dependen de ella y los entregables que siguen. Reemplaza la ventana «Esta fecha corre el cronograma» (§31.6).
 * Se lee en orden: qué tarea se movió, de qué entregable es y qué fecha tenía; qué sigue; y cómo queda la entrega.
 */
export const TaskMoveModal: React.FC<{
  taskTitle: string;
  due: string;
  shift: ScheduleShift;
  showDelivery: boolean;
  onMoveAll: () => void;
  onOnlyTask: () => void;
}> = ({ taskTitle, due, shift, showDelivery, onMoveAll, onOnlyTask }) => {
  const last = [due, ...shift.tasks.map((t) => t.to)].reduce((a, b) => (a > b ? a : b));
  const pastDelivery = showDelivery && shift.deliveryTo && last > shift.deliveryTo;
  const from = shift.moved?.from || '';
  const phase = shift.phases.find((p) => p.id === shift.moved?.phaseId)?.name;
  const days = from ? businessDaysAfter(from, due) : 0;
  const later = shift.deliveryTo > shift.deliveryFrom;
  // La entrega ya había pasado: el atraso no lo causó esta tarea, y hay que decirlo
  const wasLate = showDelivery && later && shift.deliveryFrom < todayLocalIso();
  return (
    <ScheduleShiftModal
      title={`Moviste «${taskTitle}»`}
      description={<>
        {from ? <>Pasó del <span className="whitespace-nowrap">{formatDayMonth(from)}</span> al</> : 'Quedó para el'} <span className="whitespace-nowrap">{formatDayMonth(due)}</span>
        {days > 0 && ` (${days} ${days === 1 ? 'día hábil' : 'días hábiles'} más)`}.{phase && ` Es del entregable «${phase}».`}
      </>}
      shift={shift}
      showDelivery={showDelivery}
      hint={pastDelivery
        ? `La última tarea quedaría después de la entrega (${formatDate(shift.deliveryTo)}). Revisa si alguien puede apoyar o mueve la entrega con «Ajustar», arriba en el proyecto.`
        : wasLate ? `El proyecto ya venía atrasado: se entregaba el ${formatDayMonth(shift.deliveryFrom)}. Por eso estas fechas se corren más que tu tarea. Si las aceptas, avísale al cliente.`
        : later ? 'Si las corres, avísale al cliente la nueva entrega.' : undefined}
      confirmLabel="Correr lo que sigue"
      cancelLabel="Dejar lo demás igual"
      onConfirm={onMoveAll}
      onCancel={onOnlyTask}
    >
      <div>
        <h4 className="text-base font-semibold text-[#0f172a]">¿Corremos también lo que sigue?</h4>
        <p className="text-sm text-[#475569] mt-0.5">Con la nueva fecha, esto ya no alcanza. Todavía no se ha corrido nada más.</p>
      </div>
    </ScheduleShiftModal>
  );
};
