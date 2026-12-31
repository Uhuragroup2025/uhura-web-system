/**
 * Alcance del proyecto desde la pestaña Tareas (§37.14; decidido por Pao el 15 y 16 Dic 2026).
 *
 * «Nuevo proyecto» ya no pide el alcance ni el líder: Comercial crea el proyecto con cliente, horas
 * vendidas, horas por rol y fechas. Cada líder arma lo suyo aquí, SIN ventana intermedia:
 * - «Importar del catálogo»: un desplegable con los servicios del catálogo (como «Importar» en New
 *   Business). Al elegir uno y pulsar «Importar», sus entregables y tareas entran directo al proyecto.
 *   Luego el líder los pule (renombra, borra, cambia horas o persona) como cualquier tarea.
 * - «Crear a la medida»: «Nuevo entregable» y, en cada entregable, «+ Tarea».
 * Se puede usar varias veces: cada vez agrega entregables y tareas, nunca borra los que ya hay.
 *
 * Quien importa queda como Project Lead de esas tareas (puede cambiarlo en cada tarea, §37.9): así un
 * proyecto puede tener varios líderes, uno por entregable.
 *
 * Fechas de las tareas nuevas:
 * - Proyecto «Por iniciar»: sin fechas; «Iniciar proyecto» las programa.
 * - Proyecto único ya iniciado: desde hoy (o el inicio, si es futuro) hasta la entrega. Para ubicarlas
 *   en sus fases, el líder usa «Ajustar».
 * - Fee: en el mes que se está viendo, «Todo el mes» (§37.13): se reparten parejo en el ciclo.
 */
import React, { useState } from 'react';
import { BookOpen } from 'lucide-react';
import type { DeliverableRoleBudget, ProductBacklogTemplate, ProjectDeliverable, ProjectSummaryItem, QuoteProposal, TaskItem, UserItem } from '../types';
import { suggestActivityOwners } from '../newbusiness/teamCandidates';
import { businessDaysInRange, todayLocalIso, toBusinessDay } from '../schedule/scheduleEngine';
import { addMonthsToKey, monthStartDate, taskCycleKey } from '../schedule/feeCycles';

const monthWindow = (cycleKey: string, contractStart?: string | null) => {
  // El mes del contrato: si empezó un día 4, va del 4 al 3
  const first = monthStartDate(cycleKey, contractStart);
  const last = new Date(Date.parse(`${monthStartDate(addMonthsToKey(cycleKey, 1), contractStart)}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
  const days = businessDaysInRange(first, last);
  return { start: days[0] || first, end: days[days.length - 1] || last };
};

/** Entregables y tareas del proyecto a partir de un servicio del catálogo (función pura). */
export function scopeFromTemplate(params: {
  template: ProductBacklogTemplate;
  project: ProjectSummaryItem;
  existingDeliverables: ProjectDeliverable[];
  users: UserItem[];
  currentUser?: UserItem | null;
  cycleKey?: string | null;
}): { deliverables: ProjectDeliverable[]; tasks: TaskItem[] } {
  const { template, project, existingDeliverables, users, currentUser, cycleKey } = params;
  const stamp = Date.now();
  const today = todayLocalIso();
  const isFee = project.projectType === 'fee_monthly';
  const monthKey = cycleKey || taskCycleKey({ scheduledDate: today }, project.contractStartDate);
  const window = (() => {
    if (!project.isKickedOff) return null;
    if (isFee) return monthWindow(monthKey, project.contractStartDate);
    const start = toBusinessDay(project.startDate && project.startDate > today ? project.startDate : today);
    const end = project.endDate && project.endDate >= start ? project.endDate : start;
    return { start, end };
  })();

  // Persona sugerida por capacidad, con la misma regla de New Business
  const asQuote: QuoteProposal['deliverables'] = template.deliverables.map((td, dIdx) => ({
    id: `q-${dIdx}`,
    quoteId: 'import',
    name: td.name,
    description: td.description,
    order: dIdx + 1,
    roleBudgets: [],
    totalHoursRollup: 0,
    backlogItems: td.activities.map((act, aIdx) => ({
      id: `q-${dIdx}-${aIdx}`,
      quoteDeliverableId: `q-${dIdx}`,
      title: act.title,
      description: act.description,
      roleId: act.roleName,
      roleName: act.roleName,
      estimatedHours: act.estimatedHours,
      suggestedUserId: null,
      suggestedUserName: null,
      order: aIdx + 1
    }))
  }));
  const withOwners = suggestActivityOwners(asQuote, users);

  const lead = currentUser
    ? { name: currentUser.name, initials: currentUser.initials || currentUser.name.slice(0, 2).toUpperCase(), avatarBg: currentUser.avatarBg || 'bg-[#501f92]', role: currentUser.professionalRole || currentUser.jobTitle }
    : undefined;

  const deliverables: ProjectDeliverable[] = withOwners.map((qd, idx) => {
    const byRole = new Map<string, number>();
    qd.backlogItems.forEach((i) => byRole.set(i.roleName, (byRole.get(i.roleName) || 0) + (Number(i.estimatedHours) || 0)));
    const roleBudgets: DeliverableRoleBudget[] = [...byRole.entries()].map(([role, hours], rIdx) => ({ id: `rb-${project.id}-${stamp}-${idx + 1}-${rIdx + 1}`, roleId: role, roleName: role, quotedHours: hours }));
    return {
      id: `del-${project.id}-${stamp}-${idx + 1}`,
      projectId: project.id,
      name: qd.name,
      description: qd.description,
      order: existingDeliverables.length + idx + 1,
      status: 'pending',
      roleBudgets,
      totalQuotedHours: qd.backlogItems.reduce((s, i) => s + (Number(i.estimatedHours) || 0), 0),
      totalExecutedHours: 0,
      progressPercentage: 0
    };
  });

  const tasks: TaskItem[] = [];
  withOwners.forEach((qd, dIdx) => {
    qd.backlogItems.forEach((item, iIdx) => {
      const person = users.find((u) => u.id === item.suggestedUserId);
      tasks.push({
        id: `task-${project.id}-${stamp}-${dIdx + 1}-${iIdx + 1}`,
        createdAt: new Date().toISOString(),
        title: item.title || 'Tarea sin título',
        status: 'todo',
        priority: 'Medium',
        projectId: project.id,
        projectName: project.name,
        clientId: project.clientId,
        clientName: project.clientName,
        deliverableId: deliverables[dIdx].id,
        frente: qd.name,
        board: project.name,
        department: 'Operaciones',
        date: window?.start || today,
        scheduledDate: window?.start,
        startDate: window?.start,
        dueDate: window?.end || '',
        targetDate: window?.end,
        dueStatus: 'normal',
        dueText: window ? `Deadline: ${window.end}` : 'Se programa al iniciar el proyecto',
        cycleKey: isFee && window ? monthKey : undefined,
        budgetedHours: Number(item.estimatedHours) || 0,
        consumedSeconds: 0,
        completed: false,
        budgetedRole: item.roleName,
        budgetedRoleId: item.roleId,
        repeatsMonthly: (isFee && Boolean(window)) || undefined, // Es del alcance: se ofrece marcada al preparar el mes (§56.6)
        spreadEvenly: isFee || undefined, // Fee: «Todo el mes» (§37.13)
        requiresReview: true,
        projectLead: lead,
        assigneeIds: person ? [person.id] : [],
        assignee: person
          ? { id: person.id, name: person.name, role: item.roleName, avatarBg: person.avatarBg || 'bg-[#501f92]', initials: person.initials || person.name.slice(0, 2).toUpperCase() }
          : { id: undefined, name: `Sin asignar (${item.roleName})`, role: item.roleName, avatarBg: 'bg-[#94a3b8]', initials: '--' }
      } as TaskItem);
    });
  });
  return { deliverables, tasks };
}

/** Desplegable del catálogo + «Importar», en la misma pestaña (sin ventana intermedia). */
export const ProjectCatalogImportBar: React.FC<{
  templates: ProductBacklogTemplate[];
  onImport: (template: ProductBacklogTemplate) => void;
  onCancel?: () => void;
  compact?: boolean;
}> = ({ templates, onImport, onCancel, compact }) => {
  const [selected, setSelected] = useState('');
  const tpl = templates.find((t) => t.id === selected);
  const areas = Array.from(new Set(templates.filter((t) => t.category !== 'tiempos_sueltos').map((t) => t.area || 'Otros')));
  const loose = templates.filter((t) => t.category === 'tiempos_sueltos');
  return (
    <div className={`flex flex-col sm:flex-row sm:items-center gap-2 ${compact ? '' : 'max-w-2xl mx-auto w-full'}`}>
      <label className="sr-only" htmlFor="project-catalog-select">Servicio del catálogo</label>
      <select
        id="project-catalog-select"
        value={selected}
        onChange={(e) => setSelected(e.target.value)}
        className="flex-1 min-w-0 h-9 px-3 rounded-xl border border-[#cbd5e1] bg-white text-xs font-semibold text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#501f92]/30"
      >
        <option value="">Elige un servicio del catálogo…</option>
        {areas.map((area) => (
          <optgroup key={area} label={area}>
            {templates.filter((t) => (t.area || 'Otros') === area && t.category !== 'tiempos_sueltos').map((t) => (
              <option key={t.id} value={t.id}>{t.name} · {t.totalHours.toLocaleString('es-CO')} h{t.serviceType === 'fee_monthly' ? ' / mes' : ''}</option>
            ))}
          </optgroup>
        ))}
        {loose.length > 0 && (
          <optgroup label="Tiempos sueltos (por unidad)">
            {loose.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.totalHours.toLocaleString('es-CO')} h por {t.unitLabel}</option>)}
          </optgroup>
        )}
      </select>
      <div className="flex items-center gap-2 shrink-0">
        {onCancel && (
          <button type="button" onClick={onCancel} className="h-9 px-3 rounded-xl text-xs font-bold text-[#475569] hover:bg-[#f1f5f9] cursor-pointer">Cancelar</button>
        )}
        <button
          type="button"
          disabled={!tpl}
          onClick={() => { if (tpl) { onImport(tpl); setSelected(''); } }}
          className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-[#501f92] hover:bg-[#3d1572] disabled:bg-[#cbd5e1] disabled:cursor-not-allowed text-white text-xs font-bold cursor-pointer"
        >
          <BookOpen className="w-4 h-4" /> Importar
        </button>
      </div>
    </div>
  );
};
