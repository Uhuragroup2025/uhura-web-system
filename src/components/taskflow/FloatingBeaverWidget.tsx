import React, { useState, useEffect, useRef } from 'react';
import {
  Flame,
  Zap,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  RotateCcw,
  Heart,
  Coffee,
  CheckCircle2,
  ArrowRight,
  X,
  Award,
  GripHorizontal,
  Sparkles,
  Activity,
  Droplets,
  Copy,
  Download,
  Check,
  Compass,
  Move,
  Footprints,
  Play,
  Pause,
  Smile,
  AlertTriangle,
  Home,
  Shirt,
  AlertOctagon,
  EyeOff,
  Eye,
  Power
} from 'lucide-react';
import { OrbitView, TaskItem, ActiveTimerState, UserItem, TeamAbsenceEvent } from './types';
import { resolveBuckyState, isBuckySoundAllowed } from './buckyEngine';
import { BuckyLabModal } from './BuckyLabModal';
import { UhuraLogo } from '../ui/UhuraLogo';
import { processTeamLifeEvents, resolveBuckyTeamLifeSpeech } from './copilot/teamLifeEngine';
import { TeamLifeEventsModal } from './copilot/TeamLifeEventsModal';
import { ActiveBreakModal } from './copilot/ActiveBreakModal';
import { initialUsers, initialAbsenceEvents } from './mockData';
import { Snowfall } from './seasonal/christmasMode';
import { useMascotSkin, setMascotSkin, setSnowEnabled, mascotImage, EcoEmotion, MascotSkin, MASCOT_SKIN_LABEL, ambientMoodsFor, EcoAmbientMoodDef } from './mascot/ecoMascot';
import { isScheduledForDay, makeTaskComparator, taskScheduleDate } from './auth/taskVisibility';
import { getUserAccessLevel } from './auth/permissions';
import { isBusinessDay } from './health/projectHealthEngine';
import { makePersonMatcher, isTaskOwner } from './auth/taskVisibility';

/** Cuánto dura cada emoción antes de volver a la cara normal (ms). Las que no están no expiran: 'ok' es el estado base y 'focus' dura lo que dure el cronómetro. */
const EXPRESSION_MS: Partial<Record<EcoEmotion, number>> = {
  celebrating: 12_000,
  surprised: 45_000,
  sad: 45_000,
  worried: 30_000,
  thinking: 15_000,
  coffee: 20_000
};
/** Si el motivo de un aviso sigue vigente, ECO lo vuelve a recordar cada 30 minutos. */
const ALERT_RENUDGE_MS = 30 * 60 * 1000;

interface FloatingBeaverWidgetProps {
  loggedHoursToday: number;
  /** Horas registradas esta semana y meta de la semana (80 % de la capacidad neta). */
  loggedHoursWeek?: number;
  weekLogGoalHours?: number;
  targetDayHours?: number;
  onQuickLogHours?: (hours: number, label: string, category?: 'client' | 'internal', projectName?: string) => void;
  onNavigateToView: (view: OrbitView) => void;
  /** @deprecated la racha real vive en dayStreak.ts y se muestra en Mi Día. */
  streakDays?: number;
  /** Cierre del día con ECO */
  isDayClosedToday?: boolean;
  onOpenDayClose?: () => void;
  tasks?: TaskItem[];
  users?: UserItem[];
  absenceEvents?: TeamAbsenceEvent[];
  activeTimer?: ActiveTimerState | null;
  currentView?: OrbitView;
  onPauseResumeTimer?: () => void;
  onStopTimer?: () => void;
  onUpdateUser?: (updatedUser: UserItem) => void;
  currentUser?: UserItem;
}

export type BuckyAction =
  | 'idle'
  | 'stand'
  | 'happy'
  | 'wave'
  | 'celebrate'
  | 'motivate'
  | 'jump'
  | 'stretch'
  | 'yawn'
  | 'walk'
  | 'alert'
  | 'point'
  | 'exercise'
  | 'hydrate'
  | 'rest'
  | 'focus'
  | 'clap'
  | 'sleep'
  | 'sad'
  | 'tired';

// Sound synthesizer using Web Audio API (Zero dependencies, gentle ambient sounds)
const playChime = (type: 'feed' | 'tickle' | 'pop' | 'celebrate' | 'wave' | 'yawn' | 'stretch' | 'exercise' | 'hydrate' | 'step' | 'alert' | 'jump' | 'rest' | 'focus' | 'stand' | 'happy' | 'clap' | 'sleep' | 'sad' | 'tired') => {
  try {
    if (!isBuckySoundAllowed()) return;
    const AudioContext = window.AudioContext || (window as unknown as { webkitAudioContext: typeof window.AudioContext }).webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();

    if (type === 'feed') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.15);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.2);
    } else if (type === 'tickle') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(600, ctx.currentTime);
      osc.frequency.setValueAtTime(750, ctx.currentTime + 0.08);
      osc.frequency.setValueAtTime(900, ctx.currentTime + 0.16);
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.26);
    } else if (type === 'wave') {
      // Ascending gentle 3-tone greeting
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.08);
        gain.gain.setValueAtTime(0.08, ctx.currentTime + i * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + i * 0.08 + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.08);
        osc.stop(ctx.currentTime + i * 0.08 + 0.2);
      });
    } else if (type === 'yawn') {
      // Soft descending yawn glissando
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(260, ctx.currentTime + 0.55);
      gain.gain.setValueAtTime(0.07, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + 0.6);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.65);
    } else if (type === 'stretch') {
      // Warm chord relaxing stretch
      [392.0, 493.88, 587.33].forEach((freq) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        gain.gain.setValueAtTime(0.06, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + 0.7);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.75);
      });
    } else if (type === 'exercise') {
      // Rhythmic double bounce
      [587.33, 739.99, 587.33, 739.99].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.11);
        gain.gain.setValueAtTime(0.08, ctx.currentTime + i * 0.11);
        gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + i * 0.11 + 0.09);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.11);
        osc.stop(ctx.currentTime + i * 0.11 + 0.1);
      });
    } else if (type === 'hydrate') {
      // Water droplet pluck
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1400, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(700, ctx.currentTime + 0.12);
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
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.07);
        gain.gain.setValueAtTime(0.1, ctx.currentTime + i * 0.07);
        gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + i * 0.07 + 0.2);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.07);
        osc.stop(ctx.currentTime + i * 0.07 + 0.22);
      });
    } else if (type === 'step') {
      // Gentle soft step/footprint chime
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(320, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(180, ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.05, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.1);
    } else if (type === 'jump') {
      // Springy bouncy jump sound
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(300, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(800, ctx.currentTime + 0.2);
      gain.gain.setValueAtTime(0.09, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.24);
    } else if (type === 'alert') {
      // Subtle 2-tone curious alert sound
      [440, 554.37].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.1);
        gain.gain.setValueAtTime(0.08, ctx.currentTime + i * 0.1);
        gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + i * 0.1 + 0.15);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.1);
        osc.stop(ctx.currentTime + i * 0.1 + 0.16);
      });
    } else if (type === 'rest') {
      // Gentle warm coffee chord
      [392, 493.88, 587.33].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.08);
        gain.gain.setValueAtTime(0.06, ctx.currentTime + i * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + i * 0.08 + 0.3);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.08);
        osc.stop(ctx.currentTime + i * 0.08 + 0.32);
      });
    } else if (type === 'focus') {
      // Calming low synth hum for concentration
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      osc.frequency.linearRampToValueAtTime(330, ctx.currentTime + 0.25);
      gain.gain.setValueAtTime(0.07, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + 0.3);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.32);
    } else if (type === 'clap') {
      // 3 rhythmic cheerful applause pops
      [0, 0.1, 0.2].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(600, ctx.currentTime + offset);
        osc.frequency.exponentialRampToValueAtTime(180, ctx.currentTime + offset + 0.08);
        gain.gain.setValueAtTime(0.09, ctx.currentTime + offset);
        gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + offset + 0.09);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + offset);
        osc.stop(ctx.currentTime + offset + 0.1);
      });
    } else if (type === 'sleep') {
      // Gentle lullaby chime
      [523.25, 659.25, 587.33, 440].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.12);
        gain.gain.setValueAtTime(0.05, ctx.currentTime + i * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + i * 0.12 + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.12);
        osc.stop(ctx.currentTime + i * 0.12 + 0.38);
      });
    } else if (type === 'sad') {
      // Empathetic descending sigh
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(360, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(200, ctx.currentTime + 0.45);
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + 0.5);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.52);
    } else if (type === 'tired') {
      // Relaxed resting tone
      [330, 261.63].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.15);
        gain.gain.setValueAtTime(0.05, ctx.currentTime + i * 0.15);
        gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + i * 0.15 + 0.4);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.15);
        osc.stop(ctx.currentTime + i * 0.15 + 0.42);
      });
    }
  } catch {
    // AudioContext blocked or silent environment
  }
};

interface FloatingBeaverCoreProps extends FloatingBeaverWidgetProps {
  onPowerOff: () => void;
  greetOnMount?: boolean;
}

const FloatingBeaverCore: React.FC<FloatingBeaverCoreProps> = ({
  loggedHoursToday,
  loggedHoursWeek = 0,
  weekLogGoalHours = 0,
  targetDayHours = 8.0,
  onQuickLogHours,
  onNavigateToView,
  isDayClosedToday = false,
  onOpenDayClose,
  tasks = [],
  users,
  absenceEvents,
  activeTimer = null,
  currentView,
  onPauseResumeTimer,
  onStopTimer,
  onUpdateUser,
  currentUser,
  onPowerOff,
  greetOnMount = false
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('orbit_bucky_muted') !== 'true';
    } catch {
      return true;
    }
  });

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    try {
      localStorage.setItem('orbit_bucky_muted', String(!next));
    } catch {}
  };
  const [speechBubbleText, setSpeechBubbleText] = useState<string | null>(null);
  const [isBuckyLabOpen, setIsBuckyLabOpen] = useState(false);
  const [isTeamLifeModalOpen, setIsTeamLifeModalOpen] = useState(false);
  const [isBreakModalOpen, setIsBreakModalOpen] = useState(false);

  // Apagar la mascota: lo maneja el contenedor (FloatingBeaverWidget) para no romper el orden de hooks.
  const handleToggleBuckyPower = () => onPowerOff();
  // Apariencia de la mascota: la define system_admin para toda la organización (por defecto, Navidad).
  const { skin, snow } = useMascotSkin();
  const christmas = skin === 'christmas';
  const isSystemAdmin = currentUser ? getUserAccessLevel(currentUser) === 'system_admin' : false;

  // Procesar eventos de equipo para el copiloto humano/operativo
  const effectiveUsers = users && users.length > 0 ? users : initialUsers;
  const effectiveAbsences = absenceEvents && absenceEvents.length > 0 ? absenceEvents : initialAbsenceEvents;
  const teamLifeResult = processTeamLifeEvents(effectiveUsers, new Date(), effectiveAbsences);

  // Live timer seconds tracking
  const [liveTimerSeconds, setLiveTimerSeconds] = useState(activeTimer?.elapsedSeconds || 0);

  useEffect(() => {
    if (!activeTimer) {
      setLiveTimerSeconds(0);
      return;
    }
    setLiveTimerSeconds(activeTimer.elapsedSeconds || 0);
    if (activeTimer.isPaused) return;

    const interval = setInterval(() => {
      setLiveTimerSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [activeTimer?.taskId, activeTimer?.isPaused, activeTimer?.elapsedSeconds]);

  const formatTimerClock = (totalSec: number) => {
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    if (h > 0) {
      return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Consume Core risk events
  const coreRiskTask = tasks.find(
    (t) =>
      (t.budgetedHours && t.consumedSeconds / 3600 > t.budgetedHours) ||
      (t.priority === 'urgent' && !t.completed)
  );

  // Position state (Draggable coordinates)
  const [coords, setCoords] = useState<{ x: number; y: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{
    pointerX: number;
    pointerY: number;
    origX: number;
    origY: number;
    moved: boolean;
    pointerId?: number;
  } | null>(null);

  const [hearts, setHearts] = useState<{ id: number; x: number; y: number }[]>([]);
  const [orbsEarned, setOrbsEarned] = useState(420);
  const [isWiggling, setIsWiggling] = useState(false);
  const speechTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Lifelike Living Actions (Vida Propia) & Locomotion
  const [currentAction, setCurrentAction] = useState<BuckyAction>('idle');
  const actionTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Locomotion & Free Movement states (preserved intact)
  const [isWalking, setIsWalking] = useState(false);
  const [walkDuration, setWalkDuration] = useState(2.0);
  const [facingDirection, setFacingDirection] = useState<'left' | 'right'>('right');
  const [isFreeRoamActive, setIsFreeRoamActive] = useState(false);
  const walkTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Guided Active Break (Pausa Activa)
  const [activeBreakActive, setActiveBreakActive] = useState(false);
  const [breakStep, setBreakStep] = useState<number>(1);
  const [breakTimer, setBreakTimer] = useState<number>(30);

  // Cooldown and sound deduplication
  const hasAlertedOvertimeRef = useRef(false);

  // Resolved central ECO state
  // Contexto emocional: siempre con las tareas propias (el contenedor ya las filtró).
  const todayIsoMascot = new Date().toISOString().slice(0, 10);
  const criticalOvertimeTasks = tasks.filter(
    (t) => !t.completed && (t.budgetedHours || 0) > 0 && (t.consumedSeconds || 0) > (t.budgetedHours || 0) * 3600
  );
  const todayTasks = tasks.filter((t) => isScheduledForDay(t, todayIsoMascot));
  const overdueTasks = tasks.filter((t) => {
    const d = taskScheduleDate(t);
    return !t.completed && Boolean(d && d < todayIsoMascot);
  });
  const allTasksDone = todayTasks.length > 0 && todayTasks.every((t) => t.status === 'Done' || t.completed);
  const plannedTodayHours = todayTasks.filter((t) => !t.completed).reduce((sum, t) => sum + (t.budgetedHours || 0), 0);
  const nextTask = todayTasks.length === 0
    ? tasks.filter((t) => !t.completed).sort(makeTaskComparator(todayIsoMascot))[0]
    : undefined;
  // Recordatorio de horas: día hábil, sin ausencia hoy y desde las 4:00 p. m. (hora Colombia; 5:00 p. m. para México).
  const myAbsentToday = (absenceEvents && absenceEvents.length > 0 ? absenceEvents : initialAbsenceEvents).some(
    (a) => a.userId === currentUser?.id && a.status === 'active' && a.startDate <= todayIsoMascot && todayIsoMascot <= (a.endDate || a.startDate)
  );
  // Horario por calendario laboral (17 Nov 2026): México entra y sale una hora más tarde que
  // Colombia (9:00–19:00 hora Colombia), así que su recordatorio sale a las 5:00 p. m. hora Colombia.
  const bogotaHour = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/Bogota' }).format(new Date()));
  const reminderHourBogota = (currentUser as { workCalendar?: 'CO' | 'MX' } | undefined)?.workCalendar === 'MX' ? 17 : 16;
  // Solo al cierre de la semana (30 Nov 2026): el último día hábil de la semana (viernes, o el anterior si es festivo)
  const isLastBusinessDayOfWeek = (() => {
    const d = new Date(`${todayIsoMascot}T00:00:00Z`);
    if (!isBusinessDay(d)) return false;
    for (let k = 1; k <= 7 - d.getUTCDay(); k++) {
      const n = new Date(d); n.setUTCDate(d.getUTCDate() + k);
      if (n.getUTCDay() === 6 || n.getUTCDay() === 0) break;
      if (isBusinessDay(n)) return false;
    }
    return true;
  })();
  const timeLogReminderDue =
    Boolean(currentUser) && isLastBusinessDayOfWeek && !myAbsentToday && bogotaHour >= reminderHourBogota;

  const [isFirstVisitToday] = useState<boolean>(() => {
    try {
      const key = `eco_mascot_greeted_${todayIsoMascot}`;
      if (sessionStorage.getItem(key)) return false;
      sessionStorage.setItem(key, '1');
      return true;
    } catch {
      return false;
    }
  });

  const buckyState = resolveBuckyState({
    loggedHoursToday,
    loggedHoursWeek,
    weekLogGoalHours,
    targetDayHours,
    criticalOvertimeTasks,
    activeTimer,
    allTasksCompleted: allTasksDone,
    deadlineRiskTasks: overdueTasks,
    isOverCapacity: plannedTodayHours > targetDayHours,
    hasTasksToday: todayTasks.length > 0,
    nextTaskTitle: nextTask?.title,
    isFirstVisitToday,
    timeLogReminderDue,
    hasTasks: tasks.length > 0,
    recentTaskCompleted: currentAction === 'clap',
    isBreakRecommended: activeBreakActive ? false : undefined
  });

  const firstName = (currentUser?.name || '').trim().split(/\s+/)[0] || '';
  const firstNameSuffix = firstName ? ` ${firstName}` : '';

  // Warning & contextual alert states
  const [isAlertDismissed, setIsAlertDismissed] = useState(false);

  /**
   * Las emociones son reacciones, no estados fijos: cuando cambia el motivo (horas por cargar,
   * tarea pasada de horas, día completo…) ECO muestra la emoción un rato y vuelve a su cara
   * normal. Si el motivo de un aviso sigue vigente, lo recuerda de nuevo cada 30 minutos.
   */
  const [isExpressing, setIsExpressing] = useState(true);
  const [nudgeTick, setNudgeTick] = useState(0);
  useEffect(() => {
    setIsExpressing(true);
    setIsAlertDismissed(false); // un aviso cerrado no tapa el siguiente
    const ms = EXPRESSION_MS[buckyState.emotion];
    if (!ms) return;
    const t = setTimeout(() => setIsExpressing(false), ms);
    return () => clearTimeout(t);
  }, [coreRiskTask?.id, buckyState.internalKey, nudgeTick]);
  useEffect(() => {
    if (!buckyState.isAlert) return;
    const i = setInterval(() => setNudgeTick((n) => n + 1), ALERT_RENUDGE_MS);
    return () => clearInterval(i);
  }, [buckyState.internalKey, buckyState.isAlert]);
  const restingEmotion: EcoEmotion = isExpressing ? buckyState.emotion : 'ok';

  const isWarningActive = Boolean(buckyState.isAlert) && isExpressing;

  // Single contextual layer discipline:
  // When detailed HUD (isOpen) is visible, NO speech bubble or alert bubble is shown.
  // Otherwise, if warning is active and not dismissed, show single compact warning bubble.
  // Otherwise, show transient living speech bubble if present.
  const showAlertBubble = !isOpen && isWarningActive && !isAlertDismissed;
  const showSpeechBubble = !isOpen && !isBreakModalOpen && !showAlertBubble && Boolean(speechBubbleText);

  // ECO visible size scaling:
  // Normal state: ~115–130px visible height.
  // Expressive/warning/wave/celebrate states: ~125–140px visible height.
  const isExpandedPose =
    currentAction === 'wave' ||
    currentAction === 'celebrate' ||
    currentAction === 'jump' ||
    currentAction === 'alert' ||
    currentAction === 'motivate' ||
    isWarningActive;

  const getBeaverSizeClass = () => {
    if (isExpandedPose) {
      return 'h-[144px] sm:h-[160px]';
    }
    return 'h-[132px] sm:h-[150px]';
  };

  /**
   * ⚠️ MECANISMOS TEMPORALES DE DESARROLLO / PROTOTIPADO:
   * Los atajos 'Shift + Alt + B' y '?buckyLab=true' son exclusivamente provisionales.
   * En producción, BuckyLabModal DEBE protegerse con autenticación y permisos reales
   * de usuario/administrador (RBAC: e.g. user.role === 'admin' o permiso 'taskflow:bucky_lab').
   * En el build final de producción, estos listeners públicos deben quedar desactivados.
   */
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.shiftKey && e.altKey && (e.key === 'B' || e.key === 'b')) {
        setIsBuckyLabOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    try {
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get('buckyLab') === 'true' || urlParams.get('dev') === 'true') {
        setIsBuckyLabOpen(true);
      }
    } catch {}

    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const percent = Math.min(100, Math.round((loggedHoursToday / targetDayHours) * 100));

  // Bounds and clamping helpers for ECO
  const BUCKY_W = 120;
  const BUCKY_H = 130;
  const clampX = (x: number) => {
    if (typeof window === 'undefined') return x;
    return Math.max(12, Math.min(window.innerWidth - BUCKY_W - 12, x));
  };
  const clampY = (y: number) => {
    if (typeof window === 'undefined') return y;
    return Math.max(12, Math.min(window.innerHeight - BUCKY_H - 12, y));
  };

  // Initialize and load saved position for this session
  useEffect(() => {
    try {
      const sessionSaved = sessionStorage.getItem('orbit_bucky_session_pos');
      if (sessionSaved) {
        const parsed = JSON.parse(sessionSaved);
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
          setCoords({ x: clampX(parsed.x), y: clampY(parsed.y) });
          return;
        }
      }
    } catch {
      // Ignore
    }

    // Default position: Bottom Right
    const defaultX = clampX(window.innerWidth - 150);
    const defaultY = clampY(window.innerHeight - 170);
    setCoords({ x: defaultX, y: defaultY });
  }, []);

  // Window resize handler to keep within bounds
  useEffect(() => {
    const handleResize = () => {
      setCoords((prev) => {
        if (!prev) return null;
        return {
          x: clampX(prev.x),
          y: clampY(prev.y)
        };
      });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Trigger specific living action (Vida Propia & 10 Poses)
  const triggerLivingAction = (action: BuckyAction, customText?: string) => {
    if (actionTimeoutRef.current) clearTimeout(actionTimeoutRef.current);
    if (speechTimeoutRef.current) clearTimeout(speechTimeoutRef.current);

    setCurrentAction(action);
    if (soundEnabled && action !== 'idle') {
      if (action === 'jump') playChime('jump');
      else if (action === 'alert') playChime('alert');
      else if (action === 'walk') playChime('step');
      else playChime(action as any);
    }

    let phrase = customText;
    let duration = 3000;

    switch (action) {
      case 'wave':
        phrase = phrase || `¡Hola${firstNameSuffix}! 👋 ¡Qué gusto verte! ¿En qué construimos hoy?`;
        duration = 2600;
        break;
      case 'celebrate':
        phrase = phrase || '¡Bravo! 👏 ¡Gran avance en el sprint! ¡La colonia Uhura celebra!';
        duration = 3000;
        break;
      case 'motivate':
        phrase = phrase || '¡Vamos con todo! 💪 ¡Un último esfuerzo y dejamos la represa sólida!';
        duration = 2800;
        break;
      case 'jump':
        phrase = phrase || '¡Yuuuupi! 🦫✨ ¡Salto de alegría por el buen ritmo de trabajo!';
        duration = 2400;
        break;
      case 'yawn':
        phrase = phrase || '*Uaaaah*... ¡Qué rico bostezo! 🥱 Un sorbito de café y listos ☕';
        duration = 2600;
        break;
      case 'stretch':
        phrase = phrase || '¡Uff, qué delicia de estirón! 🧘‍♀️ Estira los brazos hacia el cielo tú también.';
        duration = 2400;
        break;
      case 'exercise':
        phrase = phrase || '¡Pausa activa relámpago! 🏃‍♂️ Mueve los hombros en círculos 3 veces hacia atrás.';
        duration = 3200;
        break;
      case 'hydrate':
        phrase = phrase || '¡Hora de un trago de agua fresca! 💧 La mente hidratada rinde un 30% más.';
        duration = 3000;
        break;
      case 'walk':
        phrase = phrase || '¡De paseo por el sistema ECO! 🚶‍♂️ Caminando con energía.';
        duration = 2600;
        break;
      case 'alert':
        phrase = phrase || `¡Atención${firstNameSuffix}! ⚠️ Revisemos que todas las horas queden bien registradas.`;
        duration = 3200;
        break;
      case 'point':
        phrase = phrase || '¡Mira esa tarea importante! 👉 ¡Completémosla juntos!';
        duration = 2800;
        break;
      default:
        phrase = phrase || '¡Todo listo en la nave ECO!';
        duration = 2000;
    }

    setSpeechBubbleText(phrase);

    actionTimeoutRef.current = setTimeout(() => {
      setCurrentAction('idle');
    }, duration);

    speechTimeoutRef.current = setTimeout(() => {
      setSpeechBubbleText(null);
    }, 5000);
  };

  // Autonomous / Free Locomotion walking function
  const walkTo = (targetX: number, targetY: number, customText?: string, nextAction?: BuckyAction) => {
    if (!coords) return;
    if (walkTimeoutRef.current) clearTimeout(walkTimeoutRef.current);
    if (actionTimeoutRef.current) clearTimeout(actionTimeoutRef.current);

    const clampedX = clampX(targetX);
    const clampedY = clampY(targetY);

    const dx = clampedX - coords.x;
    const dy = clampedY - coords.y;
    const distance = Math.sqrt(dx * dx + dy * dy);

    if (distance < 15) {
      if (customText) setSpeechBubbleText(customText);
      return;
    }

    // Orient facing direction
    if (dx < -8) {
      setFacingDirection('left');
    } else if (dx > 8) {
      setFacingDirection('right');
    }

    // Dynamic duration based on distance
    const durationSec = Math.max(1.3, Math.min(3.2, distance / 220));
    setWalkDuration(durationSec);
    setIsWalking(true);
    setCurrentAction('walk');
    if (soundEnabled) playChime('step');

    setSpeechBubbleText(customText || '¡En marcha! Explorando libremente la pantalla... 🐾');

    // Initiate CSS transition movement
    setCoords({ x: clampedX, y: clampedY });

    walkTimeoutRef.current = setTimeout(() => {
      setIsWalking(false);
      const arrivalAction = nextAction || 'wave';
      setCurrentAction(arrivalAction);
      if (soundEnabled) playChime(arrivalAction === 'wave' ? 'wave' : 'celebrate');
      setSpeechBubbleText(customText || '¡Llegué a explorar este rincón! 🗺️✨');

      localStorage.setItem('orbit_bucky_position', JSON.stringify({ x: clampedX, y: clampedY }));

      actionTimeoutRef.current = setTimeout(() => {
        setCurrentAction('idle');
      }, 2600);
    }, durationSec * 1000);
  };

  // Fast locomotion triggers
  const handleRandomRoam = () => {
    const marginX = 50;
    const maxX = window.innerWidth - 180;
    const minY = Math.max(70, window.innerHeight - 340);
    const maxY = Math.max(90, window.innerHeight - 210);

    const randomX = Math.floor(Math.random() * (maxX - marginX)) + marginX;
    const randomY = Math.floor(Math.random() * (maxY - minY)) + minY;
    walkTo(randomX, randomY, '¡Saliendo a explorar la pantalla! 🦫🐾', 'celebrate');
  };

  const handleWalkToCenter = () => {
    const centerX = Math.max(20, Math.floor(window.innerWidth / 2 - 65));
    const centerY = Math.max(50, Math.floor(window.innerHeight - 240));
    walkTo(centerX, centerY, '¡Aquí en el centro listo para construir contigo! 🚀', 'motivate');
  };

  const handleReturnHome = () => {
    const defaultX = Math.max(12, window.innerWidth - 175);
    const defaultY = Math.max(12, window.innerHeight - 240);
    walkTo(defaultX, defaultY, '¡De vuelta a mi estación base! 🏠', 'wave');
  };

  // Autonomous Free Roam Loop (Paseo libre periódico si el usuario lo activa)
  useEffect(() => {
    if (!isFreeRoamActive) return;

    const roamInterval = setInterval(() => {
      if (isDragging || isWalking || isOpen || activeBreakActive) return;

      const marginX = 50;
      const maxX = window.innerWidth - 180;
      const minY = Math.max(70, window.innerHeight - 340);
      const maxY = Math.max(90, window.innerHeight - 210);

      const randomX = Math.floor(Math.random() * (maxX - marginX)) + marginX;
      const randomY = Math.floor(Math.random() * (maxY - minY)) + minY;

      const roamPhrases = [
        '¡Explorando la nave ECO! 🚀',
        '¡Paseo libre para estirar las patitas! 🐾',
        '¡Supervisando el flujo de trabajo en Uhura! 🦫',
        '¡Qué buen ritmo llevamos hoy! 🌟',
        '¡Caminando con energía por el sistema! 🚶‍♂️'
      ];
      const phrase = roamPhrases[Math.floor(Math.random() * roamPhrases.length)];

      walkTo(randomX, randomY, phrase, 'wave');
    }, 19000);

    return () => clearInterval(roamInterval);
  }, [isFreeRoamActive, isDragging, isWalking, isOpen, activeBreakActive, coords]);

  // Event listener for global ECO Habitat reactions
  useEffect(() => {
    const handleMascotReaction = (e: Event) => {
      const customEvent = e as CustomEvent<{ action: BuckyAction; phrase: string }>;
      if (customEvent.detail?.action) {
        triggerLivingAction(customEvent.detail.action, customEvent.detail.phrase);
      }
    };
    window.addEventListener('orbit-mascot-reaction', handleMascotReaction);
    return () => window.removeEventListener('orbit-mascot-reaction', handleMascotReaction);
  }, []);

  // Initial cheerful greeting when component mounts (with once-per-session cooldown)
  useEffect(() => {
    const hasGreeted = sessionStorage.getItem('orbit_bucky_greeted');
    if (!hasGreeted) {
      sessionStorage.setItem('orbit_bucky_greeted', 'true');
      const timer = setTimeout(() => {
        triggerLivingAction('wave', `¡Hola${firstNameSuffix}! 👋 Todo tranquilo por aquí.`);
      }, 1200);
      return () => clearTimeout(timer);
    }
  }, []);

  // Moods de ambiente: cada persona los ve en momentos aleatorios distintos (no a todos a la vez).
  // Primero entre 2 y 6 min tras entrar; luego cada 6 a 18 min. Solo si ECO está en reposo.
  const [ambientMood, setAmbientMood] = useState<EcoAmbientMoodDef | null>(null);
  const ambientAllowedRef = useRef(false);
  ambientAllowedRef.current =
    !isOpen && !isDragging && !isBreakModalOpen && !activeTimer && currentAction === 'idle' && !isWarningActive && !speechBubbleText;
  const lastAmbientRef = useRef<string | null>(null);
  useEffect(() => {
    let next: ReturnType<typeof setTimeout>;
    let hide: ReturnType<typeof setTimeout>;
    // Solo desarrollo: ?ecoMoods=fast acelera la rotación (segundos) para revisarla en el prototipo.
    let fast = false;
    try {
      fast = new URLSearchParams(window.location.search).get('ecoMoods') === 'fast';
    } catch {}
    const minutes = (min: number, max: number) => (min + Math.random() * (max - min)) * (fast ? 2_000 : 60_000);
    const schedule = (first: boolean) => {
      next = setTimeout(fire, first ? minutes(2, 6) : minutes(6, 18));
    };
    const fire = () => {
      const options = ambientMoodsFor(skin).filter((m) => m.id !== lastAmbientRef.current);
      if (ambientAllowedRef.current && options.length > 0) {
        const mood = options[Math.floor(Math.random() * options.length)];
        lastAmbientRef.current = mood.id;
        const line = mood.lines.length > 0 ? mood.lines[Math.floor(Math.random() * mood.lines.length)] : null;
        setAmbientMood(mood);
        if (line) setSpeechBubbleText(line);
        hide = setTimeout(() => {
          setAmbientMood(null);
          if (line) setSpeechBubbleText((prev) => (prev === line ? null : prev));
        }, line ? 12_000 : 8_000);
      }
      schedule(false);
    };
    schedule(true);
    return () => {
      clearTimeout(next);
      clearTimeout(hide);
    };
  }, [skin]);
  // Si algo más importante aparece (aviso, ventana, cronómetro), el mood se retira enseguida.
  useEffect(() => {
    if (ambientMood && (isOpen || isWarningActive || activeTimer || isBreakModalOpen || isDragging)) setAmbientMood(null);
  }, [ambientMood, isOpen, isWarningActive, activeTimer, isBreakModalOpen, isDragging]);

  // «¿Cerramos el día?»: en día hábil, desde las 5:00 p. m., si la persona no ha cerrado su día.
  // Una vez por día; solo cuando ECO está en reposo (no interrumpe avisos, ventanas ni cronómetro).
  const [showDayCloseNudge, setShowDayCloseNudge] = useState(false);
  useEffect(() => {
    if (!onOpenDayClose || isDayClosedToday) {
      setShowDayCloseNudge(false);
      return;
    }
    const check = () => {
      const now = new Date();
      const iso = todayIsoMascot;
      const key = `eco_dayclose_nudge_${currentUser?.id || 'anon'}_${iso}`;
      let shown = false;
      try {
        shown = Boolean(localStorage.getItem(key));
      } catch {}
      if (shown || now.getHours() < 17 || !isBusinessDay(new Date(`${iso}T00:00:00Z`)) || myAbsentToday) return;
      if (!ambientAllowedRef.current) return;
      try {
        localStorage.setItem(key, '1');
      } catch {}
      setShowDayCloseNudge(true);
      if (soundEnabled) playChime('wave');
    };
    check();
    const i = setInterval(check, 60_000);
    return () => clearInterval(i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDayClosedToday, onOpenDayClose, currentUser?.id, todayIsoMascot]);

  // Guided Active Break (Pausa Activa) countdown timer
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (activeBreakActive && breakTimer > 0) {
      timer = setTimeout(() => {
        setBreakTimer((prev) => prev - 1);

        if (breakTimer === 21) {
          setBreakStep(2);
          triggerLivingAction('stretch', 'Paso 2: Gira el cuello suavemente de lado a lado 🧘');
        } else if (breakTimer === 11) {
          setBreakStep(3);
          triggerLivingAction('wave', 'Paso 3: Parpadea y mira un punto lejano 20 seg para descansar la vista 👀');
        }
      }, 1000);
    } else if (activeBreakActive && breakTimer === 0) {
      setActiveBreakActive(false);
      setOrbsEarned((prev) => prev + 25);
      if (soundEnabled) playChime('celebrate');
      setSpeechBubbleText('🎉 ¡Pausa activa completada! Regresamos con la mente al 100% (+25 Orbs ✨)');
    }
    return () => clearTimeout(timer);
  }, [activeBreakActive, breakTimer]);

  const startActiveBreak = () => {
    setActiveBreakActive(true);
    setBreakTimer(30);
    setBreakStep(1);
    triggerLivingAction('exercise', 'Paso 1: Mueve los hombros en círculos hacia atrás 3 veces 🙆‍♀️');
  };

  // Check balance and state: deduplicated alert and celebrate
  useEffect(() => {
    if (criticalOvertimeTasks.length > 0 || loggedHoursToday > 8.5) {
      if (!hasAlertedOvertimeRef.current) {
        hasAlertedOvertimeRef.current = true;
        triggerLivingAction('alert', buckyState.speech);
      }
    } else {
      hasAlertedOvertimeRef.current = false;
    }
  }, [criticalOvertimeTasks.length, loggedHoursToday, buckyState.speech]);

  const handleTickle = () => {
    if (soundEnabled) playChime('tickle');
    setIsWiggling(true);
    setOrbsEarned((prev) => prev + 1);
    const newHeart = { id: Date.now(), x: Math.random() * 40 - 20, y: -20 };
    setHearts((prev) => [...prev, newHeart]);
    setTimeout(() => {
      setHearts((prev) => prev.filter((h) => h.id !== newHeart.id));
    }, 1200);
    setTimeout(() => setIsWiggling(false), 600);
    setSpeechBubbleText(`¡Gracias${firstNameSuffix}! Me da ánimo para seguir acompañándote en la colonia.`);
  };

  const handleFeedHours = (hours: number, label: string) => {
    if (soundEnabled) playChime('feed');
    onQuickLogHours?.(hours, label, 'internal', 'Uhura Group');
    setIsWiggling(true);
    setTimeout(() => setIsWiggling(false), 600);
    triggerLivingAction('stretch', `Acomodando pieza en el hábitat... +${hours}h de recurso registrado 🪵`);
  };

  // Drag handlers (Pointer events) — strictly on ECO character
  const handlePointerDown = (e: React.PointerEvent) => {
    // Only primary button
    if (e.button !== 0) return;
    if (isWalking && walkTimeoutRef.current) {
      clearTimeout(walkTimeoutRef.current);
      setIsWalking(false);
    }

    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    const curX = coords ? coords.x : (typeof window !== 'undefined' ? window.innerWidth - 150 : 1000);
    const curY = coords ? coords.y : (typeof window !== 'undefined' ? window.innerHeight - 170 : 700);

    dragStartRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      origX: curX,
      origY: curY,
      moved: false,
      pointerId: e.pointerId
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.pointerX;
    const dy = e.clientY - dragStartRef.current.pointerY;

    // Threshold of 5px to reliably distinguish drag from click
    if (!dragStartRef.current.moved && (Math.abs(dx) > 5 || Math.abs(dy) > 5)) {
      dragStartRef.current.moved = true;
      setIsDragging(true);
      setCurrentAction('jump');

      if (dx < -4) setFacingDirection('left');
      else if (dx > 4) setFacingDirection('right');
    }

    if (dragStartRef.current.moved) {
      const nextX = clampX(dragStartRef.current.origX + dx);
      const nextY = clampY(dragStartRef.current.origY + dy);
      setCoords({ x: nextX, y: nextY });
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (!dragStartRef.current) return;
    try {
      if (dragStartRef.current.pointerId !== undefined) {
        (e.currentTarget as HTMLElement).releasePointerCapture(dragStartRef.current.pointerId);
      }
    } catch {
      // Ignore
    }

    const wasMoved = dragStartRef.current.moved;
    dragStartRef.current = null;
    setIsDragging(false);

    if (wasMoved && coords) {
      // Finished dragging: save position for the session quietly (no jump, no annoying text)
      sessionStorage.setItem('orbit_bucky_session_pos', JSON.stringify(coords));
      setCurrentAction('idle');
    } else {
      // Normal click: toggle popover cleanly + adopt dynamic focused mood
      const nextOpen = !isOpen;
      setIsOpen(nextOpen);
      if (nextOpen) {
        setSpeechBubbleText(null);
        setCurrentAction('focus'); // Cara de concentrado / pensativo
        if (soundEnabled) playChime('focus');
      } else {
        setCurrentAction('idle');
      }
    }
  };

  const handlePointerCancel = (e: React.PointerEvent) => {
    if (!dragStartRef.current) return;
    try {
      if (dragStartRef.current.pointerId !== undefined) {
        (e.currentTarget as HTMLElement).releasePointerCapture(dragStartRef.current.pointerId);
      }
    } catch {
      // Ignore
    }
    dragStartRef.current = null;
    setIsDragging(false);
  };

  const handleResetPosition = () => {
    const defaultX = clampX(window.innerWidth - 150);
    const defaultY = clampY(window.innerHeight - 170);
    const newPos = { x: defaultX, y: defaultY };
    setCoords(newPos);
    sessionStorage.setItem('orbit_bucky_session_pos', JSON.stringify(newPos));
  };

  // SMART NON-OVERLAPPING & VIEWPORT-CONSTRAINED PLACEMENT FOR THE POPOVER
  // Automatically repositions based on ECO's position:
  // - If ECO is near the right edge -> opens to the left
  // - If ECO is near the left edge -> opens to the right
  // - If ECO is near the bottom edge -> opens upwards (anchored with bottom)
  // - If ECO is near the top edge -> opens downwards (anchored with top)
  // - Always guarantees 100% inside viewport with dynamic maxHeight & overflow-y-auto
  const getPopoverStyle = (): React.CSSProperties => {
    if (typeof window === 'undefined') return {};
    const winW = window.innerWidth;
    const winH = window.innerHeight;
    const PANEL_WIDTH = Math.min(320, winW - 32);
    const GAP = 12;

    const curX = coords ? coords.x : winW - 150;
    const curY = coords ? coords.y : winH - 170;

    // 1. Horizontal: left or right of ECO
    let left: number;
    const spaceOnRight = winW - (curX + BUCKY_W);
    const spaceOnLeft = curX;

    if (spaceOnLeft >= PANEL_WIDTH + GAP + 16 && spaceOnRight < PANEL_WIDTH + GAP + 16) {
      // Near right -> open to LEFT
      left = curX - GAP - PANEL_WIDTH;
    } else if (spaceOnRight >= PANEL_WIDTH + GAP + 16) {
      // Open to RIGHT
      left = curX + BUCKY_W + GAP;
    } else if (spaceOnLeft >= PANEL_WIDTH + GAP + 16) {
      // Open to LEFT
      left = curX - GAP - PANEL_WIDTH;
    } else {
      // Mobile / narrow screen fallback: clamp within viewport
      left = Math.max(16, Math.min(winW - PANEL_WIDTH - 16, curX - (PANEL_WIDTH - BUCKY_W) / 2));
    }

    // 2. Vertical: open upwards if in lower half, downwards if in upper half
    let top: number | undefined = undefined;
    let bottom: number | undefined = undefined;
    let maxHeight: string;

    if (curY > winH / 2) {
      // Near bottom -> open upwards, anchor from bottom
      const bottomDist = Math.max(16, winH - (curY + BUCKY_H));
      bottom = bottomDist;
      maxHeight = `calc(100vh - ${bottomDist + 24}px)`;
    } else {
      // Near top -> open downwards, anchor from top
      const topDist = Math.max(16, curY);
      top = topDist;
      maxHeight = `calc(100vh - ${topDist + 24}px)`;
    }

    return {
      position: 'fixed',
      left: `${left}px`,
      top: top !== undefined ? `${top}px` : undefined,
      bottom: bottom !== undefined ? `${bottom}px` : undefined,
      width: `${PANEL_WIDTH}px`,
      maxHeight,
      zIndex: 55,
    };
  };

  // Active cutout image based on state and poses
  // Reacciones transitorias → emoción; en reposo, la emoción que resuelve el motor según el día.
  const ACTION_EMOTION: Partial<Record<BuckyAction, EcoEmotion>> = {
    stand: 'ok', happy: 'ok', wave: 'ok', walk: 'ok',
    celebrate: 'celebrating', jump: 'celebrating', motivate: 'celebrating', clap: 'celebrating',
    alert: 'surprised', sad: 'sad',
    rest: 'coffee', sleep: 'coffee', tired: 'worried', yawn: 'coffee', stretch: 'coffee', hydrate: 'coffee', exercise: 'coffee',
    point: 'focus', focus: 'focus'
  };
  const getCurrentBeaverImage = () => {
    if (isDragging) return mascotImage('celebrating', skin);
    if (isWalking) return mascotImage('ok', skin);
    const transient = currentAction !== 'idle' ? ACTION_EMOTION[currentAction] : undefined;
    if (transient) return mascotImage(transient, skin);
    if (ambientMood?.image[skin]) return ambientMood.image[skin] as string;
    return mascotImage(restingEmotion, skin);
  };

  // Animation class based on current lifelike action
  const getActionAnimationClass = () => {
    if (isDragging) return 'scale-105';
    if (isWalking) return 'animate-beaver-walk';

    if (currentAction !== 'idle') {
      switch (currentAction) {
        case 'walk':
          return 'animate-beaver-walk';
        case 'wave':
          return 'animate-beaver-wave';
        case 'jump':
        case 'celebrate':
        case 'clap':
          return 'animate-beaver-jump';
        case 'exercise':
          return 'animate-beaver-exercise';
        default:
          return '';
      }
    }

    // Default: quietico! (calm, steady, without disruptive jumping or bouncing)
    return '';
  };

  // Status emoji badge floating beside his ear during actions
  const getActionEmojiBadge = () => {
    if (isWalking) return '🐾';
    if (isDragging) return '🪂';
    switch (currentAction) {
      case 'walk':
        return '🚶‍♂️';
      case 'jump':
        return '✨';
      case 'celebrate':
        return '🎉';
      case 'clap':
        return '👏';
      case 'motivate':
        return '💪';
      case 'wave':
        return '👋';
      case 'alert':
        return '⚠️';
      case 'sad':
        return '🥺';
      case 'point':
        return '👉';
      case 'yawn':
        return '🥱';
      case 'tired':
        return '😮‍💨';
      case 'sleep':
        return '💤';
      case 'stretch':
        return '🧘';
      case 'exercise':
        return '🏃';
      case 'hydrate':
        return '💧';
      default:
        return null;
    }
  };

  const curX = coords ? coords.x : (typeof window !== 'undefined' ? window.innerWidth - 150 : 1000);
  const curY = coords ? coords.y : (typeof window !== 'undefined' ? window.innerHeight - 170 : 700);

  const isNearRight = curX > (typeof window !== 'undefined' ? window.innerWidth / 2 : 500);
  const isNearTop = curY < 140;

  const bubblePositionClass = isNearTop
    ? `top-[calc(100%+12px)] ${isNearRight ? 'right-0' : 'left-0'}`
    : `bottom-[calc(100%+12px)] ${isNearRight ? 'right-0' : 'left-0'}`;

  // Al reactivar la mascota: sale saludando
  useEffect(() => {
    if (!greetOnMount) return;
    setCurrentAction('wave');
    setSpeechBubbleText('¡Hola! 👋 ¡Qué gusto volver a verte! Todo tranquilo por aquí');
    if (soundEnabled) playChime('wave');
    const t = setTimeout(() => {
      setSpeechBubbleText(null);
      setCurrentAction('idle');
    }, 4000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleChangeSkin = (next: MascotSkin) => {
    if (!isSystemAdmin || next === skin) return;
    setMascotSkin(next);
    setIsOpen(false);
    setCurrentAction(next === 'christmas' ? 'celebrate' : 'wave');
    setSpeechBubbleText(next === 'christmas' ? '¡Jo, jo, jo! 🎄 ¡Felices fiestas, equipo!' : 'Guardamos las luces hasta el próximo diciembre ✨');
    if (soundEnabled) playChime(next === 'christmas' ? 'celebrate' : 'wave');
    setTimeout(() => {
      setSpeechBubbleText(null);
      setCurrentAction('idle');
    }, 3500);
  };

  return (
    <>
      {christmas && snow && <Snowfall />}
      {/* 1. BUCKY CHARACTER & COMPACT BUBBLE (DRAGGABLE ONLY ON CHARACTER) */}
      <div
        className="fixed z-45 font-sans select-none pointer-events-auto"
        style={{
          left: `${curX}px`,
          top: `${curY}px`,
        }}
      >
        <div className="relative flex flex-col items-end">
          {/* 1. SINGLE COMPACT CONTEXTUAL BUBBLE (STRICTLY MUTUALLY EXCLUSIVE WITH DETAILED POPOVER) */}
          {showAlertBubble && (
            <div className={`absolute ${bubblePositionClass} z-50 w-[260px] max-w-[280px] bg-[#140b24]/95 text-white p-3 rounded-2xl shadow-2xl border border-[#f59e0b]/60 text-xs animate-in zoom-in-95 duration-150 backdrop-blur-md`}>
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-[#f59e0b] font-bold text-[11px]">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{buckyState.internalKey === 'LOW_TIME_LOGGED' ? 'Un favorcito 🥺' : `Ojo, ${(currentUser?.name || '').split(' ')[0] || 'equipo'} 👀`}</span>
                  </div>
                  <p className="text-[#f1f5f9] text-[11px] leading-relaxed">
                    {buckyState.speech}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAlertDismissed(true)}
                  className="text-white/40 hover:text-white cursor-pointer p-0.5 shrink-0"
                  title="Cerrar aviso"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
              <div className="mt-2.5 pt-2 border-t border-white/10 flex items-center justify-between text-[10px]">
                <button
                  type="button"
                  onClick={() => {
                    onNavigateToView('mi-dia');
                    setIsAlertDismissed(true);
                  }}
                  className="text-[#d4ff4a] hover:underline font-bold cursor-pointer"
                >
                  {buckyState.cta?.actionType === 'log_time' ? 'Cargar mis horas →' : 'Ver tareas afectadas →'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsAlertDismissed(true)}
                  className="text-white/50 hover:text-white cursor-pointer"
                >
                  {buckyState.cta?.actionType === 'log_time' ? 'Más tarde' : 'Entendido'}
                </button>
              </div>
            </div>
          )}

          {showSpeechBubble && !showDayCloseNudge && (
            <div className={`absolute ${bubblePositionClass} z-50 w-[240px] max-w-[260px] bg-[#140b24]/95 text-white p-3 rounded-2xl shadow-2xl border border-[#8a4dff]/50 text-xs animate-in zoom-in-95 duration-150 backdrop-blur-md`}>
              <div className="flex items-start justify-between gap-2">
                <p className="text-[#f1f5f9] text-[11px] leading-relaxed">
                  {speechBubbleText}
                </p>
                <button
                  type="button"
                  onClick={() => setSpeechBubbleText(null)}
                  className="text-white/40 hover:text-white cursor-pointer p-0.5 shrink-0"
                  title="Cerrar"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}

          {showDayCloseNudge && !isOpen && !showAlertBubble && (
            <div className={`absolute ${bubblePositionClass} z-50 w-[250px] bg-[#140b24]/95 text-white p-3 rounded-2xl shadow-2xl border border-[#8a4dff]/50 text-xs animate-in zoom-in-95 duration-150 backdrop-blur-md`}>
              <div className="flex items-start justify-between gap-2">
                <p className="text-[#f1f5f9] text-[11px] leading-relaxed">
                  ¿Cerramos el día{firstNameSuffix}? 🌙 Te muestro lo que registraste y confirmas en un minuto.
                </p>
                <button type="button" onClick={() => setShowDayCloseNudge(false)} className="text-white/40 hover:text-white cursor-pointer p-0.5 shrink-0" aria-label="Más tarde">
                  <X className="w-3 h-3" />
                </button>
              </div>
              <div className="mt-2.5 pt-2 border-t border-white/10 flex items-center justify-between text-[10px]">
                <button
                  type="button"
                  onClick={() => {
                    setShowDayCloseNudge(false);
                    onOpenDayClose?.();
                  }}
                  className="text-[#d4ff4a] hover:underline font-bold cursor-pointer"
                >
                  Cerrar mi día →
                </button>
                <button type="button" onClick={() => setShowDayCloseNudge(false)} className="text-white/50 hover:text-white cursor-pointer">
                  Más tarde
                </button>
              </div>
            </div>
          )}

          {/* MODE 1: ACTIVE TIMER WITH LOOSE BUCKY */}
          {activeTimer ? (
            <div className="flex items-end gap-3 animate-in fade-in slide-in-from-bottom-2 duration-150">
              {/* Detached floating timer pill */}
              <div className="flex items-center gap-2.5 bg-[#0d0718]/95 border border-[#8a4dff]/60 shadow-2xl rounded-2xl p-2 px-3 backdrop-blur-md mb-2">
                <span className="w-2 h-2 rounded-full bg-[#10b981] animate-ping shrink-0" />
                <div className="min-w-0 max-w-[140px] sm:max-w-[180px]">
                  <span className="text-[9px] uppercase font-bold text-[#d4ff4a] tracking-wider block truncate">
                    {activeTimer.projectName || 'En Curso'}
                  </span>
                  <p className="text-xs font-bold text-white truncate" title={activeTimer.taskTitle}>
                    {activeTimer.taskTitle}
                  </p>
                  <p className="text-[11px] font-mono font-black text-[#c9b7ff]">
                    {formatTimerClock(liveTimerSeconds)}
                  </p>
                </div>

                {/* Timer Controls */}
                <div className="flex items-center gap-1 pl-2 border-l border-[#261845]">
                  {onPauseResumeTimer && (
                    <button
                      type="button"
                      onClick={onPauseResumeTimer}
                      className="p-1.5 rounded-lg bg-[#261845] hover:bg-[#362160] text-[#c9b7ff] hover:text-white transition-colors cursor-pointer"
                      title={!activeTimer.isPaused ? 'Pausar cronómetro' : 'Reanudar cronómetro'}
                    >
                      {!activeTimer.isPaused ? (
                        <Pause className="w-3 h-3" />
                      ) : (
                        <Play className="w-3 h-3 text-[#d4ff4a]" />
                      )}
                    </button>
                  )}
                  {onStopTimer && (
                    <button
                      type="button"
                      onClick={onStopTimer}
                      className="p-1.5 rounded-lg bg-[#ef4444]/20 hover:bg-[#ef4444]/30 text-[#fca5a5] hover:text-white transition-colors cursor-pointer"
                      title="Detener cronómetro y registrar horas"
                    >
                      <CheckCircle2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              {/* ECO Himself: Loose Character in Focus Mode (Draggable) */}
              <button
                type="button"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerCancel}
                className="relative cursor-grab active:cursor-grabbing touch-none transition-transform duration-200 hover:scale-105 active:scale-95 focus:outline-none select-none"
                title="Arrastra a ECO para moverlo • Clic para opciones"
              >
                <img
                  src={mascotImage('focus', skin)}
                  alt="ECO en foco"
                  className={`w-auto ${getBeaverSizeClass()} object-contain drop-shadow-[0_12px_28px_rgba(0,0,0,0.55)] select-none pointer-events-none transition-all duration-300`}
                />
                <div className="absolute top-1 right-2 w-3.5 h-3.5 rounded-full bg-[#10b981] animate-ping" />
              </button>
            </div>
          ) : (
            /* MODE 2: LOOSE FLOATING CHARACTER (NO CARD, NO CAPSULE, NO PANEL - DRAGGABLE) */
            <div className="relative">
              <button
                type="button"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerCancel}
                className={`relative cursor-grab active:cursor-grabbing touch-none transition-transform duration-200 hover:scale-105 active:scale-95 focus:outline-none select-none ${getActionAnimationClass()}`}
                title="Arrastra a ECO para moverlo • Clic para interactuar"
              >
                <img
                  src={getCurrentBeaverImage()}
                  alt="ECO, la mascota"
                  className={`w-auto ${getBeaverSizeClass()} object-contain drop-shadow-[0_12px_28px_rgba(0,0,0,0.55)] select-none pointer-events-none transition-all duration-300`}
                />
                {isWarningActive && (
                  <span className="absolute top-1 right-2 w-3.5 h-3.5 rounded-full bg-[#f59e0b] border-2 border-[#0d0718] animate-ping" />
                )}
                {getActionEmojiBadge() && (
                  <span className="absolute -top-2 -left-2 text-base select-none pointer-events-none animate-bounce">
                    {getActionEmojiBadge()}
                  </span>
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 2. SMART ADAPTIVE BUCKY POPOVER (ALWAYS 100% IN VIEWPORT) */}
      {isOpen && (
        <div
          style={getPopoverStyle()}
          className="bg-[#140b24]/95 text-white rounded-2xl p-4 sm:p-5 border border-[#8a4dff]/50 shadow-2xl animate-in zoom-in-95 duration-150 backdrop-blur-xl space-y-3 overflow-y-auto"
        >
          {/* Header controls */}
          <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
            <div className="flex items-center gap-2">
              <span className="text-base">🦫</span>
              <div>
                <h4 className="text-xs font-black text-white tracking-wide uppercase">
                  ECO
                </h4>
                <p className="text-[10px] text-[#c9b7ff]">Tu compañero en ECO</p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {/* Sound Toggle */}
              <button
                type="button"
                onClick={handleToggleSound}
                className="p-1.5 rounded-lg hover:bg-white/10 text-white/70 hover:text-white cursor-pointer transition-colors"
                title={soundEnabled ? 'Desactivar sonido' : 'Activar sonido'}
                aria-label={soundEnabled ? 'Desactivar sonido' : 'Activar sonido'}
              >
                {soundEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 text-[#d4ff4a]" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-white/40" />
                )}
              </button>

              {/* Power Switch (Apagar mascota) */}
              <button
                type="button"
                onClick={handleToggleBuckyPower}
                className="p-1.5 rounded-lg hover:bg-white/10 text-white/50 hover:text-[#f87171] cursor-pointer transition-colors"
                title="Apagar o dormir a la mascota"
              >
                <Power className="w-3.5 h-3.5" />
              </button>

              {/* Close */}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-white/70 hover:text-white cursor-pointer transition-colors"
                title="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Mensaje principal de ECO */}
          <div className="bg-white/5 p-3 rounded-2xl border border-white/10 text-xs text-white/90 leading-relaxed font-medium">
            <p className="font-semibold text-white">
              {buckyState.speech}
            </p>
          </div>

          {/* Bienestar: la pausa activa la guía ECO aquí mismo. «Mi espacio» vive en la foto de perfil. */}
          <button
            type="button"
            onClick={() => {
              setIsBreakModalOpen(true);
              setIsOpen(false);
            }}
            className="w-full py-2 px-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-bold text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Coffee className="w-3.5 h-3.5 text-[#d4ff4a]" />
            <span>Pausa activa · 3 min</span>
          </button>

          {/* Apariencia (system_admin, para toda la organización) y nieve (preferencia personal) */}
          {(isSystemAdmin || christmas) && (
            <div className="p-3 rounded-2xl bg-white/[0.07] border border-white/15 space-y-2.5">
              {isSystemAdmin && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold text-white">Apariencia de ECO para todo el equipo</p>
                  <div role="radiogroup" aria-label="Apariencia de la mascota" className="grid grid-cols-2 gap-1.5">
                    {(['christmas', 'standard'] as MascotSkin[]).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        role="radio"
                        aria-checked={skin === opt}
                        onClick={() => handleChangeSkin(opt)}
                        className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                          skin === opt ? 'bg-[#d4ff4a] text-[#140b24] border-[#d4ff4a]' : 'bg-transparent text-white border-white/30 hover:bg-white/10'
                        }`}
                      >
                        {opt === 'christmas' ? '🎄 ' : '💜 '}
                        {MASCOT_SKIN_LABEL[opt].replace(' (buzo morado)', '')}
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-white/70">Solo administración del sistema puede cambiarla.</p>
                </div>
              )}
              {christmas && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={snow}
                  onClick={() => setSnowEnabled(!snow)}
                  className="w-full flex items-center justify-between gap-2 text-[11px] font-bold text-white cursor-pointer"
                >
                  <span>❄️ Nieve en pantalla</span>
                  <span className={`w-8 h-4 rounded-full relative transition-colors ${snow ? 'bg-[#22c55e]' : 'bg-white/30'}`}>
                    <span className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all ${snow ? 'left-4' : 'left-0.5'}`} />
                  </span>
                </button>
              )}
            </div>
          )}

          {/* Si hay algo relevante: 1 cosa para revisar */}
          {criticalOvertimeTasks.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-[#ea580c]/15 border border-[#ea580c]/40 space-y-1.5">
              <div className="flex items-center gap-1.5 text-[#fed7aa] text-[11px] font-bold">
                <AlertTriangle className="w-3.5 h-3.5 text-[#fb923c]" />
                <span>1 cosa para revisar</span>
              </div>
              <p className="text-xs text-white/90 leading-tight">
                <strong>{criticalOvertimeTasks[0].projectName || criticalOvertimeTasks[0].title}</strong> está consumiendo horas más rápido que su avance.
              </p>
              <button
                type="button"
                onClick={() => {
                  onNavigateToView('proyectos');
                  setIsOpen(false);
                }}
                className="text-xs font-bold text-[#d4ff4a] hover:underline cursor-pointer flex items-center gap-1 pt-0.5"
              >
                <span>Ver proyecto →</span>
              </button>
            </div>
          )}

          {/* Si hay evento humano hoy */}
          {teamLifeResult.todayEvents.length > 0 && (
            <div className="p-3 rounded-2xl bg-white/5 border border-white/10 space-y-1">
              {teamLifeResult.todayEvents.map((evt) => (
                <div key={evt.id} className="text-xs text-white/90 flex items-center gap-2">
                  <span>{evt.type === 'birthday' ? '🎂' : '🎉'}</span>
                  <span>{evt.headline}</span>
                </div>
              ))}
            </div>
          )}

          {/* Enlace único y principal al pie: Ver Mi Día → */}
          <div className="pt-1 border-t border-white/10">
            <button
              type="button"
              onClick={() => {
                onNavigateToView('mi-dia');
                setIsOpen(false);
              }}
              className="w-full py-2 px-3 rounded-xl bg-[#501f92]/40 hover:bg-[#501f92]/70 text-[#d4ff4a] hover:text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer border border-[#8a4dff]/40"
            >
              <span>Ver Mi Día →</span>
            </button>
          </div>
        </div>
      )}

      {/* PAUSA ACTIVA: tarjeta que sale de la mascota, en la misma posición del panel */}
      <ActiveBreakModal
        isOpen={isBreakModalOpen}
        onClose={() => setIsBreakModalOpen(false)}
        style={getPopoverStyle()}
        onComplete={() => {
          triggerLivingAction('celebrate', '¡Excelente pausa activa! 🧘 Mente despejada y ritmo renovado.');
        }}
      />

      {/* MODAL DE EVENTOS & RECORDATORIOS DE EQUIPO (COPILOTO BUCKY) */}
      <TeamLifeEventsModal
        isOpen={isTeamLifeModalOpen}
        onClose={() => setIsTeamLifeModalOpen(false)}
        users={effectiveUsers}
      />

      {/* PROTECTED BUCKY LAB MODAL (Accessible via Shift+Alt+B or ?buckyLab=true) */}
      <BuckyLabModal
        isOpen={isBuckyLabOpen}
        onClose={() => setIsBuckyLabOpen(false)}
      />
    </>
  );
};

/**
 * Contenedor de la mascota: decide si se muestra (oculta en La Colonia o apagada por la persona)
 * y le pasa solo las tareas de la persona (misma regla que Mi Día), para que sus alertas
 * nunca hablen de tareas ajenas.
 */
export const FloatingBeaverWidget: React.FC<FloatingBeaverWidgetProps> = (props) => {
  const [isDisabled, setIsDisabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('orbit_bucky_disabled') === 'true';
    } catch {
      return false;
    }
  });
  const [greet, setGreet] = useState(false);
  const setPower = (off: boolean) => {
    setIsDisabled(off);
    setGreet(!off);
    try {
      localStorage.setItem('orbit_bucky_disabled', String(off));
    } catch {
      /* sin almacenamiento */
    }
  };

  const { tasks = [], currentUser, users } = props;
  const myTasks = React.useMemo(() => {
    if (!currentUser) return tasks;
    const matches = makePersonMatcher(currentUser, users && users.length > 0 ? users : initialUsers);
    return tasks.filter((t) => isTaskOwner(t, currentUser, matches));
  }, [tasks, currentUser, users]);

  if (props.currentView === 'la-colonia') return null;

  if (isDisabled) {
    return (
      <button
        type="button"
        onClick={() => setPower(false)}
        className="fixed bottom-4 right-4 z-40 flex items-center gap-2 px-3 py-2 rounded-2xl bg-[#140b24]/90 hover:bg-[#261845] text-white border border-[#8a4dff]/40 shadow-xl backdrop-blur-md text-xs font-bold transition-all cursor-pointer hover:scale-105"
        title="Haz clic para activar a ECO"
      >
        <span className="text-base">🦫</span>
        <span className="text-xs">Activar a ECO</span>
      </button>
    );
  }

  return <FloatingBeaverCore {...props} tasks={myTasks} onPowerOff={() => setPower(true)} greetOnMount={greet} />;
};

