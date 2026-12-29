import React, { useState, useMemo } from 'react';
import { formatDate, formatDateRange } from '../../../utils/formatters';
import {
  Clock,
  Calendar,
  Layers,
  AlertTriangle,
  CheckCircle2,
  TrendingUp,
  ShieldCheck,
  RotateCw,
  Users,
  ChevronRight,
  Info,
  Lock,
  ArrowRight,
  X,
  FileSpreadsheet
} from 'lucide-react';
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
import { UserAvatar } from '../UserAvatar';
import { addBusinessDays, evaluateProjectHealth } from '../health/projectHealthEngine';
import { toBusinessDay, todayLocalIso, type CapacityContext } from '../schedule/scheduleEngine';
import { businessDaysAfter, endsOf, lateInputs, minShift, planDaysShift, planLateInputs, type ChosenEnds, type ScheduleShift } from '../schedule/scheduleShift';
import { ScheduleShiftModal } from './ScheduleShiftModal';
import { ProjectTeamTab } from './ProjectTeamTab';
import { FeeContractSection } from './FeeContractSection';
import { can } from '../auth/permissions';
import { ProjectBillingCard } from '../billing/ProjectBillingCard';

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
  onApplyShift
}) => {
  const normalizedType = normalizeProjectType(project.projectType);
  const isFixed = normalizedType === 'fixed_project';
  const isFee = normalizedType === 'fee_monthly';
  // Proyecto interno: sin rondas de ajuste ni tiempos del cliente
  const isInternal = isInternalProject(project);

  // Modal states
  const [reforecastMode, setReforecastMode] = useState<'late' | 'manual' | null>(null);

  // Reforecast form state
  const [chosenEnds, setChosenEnds] = useState<ChosenEnds>({});
  const [reforecastCause, setReforecastCause] = useState<ScheduleChangeCause>('scope_change');
  const [reforecastNote, setReforecastNote] = useState<string>('');

  // RBAC Permission Check
  const canConfirmReforecast = useMemo(() => {
    if (!currentUser) return true;
    const level = currentUser.accessLevel || 'collaborator';
    // Líderes, Dirección y administración (antes también cualquiera con rol «Admin», p. ej. Comercial)
    return level === 'leader' || level === 'executive' || level === 'system_admin';
  }, [currentUser]);

  // Project Health Evaluation
  const healthResult = useMemo(() => {
    return evaluateProjectHealth({
      project,
      customTasks: project.tasks
    });
  }, [project]);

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
    () => (reforecastMode === 'late' ? planLateInputs({ ...planInput, ends: chosenEnds }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reforecastMode, chosenEnds, project, allTasks, todayIso]
  );
  const deliveryNow = (project.forecastEndDate || project.endDate || '').slice(0, 10);
  const minDelivery = deliveryNow ? addBusinessDays(deliveryNow, minShift(project, project.tasks, todayIso).days) : '';
  const manualDelivery = chosenEnds.delivery || minDelivery;
  const manualShift = useMemo(
    () => (reforecastMode === 'manual' && deliveryNow ? planDaysShift(planInput, businessDaysAfter(deliveryNow, toBusinessDay(manualDelivery))) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reforecastMode, manualDelivery, project, allTasks, todayIso]
  );
  const openReforecast = (mode: 'late' | 'manual') => { setChosenEnds({}); setReforecastMode(mode); };
  const missingNames = missingInputs.length === 1
    ? missingInputs[0].title
    : `${missingInputs.slice(0, -1).map((d) => d.title).join(', ')} y ${missingInputs[missingInputs.length - 1]?.title}`;
  const oneMissing = missingInputs.length === 1;

  const handleConfirmReforecast = () => {
    const shift = reforecastMode === 'late' ? chosenShift : manualShift;
    if (!shift || !onApplyShift || !canConfirmReforecast) return;
    onApplyShift(shift, reforecastMode === 'late'
      ? { cause: 'client_input_delay', dependencyId: missingInputs[0]?.id, note: `Sin recibir del cliente: ${missingNames}${Object.keys(chosenEnds).length ? ' · fechas ajustadas a mano' : ''}` }
      : { cause: reforecastCause, note: reforecastNote.trim() || undefined });
    setReforecastMode(null);
    setReforecastNote('');
  };

  // Facturación (Alegra): solo quien maneja dinero del proyecto, no colaboradores (1 Dic 2026)
  const canSeeBilling = !currentUser || ['leader', 'commercial', 'client_relationship', 'executive', 'administrative', 'system_admin'].includes(currentUser.accessLevel || '');
  return (
    <div className="space-y-6">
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
                <span className="text-[10px] uppercase font-bold text-[#64748b] block">Rondas de ajuste</span>
                <span className="font-bold text-[#0f172a]">{project.closure.usedReworkRounds} de {project.closure.includedReworkRounds}</span>
              </div>
            )}
          </div>
          <p className="text-xs text-[#475569] whitespace-pre-line"><strong>Aprendizajes:</strong> {project.closure.note}</p>
        </div>
      )}

      {/* El cliente no ha entregado algo que frena el proyecto (§52) */}
      {missingInputs.length > 0 && (
        <section data-testid="late-input" className="bg-[#fffbeb] border border-[#fde68a] rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[#b45309] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-[#0f172a]">
                {oneMissing ? 'Falta del cliente' : 'Faltan del cliente'}: {missingNames}
              </h2>
              <p className="text-sm text-[#475569] mt-1">
                {oneMissing ? 'Lleva' : 'El más atrasado lleva'} {missingInputs[0].daysLate} {missingInputs[0].daysLate === 1 ? 'día hábil' : 'días hábiles'} de atraso.{' '}
                {!lateShift?.changes
                  ? lateShift && lateShift.deliveryTo > (project.baselineEndDate || lateShift.deliveryTo)
                    ? <>El cronograma ya lo cuenta: la entrega es el {formatDate(lateShift.deliveryTo)}.</>
                    : 'Por ahora no cambia la entrega.'
                  : lateShift.deliveryFrom === lateShift.deliveryTo
                    ? 'La entrega no cambia, pero hay tareas por mover.'
                    : <>Si {oneMissing ? 'llega' : 'llegan'} hoy, la entrega pasa del {formatDate(lateShift.deliveryFrom)} al <strong className="font-semibold text-[#0f172a]">{formatDate(lateShift.deliveryTo)}</strong>.</>}
              </p>
            </div>
          </div>
          {lateShift?.changes && (canConfirmReforecast ? (
            <button
              type="button"
              onClick={() => openReforecast('late')}
              className="h-11 px-5 rounded-xl bg-[#501f92] hover:bg-[#381566] text-white text-sm font-medium shrink-0 self-start md:self-center cursor-pointer"
            >
              Recalcular cronograma
            </button>
          ) : (
            <span className="text-sm text-[#475569] shrink-0">Lo recalcula quien lidera el proyecto</span>
          ))}
        </section>
      )}

      {/* 1. ESTRUCTURA OPERATIVA Y ENTREGABLES HEREDADOS (SOLUCIÓN DIRECTA A "NO VI TAREAS") */}
      <div className="bg-white rounded-2xl border border-[#e2e8f0] p-6 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#f1f5f9] pb-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-xl bg-[#501f92]/10 text-[#501f92]">
                <Layers className="w-5 h-5" />
              </span>
              <div>
                <h2 className="text-base font-extrabold text-[#0f172a]">
                  Entregables ({deliverables.length})
                </h2>
                <p className="text-xs text-[#64748b]">
                  {totalTasks} tareas · clic en un entregable para ver sus tareas
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigateToTasks()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#501f92] hover:bg-[#381566] text-white text-xs font-bold transition-all cursor-pointer shadow-xs self-start sm:self-auto"
          >
            <span>Ver tareas</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Deliverables Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {deliverables.map((del, idx) => {
            const delTasks = project.tasks.filter((t) => t.deliverableId === del.id || t.frente === del.name);
            const completedCount = delTasks.filter((t) => t.completed || t.status === 'Done' || t.status === 'completed').length;
            const delQuotedHours = del.roleBudgets?.reduce((sum, r) => sum + (r.quotedHours || 0), 0) || del.totalQuotedHours || 0;
            const delExecutedHours = delTasks.reduce((sum, t) => sum + ((t.consumedSeconds || 0) / 3600), 0);
            const delPct = delTasks.length > 0 ? Math.round((completedCount / delTasks.length) * 100) : 0;

            return (
              <div
                key={del.id || idx}
                onClick={() => onNavigateToTasks(del.name)}
                className="p-4 rounded-2xl border border-[#e2e8f0] bg-[#f8fafc]/50 hover:bg-white hover:border-[#501f92] hover:shadow-xs transition-all cursor-pointer group flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-lg bg-[#ede9fe] text-[#501f92]">
                      Entregable {del.order || idx + 1}
                    </span>
                    <span className="text-[11px] font-mono text-[#64748b]">
                      {delQuotedHours}h cotizadas
                    </span>
                  </div>

                  <h3 className="font-extrabold text-sm text-[#0f172a] mt-2 group-hover:text-[#501f92] transition-colors">
                    {del.name}
                  </h3>

                  {del.description && (
                    <p className="text-xs text-[#64748b] mt-1 line-clamp-2">
                      {del.description}
                    </p>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-[#e2e8f0]/80">
                  <div className="flex items-center justify-between text-xs text-[#64748b]">
                    <span className="font-medium">
                      {delTasks.length} tareas ({completedCount} completadas)
                    </span>
                    <span className="font-bold text-[#0f172a]">{delPct}%</span>
                  </div>

                  <div className="w-full h-1.5 bg-[#e2e8f0] rounded-full overflow-hidden mt-1.5">
                    <div
                      style={{ width: `${delPct}%` }}
                      className="h-full rounded-full bg-[#10b981]"
                    />
                  </div>

                  {/* Horas: el avance (%) cuenta tareas completadas; las horas cargadas se ven aparte */}
                  <div className="flex items-center justify-between text-[11px] text-[#64748b] mt-2">
                    <span>Horas cargadas</span>
                    <span className={`font-mono font-bold ${delQuotedHours > 0 && delExecutedHours > delQuotedHours ? 'text-[#dc2626]' : 'text-[#0f172a]'}`}>
                      {delExecutedHours.toFixed(1)}h / {delQuotedHours}h
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. GOBERNANZA DE ALCANCE & APROBACIONES (PROYECTO ÚNICO) */}
      {isFixed && (
        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-6 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#f1f5f9] pb-4">
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#501f92]" />
                <h3 className="font-extrabold text-sm text-[#0f172a]">
                  {isInternal ? 'Cronograma' : 'Cronograma y rondas de ajuste'}
                </h3>
              </div>
              <p className="text-xs text-[#64748b] mt-0.5">
                {isInternal
                  ? 'Proyecto interno: todo el tiempo es producción, sin rondas de ajuste ni tiempos del cliente.'
                  : 'Tiempos del cliente incluidos en la línea base. No consumen capacidad del equipo.'}
              </p>
            </div>

            {canConfirmReforecast && (
              <button
                type="button"
                onClick={() => openReforecast('manual')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#faf5ff] hover:bg-[#ede9fe] text-[#501f92] border border-[#ddd6fe] text-xs font-bold transition-all cursor-pointer shadow-2xs self-start sm:self-auto"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Cambiar fechas</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* Rondas de ajuste (una ronda = el cliente revisa, devuelve ajustes y aprueba) */}
            <div className="p-3.5 rounded-2xl bg-[#f8fafc] border border-[#e2e8f0]">
              <span className="text-[10px] font-bold text-[#64748b] uppercase tracking-wider block">Rondas de ajuste</span>
              <p className="text-sm font-extrabold text-[#0f172a] mt-1">
                {(project.reworkRounds || []).filter((r) => r.cause === 'client_adjustment').length} usadas de {project.scheduleConfig?.includedReworkRounds ?? 2}
              </p>
              <span className="text-[11px] text-[#64748b] mt-0.5 block">{project.scheduleConfig?.reworkRoundDays ?? 5} días hábiles por ronda · incluidas en el plan</span>
            </div>

            {/* Insumos del cliente tras el kickoff */}
            <div className="p-3.5 rounded-2xl bg-[#f8fafc] border border-[#e2e8f0]">
              <span className="text-[10px] font-bold text-[#64748b] uppercase tracking-wider block">Insumos del cliente</span>
              <p className="text-sm font-extrabold text-[#0f172a] mt-1">{project.scheduleConfig?.clientKickoffWaitDays ?? 3} días hábiles</p>
              <span className="text-[11px] text-[#64748b] mt-0.5 block">Tras el kickoff · no consume capacidad del equipo</span>
            </div>

            {/* Cambios de cronograma (la fecha vigente está en el KPI «Cronograma») */}
            <div className="p-3.5 rounded-2xl bg-[#f8fafc] border border-[#e2e8f0]">
              <span className="text-[10px] font-bold text-[#64748b] uppercase tracking-wider block">Cambios de cronograma</span>
              <p className="text-sm font-extrabold text-[#0f172a] mt-1">
                {scheduleHistory.length === 0 ? 'Ninguno' : scheduleHistory.length === 1 ? '1 cambio' : `${scheduleHistory.length} cambios`}
              </p>
              <span className="text-[11px] text-[#64748b] mt-0.5 block">
                {project.baselineEndDate ? `Línea base: ${formatDate(project.baselineEndDate)}` : 'Línea base al iniciar el proyecto'}
              </span>
            </div>
          </div>
        </div>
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

      {/* Recalcular: el mismo resumen de qué se mueve, venga del insumo que falta o de un cambio a mano (§52) */}
      {reforecastMode === 'late' && lateShift && chosenShift && (
        <ScheduleShiftModal
          title="Recalcular cronograma"
          description={<>El cliente debía entregar «{missingNames}» el <span className="whitespace-nowrap">{formatDate(missingInputs[0].expectedDate)}</span>. Si lo entrega hoy, el equipo sigue mañana y cada entregable conserva su duración.</>}
          shift={chosenShift}
          ends={chosenEnds}
          onChangeEnds={setChosenEnds}
          minEnds={endsOf(lateShift)}
          editPhases={Boolean(project.phaseSteps?.length)}
          hint="Si cambias una fecha, lo que sigue se corre con ella. Avísale al cliente la nueva entrega."
          onConfirm={handleConfirmReforecast}
          onCancel={() => setReforecastMode(null)}
        />
      )}
      {reforecastMode === 'manual' && (
        <ScheduleShiftModal
          title="Cambiar fechas"
          description="Elige la nueva entrega. Lo pendiente se corre los mismos días y lo terminado no cambia."
          shift={manualShift}
          ends={chosenEnds}
          onChangeEnds={setChosenEnds}
          minEnds={{ delivery: minDelivery }}
          confirmLabel="Cambiar fechas"
          onConfirm={handleConfirmReforecast}
          onCancel={() => setReforecastMode(null)}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <label className="block text-[#475569]">
              Motivo
              <select
                value={reforecastCause}
                onChange={(e) => setReforecastCause(e.target.value as ScheduleChangeCause)}
                className="mt-1 w-full h-11 px-3 rounded-xl border border-[#cbd5e1] bg-white text-[#0f172a] focus:outline-none focus:border-[#501f92]"
              >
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
              <input
                type="text" value={reforecastNote} onChange={(e) => setReforecastNote(e.target.value)}
                className="mt-1 w-full h-11 px-3 rounded-xl border border-[#cbd5e1] bg-white text-[#0f172a] focus:outline-none focus:border-[#501f92]"
              />
            </label>
          </div>
        </ScheduleShiftModal>
      )}
    </div>
  );
};
