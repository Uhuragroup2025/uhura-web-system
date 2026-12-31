import React, { useEffect, useState, useMemo } from 'react';
import { ProjectSummaryItem, TaskItem, TimeLog, UserItem } from './types';
import { formatWorkedTime } from '../../utils/formatters';
import { timeLogDateWindow, timeLogDateError } from './schedule/timeLogWindow';
import { isTaskOwner, makePersonMatcher, makeTaskProjectResolver } from './auth/taskVisibility';
import {
  buildTaskFromLog,
  isFinishedTask,
  isOpenProject,
  myOpenTasks,
  projectFromQuery,
  searchLogTasks,
  similarTasks,
  taskMonth,
  taskProjectName
} from './time/manualLogSearch';
import { userRoleLabel } from './userRoleLabel';
import { useDiscardGuard } from './ui/useDiscardGuard';
import { useSubmitOnce } from './ui/useSubmitOnce';
import { X, Clock, Calendar, CalendarClock, Search, ChevronRight, Info, Plus } from 'lucide-react';
import { buildMeetingLog, durationLabel, longDay, type TeamMeeting } from './meetings/teamMeetings';

interface ManualTimeLogModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Las tareas que la persona puede ver (§39.4): la búsqueda no abre accesos nuevos. */
  tasks: TaskItem[];
  defaultTaskId?: string;
  currentUser?: UserItem | null;
  users?: UserItem[];
  /** Proyectos que la persona puede ver: donde puede crear la tarea que falta. */
  projects?: ProjectSummaryItem[];
  canCreateTasks?: boolean;
  onSaveManualLog: (log: Omit<TimeLog, 'id'>) => void;
  /** Reuniones de la persona ese día, sin tiempo registrado (§56.7). */
  meetingsOn?: (iso: string) => TeamMeeting[];
  /** Se abre con esta reunión ya elegida. */
  defaultMeetingId?: string;
  /** Crea la tarea a nombre de quien carga y le suma este tiempo (§43). */
  onCreateTaskWithLog?: (task: TaskItem, log: Omit<TimeLog, 'id'>) => void;
}

/** Cuántas tareas se muestran por grupo; el resto sale al escribir algo más. */
const MAX_ROWS = 8;

const fieldClass =
  'w-full bg-white border border-[#cbd5e1] px-3 py-2 rounded-xl text-xs font-semibold text-[#0f172a] placeholder:text-[#7C8AA0] placeholder:font-normal focus:outline-none focus:border-[#501f92]';

const TaskRow: React.FC<{ task: TaskItem; person?: string; onSelect: (t: TaskItem) => void }> = ({ task, person, onSelect }) => (
  <button
    type="button"
    onClick={() => onSelect(task)}
    className="w-full text-left p-2.5 rounded-xl border bg-white border-[#e2e8f0] hover:border-[#c4b5fd] transition-all cursor-pointer flex items-center justify-between gap-2"
  >
    <span className="min-w-0 flex-1 block">
      <span className="font-bold text-xs text-[#0f172a] truncate block">{task.title}</span>
      <span className="text-[11px] text-[#64748b] block truncate mt-0.5">
        <strong className="text-[#501f92]">{task.clientName || 'Cliente'}</strong> · {taskProjectName(task)}
      </span>
      {(person || taskMonth(task) || isFinishedTask(task)) && (
        <span className="text-[11px] text-[#64748b] block truncate">
          {[person, taskMonth(task), isFinishedTask(task) ? 'Completada' : ''].filter(Boolean).join(' · ')}
        </span>
      )}
    </span>
    <ChevronRight className="w-4 h-4 text-[#94a3b8] shrink-0" aria-hidden="true" />
  </button>
);

export const ManualTimeLogModal: React.FC<ManualTimeLogModalProps> = ({
  isOpen,
  onClose,
  tasks,
  defaultTaskId,
  currentUser,
  users = [],
  projects = [],
  canCreateTasks = false,
  onSaveManualLog,
  onCreateTaskWithLog,
  meetingsOn,
  defaultMeetingId
}) => {
  // Selected task state
  const [selectedTaskId, setSelectedTaskId] = useState<string>(
    defaultTaskId || ''
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [isTaskSelectorOpen, setIsTaskSelectorOpen] = useState(!defaultTaskId && !defaultMeetingId);

  // Form Fields (Duration only: Hours & Minutes; Date; Description)
  // Fecha local (no UTC: de noche en Colombia el ISO ya marca el día siguiente)
  const [logDate, setLogDate] = useState(() => timeLogDateWindow().max);
  const logWindow = useMemo(() => timeLogDateWindow(), []);
  const logDateError = timeLogDateError(logDate);
  const [hours, setHours] = useState('0');
  const [minutes, setMinutes] = useState('0');
  const [note, setNote] = useState('');

  // Reunión elegida en vez de una tarea (§56.7): trae puesta su duración
  const [meeting, setMeeting] = useState<TeamMeeting | null>(null);
  const dayMeetings = useMemo(() => (meetingsOn && logDate ? meetingsOn(logDate) : []), [meetingsOn, logDate]);
  const chooseMeeting = (m: TeamMeeting) => {
    setDroppedMeeting('');
    setMeeting(m);
    setSelectedTaskId('');
    setIsTaskSelectorOpen(false);
    setIsCreating(false);
    setHours(String(Math.floor(m.durationMinutes / 60)));
    setMinutes(String(m.durationMinutes % 60));
  };
  useEffect(() => {
    const m = defaultMeetingId ? dayMeetings.find((x) => x.id === defaultMeetingId) : undefined;
    if (m) chooseMeeting(m);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultMeetingId]);
  // Al cambiar la fecha, la reunión elegida se suelta si ese día no toca o ya tiene su tiempo
  const [droppedMeeting, setDroppedMeeting] = useState('');
  useEffect(() => {
    if (!meeting || dayMeetings.some((m) => m.id === meeting.id)) return;
    setDroppedMeeting(meeting.title);
    setMeeting(null);
    setIsTaskSelectorOpen(true);
    setHours('0');
    setMinutes('0');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logDate]);

  // Find currently selected task object
  const selectedTask = useMemo(() => {
    if (selectedTaskId) {
      return tasks.find((t) => t.id === selectedTaskId) || null;
    }
    return null;
  }, [tasks, selectedTaskId]);

  // Is direct task mode: opened specifically from a task (defaultTaskId provided)
  const isDirectTaskMode = Boolean(defaultTaskId && selectedTask);

  // ¿Es una tarea mía? Colaborador de la tarea; revisar o seguir no cuenta (§43)
  const isMine = useMemo(() => {
    const matches = makePersonMatcher(currentUser, users);
    return (t: TaskItem) => !currentUser || isTaskOwner(t, currentUser, matches);
  }, [currentUser, users]);
  const projectOf = useMemo(() => makeTaskProjectResolver(projects), [projects]);
  const minMonth = logWindow.min.slice(0, 7);
  const ownTasks = useMemo(() => myOpenTasks(tasks, isMine), [tasks, isMine]);
  const results = useMemo(() => searchLogTasks(tasks, searchQuery, isMine, projectOf, minMonth), [tasks, searchQuery, isMine, projectOf, minMonth]);
  const isSearching = searchQuery.trim().length > 0;
  const resultCount = results.mine.length + results.others.length;
  const personOf = (t: TaskItem) => (t.assignee?.name ? `La hace ${t.assignee.name}` : 'Sin asignar');

  // Crear la tarea que falta, sin salir de «Cargar horas»
  const openProjects = useMemo(
    () => projects.filter(isOpenProject).sort((a, b) => a.clientName.localeCompare(b.clientName, 'es') || a.name.localeCompare(b.name, 'es')),
    [projects]
  );
  const projectsByClient = useMemo(() => {
    const map = new Map<string, ProjectSummaryItem[]>();
    openProjects.forEach((p) => map.set(p.clientName, [...(map.get(p.clientName) || []), p]));
    return Array.from(map.entries());
  }, [openProjects]);
  const canCreateHere = canCreateTasks && Boolean(currentUser) && Boolean(onCreateTaskWithLog) && openProjects.length > 0;
  const [isCreating, setIsCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newProjectId, setNewProjectId] = useState('');
  const [newDeliverableId, setNewDeliverableId] = useState('');
  const newProject = openProjects.find((p) => p.id === newProjectId);
  const newDeliverables = newProject?.deliverables || [];
  const lookalikes = useMemo(
    () => (isCreating && newProject ? similarTasks(newTitle, tasks.filter((t) => projectOf(t)?.id === newProject.id), minMonth) : []),
    [isCreating, newProject, newTitle, tasks, projectOf, minMonth]
  );
  const newTaskReady = Boolean(newTitle.trim() && newProject && (newDeliverables.length === 0 || newDeliverableId));

  /** Con el buscador abierto («Cambiar») no se guarda en la tarea anterior: primero hay que elegir. */
  const targetReady = isCreating ? newTaskReady : Boolean(selectedTask || meeting) && !isTaskSelectorOpen;

  const chooseNewProject = (id: string) => {
    setNewProjectId(id);
    const list = openProjects.find((p) => p.id === id)?.deliverables || [];
    setNewDeliverableId(list.length === 1 ? list[0].id : '');
  };
  const startCreating = () => {
    const fromQuery = projectFromQuery(openProjects, searchQuery);
    // Si la búsqueda nombra el proyecto, queda elegido; si no encontró nada, lo escrito es el nombre de la tarea
    setNewTitle(!fromQuery && resultCount === 0 ? searchQuery.trim() : '');
    chooseNewProject(fromQuery?.id || '');
    setIsCreating(true);
  };

  // Empieza en 0: sin tiempo escrito no se puede guardar (§41.9)
  const totalMinutes = (parseInt(hours || '0', 10) || 0) * 60 + (parseInt(minutes || '0', 10) || 0);

  // Si ya escribió tiempo, nota o el nombre de una tarea, pregunta antes de cerrar (§41.1). Escape también cierra.
  const { claim } = useSubmitOnce(); // un doble clic no carga dos veces (§34.17)
  const guard = useDiscardGuard({ isOpen, onClose, title: '¿Salir sin cargar las horas?', discardLabel: 'Salir sin cargar' });
  const hasContent = totalMinutes > 0 || Boolean(note.trim()) || (isCreating && Boolean(newTitle.trim()));
  useEffect(() => {
    if (hasContent) guard.markDirty();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasContent]);
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation(); // no cierra también la ventana de la tarea que está detrás
      guard.requestClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  if (!isOpen) return null;

  const handleSelectTask = (task: TaskItem) => {
    setDroppedMeeting('');
    setMeeting(null);
    setSelectedTaskId(task.id);
    setIsTaskSelectorOpen(false);
    setIsCreating(false);
    setSearchQuery('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetReady) return;
    if (logDateError) return; // mes cerrado o fecha futura

    const totalSeconds = (parseInt(hours || '0', 10) * 3600) + (parseInt(minutes || '0', 10) * 60);
    if (totalSeconds <= 0) return;
    if (!claim()) return;

    // Queda a nombre de quien carga, no de quien tiene la tarea (§43)
    const makeLog = (task: TaskItem): Omit<TimeLog, 'id'> => ({
      taskId: task.id,
      taskTitle: task.title,
      clientName: task.clientName || 'Cliente',
      projectName: taskProjectName(task),
      categoryType: task.categoryType,
      userId: currentUser?.id,
      budgetedRoleId: task.budgetedRoleId || task.budgetedRole || userRoleLabel(currentUser),
      userName: currentUser?.name || 'Usuario',
      userInitials: currentUser?.initials || 'US',
      userAvatarBg: currentUser?.avatarBg || 'bg-[#501f92]',
      isAdHocSupport: !isMine(task) || undefined,
      durationSeconds: totalSeconds,
      source: 'manual',
      description: note.trim() || undefined,
      note: note.trim(),
      startTime: '',
      endTime: '',
      isLiveTimer: false,
      date: logDate,
      deliverableUrl: '',
      createdAt: new Date().toISOString()
    });

    if (meeting && !isCreating && currentUser) {
      onSaveManualLog(buildMeetingLog(meeting, currentUser, totalSeconds, logDate, note.trim()));
    } else if (isCreating && newProject && currentUser) {
      const created = buildTaskFromLog({
        title: newTitle,
        project: newProject,
        deliverableId: newDeliverableId || undefined,
        user: currentUser,
        durationSeconds: totalSeconds,
        logDate,
        todayIso: logWindow.max
      });
      onCreateTaskWithLog?.(created, makeLog(created));
    } else if (selectedTask) {
      onSaveManualLog(makeLog(selectedTask));
    }

    onClose();
  };

  const notMineNotice = selectedTask && !isCreating && !isTaskSelectorOpen && !isMine(selectedTask) && (
    <div role="status" className="mt-2 p-3 rounded-xl bg-[#fffbeb] border border-[#fcd34d] text-xs leading-snug text-[#78350f] flex items-start gap-2.5">
      <Info className="w-4 h-4 text-[#b45309] shrink-0" aria-hidden="true" />
      <div>
        <p className="font-bold">No estás en esta tarea</p>
        <p className="mt-0.5">{personOf(selectedTask)}. Puedes cargar tu tiempo igual: queda a tu nombre.</p>
      </div>
    </div>
  );

  return (
    <div
      id="manual-time-log-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) guard.requestClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-log-title"
      className="fixed inset-0 z-60 flex items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-xs animate-in fade-in duration-200"
    >
      <div
        id="manual-time-log-container"
        className="bg-white sm:rounded-2xl shadow-2xl border-0 sm:border sm:border-[#e2e8f0] w-full max-w-lg h-full sm:h-auto overflow-hidden flex flex-col sm:max-h-[92vh] animate-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 bg-[#0f172a] text-white flex items-center justify-between border-b border-[#334155] shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-white/10 text-white flex items-center justify-center font-bold shrink-0">
              <Clock className="w-4 h-4 text-[#d4ff4a]" />
            </div>
            <div>
              <h3 id="manual-log-title" className="font-bold text-sm text-white">Cargar horas</h3>
              <p className="text-[11px] text-[#94a3b8]">Queda a tu nombre</p>
            </div>
          </div>
          <button
            type="button"
            onClick={guard.requestClose}
            aria-label="Cerrar"
            className="text-[#94a3b8] hover:text-white p-1.5 rounded-xl hover:bg-white/10 cursor-pointer transition-colors shrink-0 ml-2"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 1. Direct Task Mode: Header Context (Cliente > Proyecto > Tarea) */}
        {isDirectTaskMode && selectedTask && (
          <div className="px-5 sm:px-6 py-3.5 bg-[#f8fafc] border-b border-[#e2e8f0] shrink-0">
            <span className="text-[10px] font-bold uppercase text-[#64748b] block mb-1">
              Tarea Seleccionada
            </span>
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#64748b]">
              <span className="font-bold text-[#501f92]">{selectedTask.clientName || 'Cliente'}</span>
              <span className="text-[#94a3b8] font-bold">›</span>
              <span className="font-semibold text-[#334155]">{selectedTask.projectName || selectedTask.board}</span>
              <span className="text-[#94a3b8] font-bold">›</span>
              <span className="font-bold text-[#0f172a]">{selectedTask.title}</span>
              {taskMonth(selectedTask) && <span>· {taskMonth(selectedTask)}</span>}
            </div>
            {notMineNotice}
          </div>
        )}

        {/* Form Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4.5">
          {/* 2. Global Mode: Task Selector ("¿En qué tarea trabajaste?") */}
          {!isDirectTaskMode && (
            <div>
              <label className="block font-bold text-xs text-[#0f172a] mb-1.5">
                {dayMeetings.length > 0 || meeting ? '¿En qué trabajaste? *' : '¿En qué tarea trabajaste? *'}
              </label>

              {droppedMeeting && isTaskSelectorOpen && !isCreating && (
                <p role="status" className="mb-2 text-xs text-[#92400e]">«{droppedMeeting}» no fue ese día, o ya cargaste ese tiempo. Elige en qué trabajaste.</p>
              )}

              {/* Display Chosen Task or Selection Button */}
              {meeting && !isTaskSelectorOpen && !isCreating ? (
                <div className="p-3 bg-[#f8fafc] border border-[#cbd5e1] rounded-2xl flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1 flex items-center gap-2.5">
                    <CalendarClock className="w-4 h-4 text-[#501f92] shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <h4 className="text-xs font-bold text-[#0f172a] truncate">{meeting.title}</h4>
                      <span className="text-[11px] text-[#64748b]">Reunión · {meeting.projectName}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsTaskSelectorOpen(true)}
                    className="px-3 py-1.5 text-xs font-bold text-[#501f92] hover:bg-[#f5f3ff] rounded-xl border border-[#e9d5ff] shrink-0 cursor-pointer transition-colors"
                  >
                    Cambiar
                  </button>
                </div>
              ) : selectedTask && !isTaskSelectorOpen ? (
                <>
                <div className="p-3 bg-[#f8fafc] border border-[#cbd5e1] rounded-2xl flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[11px] text-[#64748b] mb-0.5">
                      <span className="font-bold text-[#501f92] truncate">{selectedTask.clientName || 'Cliente'}</span>
                      <span>›</span>
                      <span className="font-semibold truncate">{selectedTask.projectName || selectedTask.board}</span>
                    </div>
                    <h4 className="text-xs font-bold text-[#0f172a] truncate">{selectedTask.title}</h4>
                    {taskMonth(selectedTask) && <span className="text-[11px] text-[#64748b]">{taskMonth(selectedTask)}</span>}
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsTaskSelectorOpen(true)}
                    className="px-3 py-1.5 text-xs font-bold text-[#501f92] hover:bg-[#f5f3ff] rounded-xl border border-[#e9d5ff] shrink-0 cursor-pointer transition-colors"
                  >
                    Cambiar
                  </button>
                </div>
                {notMineNotice}
                </>
              ) : isCreating ? (
                /* Tarea nueva: nombre, proyecto y entregable. Queda a nombre de quien carga. */
                <div className="border border-[#cbd5e1] rounded-2xl bg-white p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-bold text-xs text-[#0f172a]">Tarea nueva, a tu nombre</h4>
                    <button
                      type="button"
                      onClick={() => setIsCreating(false)}
                      className="text-xs font-semibold text-[#501f92] hover:underline cursor-pointer"
                    >
                      Volver a buscar
                    </button>
                  </div>
                  <label className="block">
                    <span className="block text-[11px] font-semibold text-[#475569] mb-1">Nombre de la tarea *</span>
                    <input
                      type="text"
                      autoFocus
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="Ej.: Seguimiento comercial de enero"
                      className={fieldClass}
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[11px] font-semibold text-[#475569] mb-1">Proyecto *</span>
                    <select value={newProjectId} onChange={(e) => chooseNewProject(e.target.value)} className={`${fieldClass} cursor-pointer`}>
                      <option value="">Elige el proyecto</option>
                      {projectsByClient.map(([client, list]) => (
                        <optgroup key={client} label={client}>
                          {list.map((p) => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </label>
                  {newDeliverables.length > 1 && (
                    <label className="block">
                      <span className="block text-[11px] font-semibold text-[#475569] mb-1">Entregable *</span>
                      <select value={newDeliverableId} onChange={(e) => setNewDeliverableId(e.target.value)} className={`${fieldClass} cursor-pointer`}>
                        <option value="">Elige el entregable</option>
                        {newDeliverables.map((d) => (
                          <option key={d.id} value={d.id}>{d.name}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  {lookalikes.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-[#fffbeb] border border-[#fde68a] space-y-1.5">
                      <p className="text-[11px] font-semibold text-[#92400e]">Ya hay una tarea parecida. ¿Es esta?</p>
                      {lookalikes.map((t) => (
                        <TaskRow key={t.id} task={t} person={isMine(t) ? 'Es tuya' : personOf(t)} onSelect={handleSelectTask} />
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                /* Searchable Selector Box / Panel */
                <div className="border border-[#cbd5e1] rounded-2xl bg-white p-3 space-y-3 shadow-xs">
                  {/* Search input */}
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#94a3b8] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      autoFocus
                      aria-label="Buscar por cliente, proyecto o tarea"
                      placeholder="Busca por cliente, proyecto o tarea"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full bg-[#f8fafc] border border-[#e2e8f0] pl-9 pr-3 py-2 rounded-xl text-xs text-[#0f172a] placeholder:text-[#7C8AA0] focus:outline-none focus:border-[#501f92] focus:bg-white"
                    />
                  </div>

                  {/* Sin buscar: solo las propias. Al buscar: las propias primero y después las de otras personas. */}
                  <div className="max-h-64 overflow-y-auto space-y-3 pr-1">
                    {!isSearching && dayMeetings.length > 0 && (
                      <div className="space-y-1.5">
                        <h4 className="text-[11px] font-bold text-[#475569]">{logDate === logWindow.max ? 'Tus reuniones de hoy' : `Tus reuniones del ${longDay(logDate)}`}</h4>
                        {dayMeetings.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => chooseMeeting(m)}
                            className="w-full text-left p-2.5 rounded-xl border bg-white border-[#e2e8f0] hover:border-[#c4b5fd] transition-all cursor-pointer flex items-center gap-2.5"
                          >
                            <CalendarClock className="w-4 h-4 text-[#501f92] shrink-0" aria-hidden="true" />
                            <span className="min-w-0 flex-1 font-bold text-xs text-[#0f172a] truncate">{m.title}</span>
                            <span className="text-[11px] text-[#64748b] shrink-0">{durationLabel(m.durationMinutes)}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {(isSearching ? results.mine : ownTasks).length > 0 && (
                      <div className="space-y-1.5">
                        <h4 className="text-[11px] font-bold text-[#475569]">Tus tareas</h4>
                        {(isSearching ? results.mine : ownTasks).slice(0, MAX_ROWS).map((t) => (
                          <TaskRow key={t.id} task={t} onSelect={handleSelectTask} />
                        ))}
                      </div>
                    )}
                    {isSearching && results.others.length > 0 && (
                      <div className="space-y-1.5">
                        <h4 className="text-[11px] font-bold text-[#475569]">Tareas de otras personas</h4>
                        {results.others.slice(0, MAX_ROWS).map((t) => (
                          <TaskRow key={t.id} task={t} person={personOf(t)} onSelect={handleSelectTask} />
                        ))}
                      </div>
                    )}
                    {isSearching && (results.mine.length > MAX_ROWS || results.others.length > MAX_ROWS) && (
                      <p className="text-[11px] text-[#64748b] text-center">Hay más tareas. Escribe algo más para encontrar la tuya.</p>
                    )}
                    {isSearching && resultCount === 0 && (
                      <p className="text-xs text-[#64748b] py-3 text-center">
                        No encontramos «{searchQuery.trim()}».
                        {!canCreateHere && ' Pídele al líder del proyecto que te agregue a la tarea.'}
                      </p>
                    )}
                    {!isSearching && (
                      <p className="text-[11px] text-[#64748b] text-center py-1">
                        {ownTasks.length === 0
                          ? 'No tienes tareas abiertas. Busca en la que trabajaste.'
                          : ownTasks.length > MAX_ROWS
                            ? `Tienes ${ownTasks.length - MAX_ROWS} más. Búscalas arriba.`
                            : '¿Trabajaste en otra? Búscala arriba.'}
                      </p>
                    )}
                  </div>
                  {canCreateHere && (isSearching || ownTasks.length === 0) && (
                    <button
                      type="button"
                      onClick={startCreating}
                      className="w-full px-3 py-2.5 rounded-xl border border-dashed border-[#c4b5fd] text-xs font-bold text-[#501f92] hover:bg-[#f5f3ff] cursor-pointer transition-colors inline-flex items-center justify-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      No está: crear la tarea
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Form Fields: Date, Duration (Horas & Minutos), Description */}
          <form id="manual-log-form" onSubmit={handleSubmit} className="space-y-4 pt-1">
            {/* Fecha del trabajo ejecutado */}
            <div>
              <label className="block font-bold text-xs text-[#0f172a] mb-1.5 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#501f92]" />
                <span>Fecha del trabajo ejecutado *</span>
              </label>
              <input
                type="date"
                required
                value={logDate}
                min={logWindow.min}
                max={logWindow.max}
                onChange={(e) => setLogDate(e.target.value)}
                className={`w-full bg-white border px-3.5 py-2.5 rounded-xl text-xs font-semibold text-[#0f172a] focus:outline-none focus:border-[#501f92] cursor-pointer ${logDateError ? 'border-[#dc2626]' : 'border-[#cbd5e1]'}`}
              />
              <p className={`mt-1 text-[10.5px] leading-snug ${logDateError ? 'text-[#dc2626] font-semibold' : 'text-[#64748b]'}`}>
                {logDateError || (logWindow.graceOpen
                  ? 'Hoy es el último día para cargar horas del mes anterior.'
                  : 'Solo se cargan horas del mes en curso: un mes cerrado no recibe horas.')}
              </p>
            </div>

            {/* Duración (Solo Horas y Minutos) */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block font-bold text-xs text-[#0f172a]">
                  Duración del trabajo *
                </label>
                {/* Presets rápidos */}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => { setHours('1'); setMinutes('0'); }}
                    className="px-2 py-0.5 rounded-lg bg-[#f1f5f9] hover:bg-[#e2e8f0] text-[10px] font-bold text-[#475569] cursor-pointer"
                  >
                    1h
                  </button>
                  <button
                    type="button"
                    onClick={() => { setHours('2'); setMinutes('0'); }}
                    className="px-2 py-0.5 rounded-lg bg-[#f1f5f9] hover:bg-[#e2e8f0] text-[10px] font-bold text-[#475569] cursor-pointer"
                  >
                    2h
                  </button>
                  <button
                    type="button"
                    onClick={() => { setHours('4'); setMinutes('0'); }}
                    className="px-2 py-0.5 rounded-lg bg-[#f1f5f9] hover:bg-[#e2e8f0] text-[10px] font-bold text-[#475569] cursor-pointer"
                  >
                    4h
                  </button>
                  <button
                    type="button"
                    onClick={() => { setHours('8'); setMinutes('0'); }}
                    className="px-2 py-0.5 rounded-lg bg-[#f2ecfb] hover:bg-[#e9d5ff] text-[10px] font-bold text-[#501f92] cursor-pointer"
                    title="Jornada completa"
                  >
                    8h
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center gap-2 bg-[#f8fafc] border border-[#e2e8f0] px-3.5 py-2 rounded-xl focus-within:border-[#501f92] focus-within:bg-white">
                    <input
                      type="number"
                      min="0"
                      max="24"
                      required
                      value={hours}
                      onChange={(e) => setHours(e.target.value)}
                      className="w-full text-sm font-mono font-bold text-[#0f172a] bg-transparent focus:outline-none"
                    />
                    <span className="text-xs font-bold text-[#64748b] select-none">horas</span>
                  </div>
                </div>
                <div>
                  <div className="flex items-center gap-2 bg-[#f8fafc] border border-[#e2e8f0] px-3.5 py-2 rounded-xl focus-within:border-[#501f92] focus-within:bg-white">
                    <input
                      type="number"
                      min="0"
                      max="59"
                      step="5"
                      required
                      value={minutes}
                      onChange={(e) => setMinutes(e.target.value)}
                      className="w-full text-sm font-mono font-bold text-[#0f172a] bg-transparent focus:outline-none"
                    />
                    <span className="text-xs font-bold text-[#64748b] select-none">minutos</span>
                  </div>
                </div>
              </div>

              {/* Advertencia si la carga supera el presupuesto estimado de la tarea */}
              {selectedTask && !isCreating && (
                (() => {
                  const inputHours = (parseInt(hours, 10) || 0) + (parseInt(minutes, 10) || 0) / 60;
                  const currentConsumedHours = (selectedTask.consumedSeconds || 0) / 3600;
                  const newTotalHours = currentConsumedHours + inputHours;
                  const budgeted = selectedTask.budgetedHours || 0;
                  const isExceeding = budgeted > 0 && newTotalHours > budgeted;

                  if (isExceeding) {
                    return (
                      <div className="mt-2 p-2.5 rounded-xl bg-[#fffbeb] border border-[#fde68a] text-[11px] text-[#92400e] flex items-center gap-2">
                        <span className="font-bold text-[#b45309]">⚠️ Advertencia:</span>
                        <span>
                          Con estas horas acumularás <strong>{formatWorkedTime(newTotalHours)}</strong>, superando el estimado de <strong>{formatWorkedTime(budgeted)}</strong> en la tarea.
                        </span>
                      </div>
                    );
                  }
                  return (
                    <p className="text-[10px] text-[#64748b] mt-1">
                      {totalMinutes > 0
                        ? 'Carga el tiempo exacto que trabajaste.'
                        : 'Escribe cuánto trabajaste para poder guardar.'}
                    </p>
                  );
                })()
              )}
            </div>

            {/* Descripción opcional (ronda 2: ya no es obligatoria) */}
            <div>
              <label className="block font-bold text-xs text-[#0f172a] mb-1.5 flex items-center justify-between">
                <span>Descripción del trabajo realizado</span>
                <span className="text-[10px] font-normal text-[#64748b]">Opcional</span>
              </label>
              <textarea
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Detalla qué hiciste en esta sesión (e.g. maquetación de hero, diseño de copies)..."
                className="w-full bg-white border border-[#cbd5e1] p-3 rounded-xl text-xs text-[#0f172a] placeholder:text-[#7C8AA0] placeholder:font-normal focus:outline-none focus:border-[#501f92] resize-none"
              />
            </div>
          </form>
        </div>

        {/* Footer Actions */}
        <div className="p-4 sm:p-5 bg-white border-t border-[#f1f5f9] flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={guard.requestClose}
            className="px-4 py-2.5 rounded-xl text-xs font-semibold text-[#64748b] hover:bg-[#f1f5f9] cursor-pointer transition-colors"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="manual-log-form"
            disabled={!targetReady || Boolean(logDateError) || totalMinutes <= 0}
            className="px-5 py-2.5 rounded-xl bg-[#501f92] hover:bg-[#381566] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold shadow-xs cursor-pointer transition-colors"
          >
            {isCreating ? 'Crear tarea y cargar horas' : 'Cargar horas'}
          </button>
        </div>
      </div>
      {guard.dialog}
    </div>
  );
};
