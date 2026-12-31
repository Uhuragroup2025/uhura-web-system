/**
 * «Por resolver» (§57.2, 30 Dic 2026): todas las alertas del proyecto apiladas en un solo bloque, con la misma fila
 * de Mi Día. Arriba, lo que ya pasó o está por vencer; debajo, lo que conviene ajustar en el plan.
 */
import React, { useState } from 'react';
import { CalendarClock, CircleAlert, Hourglass, SlidersHorizontal } from 'lucide-react';
import { formatDate, formatNearDate } from '../../../utils/formatters';
import type { ProjectDependency, ProjectSummaryItem } from '../types';
import type { ProjectAlerts } from '../health/projectAlerts';
import { planTitle } from '../health/projectAlerts';
import type { LoadSuggestion } from '../schedule/teamLoadAdvisor';
import type { ScheduleShift } from '../schedule/scheduleShift';
import { businessDaysInRange } from '../schedule/scheduleEngine';
import { InfoTip } from '../ui/InfoTip';
import { Row, RowAction, Tile, type Tone } from '../TaskLook';
import { openInputs, withFollowUp, withReceived } from './clientInputs';
import { FollowUpDialog, FollowUpList } from './InputDialogs';

const RED: Pick<Tone, 'soft' | 'text'> = { soft: '#fef2f2', text: '#b91c1c' };
const AMBER: Pick<Tone, 'soft' | 'text'> = { soft: '#fffbeb', text: '#b45309' };
const h = (n: number) => `${n.toLocaleString('es-CO', { maximumFractionDigits: 1 })} h`;
const days = (n: number) => `${n} ${n === 1 ? 'día hábil' : 'días hábiles'}`;

export interface PlanLoad {
  list: LoadSuggestion[];
  onOpenTask: (taskId: string) => void;
  onAssign: (x: LoadSuggestion) => void;
  onAssignAll: () => void;
  onMove?: (x: LoadSuggestion) => void;
  onChoose: (x: LoadSuggestion, userId: string) => void;
  onIgnore: (x: LoadSuggestion) => void;
}

export const ProjectAlertsCard: React.FC<{
  project: ProjectSummaryItem;
  alerts: ProjectAlerts;
  todayIso: string;
  currentUserName?: string;
  /** Quien edita el proyecto: gestiona insumos y ve los ajustes del plan. */
  canEdit: boolean;
  load: PlanLoad;
  onUpdateProject?: (p: ProjectSummaryItem) => void;
  onInputReceived?: (depId: string, updated: ProjectSummaryItem) => void;
  /** Con el insumo sin llegar: cómo quedaría la entrega si llega hoy. */
  lateShift?: ScheduleShift | null;
  onMoveDelivery?: () => void;
  onChangeDates?: () => void;
  onOpenTasks: () => void;
  onOpenHours?: () => void;
}> = ({ project, alerts, todayIso, currentUserName, canEdit, load, onUpdateProject, onInputReceived, lateShift, onMoveDelivery, onChangeDates, onOpenTasks, onOpenHours }) => {
  const [noting, setNoting] = useState<ProjectDependency | null>(null);
  const inputs = openInputs(project, todayIso);
  const { attention } = alerts;
  // Los insumos ya tienen su propia fila, con nombre: la frase general no se repite
  const fact = attention && !(attention.kind === 'inputs' && inputs.length > 0) ? attention : null;
  const plan = canEdit ? alerts.plan : [];
  const loads = canEdit ? load.list : [];
  if (inputs.length === 0 && !fact && plan.length === 0 && loads.length === 0) return null;

  const canGest = canEdit && Boolean(onUpdateProject);
  const receive = (dep: ProjectDependency) => {
    const updated = withReceived(project, dep.id);
    onUpdateProject?.(updated);
    onInputReceived?.(dep.id, updated);
  };
  const firstBlocking = inputs.find((x) => x.dep.blocking && x.daysLate > 0)?.dep.id;
  // Una entrega que ya se movió no pide nada más: solo se informa
  const factAction = fact?.kind === 'moved' ? null : fact?.kind === 'delivery' && onChangeDates ? { label: 'Ajustar cronograma', run: onChangeDates }
    : fact?.kind === 'hours' && onOpenHours ? { label: 'Ver horas', run: onOpenHours }
    : fact ? { label: 'Ver tareas', run: onOpenTasks } : null;
  const hasFacts = Boolean(fact) || inputs.length > 0;
  const PlanHeading = hasFacts ? 'h3' : 'h2';
  const applicable = loads.filter((x) => x.to);

  return (
    <section aria-labelledby="project-alerts-title" data-testid="project-alerts" className="bg-white rounded-2xl border border-[#e2e8f0] overflow-hidden">
      {/* Solo hay ajustes del plan: su título es el del bloque, sin repetir */}
      {hasFacts && <h2 id="project-alerts-title" className="px-4 sm:px-5 pt-4 pb-1 text-base font-semibold text-[#0f172a]">Por resolver</h2>}
      {hasFacts && (
        <ul data-testid="project-attention" className="divide-y divide-[#f1f5f9]">
          {fact && (
            <Row
              tile={<Tile icon={CircleAlert} tone={fact.level === 'risk' ? RED : AMBER} />}
              title={fact.text}
              meta={<span className={fact.level === 'risk' ? 'text-[#b91c1c] font-medium' : 'text-[#b45309] font-medium'}>{fact.level === 'risk' ? 'Riesgo' : 'Atención'}{fact.kind === 'moved' && project.baselineEndDate && <span className="font-normal text-[#475569]"> · pactada {formatDate(project.baselineEndDate)}</span>}</span>}
              onOpen={factAction?.run || onOpenTasks}
              action={factAction && <RowAction onClick={factAction.run} label={`${factAction.label}: ${fact.text}`}>{factAction.label}</RowAction>}
            />
          )}
          {inputs.map(({ dep, daysLate, daysLeft }) => {
            const phase = (project.deliverables || []).find((d) => d.id === dep.deliverableId)?.name;
            const late = daysLate > 0;
            const risk = late && dep.blocking && attention?.level === 'risk';
            const mayMove = dep.id === firstBlocking && lateShift?.changes;
            return (
              <li key={dep.id} data-testid="input-alert" className="p-3 sm:px-5 flex gap-3">
                <Tile icon={Hourglass} tone={risk ? RED : late ? AMBER : undefined} />
                <div className="flex-1 min-w-0 space-y-2">
                  <div>
                    <p className="text-sm font-medium text-[#0f172a]">{dep.ownerType === 'client' ? 'El cliente debe' : 'Falta'} «{dep.title}»</p>
                    <p className="text-sm text-[#475569] mt-0.5">
                      <span className={late ? (risk ? 'text-[#b91c1c] font-medium' : 'text-[#b45309] font-medium') : undefined}>
                        {late ? `${days(daysLate)} de atraso` : daysLeft === 0 ? 'Se necesita hoy' : `Se necesita ${formatNearDate(dep.expectedDate.slice(0, 10), todayIso)}`}
                      </span>
                      {dep.blocking && ` · frena ${phase ? `«${phase}»` : 'el proyecto'}`}
                      {mayMove && lateShift.deliveryFrom !== lateShift.deliveryTo && ` · si llega hoy, la entrega pasa del ${formatDate(lateShift.deliveryFrom)} al ${formatDate(lateShift.deliveryTo)}`}
                      {dep.id === firstBlocking && lateShift && !lateShift.changes && lateShift.deliveryTo > (project.baselineEndDate || lateShift.deliveryTo) && ` · el cronograma ya lo cuenta: la entrega es el ${formatDate(lateShift.deliveryTo)}`}
                    </p>
                  </div>
                  <FollowUpList dep={dep} max={1} />
                  {canGest && (
                    <div className="flex flex-wrap -ml-3">
                      <RowAction onClick={() => receive(dep)} label={`Ya llegó: ${dep.title}`}>Ya llegó</RowAction>
                      <RowAction onClick={() => setNoting(dep)} label={`Agregar nota a ${dep.title}`}>Agregar nota</RowAction>
                      {mayMove && onMoveDelivery && <RowAction onClick={onMoveDelivery} label="Ajustar cronograma del proyecto">Ajustar cronograma</RowAction>}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {(plan.length > 0 || loads.length > 0) && (
        <div data-testid="team-load" className={hasFacts ? 'border-t border-[#e2e8f0]' : ''}>
          <div className="px-4 sm:px-5 pt-3 flex items-center justify-between gap-3 flex-wrap">
            <PlanHeading id={hasFacts ? undefined : 'project-alerts-title'} className={hasFacts ? 'text-sm text-[#475569]' : 'text-base font-semibold text-[#0f172a]'}>
              {planTitle(alerts)}
              {loads.length > 0 && (
                <InfoTip label="Carga del equipo" hover>
                  El alcance se cotizó por rol. ECO suma lo que cada persona tiene en todos sus proyectos y avisa cuando una tarea no le cabe antes de la entrega. Si alguien del mismo rol tiene espacio, lo sugiere; si no, propone otra fecha.
                </InfoTip>
              )}
            </PlanHeading>
            {applicable.length > 1 && <RowAction onClick={load.onAssignAll} label={`Aplicar las ${applicable.length} sugerencias`}>Aplicar las {applicable.length} sugerencias</RowAction>}
          </div>
          <ul className="divide-y divide-[#f1f5f9]">
            {plan.map((note) => {
              const toTasks = note.includes('sin responsable') || !onOpenHours;
              const run = toTasks ? onOpenTasks : onOpenHours!;
              return (
                <Row
                  key={note}
                  tile={<Tile icon={SlidersHorizontal} />}
                  title={note}
                  onOpen={run}
                  action={<RowAction onClick={run} label={`${toTasks ? 'Ver tareas' : 'Ver horas'}: ${note}`}>{toTasks ? 'Ver tareas' : 'Ver horas'}</RowAction>}
                />
              );
            })}
            {loads.map((x) => {
              const first = x.from.split(' ')[0];
              const away = x.peakPct >= 999;
              const workdays = businessDaysInRange(x.windowStart, x.windowEnd).length;
              return (
                <Row
                  key={x.taskId}
                  tile={<Tile icon={CalendarClock} />}
                  title={x.taskTitle}
                  meta={away ? `${first} no está disponible en esas fechas` : `A ${first} no le cabe: ${h(x.hours)} en ${days(workdays)}, para ${formatNearDate(x.windowEnd, todayIso)}`}
                  onOpen={() => load.onOpenTask(x.taskId)}
                  action={
                    <span className="flex items-center gap-1 flex-wrap">
                      {x.to ? (
                        <RowAction onClick={() => load.onAssign(x)} label={`Asignar ${x.taskTitle} a ${x.to.user.name}`}>Asignar a {x.to.user.name.split(' ').slice(0, 2).join(' ')}</RowAction>
                      ) : x.fitsBy && load.onMove ? (
                        <RowAction onClick={() => load.onMove!(x)} label={`Mover la entrega de ${x.taskTitle}`}>Entregar {formatNearDate(x.fitsBy, todayIso)}</RowAction>
                      ) : null}
                      {/* Elegir a mano: todas las personas activas, primero las del rol y con más espacio */}
                      <select
                        value=""
                        onChange={(e) => load.onChoose(x, e.target.value)}
                        className="h-11 w-36 px-2 rounded-xl border border-[#cbd5e1] bg-white text-sm text-[#334155] cursor-pointer"
                        aria-label={`Elegir otra persona para ${x.taskTitle}`}
                      >
                        <option value="">Otra persona…</option>
                        {(['own', 'affine', 'cover'] as const).map((fit) => {
                          const group = x.options.filter((o) => o.fit === fit);
                          return group.length > 0 && (
                            <optgroup key={fit} label={fit === 'own' ? `Mismo rol (${x.role})` : fit === 'affine' ? 'Rol afín' : 'Otro rol'}>
                              {group.map((o) => (
                                <option key={o.user.id} value={o.user.id}>
                                  {o.user.name} · {o.freeHours >= x.hours ? 'le cabe' : o.peakPct >= 999 && o.freeHours === 0 ? 'no disponible' : `le caben ${h(o.freeHours)}`}
                                </option>
                              ))}
                            </optgroup>
                          );
                        })}
                      </select>
                      <RowAction onClick={() => load.onIgnore(x)} label={`Ignorar ${x.taskTitle}`}>Ignorar</RowAction>
                    </span>
                  }
                />
              );
            })}
          </ul>
        </div>
      )}

      {noting && (
        <FollowUpDialog
          dep={(project.dependencies || []).find((d) => d.id === noting.id) || noting}
          onSave={(note) => { onUpdateProject?.(withFollowUp(project, noting.id, note, currentUserName)); setNoting(null); }}
          onClose={() => setNoting(null)}
        />
      )}
    </section>
  );
};
