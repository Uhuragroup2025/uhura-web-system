import React, { useState, useMemo } from 'react';
import { formatDate, formatWorkedTime } from '../../../utils/formatters';
import { reworkTotals } from '../tasks/rework';
import {
  ProjectSummaryItem,
  ProjectDeliverable,
  ProjectTeamMember,
  TaskItem,
  ProjectScheduleChange,
  ScheduleChangeCause,
  UserItem,
  normalizeProjectType,
  isInternalProject
} from '../types';
import { todayLocalIso, type CapacityContext } from '../schedule/scheduleEngine';
import { endsOf, lateInputs, planLateInputs, type ChosenEnds, type ScheduleShift } from '../schedule/scheduleShift';
import { ScheduleShiftModal } from './ScheduleShiftModal';
import { ProjectTeamTab } from './ProjectTeamTab';
import { FeeContractSection } from './FeeContractSection';
import { can } from '../auth/permissions';
import { ProjectBillingCard } from '../billing/ProjectBillingCard';
import type { ProjectAlerts } from '../health/projectAlerts';
import { ProjectAlertsCard, type PlanLoad } from './ProjectAlertsCard';

interface ProjectOverviewTabProps {
  project: ProjectSummaryItem & {
    consumedHours: number;
    tasks: TaskItem[];
  };
  deliverables: ProjectDeliverable[];
  coreTeam: ProjectTeamMember[];
  allProjects?: ProjectSummaryItem[];
  allTasks?: TaskItem[]; // Todas las tareas (capacidad global del equipo)
  onSelectCycle?: (cycleKey: string) => void; // Fee mensual: abrir un mes desde el historial
  currentUser?: UserItem;
  allUsers?: UserItem[];
  onNavigateToDeliverables: () => void;
  onNavigateToTasks: (frenteName?: string) => void;
  onNavigateToTeam: () => void;
  onSelectClient?: (clientName: string) => void;
  onUpdateProject?: (updatedProject: ProjectSummaryItem) => void;
  /** Carga del equipo sin las tareas que se van a mover, para acomodarlas donde caben. */
  capacityOf?: (moving: TaskItem[]) => CapacityContext;
  /** «Por resolver» (§57.2). Sin definir en un proyecto cerrado o archivado. */
  alerts?: ProjectAlerts;
  canEditProject?: boolean;
  load: PlanLoad;
  onInputReceived?: (depId: string, updated: ProjectSummaryItem) => void;
  onOpenHours?: () => void;
  /** Horas de reuniones de un entregable (§60.4). */
  meetingHoursOf?: (del: ProjectDeliverable) => number;
  /** Abre «Ajustar cronograma» (§69.5). Sin definir si la persona no puede. */
  onAdjustSchedule?: () => void;
  /** Aplica el nuevo cronograma al proyecto y a sus tareas (§52). */
  onApplyShift?: (shift: ScheduleShift, meta: { cause: ScheduleChangeCause; note?: string; dependencyId?: string }) => void;
}

export const ProjectOverviewTab: React.FC<ProjectOverviewTabProps> = ({
  project,
  deliverables,
  coreTeam,
  allProjects = [],
  allTasks,
  onSelectCycle,
  currentUser,
  allUsers = [],
  onNavigateToDeliverables,
  onNavigateToTasks,
  onNavigateToTeam,
  onSelectClient,
  onUpdateProject,
  capacityOf,
  onApplyShift,
  onAdjustSchedule,
  alerts,
  canEditProject = false,
  load,
  onInputReceived,
  onOpenHours,
  meetingHoursOf
}) => {
  const normalizedType = normalizeProjectType(project.projectType);
  const isFixed = normalizedType === 'fixed_project';
  const isFee = normalizedType === 'fee_monthly';
  // Proyecto interno: sin rondas de ajuste ni tiempos del cliente
  const isInternal = isInternalProject(project);

  // Modal states
  const [isMovingLate, setIsMovingLate] = useState(false);

  const [chosenEnds, setChosenEnds] = useState<ChosenEnds>({});
  const [allReworked, setAllReworked] = useState(false);

  const usedRounds = (project.reworkRounds || []).filter((r) => r.cause === 'client_adjustment').length;
  const canSeeReworks = !currentUser || ['leader', 'executive', 'system_admin'].includes(currentUser.accessLevel || '');
  const reworks = reworkTotals(project.tasks);
  const reworkedTasks = project.tasks
    .map((task) => ({ task, totals: reworkTotals([task]) }))
    .filter((x) => x.totals.count > 0)
    .sort((x, y) => y.totals.hours - x.totals.hours);
  const workedHours = project.tasks.reduce((sum, t) => sum + (t.consumedSeconds || 0) / 3600, 0) + deliverables.reduce((sum, d) => sum + (meetingHoursOf?.(d) || 0), 0);
  const formatShare = (x: number) => (x < 0.01 ? 'menos del 1 %' : `${Math.round(x * 100)} %`);

  const totalTasks = project.tasks.length;
  const completedTasks = project.tasks.filter((t) => t.completed || t.status === 'Done' || t.status === 'completed').length;
  const progressPercent = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  // Dependencies & Schedule history
  const dependencies = project.dependencies || [];
  const scheduleHistory: ProjectScheduleChange[] = project.scheduleHistory || [];

  // Recalcular el cronograma (§52): la misma regla para el insumo que falta y el cambio a mano
  const todayIso = todayLocalIso();
  const planInput = { project, tasks: project.tasks, todayIso, capacityOf };
  const missingInputs = useMemo(() => (isFixed ? lateInputs(project, todayIso) : []), [isFixed, project, todayIso]);
  const lateShift = useMemo(
    () => (missingInputs.length > 0 ? planLateInputs(planInput) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [missingInputs, project, allTasks, todayIso]
  );
  // Con las fechas que se hayan cambiado a mano en la ventana
  const chosenShift = useMemo(
    () => (isMovingLate ? planLateInputs({ ...planInput, ends: chosenEnds }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isMovingLate, chosenEnds, project, allTasks, todayIso]
  );
  const missingNames = missingInputs.length === 1
    ? missingInputs[0].title
    : `${missingInputs.slice(0, -1).map((d) => d.title).join(', ')} y ${missingInputs[missingInputs.length - 1]?.title}`;

  const handleMoveLate = () => {
    if (!chosenShift || !onApplyShift || !canEditProject) return;
    onApplyShift(chosenShift, { cause: 'client_input_delay', dependencyId: missingInputs[0]?.id, note: `Sin recibir del cliente: ${missingNames}${Object.keys(chosenEnds).length ? ' · fechas ajustadas a mano' : ''}` });
    setIsMovingLate(false);
  };

  // Facturación (Alegra): solo quien maneja dinero del proyecto, no colaboradores (1 Dic 2026)
  const canSeeBilling = !currentUser || ['leader', 'commercial', 'client_relationship', 'executive', 'administrative', 'system_admin'].includes(currentUser.accessLevel || '');
  return (
    <div className="space-y-6">
      {alerts && (
        <ProjectAlertsCard
          project={project}
          alerts={alerts}
          todayIso={todayIso}
          currentUserName={currentUser?.name}
          canEdit={canEditProject}
          load={load}
          onUpdateProject={onUpdateProject}
          onInputReceived={onInputReceived}
          lateShift={lateShift}
          onMoveDelivery={canEditProject ? () => { setChosenEnds({}); setIsMovingLate(true); } : undefined}
          onChangeDates={isFixed ? onAdjustSchedule : undefined}
          onOpenTasks={() => onNavigateToTasks()}
          onOpenHours={onOpenHours}
        />
      )}

      {/* PROYECTO CERRADO: foto final del cierre */}
      {project.closure && (
        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-extrabold text-sm text-[#0f172a]">🏁 Proyecto cerrado</h3>
            <span className="text-[11px] text-[#64748b]">
              {project.closure.closedByName} · {formatDate(project.closure.closedAt)}
            </span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
              <span className="text-[10px] uppercase font-bold text-[#64748b] block">Motivo</span>
              <span className="font-bold text-[#0f172a]">
                {project.closure.reason === 'delivered_approved' ? 'Entregado y aprobado' : project.closure.reason === 'closed_early' ? 'Cierre anticipado' : 'Cancelado por el cliente'}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
              <span className="text-[10px] uppercase font-bold text-[#64748b] block">Horas</span>
              <span className="font-bold font-mono text-[#0f172a]">{project.closure.executedHours}h / {project.closure.quotedHours}h</span>
            </div>
            <div className="p-3 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
              <span className="text-[10px] uppercase font-bold text-[#64748b] block">Fecha real</span>
              <span className="font-bold text-[#0f172a]">
                {formatDate(project.closure.actualEndDate)}
                {typeof project.closure.deviationBusinessDays === 'number' && project.closure.deviationBusinessDays !== 0 && (
                  <span className={project.closure.deviationBusinessDays > 0 ? 'text-[#b91c1c]' : 'text-[#15803d]'}>
                    {' '}({project.closure.deviationBusinessDays > 0 ? '+' : ''}{project.closure.deviationBusinessDays} d)
                  </span>
                )}
              </span>
            </div>
            {typeof project.closure.usedReworkRounds === 'number' && (
              <div className="p-3 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
                <span className="text-[10px] uppercase font-bold text-[#64748b] block">Rondas del cliente</span>
                <span className="font-bold text-[#0f172a]">{project.closure.usedReworkRounds} de {project.closure.includedReworkRounds}</span>
              </div>
            )}
          </div>
          <p className="text-xs text-[#475569] whitespace-pre-line"><strong>Aprendizajes:</strong> {project.closure.note}</p>
        </div>
      )}

      {/* Entregables: una fila por cada uno, con su avance y sus horas */}
      <section aria-labelledby="overview-deliverables" className="bg-white rounded-2xl border border-[#e2e8f0] overflow-hidden">
        <div className="px-4 sm:px-5 pt-3 flex items-center justify-between gap-3">
          <h2 id="overview-deliverables" className="text-base font-semibold text-[#0f172a]">Entregables</h2>
          <button type="button" onClick={() => onNavigateToTasks()} className="h-11 px-3 -mr-3 rounded-xl text-sm font-medium text-[#501f92] hover:bg-[#f5f3ff] cursor-pointer">Ver tareas</button>
        </div>
        {deliverables.length === 0 && <p className="px-4 sm:px-5 pb-4 text-sm text-[#475569]">Este proyecto todavía no tiene entregables.</p>}
        <ul className="divide-y divide-[#f1f5f9]">
          {deliverables.map((del, idx) => {
            const delTasks = project.tasks.filter((t) => t.deliverableId === del.id || t.frente === del.name);
            const done = delTasks.filter((t) => t.completed || t.status === 'Done' || t.status === 'completed').length;
            const quoted = del.roleBudgets?.reduce((sum, r) => sum + (r.quotedHours || 0), 0) || del.totalQuotedHours || 0;
            const executed = delTasks.reduce((sum, t) => sum + (t.consumedSeconds || 0) / 3600, 0) + (meetingHoursOf?.(del) || 0);
            const pct = delTasks.length > 0 ? Math.round((done / delTasks.length) * 100) : 0;
            const h = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 1 });
            return (
              <li key={del.id || idx}>
                <button type="button" onClick={() => onNavigateToTasks(del.name)} title={del.description || undefined} className="w-full text-left px-4 sm:px-5 py-3 flex flex-wrap sm:flex-nowrap items-center gap-x-6 gap-y-2 hover:bg-[#f8fafc] cursor-pointer">
                  <span className="basis-full sm:basis-0 flex-1 min-w-0 text-sm font-medium text-[#0f172a]">{del.name}</span>
                  <span className="flex items-center gap-2 text-sm text-[#475569]">
                    <span className="w-20 h-1.5 bg-[#e2e8f0] rounded-full overflow-hidden" aria-hidden="true"><span style={{ width: `${pct}%` }} className="block h-full rounded-full bg-[#16a34a]" /></span>
                    <span className="sm:w-28">{delTasks.length === 0 ? 'Sin tareas' : `${done} de ${delTasks.length} ${delTasks.length === 1 ? 'tarea' : 'tareas'}`}</span>
                  </span>
                  <span className={`text-sm sm:w-28 sm:text-right ${quoted > 0 && executed > quoted ? 'text-[#b91c1c] font-medium' : 'text-[#475569]'}`}>{h(executed)} de {h(quoted)} h</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Cronograma del proyecto único: lo pactado y cuánto se ha movido, en una línea por dato */}
      {isFixed && (
        <section aria-labelledby="overview-schedule" className="bg-white rounded-2xl border border-[#e2e8f0] px-4 sm:px-5 pt-3 pb-4">
          <div className="flex items-center justify-between gap-3">
            <h2 id="overview-schedule" className="text-base font-semibold text-[#0f172a]">Cronograma</h2>
          </div>
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-3 text-sm">
            {([
              ...(isInternal ? [] : [
                ['Rondas del cliente', `${usedRounds} ${usedRounds === 1 ? 'usada' : 'usadas'} de ${project.scheduleConfig?.includedReworkRounds ?? 2}`],
                ['Espera por insumos del cliente', `${project.scheduleConfig?.clientKickoffWaitDays ?? 3} días hábiles tras el kickoff`]
              ]),
              ['Cambios de fecha', `${scheduleHistory.length === 0 ? 'Ninguno' : scheduleHistory.length}${project.baselineEndDate ? ` · pactada ${formatDate(project.baselineEndDate)}` : ''}`]
            ] as [string, string][]).map(([label, value]) => (
              <div key={label}>
                <dt className="text-[#475569]">{label}</dt>
                <dd className="font-medium text-[#0f172a] mt-0.5">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {/* Cuánto se ha ido en ajustes, por motivo y nunca por persona (§65.4) */}
      {canSeeReworks && reworks.count > 0 && (
        <section aria-labelledby="overview-reworks" data-testid="overview-reworks" className="bg-white rounded-2xl border border-[#e2e8f0] overflow-hidden px-4 sm:px-5 pt-3 pb-4">
          <h2 id="overview-reworks" className="text-base font-semibold text-[#0f172a]">Ajustes</h2>
          <p className="text-sm text-[#475569] mt-0.5">
            {formatWorkedTime(reworks.hours)}{workedHours > 0 && reworks.hours > 0 ? `, el ${formatShare(reworks.hours / workedHours)} de lo trabajado` : ''}
          </p>
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-3 text-sm mt-3">
            {reworks.groups.map((g) => (
              <div key={g.key}>
                <dt className="text-[#475569]">{g.text}</dt>
                <dd className="font-medium text-[#0f172a] mt-0.5">{formatWorkedTime(g.hours)} · {g.count} {g.count === 1 ? 'vez' : 'veces'}</dd>
              </div>
            ))}
          </dl>
          {/* En cuáles tareas fue: primero la que más tiempo se llevó */}
          <ul aria-label="Tareas con ajustes" className="mt-3 -mx-4 sm:-mx-5 -mb-4 border-t border-[#f1f5f9] divide-y divide-[#f1f5f9]">
            {(allReworked ? reworkedTasks : reworkedTasks.slice(0, 5)).map(({ task, totals }) => (
              <li key={task.id}>
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('eco:open-task', { detail: { taskId: task.id } }))}
                  className="w-full text-left px-4 sm:px-5 py-3 flex items-center justify-between gap-4 text-sm hover:bg-[#f8fafc] cursor-pointer"
                >
                  <span className="min-w-0">
                    <span className="block font-medium text-[#0f172a]">{task.title}</span>
                    <span className="block text-[#475569] mt-0.5">{totals.groups.map((g) => (totals.groups.length > 1 && g.hours > 0 ? `${g.text}, ${formatWorkedTime(g.hours)}` : g.text)).join(' · ')}</span>
                  </span>
                  <span className="shrink-0 text-[#0f172a]">{totals.hours > 0 ? formatWorkedTime(totals.hours) : 'Sin tiempo aún'}</span>
                </button>
              </li>
            ))}
            {!allReworked && reworkedTasks.length > 5 && (
              <li><button type="button" onClick={() => setAllReworked(true)} className="w-full h-11 text-sm font-medium text-[#501f92] hover:bg-[#f5f3ff] cursor-pointer">Ver las {reworkedTasks.length}</button></li>
            )}
          </ul>
        </section>
      )}

      {/* Facturación de este proyecto, antes del equipo para que se encuentre */}
      {canSeeBilling && !isInternal && (
        <ProjectBillingCard
          projectId={project.id}
          isFee={!isFixed}
          budgetedHours={project.budgetedHours || 0}
          consumedHours={project.consumedHours || 0}
          contractEndDate={project.contractEndDate}
          billingCurrency={project.billingCurrency}
          quoteExchangeRate={project.quoteExchangeRate}
          soldValueCOP={project.soldValueCOP}
          contractMonths={project.contractMonths}
          contractStartDate={project.contractStartDate}
        />
      )}

      {/* 3. EQUIPO DEL PROYECTO & ASIGNACIÓN (TABLA COMPLETA CON CAPACIDAD GLOBAL) */}
      <div className="pt-2">
        <ProjectTeamTab
          hideHeaderMetrics={true}
          project={project}
          allProjects={allProjects}
          users={allUsers}
          tasks={project.tasks}
          allTasks={allTasks}
          onUpdateProject={(updated) => onUpdateProject?.(updated)}
        />
      </div>

      {/* FEE MENSUAL: contrato, ciclos y renovación */}
      {!isFixed && project.contractStartDate && (
        <FeeContractSection
          project={project}
          currentUser={currentUser}
          canEdit={!currentUser || can(currentUser, 'edit', 'proyectos')}
          onUpdateProject={onUpdateProject}
          onSelectCycle={onSelectCycle}
        />
      )}

      {/* RECURSOS EXTERNOS (subcontratados): costo del proyecto, fuera de capacidad y roles. No visible para colaboradores. */}
      {(project.externalResources || []).length > 0 && currentUser?.accessLevel !== 'collaborator' && (
        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-extrabold text-sm text-[#0f172a]">Costos externos y licencias</h3>
            <span className="text-xs font-bold text-[#0f172a]">
              Costo: $ {Math.round((project.externalResources || []).reduce((sum, r) => sum + (r.totalCost || 0), 0)).toLocaleString('es-CO')}
            </span>
          </div>
          <p className="text-[11px] text-[#64748b]">Recursos externos y licencias imputados al proyecto. No consumen capacidad del equipo ni horas de roles de Uhura.</p>
          <ul className="divide-y divide-[#f1f5f9] text-xs">
            {(project.externalResources || []).map((r) => (
              <li key={r.id} className="flex items-center justify-between py-1.5 gap-2">
                <span className="text-[#0f172a]">
                  <strong>{r.description}</strong>
                  <span className="text-[#64748b]">{r.kind === 'license' ? ' · Licencia' : ''}{r.providerName ? ` · ${r.providerName}` : ''}{r.recurrence === 'monthly' ? ` · mensual × ${r.months || 1}` : r.costModel === 'hourly' ? ` · ${r.hours}h` : ' · Pago único'}</span>
                </span>
                <span className="font-mono font-bold text-[#0f172a]">$ {Math.round(r.totalCost).toLocaleString('es-CO')}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Recalcular: el mismo resumen de qué se mueve, venga del insumo que falta o de un cambio a mano (§52) */}
      {isMovingLate && lateShift && chosenShift && (
        <ScheduleShiftModal
          title="Ajustar cronograma"
          confirmLabel="Guardar ajuste"
          description={<>El cliente debía entregar «{missingNames}» el <span className="whitespace-nowrap">{formatDate(missingInputs[0].expectedDate)}</span>. Si lo entrega hoy, el equipo sigue mañana y cada entregable conserva su duración.</>}
          shift={chosenShift}
          ends={chosenEnds}
          onChangeEnds={setChosenEnds}
          minEnds={endsOf(lateShift)}
          editPhases={Boolean(project.phaseSteps?.length)}
          hint="Si cambias una fecha, lo que sigue se corre con ella. Avísale al cliente la nueva entrega."
          onConfirm={handleMoveLate}
          onCancel={() => setIsMovingLate(false)}
        />
      )}
    </div>
  );
};
