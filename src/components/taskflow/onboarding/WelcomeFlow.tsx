import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ArrowRight, Check, Download, Plus, Sparkles } from 'lucide-react';
import { toPng } from 'html-to-image';
import { ECO_EMOTION_IMAGES, type EcoEmotion } from '../mascot/ecoMascot';
import { UserAvatar } from '../UserAvatar';
import { userRoleLabel } from '../userRoleLabel';
import type { UserItem } from '../types';
import { SUGGESTED_HOBBIES, ecoReaction, hobbyEmoji, joinHobbies, sameHobby, splitHobbies, type WelcomeAnswers } from './welcome';
import { keepFocusInside } from './focusTrap';
import ecoFace from '../../../assets/images/eco/eco-face.png';

interface WelcomeFlowProps {
  user: UserItem;
  /** Al tocar «Conocer ECO»: guarda las respuestas y abre Mi Día con la guía (§36). */
  onComplete: (answers: WelcomeAnswers) => void;
  /** «Eres la persona #N en llegar a la Colonia» (efecto wow del lanzamiento, §36.6). */
  arrival?: { n: number; total: number };
}

type Step = 'hola' | 'gustos' | 'proposito' | 'mascotas' | 'listo';
const STEPS: Step[] = ['hola', 'gustos', 'proposito', 'mascotas', 'listo'];

/**
 * «Amanecer ECO» (§36.6): un solo cielo que va cambiando con cada respuesta.
 * Las tres primeras pantallas usan los fondos del design system de Uhura (src/sections/Foundations.tsx), con su grano:
 * bienvenida = capas de «4. Deep Cosmic Glow» con los tonos de la referencia de Uhura; gustos = «1. Gradient Violet Deep» con aurora en tonos «5. Holographic Flow»;
 * propósito = noche de estrellas en tonos Deep Cosmic con horizonte Holographic Flow.
 * Después: luz suave (mascotas) y amanecer lavanda con destello lima (final).
 * En las tres primeras pantallas el texto va en blanco; en las dos últimas, en oscuro.
 */
const DARK_SKY: Record<Step, boolean> = { hola: true, gustos: true, proposito: true, mascotas: false, listo: false };

const DS_VIOLET_DEEP = 'radial-gradient(140% 120% at 50% 20%, #8b45ff 0%, #6f26d9 35%, #501f92 70%, #340c66 100%)';
/**
 * Bienvenida: misma combinación de capas que «4. Deep Cosmic Glow» (Foundations), con los tonos de la referencia que
 * eligió Uhura (12 Dic 2026): lavanda arriba a la izquierda, violeta vivo al centro, morado de marca a la derecha,
 * lima abajo a la izquierda y cian abajo a la derecha.
 */
const HOLA_COSMIC = [
  'radial-gradient(130% 90% at 50% -15%, rgba(131, 65, 224, 0.55) 0%, rgba(129, 66, 224, 0.25) 25%, transparent 60%)',
  'radial-gradient(110% 115% at -10% 110%, rgba(222, 246, 105, 1) 0%, rgba(220, 244, 108, 0.95) 28%, rgba(209, 217, 141, 0.55) 48%, transparent 70%)',
  'radial-gradient(120% 125% at 110% 105%, rgba(41, 192, 213, 1) 0%, rgba(42, 170, 204, 0.95) 30%, rgba(52, 110, 180, 0.6) 50%, rgba(74, 37, 149, 0.3) 72%, transparent 90%)',
  'radial-gradient(130% 130% at -5% -5%, rgba(191, 158, 248, 0.9) 0%, rgba(168, 116, 247, 0.75) 25%, rgba(142, 77, 240, 0.45) 50%, transparent 80%)',
  'radial-gradient(140% 140% at 90% 30%, rgba(80, 31, 146, 0.95) 0%, rgba(81, 32, 150, 0.75) 40%, transparent 85%)',
  'radial-gradient(160% 160% at 45% 45%, #722ed8 0%, #6227b2 30%, #511f93 60%, #4a2595 100%)'
].join(', ');

/** Penumbra violeta detrás del texto de la bienvenida: baja el brillo lila y lima donde va la letra (contraste AA). */
const HOLA_TEXT_SHADE = 'radial-gradient(46% 30% at 50% 62%, rgba(74,26,140,0.6) 0%, rgba(74,26,140,0.32) 55%, transparent 100%)';

const SKY: Record<Step, string> = {
  hola: `${HOLA_TEXT_SHADE}, ${HOLA_COSMIC}`,
  gustos: DS_VIOLET_DEEP,
  proposito: [
    'radial-gradient(95% 40% at 50% 115%, rgba(75,229,255,0.30) 0%, rgba(138,77,255,0.28) 40%, transparent 75%)',
    'radial-gradient(45% 28% at 8% 108%, rgba(212,255,74,0.22), transparent 70%)',
    'radial-gradient(130% 90% at 50% -15%, rgba(42,10,80,0.9) 0%, rgba(60,18,116,0.4) 30%, transparent 65%)',
    'radial-gradient(160% 160% at 45% 40%, #3b0764 0%, #2a0a50 45%, #14052e 100%)'
  ].join(', '),
  mascotas: [
    // Abajo, un amanecer lima suave de la marca (#d4ff4a), en vez del durazno que no está en el design system.
    'radial-gradient(60% 40% at 50% 106%, rgba(212,255,74,0.42), transparent 70%)',
    'radial-gradient(50% 40% at 12% 8%, rgba(201,183,255,0.65), transparent 70%)',
    'linear-gradient(180deg, #e6dafc 0%, #f1ecfb 55%, #f3fbdc 100%)'
  ].join(', '),
  listo: [
    'radial-gradient(55% 40% at 82% 0%, rgba(201,183,255,0.75), transparent 70%)',
    'radial-gradient(40% 35% at 6% 38%, rgba(255,214,236,0.55), transparent 70%)',
    'linear-gradient(180deg, #e4d9ff 0%, #f3eefc 50%, #fbf9ff 100%)'
  ].join(', ')
};

/** Color sólido debajo de todo el cielo: nunca se ve la app de atrás, ni siquiera mientras cambia de pantalla. */
const SKY_BASE: Record<Step, string> = { hola: '#511f93', gustos: '#501f92', proposito: '#1c0840', mascotas: '#f1e6f6', listo: '#f3eefc' };

/** Aurora que se mueve lento detrás: tonos de marca o tonos Holographic Flow (#8a4dff → #4be5ff → #d4ff4a). */
const AURORA = {
  brand: [
    'radial-gradient(32% 22% at 30% 35%, rgba(138,77,255,0.45), transparent 70%)',
    'radial-gradient(28% 20% at 70% 58%, rgba(201,183,255,0.35), transparent 70%)',
    'radial-gradient(22% 16% at 56% 24%, rgba(212,255,74,0.10), transparent 70%)'
  ].join(', '),
  holo: [
    'radial-gradient(30% 20% at 24% 30%, rgba(138,77,255,0.55), transparent 70%)',
    'radial-gradient(26% 18% at 74% 64%, rgba(75,229,255,0.42), transparent 70%)',
    'radial-gradient(20% 14% at 60% 22%, rgba(212,255,74,0.26), transparent 70%)'
  ].join(', ')
};
const AURORA_OF: Record<Step, keyof typeof AURORA> = { hola: 'brand', gustos: 'holo', proposito: 'holo', mascotas: 'brand', listo: 'brand' };
const AURORA_OPACITY: Record<Step, number> = { hola: 0.15, gustos: 0.75, proposito: 0.55, mascotas: 0.4, listo: 0.4 };

/** Textura de grano del design system (Foundations, «film grain»). */
const GRAIN = `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)' opacity='1'/%3E%3C/svg%3E")`;

/** Estrellas fugaces: una en la bienvenida y dos en el propósito. */
const SHOOTING_STARS: Partial<Record<Step, Array<{ top: string; right: string; delay: string }>>> = {
  hola: [{ top: '9%', right: '14%', delay: '2.4s' }],
  proposito: [
    { top: '12%', right: '6%', delay: '1.2s' },
    { top: '24%', right: '34%', delay: '5.8s' }
  ]
};

/** Grano: más suave en la bienvenida para que los tonos de la referencia se vean vivos. */
const GRAIN_OPACITY: Record<Step, number> = { hola: 0.16, gustos: 0.32, proposito: 0.32, mascotas: 0.12, listo: 0.12 };

const STAR_OPACITY: Record<Step, number> = { hola: 0.45, gustos: 0.35, proposito: 1, mascotas: 0, listo: 0 };

// Bucky de siempre (buzo morado), sin la apariencia de temporada.
// Mismo tamaño en las pantallas 1 a 4 (las imágenes vienen con la misma altura y recorte). El carnet tiene el suyo.
const BUCKY: Record<Exclude<Step, 'listo'>, { emotion: EcoEmotion }> = {
  hola: { emotion: 'ok' },
  gustos: { emotion: 'coffee' },
  proposito: { emotion: 'thinking' },
  mascotas: { emotion: 'surprised' }
};
const BUCKY_SIZE = 'h-32 sm:h-40';

/** Estrellas fijas (mismo cielo en cada visita). */
const STARS = (() => {
  let seed = 18122026;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Array.from({ length: 64 }, () => ({
    left: rnd() * 100,
    top: rnd() * 74,
    size: 1 + rnd() * 1.8,
    duration: 2.4 + rnd() * 3,
    delay: rnd() * 4
  }));
})();

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const cssVars = (vars: Record<string, string | number>) => vars as React.CSSProperties;
const prefersReducedMotion = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/** Nombre de transición por gusto, para que la burbuja «vuele» a la constelación. */
const vtName = (hobby: string) => {
  let h = 5381;
  for (const ch of hobby.trim().toLocaleLowerCase('es-CO')) h = ((h << 5) + h + ch.charCodeAt(0)) | 0;
  return `eco-h-${(h >>> 0).toString(36)}`;
};

let activeTransitions = 0;
/** Cambia el estado con transición de vista si el navegador la tiene; si no, cambia sin animar. */
function withViewTransition(update: () => void) {
  if (typeof document === 'undefined' || !('startViewTransition' in document) || prefersReducedMotion()) {
    update();
    return;
  }
  const root = document.documentElement;
  root.classList.add('eco-vt');
  activeTransitions += 1;
  const transition = document.startViewTransition(() => flushSync(update));
  transition.ready.catch(() => undefined);
  transition.finished.finally(() => {
    activeTransitions -= 1;
    if (activeTransitions <= 0) root.classList.remove('eco-vt');
  });
}

/**
 * «Bienvenida a ECO» (§36.6): una pregunta por pantalla, con la mascota ECO, barra de avance, «Atrás» y «Siguiente».
 * Si la persona ya tenía propósito o mascotas, vienen llenos y solo los confirma. Sin gustos ni propósito no avanza.
 * Gustos: las opciones son solo los sugeridos (palabras cortas con emoji) y lo que la persona escriba; no se traen
 * los gustos del perfil como opciones. Todos empiezan sin marcar. Solo los que toque se ponen blancos, suben a su
 * constelación y se guardan.
 */
export const WelcomeFlow: React.FC<WelcomeFlowProps> = ({ user, onComplete, arrival }) => {
  const [index, setIndex] = useState(0);
  // Opciones para tocar: solo los sugeridos (los deportes repartidos) más lo que la persona escriba. Ninguno empieza marcado.
  const [hobbyOptions, setHobbyOptions] = useState<string[]>(() => [...SUGGESTED_HOBBIES]);
  const [hobbies, setHobbies] = useState<string[]>([]);
  const [hobbyDraft, setHobbyDraft] = useState('');
  const [dream, setDream] = useState(user.personalDream || '');
  const [pets, setPets] = useState(user.petNames || '');
  // Quien ya hizo la bienvenida sin mascotas ya había dicho «No tengo mascotas».
  const [noPets, setNoPets] = useState(Boolean(user.welcomeCompletedAt) && !user.petNames);
  const step = STEPS[index];
  const dark = DARK_SKY[step];
  const dreamRef = useRef<HTMLTextAreaElement>(null);
  const petsRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  // Al tocar «Conocer ECO» la bienvenida se desvanece y aparece la app (amanecer → app).
  const [leaving, setLeaving] = useState(false);

  // Sin desplazamiento de la app detrás mientras la bienvenida está abierta.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Teclado: Tab no se escapa a la app de atrás.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keepFocusInside(e, rootRef.current);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Cada pantalla nueva lleva el foco a su pregunta (el lector de pantalla la lee) o al campo donde se escribe.
  // En celular no se abre el teclado solo al llegar (tapaba el campo): la persona toca el campo cuando quiere escribir.
  useEffect(() => {
    const touch = window.matchMedia('(pointer: coarse)').matches;
    if (!touch && step === 'proposito') dreamRef.current?.focus({ preventScroll: true });
    else if (!touch && step === 'mascotas') petsRef.current?.focus({ preventScroll: true });
    else document.getElementById('eco-welcome-title')?.focus({ preventScroll: true });
  }, [step]);

  // Escribiendo en el celular: ECO se esconde y la pregunta y el campo suben, así el teclado no los tapa.
  // Depende de que el campo tenga el foco (no solo del alto de la pantalla): al tocar ✓ todo vuelve a su lugar.
  const keyboard = usePhoneTyping(rootRef);

  // El propósito crece con lo que escribes.
  useLayoutEffect(() => {
    const el = dreamRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [dream, step]);

  // ECO reacciona al último gusto que la persona elige, en la misma pantalla de gustos.
  const [lastPicked, setLastPicked] = useState<string | null>(null);

  const addDraft = () => {
    const extra = splitHobbies(hobbyDraft);
    if (extra.length === 0) return;
    setLastPicked(extra[extra.length - 1]);
    withViewTransition(() => {
      setHobbies((items) => uniqueHobbies([...items, ...extra]));
      setHobbyOptions((options) => uniqueHobbies([...options, ...extra]));
      setHobbyDraft('');
    });
  };
  const toggleHobby = (hobby: string) => {
    if (!hobbies.some((i) => sameHobby(i, hobby))) setLastPicked(hobby);
    withViewTransition(() =>
      setHobbies((items) => (items.some((i) => sameHobby(i, hobby)) ? items.filter((i) => !sameHobby(i, hobby)) : [...items, hobby]))
    );
  };
  // Si quita el último que eligió, ECO reacciona al que queda de último; sin gustos, invita a elegir.
  const reactTo = lastPicked && hobbies.some((i) => sameHobby(i, lastPicked)) ? lastPicked : hobbies[hobbies.length - 1];
  const ecoSays = ecoReaction(reactTo) || 'Toca uno y te digo qué pienso 👀';

  const allHobbies = hobbyDraft.trim() ? [...hobbies, ...splitHobbies(hobbyDraft).filter((h) => !hobbies.some((i) => sameHobby(i, h)))] : hobbies;

  const canContinue =
    step === 'gustos'
      ? allHobbies.length > 0
      : step === 'proposito'
        ? dream.trim().length > 0
        : step === 'mascotas'
          ? pets.trim().length > 0 || noPets
          : true;

  const finish = () => {
    if (leaving) return;
    const answers = {
      hobbies: joinHobbies(allHobbies),
      personalDream: dream.trim(),
      petNames: noPets ? '' : pets.trim()
    };
    setLeaving(true);
    window.setTimeout(() => onComplete(answers), prefersReducedMotion() ? 0 : 450);
  };

  const next = () => {
    if (!canContinue) return;
    if (step === 'gustos' && hobbyDraft.trim()) {
      setHobbies(allHobbies);
      setHobbyDraft('');
    }
    if (step === 'listo') finish();
    else setIndex((i) => i + 1);
  };
  const back = () => setIndex((i) => Math.max(0, i - 1));

  const onEnterNext = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      next();
    }
  };

  const preview: UserItem = { ...user, hobbies: joinHobbies(allHobbies), personalDream: dream.trim(), petNames: noPets ? '' : pets.trim() };

  // «Guardar mi carnet»: una imagen del carnet para compartir (en el celular abre «Compartir»; en computador, descarga).
  const carnetRef = useRef<HTMLDivElement | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'done' | 'error'>('idle');
  const saveCarnet = async () => {
    const node = carnetRef.current;
    if (!node) return;
    setSaveState('saving');
    // Los datos del carnet entran volando: se dejan en su posición final y sin animación para que la imagen salga completa.
    [node, ...Array.from(node.querySelectorAll('*'))].forEach((el) => {
      const animations = el.getAnimations?.() || [];
      if (!animations.length) return;
      animations.forEach((animation) => {
        try {
          animation.finish();
          animation.commitStyles();
        } catch {
          /* animación sin final (en bucle): se deja como está */
        }
        animation.cancel();
      });
      (el as HTMLElement).style.animation = 'none';
    });
    try {
      const dataUrl = await toPng(node, { pixelRatio: 3, cacheBust: true, style: { transform: 'none' } });
      const fileName = `carnet-colonia-${firstName(user.name).toLocaleLowerCase('es-CO').normalize('NFD').replace(/[^a-z0-9]/g, '') || 'eco'}.png`;
      const blob = await (await fetch(dataUrl)).blob();
      const file = new File([blob], fileName, { type: 'image/png' });
      const touch = window.matchMedia('(pointer: coarse)').matches;
      if (touch && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Mi carnet de la Colonia' });
      } else {
        const link = document.createElement('a');
        link.href = dataUrl;
        link.download = fileName;
        link.click();
      }
      setSaveState('done');
    } catch (error) {
      setSaveState((error as Error)?.name === 'AbortError' ? 'idle' : 'error');
    }
  };
  const dreamSize = dream.length <= 40 ? 'text-[30px] sm:text-[38px]' : dream.length <= 90 ? 'text-[24px] sm:text-[29px]' : 'text-[19px] sm:text-[22px]';
  const pool = hobbyOptions.filter((h) => !hobbies.some((i) => sameHobby(i, h)));

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="eco-welcome-title"
      className={`eco-welcome fixed inset-0 z-[190] overflow-hidden flex flex-col ${leaving ? 'eco-welcome-out pointer-events-none' : ''}`}
      style={keyboard?.height ? { height: keyboard.height, bottom: 'auto' } : undefined}
    >
      <WelcomeSky step={step} />
      <p className="sr-only" aria-live="polite">
        Paso {index + 1} de {STEPS.length}
      </p>

      <div className="relative flex-1 min-h-0 w-full max-w-[540px] mx-auto px-6 pt-[max(1.25rem,env(safe-area-inset-top))] flex flex-col">
        {/* Barra de avance */}
        <div
          className="flex items-center gap-1.5"
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={STEPS.length}
          aria-valuenow={index + 1}
          aria-label={`Paso ${index + 1} de ${STEPS.length}`}
        >
          {STEPS.map((s, i) => (
            <span
              key={s}
              className={`h-1.5 flex-1 rounded-full transition-colors duration-700 ${
                dark ? (i <= index ? 'bg-white' : 'bg-white/20') : i <= index ? 'bg-[#501f92]' : 'bg-[#501f92]/15'
              }`}
            />
          ))}
        </div>

        {/* Cada pantalla cabe completa en el alto disponible, sin scroll (se encoge un poco en celulares bajos). */}
        <FitToScreen top={!!keyboard}>
          {step !== 'listo' && !keyboard && (
            <div className="relative mx-auto mb-4">
              {step === 'hola' && (
                <div aria-hidden="true" className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-48 h-48 sm:w-56 sm:h-56 rounded-full" style={{ background: 'radial-gradient(closest-side, rgba(255,255,255,0.16), rgba(201,183,255,0.08) 60%, transparent)' }} />
              )}
              <div aria-hidden="true" className={`absolute inset-x-6 bottom-1 h-4 rounded-[50%] blur-md ${dark ? 'bg-black/35' : 'bg-[#501f92]/15'}`} />
              <img
                key={step}
                src={ECO_EMOTION_IMAGES[BUCKY[step].emotion]}
                alt=""
                className={`relative object-contain motion-safe:animate-float eco-sky-in ${BUCKY_SIZE}`}
              />
            </div>
          )}

          <div key={step} className="eco-sky-in">
            {step === 'hola' && (
              <div className="text-center space-y-4">
                <h1 id="eco-welcome-title" tabIndex={-1} className="text-[31px] sm:text-[38px] font-bold leading-[1.08] tracking-[-0.025em] text-white focus:outline-none">
                  {/* Saludo sin género: ECO no sabe si es mujer u hombre y no lo adivina por el nombre (12 Dic 2026). */}
                  ¡Hola, {firstName(user.name)}!
                  <span className="block mt-2 text-[20px] sm:text-[24px] font-semibold tracking-[-0.015em] text-white/90">Te doy la bienvenida a ECO</span>
                </h1>
                <p className="text-[15.5px] leading-relaxed text-white max-w-[400px] mx-auto">
                  Soy ECO y mi nombre viene de <strong className="text-white font-semibold">Espacio de Creación y Operaciones</strong>. Te voy a acompañar cada día a organizar tus tareas, llevar tus horas y ver cómo avanza el equipo.
                </p>
                <p className="pt-3 text-[14.5px] font-bold text-white max-w-[400px] mx-auto [text-wrap:balance]">Pero primero quiero conocerte. ¿Me cuentas un poco de ti?</p>
              </div>
            )}

            {step === 'gustos' && (
              <div className="space-y-4">
                {/* ECO le habla a la persona apenas elige un gusto: la burbuja cambia con cada uno */}
                <div className="flex justify-center -mt-2" aria-live="polite">
                  <p
                    key={ecoSays}
                    className="eco-pop-in relative max-w-[320px] [text-wrap:balance] px-4 py-2 rounded-2xl bg-white text-[#2a0d5e] text-[14px] font-semibold leading-snug text-center shadow-[0_14px_30px_-14px_rgba(0,0,0,0.6)] before:absolute before:left-1/2 before:-top-1.5 before:w-3 before:h-3 before:-translate-x-1/2 before:rotate-45 before:bg-white before:rounded-[2px]"
                    style={cssVars({ '--delay': '0s' })}
                  >
                    <span className="relative">{ecoSays}</span>
                  </p>
                </div>
                <Heading dark title="¿Cuáles son tus gustos y pasatiempos?" subtitle="Toca los que van contigo y arma tu constelación. También puedes escribir los tuyos." />
                <Constellation items={hobbies} onRemove={toggleHobby} />
                {/* Cada burbuja se ve pequeña, pero se puede tocar en 44 px de alto (mínimo de Apple). */}
                <div className="flex flex-wrap justify-center gap-x-2 gap-y-3 max-w-[440px] mx-auto">
                  {pool.map((h, i) => (
                    <span key={h} className="eco-bubble inline-flex" style={cssVars({ '--d': `${3.4 + (i % 5) * 0.45}s`, '--delay': `${(i * 0.37) % 2.2}s` })}>
                      <button
                        type="button"
                        onClick={() => toggleHobby(h)}
                        title={h}
                        className="group relative max-w-[170px] sm:max-w-[220px] rounded-full cursor-pointer focus:outline-none after:absolute after:-inset-y-1.5 after:inset-x-0 after:rounded-full"
                      >
                        <span
                          className="relative block overflow-hidden px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold text-white border border-white/25 transition-transform duration-150 group-hover:scale-[1.05] group-active:scale-[0.97] group-focus-visible:ring-2 group-focus-visible:ring-[#d4ff4a]"
                          style={{
                            viewTransitionName: vtName(h),
                            background: 'linear-gradient(180deg, rgba(255,255,255,0.22), rgba(255,255,255,0.06))',
                            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.45), inset 0 -1px 0 rgba(255,255,255,0.08), 0 8px 18px -10px rgba(0,0,0,0.5)'
                          }}
                        >
                          <span aria-hidden="true" className="absolute inset-x-3 top-px h-[40%] rounded-full bg-gradient-to-b from-white/[0.16] to-transparent blur-[1px]" />
                          <span className="relative block truncate">
                            {hobbyEmoji(h) && <span aria-hidden="true" className="mr-1">{hobbyEmoji(h)}</span>}
                            {h}
                          </span>
                        </span>
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex items-center gap-2 rounded-full pl-5 pr-1 py-1 bg-white/10 border border-white/20 focus-within:border-white/50 focus-within:bg-white/15 transition-colors">
                  <label className="sr-only" htmlFor="eco-hobby-draft">
                    Agrega otro gusto
                  </label>
                  <input
                    id="eco-hobby-draft"
                    value={hobbyDraft}
                    onChange={(e) => setHobbyDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addDraft();
                      }
                    }}
                    enterKeyHint="done"
                    placeholder="Agrega el tuyo: pilates, Taylor Swift, plantas…"
                    className="eco-field-dark flex-1 min-w-0 bg-transparent text-[16px] text-white placeholder:text-white/60 outline-none py-1"
                  />
                  <button
                    type="button"
                    onClick={addDraft}
                    disabled={!hobbyDraft.trim()}
                    aria-label="Agregar gusto"
                    className="relative w-8 h-8 shrink-0 rounded-full flex items-center justify-center bg-white text-[#501f92] disabled:bg-white/15 disabled:text-white/40 transition-colors cursor-pointer disabled:cursor-not-allowed after:absolute after:-inset-1.5 after:rounded-full"
                  >
                    <Plus className="w-4 h-4" strokeWidth={2.75} />
                  </button>
                </div>
                <Required dark show={!canContinue} text="Elige o escribe al menos uno para seguir." />
              </div>
            )}

            {step === 'proposito' && (
              <div className="space-y-6">
                <Heading dark title="¿Cuál es tu propósito o sueño?" subtitle="Lo que te mueve, en el trabajo o en la vida. Escríbelo como una promesa." />
                <div className="relative pt-2">
                  <label className="sr-only" htmlFor="eco-dream">
                    Tu propósito o sueño
                  </label>
                  <textarea
                    id="eco-dream"
                    ref={dreamRef}
                    rows={1}
                    value={dream}
                    onChange={(e) => setDream(e.target.value)}
                    onKeyDown={onEnterNext}
                    placeholder="Escribe aquí tu sueño…"
                    className={`eco-field-dark peer relative block w-full bg-transparent text-center font-bold tracking-[-0.02em] leading-[1.15] text-white placeholder:text-white/45 caret-[#d4ff4a] resize-none outline-none overflow-hidden ${dreamSize}`}
                  />
                  {/* Horizonte: tres ondas Holographic Flow debajo del texto (nunca encima de las letras) */}
                  <div
                    aria-hidden="true"
                    className="relative mx-auto mt-4 w-full sm:w-[85%] h-9 opacity-70 peer-focus:opacity-100 transition-opacity duration-500 [mask-image:linear-gradient(90deg,transparent,#000_15%,#000_85%,transparent)] [-webkit-mask-image:linear-gradient(90deg,transparent,#000_15%,#000_85%,transparent)]"
                  >
                    <HoloWaves uid="eco-horizon" viewH={36} period={160} lines={PROPOSITO_WAVES} glow />
                  </div>
                </div>
                <Required dark show={!canContinue} text="Cuéntanos tu propósito para seguir." />
              </div>
            )}

            {step === 'mascotas' && (
              <div className="space-y-5">
                <Heading title="¿Tienes mascotas? ¿Cómo se llaman?" subtitle="Escribe sus nombres, o dinos que no tienes." />
                <label className="sr-only" htmlFor="eco-pets">
                  Nombres de tus mascotas
                </label>
                <input
                  id="eco-pets"
                  ref={petsRef}
                  value={pets}
                  onChange={(e) => {
                    setPets(e.target.value);
                    if (e.target.value.trim()) setNoPets(false);
                  }}
                  onKeyDown={onEnterNext}
                  enterKeyHint="next"
                  placeholder="Ej.: Luna (gata) y Toby (perro)"
                  className="w-full rounded-full bg-white/75 border border-white px-6 py-4 text-center text-[16px] text-[#1c1530] placeholder:text-[#9a90b5] shadow-[0_14px_34px_-18px_rgba(80,31,146,0.45),inset_0_1px_0_rgba(255,255,255,0.9)] focus:outline-none focus:ring-4 focus:ring-[#501f92]/15 focus:border-[#c9b7ff] transition-shadow"
                />
                <div className="flex justify-center">
                  <button
                    type="button"
                    aria-pressed={noPets}
                    onClick={() => {
                      setPets('');
                      setNoPets(true);
                      setIndex((i) => i + 1);
                    }}
                    className={`inline-flex items-center gap-1.5 px-5 py-3 rounded-full text-[13.5px] font-semibold border transition-all duration-150 hover:scale-[1.04] active:scale-[0.97] cursor-pointer ${
                      noPets ? 'bg-[#501f92] border-[#501f92] text-white' : 'bg-white/60 border-white text-[#3b2f5c] hover:bg-white/90'
                    }`}
                  >
                    {noPets && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                    No tengo mascotas
                  </button>
                </div>
              </div>
            )}

            {step === 'listo' && (
              <div className="space-y-4 sm:space-y-6">
                <Heading
                  title="¡Listo! Así te verá el equipo"
                  subtitle={
                    arrival
                      ? `Eres la persona #${arrival.n} en llegar a la Colonia. Puedes cambiar tu carnet desde tu perfil.`
                      : 'Tu carnet de la Colonia. Puedes cambiarlo cuando quieras desde tu perfil.'
                  }
                />
                <div className="pt-12 sm:pt-10">
                  <CarnetCard user={preview} hobbies={allHobbies} arrival={arrival} frameRef={carnetRef} />
                </div>
                <div className="flex flex-col items-center gap-1.5">
                  <button
                    type="button"
                    onClick={saveCarnet}
                    disabled={saveState === 'saving'}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-white/80 border border-[#ddd6fe] text-[#501f92] text-[13.5px] font-semibold shadow-[0_10px_24px_-14px_rgba(80,31,146,0.55)] hover:bg-white transition-colors cursor-pointer disabled:cursor-wait disabled:opacity-70 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#501f92]/40"
                  >
                    <Download className="w-4 h-4" strokeWidth={2.5} />
                    {saveState === 'saving' ? 'Guardando…' : 'Guardar mi carnet'}
                  </button>
                  <p aria-live="polite" className="text-center text-[12px] font-medium text-[#6b6685]">
                    {saveState === 'done'
                      ? '¡Listo! Compártelo con el equipo 🎉'
                      : saveState === 'error'
                        ? 'No se pudo guardar. Tómale una captura de pantalla.'
                        : 'Guárdalo como imagen y compártelo con el equipo'}
                  </p>
                </div>
              </div>
            )}
          </div>
        </FitToScreen>
      </div>

      {/* Lluvia de confeti en colores de marca cuando aparece el carnet (una sola vez por visita) */}
      {step === 'listo' && <Confetti />}

      {/* Atrás / Siguiente: fijos abajo y a todo el ancho (sin cajas que enmarquen), siempre a la vista */}
      <div className="relative shrink-0 z-10 pointer-events-none">
        <div
          aria-hidden="true"
          className="absolute inset-0 backdrop-blur-md [mask-image:linear-gradient(to_top,#000_30%,transparent)] [-webkit-mask-image:linear-gradient(to_top,#000_30%,transparent)]"
        />
        <div className="relative max-w-[540px] mx-auto px-6 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] flex items-center justify-between gap-3">
          {index > 0 ? (
            <button
              type="button"
              onClick={back}
              className={`pointer-events-auto py-3 rounded-full text-[14px] font-semibold transition-colors cursor-pointer ${
                dark
                  ? 'px-5 border border-white/15 backdrop-blur-md bg-[#2a0a50]/40 text-white hover:bg-[#2a0a50]/60'
                  : 'px-4 text-[#6b6685] hover:text-[#1c1530] hover:bg-white/70'
              }`}
            >
              Atrás
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={next}
            disabled={!canContinue}
            className={`pointer-events-auto inline-flex items-center gap-2 pl-6 pr-5 py-3.5 rounded-full text-[15px] font-semibold transition-all duration-150 hover:scale-[1.03] active:scale-[0.98] disabled:hover:scale-100 cursor-pointer disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d4ff4a] focus-visible:ring-offset-2 ${
              dark
                ? 'bg-white text-[#501f92] hover:bg-[#f3eefc] shadow-[0_12px_30px_-10px_rgba(0,0,0,0.5)] disabled:bg-white/20 disabled:text-white/45 disabled:shadow-none'
                : 'bg-[#501f92] text-white hover:bg-[#3d1670] shadow-[0_12px_28px_-10px_rgba(80,31,146,0.6)] disabled:bg-[#cfc6e3] disabled:shadow-none'
            }`}
          >
            {step === 'hola' ? 'Empezar' : step === 'listo' ? 'Conocer ECO' : 'Siguiente'}
            {step === 'listo' ? <Sparkles className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" strokeWidth={2.5} />}
          </button>
        </div>
      </div>
    </div>
  );
};

/**
 * El cielo: color sólido de base, el cielo de la pantalla anterior quieto debajo y el nuevo apareciendo encima.
 * Así nunca queda transparente y no se asoma la app de atrás al pasar de pantalla.
 * Encima: aurora que respira, grano del design system, estrellas, estrellas fugaces y destello lima.
 */
const WelcomeSky: React.FC<{ step: Step }> = ({ step }) => {
  const [sky, setSky] = useState<{ current: Step; previous: Step | null }>({ current: step, previous: null });
  if (sky.current !== step) setSky({ current: step, previous: sky.current });
  const under = sky.previous && sky.previous !== step ? sky.previous : null;
  const fade = 'opacity 1.2s cubic-bezier(0.4, 0, 0.2, 1)';

  return (
    <div aria-hidden="true" className="fixed inset-0 pointer-events-none overflow-hidden" style={{ background: SKY_BASE[step] }}>
      {under && <div key={`under-${under}`} className="absolute inset-0" style={{ background: SKY[under] }} />}
      <div key={`sky-${step}`} className="eco-sky-fade absolute inset-0" style={{ background: SKY[step] }} />
      {(Object.keys(AURORA) as Array<keyof typeof AURORA>).map((a) => (
        <div
          key={a}
          className="absolute -inset-[25%] eco-aurora"
          style={{ background: AURORA[a], opacity: a === AURORA_OF[step] ? AURORA_OPACITY[step] : 0, transition: fade }}
        />
      ))}
      <div
        className="absolute inset-0"
        style={{ backgroundImage: GRAIN, backgroundSize: '200px 200px', mixBlendMode: 'overlay', opacity: GRAIN_OPACITY[step], transition: fade }}
      />
      <div className="absolute inset-0" style={{ opacity: STAR_OPACITY[step], transition: fade }}>
        {STARS.map((star, i) => (
          <span
            key={i}
            className="eco-star absolute rounded-full bg-white"
            style={cssVars({
              left: `${star.left}%`,
              top: `${star.top}%`,
              width: star.size,
              height: star.size,
              '--d': `${star.duration}s`,
              '--delay': `${star.delay}s`,
              boxShadow: star.size > 2.2 ? '0 0 6px rgba(255,255,255,0.8)' : 'none'
            })}
          />
        ))}
      </div>
      {(SHOOTING_STARS[step] || []).map((star, i) => (
        <span
          key={`${step}-${i}`}
          className="eco-shooting-star absolute h-px w-28 rounded-full"
          style={cssVars({ top: star.top, right: star.right, '--delay': star.delay, background: 'linear-gradient(90deg, rgba(255,255,255,0.95), transparent)' })}
        />
      ))}
      {step === 'listo' && (
        <div
          className="eco-lime-bloom absolute left-1/2 bottom-[-32vh] w-[130vw] max-w-[960px] aspect-square rounded-full"
          style={{ background: 'radial-gradient(closest-side, rgba(212,255,74,0.5), rgba(212,255,74,0.16) 45%, transparent 72%)' }}
        />
      )}
    </div>
  );
};

/** Colores Holographic Flow que se repiten cada medio ancho, para que las ondas se desplacen sin cortes. */
const WAVE_STOPS: Array<[number, string]> = [
  [0, '#8a4dff'], [0.125, '#4be5ff'], [0.25, '#d4ff4a'], [0.375, '#4be5ff'],
  [0.5, '#8a4dff'], [0.625, '#4be5ff'], [0.75, '#d4ff4a'], [0.875, '#4be5ff'], [1, '#8a4dff']
];
type WaveLine = { y: number; amp: number; width: number; opacity: number; duration: string };
/** Onda suave con curvas que se reflejan (cresta, valle, cresta…) a lo largo de `total`. */
const wavePath = (y: number, amp: number, period: number, total: number) => {
  let d = `M0 ${y} Q ${period / 4} ${y - amp} ${period / 2} ${y}`;
  for (let x = period; x <= total; x += period / 2) d += ` T ${x} ${y}`;
  return d;
};

/**
 * Rayas onduladas holográficas (QA de diseño, 12 Dic 2026): cada línea se desliza en bucle, solo con transform.
 * Se usan como horizonte en el propósito.
 */
const HoloWaves: React.FC<{ uid: string; viewH: number; period: number; lines: WaveLine[]; glow?: boolean }> = ({ uid, viewH, period, lines, glow }) => {
  const total = period * 4;
  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden pointer-events-none">
      {lines.map((line, i) => {
        const d = wavePath(line.y, line.amp, period, total);
        const gradient = `${uid}-${i}`;
        return (
          <div key={i} className="eco-wave absolute inset-y-0 left-0 w-[200%]" style={cssVars({ '--d': line.duration, opacity: line.opacity })}>
            <svg viewBox={`0 0 ${total} ${viewH}`} preserveAspectRatio="none" className="w-full h-full overflow-visible">
              <defs>
                <linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={total} y2="0">
                  {WAVE_STOPS.map(([offset, color]) => (
                    <stop key={offset} offset={offset} stopColor={color} />
                  ))}
                </linearGradient>
              </defs>
              {glow && (
                <path d={d} fill="none" stroke={`url(#${gradient})`} strokeWidth={line.width * 5} strokeLinecap="round" vectorEffect="non-scaling-stroke" opacity={0.35} style={{ filter: 'blur(6px)' }} />
              )}
              <path d={d} fill="none" stroke={`url(#${gradient})`} strokeWidth={line.width} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            </svg>
          </div>
        );
      })}
    </div>
  );
};

/** Horizonte del propósito: tres ondas finas, como sonido o mar, debajo de lo que se escribe. */
const PROPOSITO_WAVES: WaveLine[] = [
  { y: 18, amp: 9, width: 2, opacity: 1, duration: '9s' },
  { y: 18, amp: 5, width: 1.25, opacity: 0.75, duration: '14s' },
  { y: 18, amp: 2.5, width: 1, opacity: 0.55, duration: '21s' }
];

/** Por debajo de esta escala el texto quedaría muy pequeño: ahí se permite scroll (pantallas muy bajas o celular acostado). */
const MIN_FIT = 0.72;

/**
 * ¿La persona está escribiendo en el celular? Sí, mientras un campo de la bienvenida tiene el foco en una pantalla
 * táctil. Si además el teclado achica la parte visible (iPhone), devuelve ese alto para que «Siguiente» quede encima.
 * Al cerrar el teclado (✓) el campo pierde el foco y todo vuelve a su lugar de inmediato.
 * Antes se adivinaba solo por el alto de la pantalla y en iPhone se quedaba «pegado» al cerrar el teclado.
 */
function usePhoneTyping(rootRef: React.RefObject<HTMLDivElement | null>): { height: number | null } | null {
  const [typing, setTyping] = useState(false);
  const [visibleHeight, setVisibleHeight] = useState<number | null>(null);
  useEffect(() => {
    if (!window.matchMedia('(pointer: coarse)').matches) return;
    const isField = (el: Element | null) =>
      !!el && !!rootRef.current?.contains(el) && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA');
    const onFocusIn = (e: FocusEvent) => setTyping(isField(e.target as Element));
    // Al salir del campo, se espera un instante por si el foco pasa a otro campo.
    const onFocusOut = () => window.setTimeout(() => setTyping(isField(document.activeElement)), 0);
    const vv = window.visualViewport;
    const onResize = () => {
      if (!vv) return;
      const shrunk = window.innerHeight - vv.height > 120;
      setVisibleHeight(shrunk ? Math.round(vv.height) : null);
    };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    vv?.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      vv?.removeEventListener('resize', onResize);
    };
  }, [rootRef]);
  return typing ? { height: visibleHeight } : null;
}

/**
 * Ajusta la pantalla al alto disponible: si el contenido no cabe, lo encoge con transform (no cambia el diseño)
 * y lo deja centrado. Se vuelve a medir cuando cambia el contenido (gustos que se agregan) o el tamaño de la ventana.
 */
const FitToScreen: React.FC<{ children: React.ReactNode; top?: boolean }> = ({ children, top = false }) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ scale: number; height: number; scroll: boolean }>({ scale: 1, height: 0, scroll: false });

  useLayoutEffect(() => {
    const box = boxRef.current;
    const inner = innerRef.current;
    if (!box || !inner) return;
    const measure = () => {
      const available = box.clientHeight;
      const natural = inner.offsetHeight;
      if (!available || !natural) return;
      const ratio = available / natural;
      const next = ratio >= 1 ? { scale: 1, height: natural, scroll: false } : ratio >= MIN_FIT ? { scale: ratio, height: natural, scroll: false } : { scale: 1, height: natural, scroll: true };
      setFit((prev) => (prev.scroll === next.scroll && prev.height === next.height && Math.abs(prev.scale - next.scale) < 0.004 ? prev : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={boxRef} className={`relative flex-1 min-h-0 flex flex-col ${fit.scroll ? 'overflow-y-auto' : ''}`}>
      <div className={`${top ? '' : 'my-auto'} shrink-0 w-full`} style={fit.scroll || !fit.height ? undefined : { height: fit.height * fit.scale }}>
        <div
          ref={innerRef}
          className="py-4 flex flex-col"
          style={fit.scale < 1 ? { transform: `scale(${fit.scale})`, transformOrigin: 'top center' } : undefined}
        >
          {children}
        </div>
      </div>
    </div>
  );
};

/** Confeti del carnet: piezas en colores de marca que caen una vez. Solo transform y opacidad; quieto con «reducir movimiento». */
const CONFETTI_COLORS = ['#d4ff4a', '#8a4dff', '#4be5ff', '#c9b7ff', '#501f92', '#ffffff'];
export const Confetti: React.FC<{
  /** Cuántas piezas caen (el carnet usa 64; el final de «La Colonia en vivo», más). */
  count?: number;
  /** Segundos en que se reparte la caída: más alto = lluvia más larga. */
  spread?: number;
  className?: string;
}> = ({ count = 64, spread = 0.9, className = 'z-[5]' }) => {
  const [pieces] = useState(() =>
    Array.from({ length: count }, (_, i) => {
      const r = (k: number) => {
        const x = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453;
        return x - Math.floor(x);
      };
      const ribbon = r(1) > 0.55;
      return {
        left: `${(r(2) * 100).toFixed(2)}%`,
        width: ribbon ? 5 : 8,
        height: ribbon ? 14 : 8,
        radius: ribbon ? '2px' : r(3) > 0.5 ? '50%' : '2px',
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        d: `${(2.6 + r(4) * 1.8).toFixed(2)}s`,
        delay: `${(0.15 + r(5) * spread).toFixed(2)}s`,
        x: `${Math.round((r(6) - 0.5) * 160)}px`,
        rot: `${Math.round(360 + r(7) * 540) * (r(8) > 0.5 ? 1 : -1)}deg`
      };
    })
  );
  return (
    <div aria-hidden="true" className={`eco-confetti fixed inset-0 pointer-events-none overflow-hidden ${className}`}>
      {pieces.map((p, i) => (
        <span
          key={i}
          className="eco-confetti-piece absolute top-0"
          style={cssVars({
            left: p.left,
            width: `${p.width}px`,
            height: `${p.height}px`,
            borderRadius: p.radius,
            background: p.color,
            boxShadow: p.color === '#ffffff' ? '0 0 0 1px rgba(80,31,146,0.12)' : 'none',
            '--d': p.d,
            '--delay': p.delay,
            '--x': p.x,
            '--r': p.rot
          })}
        />
      ))}
    </div>
  );
};

const Heading: React.FC<{ title: string; subtitle: string; dark?: boolean }> = ({ title, subtitle, dark }) => (
  <div className="text-center space-y-2">
    <h1
      id="eco-welcome-title"
      tabIndex={-1}
      className={`text-[26px] sm:text-[31px] font-bold leading-[1.12] tracking-[-0.025em] focus:outline-none ${dark ? 'text-white' : 'text-[#1c1530]'}`}
    >
      {title}
    </h1>
    <p className={`text-[14.5px] leading-relaxed max-w-[420px] mx-auto ${dark ? 'text-white/85' : 'text-[#6b6685]'}`}>{subtitle}</p>
  </div>
);

const Required: React.FC<{ show: boolean; text: string; dark?: boolean }> = ({ show, text, dark }) =>
  show ? <p className={`text-center text-[12.5px] font-medium ${dark ? 'text-[#d9ccff]' : 'text-[#8a4dff]'}`}>{text}</p> : null;

/** Los gustos elegidos: estrellas encendidas unidas por una línea, como una constelación. */
/** Quita gustos repetidos (sin importar mayúsculas), conservando el primero. */
const uniqueHobbies = (items: string[]) => items.filter((h, i) => items.findIndex((o) => sameHobby(o, h)) === i);

const Constellation: React.FC<{ items: string[]; onRemove: (hobby: string) => void }> = ({ items, onRemove }) => {
  const zoneRef = useRef<HTMLDivElement>(null);
  const [points, setPoints] = useState<Array<{ x: number; y: number }>>([]);

  useLayoutEffect(() => {
    const zone = zoneRef.current;
    if (!zone) return;
    const measure = () => {
      const box = zone.getBoundingClientRect();
      setPoints(
        Array.from(zone.querySelectorAll<HTMLElement>('[data-star]')).map((el) => {
          const r = el.getBoundingClientRect();
          return { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2 };
        })
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(zone);
    return () => observer.disconnect();
  }, [items]);

  return (
    <div
      ref={zoneRef}
      className="relative min-h-[64px] rounded-[28px] px-2 py-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-3"
      style={{ background: 'radial-gradient(closest-side, rgba(255,255,255,0.07), transparent)' }}
    >
      <svg aria-hidden="true" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible">
        {points.length > 1 && (
          <polyline points={points.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="1" strokeDasharray="2 5" strokeLinecap="round" />
        )}
      </svg>
      {items.length === 0 ? (
        <p className="text-[13px] text-white/75">✦ Tu constelación aparece aquí</p>
      ) : (
        items.map((h) => (
          <button
            key={h}
            data-star
            type="button"
            onClick={() => onRemove(h)}
            aria-label={`Quitar ${h}`}
            title={`${h} · toca para quitar`}
            className="relative inline-flex items-center gap-1.5 max-w-[140px] sm:max-w-[200px] pl-2.5 pr-3 py-1.5 rounded-full bg-white text-[12.5px] font-semibold text-[#2a0d5e] transition-transform duration-150 hover:scale-[1.05] active:scale-[0.97] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d4ff4a] after:absolute after:-inset-y-1.5 after:inset-x-0 after:rounded-full"
            style={{
              viewTransitionName: vtName(h),
              boxShadow: '0 0 0 1px rgba(255,255,255,0.7), 0 0 18px rgba(212,255,74,0.3), 0 8px 18px -10px rgba(0,0,0,0.5)'
            }}
          >
            <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#d4ff4a] shrink-0 shadow-[0_0_8px_#d4ff4a]" />
            <span className="truncate">
              {hobbyEmoji(h) && <span aria-hidden="true" className="mr-1">{hobbyEmoji(h)}</span>}
              {h}
            </span>
          </button>
        ))
      )}
    </div>
  );
};

/** Carnet: marco holográfico y superficie que va de un destello crema y lima arriba a violeta abajo. */
const CARNET_FRAME = 'linear-gradient(160deg, #fff1b8 0%, #d4ff4a 22%, #4be5ff 48%, #c9b7ff 72%, #8a4dff 100%)';
const CARNET_SURFACE = [
  'radial-gradient(85% 46% at 0% 0%, rgba(255,234,168,1) 0%, rgba(232,255,140,0.6) 30%, rgba(212,255,74,0.18) 52%, transparent 74%)',
  'radial-gradient(60% 36% at 100% 14%, rgba(75,229,255,0.55), transparent 70%)',
  'radial-gradient(90% 55% at 25% 100%, rgba(138,77,255,0.45), transparent 75%)',
  'linear-gradient(180deg, #b49bff 0%, #7442e0 30%, #5628b2 60%, #3a1580 100%)'
].join(', ');
const CARNET_LABEL = 'text-[9.5px] font-extrabold uppercase tracking-[0.12em] text-[#ece6ff]';

// Desde dónde «vuela» cada gusto hacia el carnet.
const flyFrom = (i: number) => ({ x: ((i * 53) % 160) - 80, y: 70 + ((i * 37) % 70), r: ((i * 29) % 30) - 15 });

/**
 * Carnet de la Colonia: la Ficha humana como credencial holográfica (rediseño 12 Dic 2026): foto redonda grande,
 * nombre grande, datos en violeta, marco holográfico y una franja lateral con la cara de ECO y el año de ingreso.
 * Se inclina con el mouse, con el dedo o con el movimiento del celular (si el navegador lo permite sin pedir permiso);
 * quieta, se mece sola. Brillo y reflejo se mueven solo con transform.
 */
const CarnetCard: React.FC<{
  user: UserItem;
  hobbies: string[];
  arrival?: { n: number; total: number };
  /** El marco del carnet: lo que se guarda como imagen. */
  frameRef?: React.MutableRefObject<HTMLDivElement | null>;
}> = ({ user, hobbies, arrival, frameRef }) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const sheenRef = useRef<HTMLDivElement>(null);
  const glareRef = useRef<HTMLDivElement>(null);
  const input = useRef({ x: 0.5, y: 0.5, at: -Infinity });

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const card = cardRef.current;
    if (!card) return;
    const cur = { x: 0.5, y: 0.5 };
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const idle = now - input.current.at > 2200;
      const t = now - start;
      const tx = idle ? 0.5 + 0.22 * Math.sin(t / 1700) : input.current.x;
      const ty = idle ? 0.5 + 0.12 * Math.cos(t / 2300) : input.current.y;
      cur.x += (tx - cur.x) * 0.08;
      cur.y += (ty - cur.y) * 0.08;
      card.style.transform = `rotateY(${(cur.x - 0.5) * 22}deg) rotateX(${(0.5 - cur.y) * 16}deg)`;
      if (sheenRef.current) sheenRef.current.style.transform = `translate3d(${(0.5 - cur.x) * 60}%, ${(0.5 - cur.y) * 30}%, 0)`;
      if (glareRef.current) glareRef.current.style.transform = `translate3d(${(cur.x - 0.5) * 120}%, ${(cur.y - 0.5) * 120}%, 0)`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    // Movimiento del celular: solo donde no hay que pedir permiso (en iPhone se inclina con el dedo).
    const orientation = window.DeviceOrientationEvent as unknown as { requestPermission?: unknown } | undefined;
    const useTilt = Boolean(orientation) && typeof orientation?.requestPermission !== 'function';
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      input.current = { x: clamp01((e.gamma + 25) / 50), y: clamp01((e.beta - 15) / 50), at: performance.now() };
    };
    if (useTilt) window.addEventListener('deviceorientation', onTilt);
    return () => {
      cancelAnimationFrame(raf);
      if (useTilt) window.removeEventListener('deviceorientation', onTilt);
    };
  }, []);

  const onPointerMove = (e: React.PointerEvent) => {
    const box = stageRef.current?.getBoundingClientRect();
    if (!box) return;
    input.current = { x: clamp01((e.clientX - box.left) / box.width), y: clamp01((e.clientY - box.top) / box.height), at: performance.now() };
  };

  const shown = hobbies.slice(0, 6);
  const more = hobbies.length - shown.length;
  const since = user.joinedDate?.match(/\d{4}/)?.[0];
  const pets = user.petNames?.trim();

  return (
    <div className="eco-card-in relative mx-auto w-full max-w-[380px]" style={{ perspective: '1100px' }}>
      <img
        src={ECO_EMOTION_IMAGES.celebrating}
        alt=""
        className="absolute -top-[58px] -left-2 h-20 sm:-top-[76px] sm:-left-5 sm:h-28 z-20 motion-safe:animate-float pointer-events-none drop-shadow-[0_12px_16px_rgba(80,31,146,0.25)]"
      />
      <div ref={stageRef} onPointerMove={onPointerMove} className="touch-pan-y">
        {/* Marco holográfico (crema, lima, cian y lavanda) */}
        <div
          ref={(el) => {
            cardRef.current = el;
            if (frameRef) frameRef.current = el;
          }}
          className="relative rounded-[30px] p-[3px] will-change-transform"
          style={{ transformStyle: 'preserve-3d', background: CARNET_FRAME, boxShadow: '0 34px 64px -28px rgba(80,31,146,0.75)' }}
        >
          <div className="relative rounded-[27px] overflow-hidden flex text-left" style={{ background: CARNET_SURFACE }}>
            {/* Brillo de escarcha en la parte media */}
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none opacity-40"
              style={{
                backgroundImage: 'radial-gradient(rgba(255,255,255,0.9) 0.7px, transparent 1.2px)',
                backgroundSize: '13px 13px',
                maskImage: 'linear-gradient(180deg, transparent 22%, #000 42%, #000 58%, transparent 80%)',
                WebkitMaskImage: 'linear-gradient(180deg, transparent 22%, #000 42%, #000 58%, transparent 80%)'
              }}
            />

            {/* Persona */}
            <div className="relative flex-1 min-w-0 px-5 pt-5 sm:pt-6 pb-4">
              {/* En celular la foto va al lado del nombre para que el carnet quepa en la pantalla; en computador, arriba y centrada. */}
              <div className="flex items-center gap-3.5 sm:block">
              <div
                className="eco-fly shrink-0 w-20 h-20 sm:mx-auto sm:w-32 sm:h-32 rounded-full p-[3px] shadow-[0_16px_30px_-14px_rgba(42,13,94,0.7)]"
                style={cssVars({ '--delay': '0.15s', '--fy': '24px', background: 'linear-gradient(145deg, #ffffff, #d9d1ee 45%, #ffffff 70%, #c9b7ff)' })}
              >
                <UserAvatar user={user} size="custom" className="w-full h-full !rounded-full" imageClassName="!rounded-full" fallbackClassName="!rounded-full !text-[34px]" />
              </div>

              <div className="eco-fly min-w-0 sm:mt-4" style={cssVars({ '--delay': '0.25s', '--fx': '36px', '--fy': '0px' })}>
                <p className="text-[23px] sm:text-[30px] font-black leading-[1.02] tracking-[-0.03em] text-white break-words">{user.name}</p>
                <p className="text-[12.5px] text-white/85 mt-1.5 leading-snug">
                  {userRoleLabel(user)} · {user.department || 'Uhura Group'}
                  {user.city ? ` · 📍 ${user.city}` : ''}
                </p>
              </div>
              </div>

              <div className="eco-fly h-px bg-white/45 mt-3.5 sm:mt-4" style={cssVars({ '--delay': '0.3s', '--fy': '0px' })} />

              <div className="eco-fly grid grid-cols-2 gap-3 mt-3" style={cssVars({ '--delay': '0.35s', '--fy': '30px' })}>
                <div>
                  <p className={CARNET_LABEL}>🎂 Cumpleaños</p>
                  <p className="text-[18px] font-black text-white leading-tight mt-0.5">{user.birthDateFormatted || 'Por registrar'}</p>
                </div>
                <div>
                  <p className={CARNET_LABEL}>🎉 En Uhura desde</p>
                  <p className="text-[18px] font-black text-white leading-tight mt-0.5">{user.joinedDate || 'Pendiente'}</p>
                </div>
              </div>

              <div className="mt-3 sm:mt-4">
                <p className={CARNET_LABEL}>😊 Le gusta</p>
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {shown.map((h, i) => {
                    const from = flyFrom(i);
                    return (
                      <span
                        key={h}
                        title={h}
                        className="eco-fly max-w-[150px] sm:max-w-[200px] truncate px-2.5 py-1 rounded-full bg-white/15 border border-white/30 text-white text-[12px] font-semibold"
                        style={cssVars({ '--delay': `${0.5 + i * 0.08}s`, '--fx': `${from.x}px`, '--fy': `${from.y}px`, '--fr': `${from.r}deg` })}
                      >
                        {hobbyEmoji(h) && <span aria-hidden="true" className="mr-1">{hobbyEmoji(h)}</span>}
                        {h}
                      </span>
                    );
                  })}
                  {more > 0 && (
                    <span className="eco-fly px-2.5 py-1 rounded-full bg-white/10 text-white/85 text-[12px] font-semibold" style={cssVars({ '--delay': `${0.5 + shown.length * 0.08}s` })}>
                      +{more} más
                    </span>
                  )}
                </div>
              </div>

              <div className="eco-fly mt-3 sm:mt-4" style={cssVars({ '--delay': `${0.65 + shown.length * 0.08}s`, '--fy': '60px' })}>
                <p className={CARNET_LABEL}>⭐ Mi propósito y/o sueño es…</p>
                <p className="text-[14.5px] font-semibold text-white leading-snug mt-1 break-words">«{user.personalDream}»</p>
              </div>

              {pets && (
                <div className="eco-fly mt-3" style={cssVars({ '--delay': `${0.8 + shown.length * 0.08}s`, '--fy': '60px' })}>
                  <p className={CARNET_LABEL}>🐾 Mascotas</p>
                  <p className="text-[13.5px] text-white mt-0.5 break-words">{pets}</p>
                </div>
              )}

              {/* Pie: el momento para compartir */}
              <div className="mt-3 sm:mt-4 pt-2.5 sm:pt-3 border-t border-white/25 flex items-center justify-between gap-2">
                <p className="text-[13px] font-bold text-[#d4ff4a]">✦ Este soy yo en Uhura</p>
                {arrival && (
                  <p
                    className="eco-fly shrink-0 px-2.5 py-0.5 rounded-full bg-[#d4ff4a] text-[#2a0d5e] text-[11.5px] font-black tracking-[-0.01em]"
                    style={cssVars({ '--delay': `${1 + shown.length * 0.08}s`, '--fy': '0px', '--fx': '0px' })}
                    aria-label={`Persona número ${arrival.n} en llegar a la Colonia`}
                  >
                    #{arrival.n} en llegar
                  </p>
                )}
              </div>
            </div>

            {/* Franja lateral: la cara de ECO (no letras), el nombre del carnet en vertical y el año de ingreso */}
            <div className="relative w-12 shrink-0 flex flex-col items-center gap-3 py-4 bg-white/60 border-l border-white/70 text-[#2a0d5e]">
              <div className="w-10 h-10 rounded-full p-[2px] shrink-0" style={{ background: 'conic-gradient(from 0deg, #d4ff4a, #8ee6ff, #ff9bd2, #c9b7ff, #d4ff4a)' }}>
                <img src={ecoFace} alt="ECO" className="w-full h-full rounded-full object-cover bg-[#f3eefc]" />
              </div>
              <p className="[writing-mode:vertical-rl] text-[13px] font-black tracking-[0.14em] uppercase whitespace-nowrap">Carnet de la Colonia</p>
              <div className="flex-1 w-px bg-[#2a0d5e]/15" />
              <p className="[writing-mode:vertical-rl] text-[9.5px] font-bold tracking-[0.2em] uppercase text-[#501f92]/80 whitespace-nowrap">Uhura Group · ECO</p>
              {since && <p className="text-[11px] font-black tracking-[0.04em] [writing-mode:vertical-rl] rotate-180">{since}</p>}
            </div>

            {/* Holograma: brillo de arcoíris y reflejo que siguen el movimiento */}
            <div aria-hidden="true" className="absolute inset-0 pointer-events-none overflow-hidden rounded-[27px]">
              <div
                ref={sheenRef}
                className="absolute -inset-[60%] opacity-50"
                style={{ background: 'linear-gradient(115deg, transparent 38%, rgba(255,155,210,0.2) 45%, rgba(142,230,255,0.22) 50%, rgba(212,255,74,0.24) 55%, transparent 62%)' }}
              />
              <div
                ref={glareRef}
                className="absolute left-1/2 top-1/2 -ml-[45%] -mt-[45%] w-[90%] aspect-square rounded-full opacity-60"
                style={{ background: 'radial-gradient(closest-side, rgba(255,255,255,0.35), transparent)', mixBlendMode: 'overlay' }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
