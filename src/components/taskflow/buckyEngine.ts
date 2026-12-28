import { formatWorkedTime } from '../../utils/formatters';
import { ECO_EMOTION_IMAGES, EcoEmotion } from './mascot/ecoMascot';
import { ActiveTimerState, TaskItem } from './types';

// ==========================================
// 1. TIPOS INTERNOS Y VISUALES DE BUCKY
// ==========================================
//
// ⚠️ NOTA DE SEGURIDAD Y ARQUITECTURA (PRODUCCIÓN):
// El simulador BuckyLabModal y sus atajos (?buckyLab=true, Shift+Alt+B) son
// EXCLUSIVAMENTE mecanismos provisionales de desarrollo / prototipado.
// En producción, el acceso a pruebas de estados y catálogo interno DEBE
// protegerse mediante permisos reales de usuario/administrador (RBAC: e.g.
// user.role === 'admin' o permiso de sistema 'bucky_lab').
// ==========================================

export type BuckyInternalStateKey =
  | 'CRITICAL_OVERTIME'      // 1. Alerta / Desvío de horas en riesgo
  | 'ACTIVE_TIMER'           // 2. Cronómetro corriendo en tarea activa
  | 'DAY_CLOSED_SUCCESS'     // 3. Cierre exitoso de jornada / todas las tareas listas
  | 'RECENT_TASK_COMPLETED'  // 4. Micro-celebración / aplauso transitorio por tarea completada
  | 'BREAK_RECOMMENDED'      // 5. Sugerencia de bienestar y ergonomía física (no evaluación de productividad)
  | 'FIRST_VISIT_TODAY'      // 6. Saludo inicial del día
  | 'INACTIVITY_IDLE'        // 7. Pausa / estiramiento por inactividad
  | 'NORMAL_EQUILIBRIUM'     // 8. Estado base con Buzo Uhura oficial
  | 'OVERDUE_OWN_TASKS'      // Tareas propias vencidas (preocupado, nunca castigo)
  | 'OVER_CAPACITY'          // Carga del día por encima de la capacidad
  | 'NOTHING_SCHEDULED'      // Sin tareas agendadas hoy (pensativo: ¿qué adelantamos?)
  | 'LOW_TIME_LOGGED'        // Al final del día lleva menos del 80 % de su jornada registrada (triste, recordatorio)
  | 'SAD';                   // Preservado para el laboratorio / casos excepcionales

export type BuckyPose =
  | 'alert'
  | 'focus'
  | 'celebrate'
  | 'clap'
  | 'rest'
  | 'tired'
  | 'wave'
  | 'yawn'
  | 'stretch'
  | 'happy'
  | 'idle'
  | 'sad';

export interface BuckyResolvedState {
  internalKey: BuckyInternalStateKey;
  pose: BuckyPose;
  image: string;
  emotion: EcoEmotion;
  humanBadge: string;
  badgeText: string;
  badgeColor: string;
  headline: string;
  speech: string;
  description: string;
  isAlert: boolean;
  cta?: {
    label: string;
    actionType: 'notify_overtime' | 'start_break' | 'review_day' | 'log_time';
    task?: TaskItem;
  };
  soundType?: 'alert' | 'celebrate' | 'clap' | 'focus' | 'wave' | 'yawn' | 'rest' | 'pop' | 'happy';
}

export interface BuckyContext {
  loggedHoursToday: number;
  /** Registro de la semana y su meta (80 % de la capacidad neta de la semana). */
  loggedHoursWeek?: number;
  weekLogGoalHours?: number;
  targetDayHours?: number;
  assignedHoursToday?: number;
  configuredCapacityHours?: number;
  availableCapacityHours?: number;
  criticalOvertimeTasks?: TaskItem[];
  deadlineRiskTasks?: TaskItem[];
  isOverCapacity?: boolean;
  activeTimer?: ActiveTimerState | null;
  allTasksCompleted?: boolean;
  hasTasks?: boolean;
  recentTaskCompleted?: boolean;
  isBreakRecommended?: boolean;
  isFirstVisitToday?: boolean;
  isInactiveIdle?: boolean;
  hasTasksToday?: boolean;
  timeLogReminderDue?: boolean;     // Día hábil, sin ausencia y ya cerca del fin de la jornada          // ¿Tiene tareas propias agendadas hoy?
  nextTaskTitle?: string;           // Próxima tarea sugerida cuando no hay nada hoy
  hasNotifiedOvertime?: boolean;
}

// ==========================================
// 2. SINTETIZADOR WEB AUDIO PROCEDURAL & VENTANA DE SONIDO UX
// ==========================================

/**
 * Configuración UX de ventana horaria permitida para sonidos de ECO.
 * 
 * NOTA DE DISEÑO & EXPERIENCIA (UX):
 * Esta regla opera exclusivamente como protección de experiencia de usuario para evitar
 * sonidos intrusivos o inesperados fuera de una ventana horaria razonable de interacción.
 * NO representa una jornada laboral contractual de los colaboradores ni agrega nuevos
 * campos a UserProfile ni contratos con el backend.
 * 
 * Reglas de comportamiento:
 * 1. Ventana por defecto: Lunes a viernes, de 08:00 a 18:00 en zona horaria 'America/Bogota'.
 * 2. La preferencia manual del usuario tiene prioridad absoluta: si el usuario desactiva
 *    el sonido (localStorage 'orbit_bucky_muted' === 'true'), ECO nunca suena, incluso dentro de la ventana.
 * 3. Fuera de la ventana, ECO permanece visualmente activo (poses, animaciones, globos de diálogo),
 *    pero con cero audio automático, alertas ni celebraciones sonoras.
 * 4. Queda centralizada aquí para que pueda ajustarse fácilmente en el futuro sin modificar componentes.
 */
export interface BuckySoundWindowConfig {
  startHour: number;
  endHour: number;
  workingDays: number[];
  timeZone: string;
}

export const BUCKY_SOUND_WINDOW_CONFIG: BuckySoundWindowConfig = {
  startHour: 8,
  endHour: 18,
  workingDays: [1, 2, 3, 4, 5], // Lunes a Viernes (1..5)
  timeZone: 'America/Bogota', // Zona horaria explícita de operación
};

/**
 * Resuelve la hora y el día hábil en la zona horaria explícita (evita discrepancias por reloj local).
 */
export function getHourInTimeZone(date: Date = new Date(), timeZone: string = BUCKY_SOUND_WINDOW_CONFIG.timeZone): { hour: number; day: number } {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      hourCycle: 'h23',
      weekday: 'short'
    });
    const parts = formatter.formatToParts(date);
    const hourPart = parts.find((p) => p.type === 'hour')?.value;
    const weekdayPart = parts.find((p) => p.type === 'weekday')?.value;

    const dayMap: Record<string, number> = {
      Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6
    };

    const hour = hourPart !== undefined ? parseInt(hourPart, 10) : date.getHours();
    const day = weekdayPart && dayMap[weekdayPart] !== undefined ? dayMap[weekdayPart] : date.getDay();

    return { hour, day };
  } catch {
    return { hour: date.getHours(), day: date.getDay() };
  }
}

/**
 * Evalúa si la fecha/hora actual se encuentra dentro de la ventana horaria de sonido permitida.
 */
export function isWithinBuckySoundWindow(date: Date = new Date(), config: BuckySoundWindowConfig = BUCKY_SOUND_WINDOW_CONFIG): boolean {
  const { hour, day } = getHourInTimeZone(date, config.timeZone);
  if (!config.workingDays.includes(day)) {
    return false;
  }
  return hour >= config.startHour && hour < config.endHour;
}

// Alias de compatibilidad
export const isWithinWorkingHours = isWithinBuckySoundWindow;

/**
 * Determina si ECO tiene permitido emitir sonido:
 * Debe cumplirse: (1) no estar silenciado por el usuario Y (2) encontrarse dentro de la ventana UX.
 */
export function isBuckySoundAllowed(date: Date = new Date()): boolean {
  try {
    const isMuted = localStorage.getItem('orbit_bucky_muted') === 'true';
    if (isMuted) return false;
    return isWithinBuckySoundWindow(date);
  } catch {
    return false;
  }
}

export const playBuckySound = (
  type: 'feed' | 'tickle' | 'pop' | 'celebrate' | 'wave' | 'yawn' | 'stretch' | 'exercise' | 'hydrate' | 'step' | 'alert' | 'jump' | 'rest' | 'focus' | 'stand' | 'happy' | 'clap' | 'sleep' | 'sad' | 'tired'
) => {
  try {
    if (!isBuckySoundAllowed()) return;

    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();

    if (type === 'feed' || type === 'pop') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(540, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    } else if (type === 'celebrate') {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.08);
        gain.gain.setValueAtTime(0.1, ctx.currentTime + i * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + i * 0.08 + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.08);
        osc.stop(ctx.currentTime + i * 0.08 + 0.3);
      });
    } else if (type === 'clap') {
      [0, 0.09, 0.18].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(580, ctx.currentTime + offset);
        osc.frequency.exponentialRampToValueAtTime(190, ctx.currentTime + offset + 0.07);
        gain.gain.setValueAtTime(0.08, ctx.currentTime + offset);
        gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + offset + 0.08);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + offset);
        osc.stop(ctx.currentTime + offset + 0.09);
      });
    } else if (type === 'alert') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(320, ctx.currentTime);
      osc.frequency.linearRampToValueAtTime(260, ctx.currentTime + 0.25);
      gain.gain.setValueAtTime(0.07, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
    } else if (type === 'focus') {
      [440, 659.25].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.1);
        gain.gain.setValueAtTime(0.06, ctx.currentTime + i * 0.1);
        gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + i * 0.1 + 0.3);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.1);
        osc.stop(ctx.currentTime + i * 0.1 + 0.32);
      });
    } else if (type === 'wave' || type === 'happy') {
      [587.33, 880].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.12);
        gain.gain.setValueAtTime(0.08, ctx.currentTime + i * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + i * 0.12 + 0.2);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.12);
        osc.stop(ctx.currentTime + i * 0.12 + 0.22);
      });
    } else if (type === 'rest' || type === 'tired') {
      [349.23, 261.63].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.15);
        gain.gain.setValueAtTime(0.05, ctx.currentTime + i * 0.15);
        gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + i * 0.15 + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.15);
        osc.stop(ctx.currentTime + i * 0.15 + 0.38);
      });
    } else if (type === 'yawn' || type === 'stretch') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(320, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(480, ctx.currentTime + 0.25);
      osc.frequency.exponentialRampToValueAtTime(290, ctx.currentTime + 0.5);
      gain.gain.setValueAtTime(0.05, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.58);
    }
  } catch {
    // Silent fail if AudioContext is blocked by browser policy
  }
};

// ==========================================
// 3. MOTOR CENTRAL DE RESOLUCIÓN EMOCIONAL
// ==========================================
// Jerarquía estricta:
// 1. CRITICAL_OVERTIME      -> alert
// 2. ACTIVE_TIMER           -> focus
// 3. DAY_CLOSED_SUCCESS     -> celebrate
// 4. RECENT_TASK_COMPLETED  -> clap (cooldown 3.5s)
// 5. BREAK_RECOMMENDED      -> tired / rest
// 6. FIRST_VISIT_TODAY      -> wave (max 1 vez por sesión)
// 7. INACTIVITY_IDLE        -> yawn / stretch
// 8. NORMAL_EQUILIBRIUM     -> idle / happy (buzo Uhura siempre por defecto)
// *sad existe en el sistema pero NO como castigo por productividad o errores*

/** Meta mínima de horas cargadas, unificada en 80 % (07 Nov 2026), igual que la racha y el correo semanal. */
export const LOW_TIME_RATIO = 0.8;

export function resolveBuckyState(ctx: BuckyContext): BuckyResolvedState {
  // 1. ACTIVE_TIMER (Foco profundo: cronómetro activo corriendo en una tarea)
  if (ctx.activeTimer && !ctx.activeTimer.isPaused) {
    const taskName = ctx.activeTimer.taskTitle.slice(0, 28);
    return {
      internalKey: 'ACTIVE_TIMER',
      pose: 'focus',
      image: ECO_EMOTION_IMAGES.focus,
      emotion: 'focus',
      humanBadge: 'En foco',
      badgeText: 'En foco',
      badgeColor: 'bg-[#f5f3ff] text-[#501f92] border-[#ddd6fe]',
      headline: 'En concentración total 🎧',
      speech: `Construyendo con ritmo constante en "${taskName}...". ¡Cada minuto suma a la colonia!`,
      description: 'Sesión activa de cronometraje para registrar con exactitud cada avance.',
      isAlert: false,
      soundType: 'focus'
    };
  }

  // 1b. LOW_TIME_LOGGED (30 Nov 2026): al cierre de la semana, lo registrado quedó por debajo del 80 % de la
  //     capacidad neta de la semana → recordatorio. El 80 % no es un tope ni una meta diaria.
  //     Tono juguetón, nunca de castigo: invita a cargar en un minuto.
  if (ctx.timeLogReminderDue && (ctx.weekLogGoalHours ?? 0) > 0 && (ctx.loggedHoursWeek ?? 0) < (ctx.weekLogGoalHours ?? 0)) {
    const target = ctx.weekLogGoalHours ?? 0;
    const logged = ctx.loggedHoursWeek ?? 0;
    const pct = Math.round((logged / target) * 100);
    const lines = [
      `Se cierra la semana y le faltan horas por registrar 🥺 Llevas ${logged.toFixed(1)} h de ${target.toFixed(1)} h. ¿Lo cargamos en un minuto?`,
      `Psst… a tu semana le faltan horas 🥺 Vas en ${pct} % de la referencia. Cárgalas ahora y me devuelves la sonrisa.`,
      `Mi cola no se mueve hasta que la semana quede registrada 🦫💜 Llevas ${logged.toFixed(1)} h. ¿Me ayudas?`
    ];
    return {
      internalKey: 'LOW_TIME_LOGGED',
      pose: 'sad',
      image: ECO_EMOTION_IMAGES.sad,
      emotion: 'sad',
      humanBadge: 'Faltan horas por cargar',
      badgeText: 'Faltan horas',
      badgeColor: 'bg-[#f5f3ff] text-[#501f92] border-[#ddd6fe]',
      headline: 'Tu semana está a medio cargar 🥺',
      speech: lines[new Date().getDate() % lines.length],
      description: `Registro de la semana: ${logged.toFixed(1)} h de ${target.toFixed(1)} h (80 % de tu capacidad neta).`,
      isAlert: true,
      cta: { label: 'Cargar mis horas', actionType: 'log_time' },
      soundType: 'alert'
    };
  }

  // 2. CRITICAL_OVERTIME (una tarea propia superó sus horas cotizadas) → sorprendido
  if (ctx.criticalOvertimeTasks && ctx.criticalOvertimeTasks.length > 0) {
    const t = ctx.criticalOvertimeTasks[0];
    return {
      internalKey: 'CRITICAL_OVERTIME',
      pose: 'alert',
      image: ECO_EMOTION_IMAGES.surprised,
      emotion: 'surprised',
      humanBadge: 'Ojo con las horas',
      badgeText: 'Ojo con las horas',
      badgeColor: 'bg-[#fff7ed] text-[#c2410c] border-[#fed7aa]',
      headline: '¡Ojo! ⏱️',
      speech: `«${(t.title || '').slice(0, 40)}» ya pasó las horas cotizadas. Cuéntale a tu líder si necesitas más tiempo.`,
      description: 'Una de tus tareas consumió más horas de las cotizadas.',
      isAlert: true,
      cta: { label: 'Avisar a mi líder', actionType: 'notify_overtime', task: t },
      soundType: 'alert'
    };
  }

  // 2b. OVERDUE_OWN_TASKS (tareas propias vencidas) → preocupado, con tono de ayuda
  if (ctx.deadlineRiskTasks && ctx.deadlineRiskTasks.length > 0) {
    const n = ctx.deadlineRiskTasks.length;
    return {
      internalKey: 'OVERDUE_OWN_TASKS',
      pose: 'tired',
      image: ECO_EMOTION_IMAGES.worried,
      emotion: 'worried',
      humanBadge: 'Pendientes vencidos',
      badgeText: 'Pendientes vencidos',
      badgeColor: 'bg-[#fef2f2] text-[#b91c1c] border-[#fecaca]',
      headline: 'Se nos pasaron unas fechas 😟',
      speech: n === 1 ? 'Tienes 1 tarea vencida. ¿La cerramos o pedimos nueva fecha?' : `Tienes ${n} tareas vencidas. ¿Empezamos por la más antigua?`,
      description: 'Tareas propias con fecha de entrega pasada y sin cerrar.',
      isAlert: false,
      soundType: 'alert'
    };
  }

  // 3. DAY_CLOSED_SUCCESS (Todas las tareas del día listas con éxito)
  if (ctx.allTasksCompleted && (ctx.hasTasks ?? true)) {
    return {
      internalKey: 'DAY_CLOSED_SUCCESS',
      pose: 'celebrate',
      image: ECO_EMOTION_IMAGES.celebrating,
      emotion: 'celebrating',
      humanBadge: 'Día completo',
      badgeText: 'Día completo',
      badgeColor: 'bg-[#ecfdf5] text-[#059669] border-[#a7f3d0]',
      headline: '¡Listo por hoy! 🎉',
      speech: '¡Todas las metas encajadas! Cierra ECO con orgullo y ve a descansar 🛋️✨',
      description: 'Todas las piezas de hoy fueron encajadas a tiempo y con precisión.',
      isAlert: false,
      cta: {
        label: 'Revisar resumen del día',
        actionType: 'review_day'
      },
      soundType: 'celebrate'
    };
  }

  // 4. RECENT_TASK_COMPLETED (Micro-celebración transitoria tras completar una tarea)
  if (ctx.recentTaskCompleted) {
    return {
      internalKey: 'RECENT_TASK_COMPLETED',
      pose: 'clap',
      image: ECO_EMOTION_IMAGES.celebrating,
      emotion: 'celebrating',
      humanBadge: '¡Buen avance!',
      badgeText: '¡Buen avance!',
      badgeColor: 'bg-[#ecfdf5] text-[#059669] border-[#a7f3d0]',
      headline: '¡Pieza encajada! 👏',
      speech: '¡Excelente ritmo! Cada entrega acerca a la colonia a su meta 🪵💪',
      description: 'Acabas de completar una tarea clave de la jornada.',
      isAlert: false,
      soundType: 'clap'
    };
  }

  // 5. BREAK_RECOMMENDED (Sugerencia de bienestar, hidratación y ergonomía física, nunca evaluación de productividad)
  if (ctx.isBreakRecommended) {
    return {
      internalKey: 'BREAK_RECOMMENDED',
      pose: 'rest',
      image: ECO_EMOTION_IMAGES.coffee,
      emotion: 'coffee',
      humanBadge: 'Pausa de bienestar',
      badgeText: 'Pausa de bienestar',
      badgeColor: 'bg-[#f5f3ff] text-[#7c3aed] border-[#ddd6fe]',
      headline: 'Cuidemos tu bienestar ☕',
      speech: 'Tu salud y energía son lo primero. Tómate 2 minutos para estirar el cuerpo, descansar la vista y tomar agua 🌿💧',
      description: 'Sugerencia de bienestar, ergonomía física y descanso saludable. En ECO priorizamos tu salud antes que cualquier métrica.',
      isAlert: false,
      cta: {
        label: 'Iniciar pausa activa (2 min)',
        actionType: 'start_break'
      },
      soundType: 'rest'
    };
  }

  // 5b. OVER_CAPACITY (más horas planeadas hoy que capacidad) → preocupado
  if (ctx.isOverCapacity) {
    return {
      internalKey: 'OVER_CAPACITY',
      pose: 'tired',
      image: ECO_EMOTION_IMAGES.worried,
      emotion: 'worried',
      humanBadge: 'Día cargado',
      badgeText: 'Día cargado',
      badgeColor: 'bg-[#fffbeb] text-[#b45309] border-[#fde68a]',
      headline: 'Hoy viene pesado 😅',
      speech: 'Tienes más horas planeadas que tu jornada. Prioriza lo urgente y habla con tu líder si algo no alcanza.',
      description: 'La carga planificada de hoy supera tu capacidad configurada.',
      isAlert: false,
      soundType: 'alert'
    };
  }

  // 6. FIRST_VISIT_TODAY (Saludo cordial y positivo de bienvenida)
  if (ctx.isFirstVisitToday) {
    return {
      internalKey: 'FIRST_VISIT_TODAY',
      pose: 'wave',
      image: ECO_EMOTION_IMAGES.ok,
      emotion: 'ok',
      humanBadge: 'Saludo',
      badgeText: '¡Hola!',
      badgeColor: 'bg-[#f5f3ff] text-[#501f92] border-[#ddd6fe]',
      headline: '¡Hola! 👋',
      speech: '¡Hola! Todo tranquilo por aquí 🦫. Buen día, revisemos qué requiere atención.',
      description: 'Listo para acompañarte durante la jornada.',
      isAlert: false,
      soundType: 'wave'
    };
  }

  // 6b. NOTHING_SCHEDULED (sin tareas agendadas hoy) → pensativo
  if (ctx.hasTasksToday === false) {
    return {
      internalKey: 'NOTHING_SCHEDULED',
      pose: 'idle',
      image: ECO_EMOTION_IMAGES.thinking,
      emotion: 'thinking',
      humanBadge: 'Día libre de entregas',
      badgeText: 'Sin agenda hoy',
      badgeColor: 'bg-[#f5f3ff] text-[#501f92] border-[#ddd6fe]',
      headline: '¿Qué adelantamos? 🤔',
      speech: ctx.nextTaskTitle
        ? `Hoy no tienes nada agendado. Podrías adelantar «${ctx.nextTaskTitle.slice(0, 40)}».`
        : 'Hoy no tienes nada agendado. Buen momento para registrar soporte o revisar el backlog.',
      description: 'No hay tareas propias en el cronograma de hoy.',
      isAlert: false,
      soundType: 'happy'
    };
  }

  // 7. INACTIVITY_IDLE (ECO en reposo prolongado)
  if (ctx.isInactiveIdle) {
    return {
      internalKey: 'INACTIVITY_IDLE',
      pose: 'yawn',
      image: ECO_EMOTION_IMAGES.coffee,
      emotion: 'coffee',
      humanBadge: 'Tomando aire',
      badgeText: 'Tomando aire',
      badgeColor: 'bg-[#f8fafc] text-[#64748b] border-[#cbd5e1]',
      headline: 'Tomando aire 🥱',
      speech: 'Un buen castor sabe cuándo bajar el ritmo para retomar con energía 🪵✨',
      description: 'En espera de la siguiente pieza a construir.',
      isAlert: false,
      soundType: 'yawn'
    };
  }

  // 8. NORMAL_EQUILIBRIUM (Estado base por defecto: positivo, sereno, buzo oficial Uhura)
  const logged = formatWorkedTime(ctx.loggedHoursToday);
  const assigned = (ctx.assignedHoursToday ?? 4.0).toFixed(1);
  const configured = ctx.configuredCapacityHours ?? 8.0;
  const available = (ctx.availableCapacityHours ?? Math.max(0, configured - (ctx.assignedHoursToday ?? 4.0))).toFixed(1);

  return {
    internalKey: 'NORMAL_EQUILIBRIUM',
    pose: 'happy',
    image: ECO_EMOTION_IMAGES.ok,
      emotion: 'ok',
    humanBadge: 'Todo tranquilo',
    badgeText: 'Todo tranquilo',
    badgeColor: 'bg-[#f5f3ff] text-[#501f92] border-[#ddd6fe]',
    headline: 'Todo tranquilo por aquí 🦫',
    speech: '¡Hola! Todo en orden. Buen día, revisemos qué requiere atención.',
    description: `Llevas ${logged} de tiempo registrado, de ${assigned}h asignadas. Capacidad disponible: ${available}h.`,
    isAlert: false,
    soundType: 'happy'
  };
}

// ==========================================
// 4. CONTROL DE ACCESO A BUCKY LAB (DEV/ADMIN)
// ==========================================
// Protegido detrás de devMode, rol admin, feature flag o atajo Shift+Alt+B.
// Nunca expuesto visiblemente al usuario final.

export const isBuckyLabAuthorized = (): boolean => {
  try {
    if (typeof window === 'undefined') return false;
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('dev') === 'true' || urlParams.get('lab') === 'true') return true;
    if (localStorage.getItem('orbit_dev_mode') === 'true') return true;
    if ((window as unknown as { __ORBIT_DEV_MODE__?: boolean }).__ORBIT_DEV_MODE__ === true) return true;
    return false;
  } catch {
    return false;
  }
};
