import React from 'react';
import { formatDate, formatDayMonth } from '../../../utils/formatters';
import type { ScheduleShift } from '../schedule/scheduleShift';
import { ScheduleShiftModal } from './ScheduleShiftModal';

/**
 * Una tarea se movió para más tarde (§52.6). La tarea ya quedó con su fecha: aquí se decide si también se corren las que
 * dependen de ella y los entregables que siguen. Reemplaza la ventana «Esta fecha corre el cronograma» (§31.6).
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
  return (
    <ScheduleShiftModal
      title="¿Corremos también lo que sigue?"
      description={<>«{taskTitle}» ahora se entrega el <span className="whitespace-nowrap">{formatDayMonth(due)}</span>. {shift.milestones.length > 0 ? 'Con esa fecha, esto ya no alcanza.' : 'Lo que depende de ella ya no alcanza a empezar a tiempo.'}</>}
      shift={shift}
      showDelivery={showDelivery}
      hint={pastDelivery
        ? `La última tarea quedaría después de la entrega (${formatDate(shift.deliveryTo)}). Revisa si alguien puede apoyar o mueve la entrega con «Cambiar fechas».`
        : shift.deliveryTo > shift.deliveryFrom ? 'Si confirmas, avísale al cliente la nueva entrega.' : undefined}
      confirmLabel="Mover todo"
      cancelLabel="Solo mover la tarea"
      onConfirm={onMoveAll}
      onCancel={onOnlyTask}
    />
  );
};
