import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Pause } from 'lucide-react';
import { initialUsers } from '../mockData';
import { UserAvatar } from '../UserAvatar';
import { userRoleLabel } from '../userRoleLabel';
import type { UserItem } from '../types';
import { arrivedSinceLaunch, describeHobbies, getLaunchExcluded, getWelcomeLaunchAt, hobbyEmoji, withWelcomeProfile } from './welcome';
import { isOnVacationOn } from '../copilot/teamLifeEngine';
import { Confetti } from './WelcomeFlow';
import ecoFace from '../../../assets/images/eco/eco-face.png';
import { useMascotImage } from '../mascot/ecoMascot';

/**
 * «La Colonia en vivo» (efecto wow del lanzamiento, 12 Dic 2026, §36.6).
 * Pantalla para proyectar en la sesión del 18 Dic: cada persona que termina la bienvenida aparece como una
 * estrella que se enciende en la constelación del equipo, con su mini carnet, y el contador sube.
 * Se abre en pestaña propia (?app=eco&colonia-vivo=1) desde Equipo & Accesos (solo system_admin).
 *
 * Prototipo: lee las respuestas guardadas en este navegador y se actualiza sola (también si la bienvenida se
 * termina en otra pestaña). «Simular llegadas» es solo del prototipo, para ver cómo se ve con todo el equipo.
 * Producción: la misma vista leyendo del backend (personas con `welcome_completed_at` posterior a
 * `org.welcome_launch_at`), refrescando cada pocos segundos.
 */

const DEMO_ANSWERS: Array<Pick<UserItem, 'hobbies' | 'personalDream'>> = [
  { hobbies: 'Café, Viajar, Podcasts', personalDream: 'Conocer Japón con mi familia' },
  { hobbies: 'Fútbol, Gym', personalDream: 'Correr la maratón de Medellín' },
  { hobbies: 'K-dramas, Leer, Café', personalDream: 'Escribir mi propio libro' },
  { hobbies: 'Gaming, Anime', personalDream: 'Crear mi propio videojuego' },
  { hobbies: 'Conciertos, Playa', personalDream: 'Ver a mi banda favorita en vivo' },
  { hobbies: 'Tennis, Viajar', personalDream: 'Vivir un año fuera del país' }
];

/** Estrellas repartidas en espiral (ángulo dorado), siempre en el mismo lugar para cada persona. */
const starPosition = (i: number, total: number) => {
  const angle = i * 2.39996;
  const radius = 0.16 + 0.8 * Math.sqrt((i + 0.5) / Math.max(total, 1));
  return { x: 50 + Math.cos(angle) * radius * 46, y: 50 + Math.sin(angle) * radius * 42 };
};

/**
 * Tamaños para proyector (QA de diseño, 12 Dic 2026): todo escala con la pantalla y a 1920×1080 ningún texto
 * queda por debajo de ~18 px; los nombres de las tarjetas, entre 26 y 42 px.
 */
const fs = (min: number, vw: number, max: number) => ({ fontSize: `clamp(${min}px, ${vw}vw, ${max}px)` });
const box = (min: number, vw: number, max: number) => {
  const v = `clamp(${min}px, ${vw}vw, ${max}px)`;
  return { width: v, height: v };
};

const readTeam = () => initialUsers.filter((u) => u.status !== 'Inactive').map(withWelcomeProfile);
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

export const ColoniaLiveWindow: React.FC = () => {
  const [team, setTeam] = useState<UserItem[]>(readTeam);
  const [launchAt, setLaunchAt] = useState<string | null>(getWelcomeLaunchAt);
  const [demo, setDemo] = useState<Record<string, string>>({});
  const [simulating, setSimulating] = useState(false);
  // Quién no cuenta se marca una vez al lanzar la bienvenida (Equipo & Accesos), no en esta pantalla (§36.8).
  const [excluded, setExcluded] = useState<string[]>(getLaunchExcluded);

  useEffect(() => {
    document.title = 'La Colonia en vivo · ECO';
    const refresh = () => {
      setTeam(readTeam());
      setLaunchAt(getWelcomeLaunchAt());
      setExcluded(getLaunchExcluded());
    };
    const timer = window.setInterval(refresh, 2000);
    window.addEventListener('storage', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  // Llegadas reales (respuestas guardadas) más las simuladas del prototipo.
  const people = useMemo(
    () =>
      team.map((u, i) => {
        if (arrivedSinceLaunch(u, launchAt) || !demo[u.id]) return u;
        return { ...u, ...DEMO_ANSWERS[i % DEMO_ANSWERS.length], welcomeCompletedAt: demo[u.id] };
      }),
    [team, launchAt, demo]
  );
  const arrived = people
    .filter((u) => arrivedSinceLaunch(u, launchAt))
    .sort((a, b) => new Date(a.welcomeCompletedAt || 0).getTime() - new Date(b.welcomeCompletedAt || 0).getTime());
  const arrivedIds = new Set(arrived.map((u) => u.id));
  // Quién cuenta: todos menos quien está de vacaciones y quien se marcó al lanzar. Si alguno de ellos igual
  // hace su bienvenida, se enciende y cuenta.
  const onVacation = (u: UserItem) => isOnVacationOn(u.vacationStatus);
  const counts = (u: UserItem) => arrivedIds.has(u.id) || (!onVacation(u) && !excluded.includes(u.id));
  const total = people.filter(counts).length;
  const latest = [...arrived].reverse().slice(0, 3);
  const done = total > 0 && arrived.length >= total;

  // Final: cuando llega la última persona, lluvia grande de confeti y el mensaje en el centro (una vez).
  const [finale, setFinale] = useState(false);
  const wasDone = useRef(done);
  useEffect(() => {
    if (done && !wasDone.current) {
      setFinale(true);
      const timer = window.setTimeout(() => setFinale(false), 7000);
      wasDone.current = done;
      return () => window.clearTimeout(timer);
    }
    wasDone.current = done;
  }, [done]);

  // La simulación lee el equipo desde una referencia: así el refresco cada 2 s no reinicia su reloj.
  const pendingRef = useRef<string[]>([]);
  pendingRef.current = people.filter((u) => !arrivedSinceLaunch(u, launchAt) && counts(u)).map((u) => u.id);
  useEffect(() => {
    if (!simulating) return;
    const timer = window.setInterval(() => {
      const nextId = pendingRef.current[0];
      if (!nextId) {
        setSimulating(false);
        return;
      }
      setDemo((prev) => ({ ...prev, [nextId]: new Date().toISOString() }));
    }, 2400);
    return () => window.clearInterval(timer);
  }, [simulating]);

  const order = new Map(people.map((u, i) => [u.id, i]));
  const arrivedPoints = arrived.map((u) => starPosition(order.get(u.id) || 0, people.length));
  const arrivalIndex = new Map(arrived.map((u, i) => [u.id, i + 1]));
  const [spotlight, ...previous] = latest;
  const spotlightHobbies = describeHobbies(spotlight?.hobbies);
  const empty = arrived.length === 0;
  const ecoCheer = useMascotImage('celebrating');

  // Los botones del pie se esconden si nadie mueve el mouse en 3 s: en el proyector solo queda la pantalla.
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let timer = window.setTimeout(() => setIdle(true), 3000);
    const wake = () => {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), 3000);
    };
    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'focusin'] as const;
    events.forEach((e) => window.addEventListener(e, wake));
    return () => {
      window.clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, wake));
    };
  }, []);

  return (
    <div
      className={`eco-welcome fixed inset-0 overflow-hidden text-white flex flex-col ${idle ? 'cursor-none' : ''}`}
      style={{
        background: [
          'radial-gradient(60% 50% at 0% 100%, rgba(222,246,105,0.35), transparent 70%)',
          'radial-gradient(60% 55% at 100% 100%, rgba(41,192,213,0.4), transparent 70%)',
          'radial-gradient(70% 60% at 0% 0%, rgba(191,158,248,0.45), transparent 70%)',
          'radial-gradient(160% 160% at 45% 40%, #722ed8 0%, #511f93 55%, #2a0a50 100%)'
        ].join(', ')
      }}
    >
      {/* Encabezado */}
      <header className="relative shrink-0 flex items-center justify-between gap-6 px-[4vw] pt-[3.5vh]">
        <div className="flex items-center gap-[1.4vw]">
          <div
            className="shrink-0 rounded-full p-[3px] shadow-[0_0_40px_rgba(212,255,74,0.35)]"
            style={{ ...box(60, 5.6, 112), background: 'conic-gradient(from 0deg, #d4ff4a, #8ee6ff, #ff9bd2, #c9b7ff, #d4ff4a)' }}
          >
            <img src={ecoFace} alt="ECO" className="w-full h-full rounded-full object-cover bg-[#f3eefc]" />
          </div>
          <div>
            <p className="font-bold uppercase tracking-[0.18em] text-[#d4ff4a]" style={fs(14, 1.1, 22)}>La Colonia en vivo</p>
            <h1 className="font-black leading-none tracking-[-0.03em] mt-1" style={fs(30, 3.4, 68)}>¡Bienvenida a ECO!</h1>
          </div>
        </div>
        <div className="text-right" aria-live="polite">
          <p className="font-black leading-none tracking-[-0.04em] text-[#d4ff4a] tabular-nums" style={fs(52, 6.6, 128)}>
            {arrived.length}
            <span className="text-white/60 text-[0.42em] font-bold"> de {total}</span>
          </p>
          <p className="font-semibold text-white mt-1" style={fs(15, 1.3, 26)}>{done ? '¡Toda la Colonia llegó! 🎉' : 'ya llegaron a la Colonia'}</p>
        </div>
      </header>

      {/* Avance */}
      <div className="relative shrink-0 mx-[4vw] mt-[2.5vh] h-[clamp(10px,0.7vw,14px)] rounded-full bg-white/15 overflow-hidden">
        <div
          className="h-full rounded-full transition-[width] duration-700 ease-out"
          style={{ width: `${total ? (arrived.length / total) * 100 : 0}%`, background: 'linear-gradient(90deg, #8a4dff, #4be5ff 55%, #d4ff4a)' }}
        />
      </div>

      <main className={`relative flex-1 min-h-0 grid grid-cols-1 gap-[3vw] px-[4vw] py-[3vh] ${empty ? '' : 'lg:grid-cols-[1.35fr_1fr]'}`}>
        {/* Constelación del equipo: cada persona es una estrella; se enciende cuando llega */}
        <section aria-label="Constelación del equipo" className={`relative min-h-[320px] transition-opacity duration-700 ${empty ? 'opacity-40' : ''}`}>
          <svg aria-hidden="true" className="absolute inset-0 w-full h-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
            {arrivedPoints.length > 1 && (
              <polyline
                points={arrivedPoints.map((p) => `${p.x},${p.y}`).join(' ')}
                fill="none"
                stroke="rgba(212,255,74,0.75)"
                strokeWidth={2}
                strokeDasharray="4 5"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
          {people.map((u) => {
            const p = starPosition(order.get(u.id) || 0, people.length);
            const lit = arrivedIds.has(u.id);
            const away = !lit && !counts(u);
            return (
              <div key={u.id} className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center" style={{ left: `${p.x}%`, top: `${p.y}%` }}>
                {lit ? (
                  <>
                    <span aria-hidden="true" className="eco-arrive-glow absolute top-0 rounded-full bg-[#d4ff4a]/60" style={box(52, 4.4, 88)} />
                    <div
                      className="eco-card-in relative rounded-full p-[3px] shadow-[0_0_32px_rgba(212,255,74,0.65)]"
                      style={{ ...box(52, 4.4, 88), background: 'linear-gradient(145deg, #d4ff4a, #4be5ff)' }}
                    >
                      <UserAvatar user={u} size="custom" className="w-full h-full !rounded-full" imageClassName="!rounded-full" fallbackClassName="!rounded-full !text-[clamp(15px,1.3vw,26px)]" />
                    </div>
                    <span className="eco-card-in mt-2 px-3 py-0.5 rounded-full bg-[#2a0a50]/70 font-bold whitespace-nowrap" style={fs(13, 1, 20)}>
                      {firstName(u.name)}
                    </span>
                  </>
                ) : away ? (
                  // No cuenta en esta ronda (vacaciones o marcado al lanzar): estrella tenue, sin titilar.
                  <span aria-hidden="true" className="flex flex-col items-center">
                    <span className="block w-2 h-2 rounded-full bg-white/20" />
                    {onVacation(u) && <span className="mt-1 opacity-70" style={fs(12, 0.9, 18)}>🏖️</span>}
                  </span>
                ) : (
                  <span aria-hidden="true" className="eco-star block w-2.5 h-2.5 rounded-full bg-white/55" style={{ ['--d' as string]: `${2.4 + ((order.get(u.id) || 0) % 5) * 0.5}s` }} />
                )}
              </div>
            );
          })}
        </section>

        {/* Pantalla vacía: invitación grande en el centro, antes de la primera llegada */}
        {empty && (
          <div className="absolute inset-0 flex items-center justify-center px-[6vw] pointer-events-none">
            <div className="text-center">
              <p className="font-black leading-[1.05] tracking-[-0.03em] [text-wrap:balance]" style={fs(32, 4, 80)}>
                Abran ECO y lleguen a la Colonia <span className="text-[#d4ff4a]">✦</span>
              </p>
              <p className="mt-[2vh] font-bold text-[#d4ff4a] tracking-[-0.01em]" style={fs(20, 2, 40)}>app.uhuragroup.com</p>
            </div>
          </div>
        )}

        {/* Quien acaba de llegar, en grande; las dos anteriores, más pequeñas */}
        {!empty && spotlight && (
          <section aria-label="Acaban de llegar" className="min-h-0 overflow-hidden flex flex-col gap-[1.6vh]">
            <p className="font-bold uppercase tracking-[0.16em] text-white/85" style={fs(14, 1, 20)}>Acaba de llegar</p>
            <article
              key={spotlight.id}
              className="eco-card-in shrink-0 rounded-[28px] p-[2.5px]"
              style={{ background: 'linear-gradient(160deg, #fff1b8, #d4ff4a 25%, #4be5ff 55%, #c9b7ff)' }}
            >
              <div className="rounded-[26px] px-[1.6vw] py-[2.4vh]" style={{ background: 'linear-gradient(160deg, rgba(116,66,224,0.96), rgba(58,21,128,0.96))' }}>
                <div className="flex items-center gap-[1.2vw]">
                  <UserAvatar
                    user={spotlight}
                    size="custom"
                    className="shrink-0 !rounded-full ring-[3px] ring-[#d4ff4a]/80 !w-[clamp(84px,7.4vw,150px)] !h-[clamp(84px,7.4vw,150px)]"
                    imageClassName="!rounded-full"
                    fallbackClassName="!rounded-full !text-[clamp(24px,2.2vw,44px)]"
                  />
                  <div className="min-w-0">
                    <span className="inline-block px-3 py-0.5 rounded-full bg-[#d4ff4a] text-[#2a0a50] font-black" style={fs(13, 0.95, 19)}>
                      #{arrivalIndex.get(spotlight.id)} en llegar
                    </span>
                    <p className="mt-1.5 font-black leading-[1.05] tracking-[-0.02em] [text-wrap:balance]" style={fs(24, 2.2, 42)}>{spotlight.name}</p>
                    <p className="mt-1 text-white/85 truncate" style={fs(14, 1, 20)}>
                      {userRoleLabel(spotlight)} · {spotlight.department || 'Uhura Group'}
                    </p>
                  </div>
                </div>
                {spotlightHobbies.tags.length > 0 && (
                  <div className="mt-[1.6vh] flex flex-wrap gap-2">
                    {spotlightHobbies.tags.slice(0, 4).map((h) => (
                      <span key={h} className="px-3 py-1 rounded-full bg-white/15 border border-white/25 font-semibold" style={fs(14, 1, 20)}>
                        {hobbyEmoji(h)} {h}
                      </span>
                    ))}
                  </div>
                )}
                {/* Lo que escribió con sus palabras (los gustos son texto libre, no solo etiquetas) */}
                {spotlightHobbies.rest && (
                  <p className="mt-[1.2vh] font-semibold text-white/90 leading-snug line-clamp-2" style={fs(14, 1.05, 21)}>
                    {spotlightHobbies.rest}
                  </p>
                )}
                {spotlight.personalDream && (
                  <p className="mt-[1.6vh] font-semibold text-[#d4ff4a] leading-snug [text-wrap:balance]" style={fs(16, 1.25, 26)}>
                    «{spotlight.personalDream}»
                  </p>
                )}
              </div>
            </article>

            {previous.map((u) => {
              const { tags, rest } = describeHobbies(u.hobbies);
              const hobbies = [...tags.slice(0, 3).map((h) => `${hobbyEmoji(h)} ${h}`), ...(rest ? [rest] : [])];
              return (
                <article key={u.id} className="eco-card-in shrink-0 rounded-[22px] border border-white/20 bg-white/10 px-[1.2vw] py-[1.4vh] flex items-center gap-[1vw]">
                  <UserAvatar
                    user={u}
                    size="custom"
                    className="shrink-0 !rounded-full !w-[clamp(48px,3.6vw,72px)] !h-[clamp(48px,3.6vw,72px)]"
                    imageClassName="!rounded-full"
                    fallbackClassName="!rounded-full !text-[clamp(15px,1.2vw,22px)]"
                  />
                  <div className="min-w-0">
                    <p className="font-black leading-tight truncate" style={fs(17, 1.35, 28)}>
                      {u.name} <span className="font-bold text-[#d4ff4a]">#{arrivalIndex.get(u.id)}</span>
                    </p>
                    {hobbies.length > 0 && (
                      <p className="mt-0.5 font-semibold text-white/90 truncate" style={fs(13, 0.95, 19)}>
                        {hobbies.join(' · ')}
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </main>

      {/* Pie. Los botones son solo del prototipo y se esconden solos cuando nadie mueve el mouse. */}
      <footer className="relative shrink-0 flex items-center justify-between gap-4 px-[4vw] pb-[3vh] text-white/75" style={fs(12, 0.8, 16)}>
        <span>ECO · Espacio de Creación y Operaciones · Uhura Group</span>
        <div className={`ml-auto flex items-center gap-2 transition-opacity duration-500 ${idle ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
          <button
            type="button"
            onClick={() => setSimulating((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-white/25 bg-white/10 hover:bg-white/20 text-white text-[12px] font-semibold cursor-pointer transition-colors"
          >
            {simulating ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {simulating ? 'Pausar simulación' : 'Simular llegadas (solo prototipo)'}
          </button>
        </div>
      </footer>

      {/* Final: toda la Colonia llegó, con ECO celebrando */}
      {finale && (
        <>
          <Confetti count={170} spread={3.2} className="z-30" />
          <div className="absolute inset-0 z-40 flex items-center justify-center pointer-events-none">
            <div
              className="eco-pop-in flex flex-col items-center text-center px-[4vw] py-[4vh] rounded-[40px] bg-[#2a0a50]/30 backdrop-blur-[6px] border border-white/15"
              style={{ ['--delay' as string]: '0.1s' }}
            >
              <img src={ecoCheer} alt="ECO celebrando" className="h-[clamp(150px,24vh,300px)] w-auto drop-shadow-[0_18px_40px_rgba(0,0,0,0.35)]" />
              <p className="mt-[1.5vh] font-black leading-none tracking-[-0.04em] text-[#d4ff4a]" style={fs(40, 5.6, 104)}>¡Toda la Colonia llegó! 🎉</p>
              <p className="mt-[1.5vh] font-semibold text-white" style={fs(18, 1.6, 30)}>{total} de {total} · Le damos la bienvenida a todo el equipo</p>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
