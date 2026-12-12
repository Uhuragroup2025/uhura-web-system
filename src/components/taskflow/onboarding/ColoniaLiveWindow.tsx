import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Pause, Users, X } from 'lucide-react';
import { initialUsers } from '../mockData';
import { UserAvatar } from '../UserAvatar';
import { userRoleLabel } from '../userRoleLabel';
import type { UserItem } from '../types';
import { arrivedSinceLaunch, getWelcomeLaunchAt, hobbyEmoji, splitHobbies, withWelcomeProfile } from './welcome';
import { isOnVacationOn } from '../copilot/teamLifeEngine';
import { Confetti } from './WelcomeFlow';
import ecoFace from '../../../assets/images/eco/eco-face.png';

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

/** «¿Quién cuenta hoy?»: personas que quien proyecta saca del conteo de esa sesión (por ejemplo, un socio que no estará). */
const EXCLUDED_KEY = 'eco_colonia_live_excluded';
const readExcluded = (): string[] => {
  try {
    const raw = localStorage.getItem(EXCLUDED_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
};

const readTeam = () => initialUsers.filter((u) => u.status !== 'Inactive').map(withWelcomeProfile);
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

export const ColoniaLiveWindow: React.FC = () => {
  const [team, setTeam] = useState<UserItem[]>(readTeam);
  const [launchAt, setLaunchAt] = useState<string | null>(getWelcomeLaunchAt);
  const [demo, setDemo] = useState<Record<string, string>>({});
  const [simulating, setSimulating] = useState(false);
  const [excluded, setExcluded] = useState<string[]>(readExcluded);
  const [whoOpen, setWhoOpen] = useState(false);
  const toggleExcluded = (id: string) =>
    setExcluded((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem(EXCLUDED_KEY, JSON.stringify(next));
      } catch {
        /* sin almacenamiento */
      }
      return next;
    });

  useEffect(() => {
    document.title = 'La Colonia en vivo · ECO';
    const refresh = () => {
      setTeam(readTeam());
      setLaunchAt(getWelcomeLaunchAt());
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
  // Quién cuenta hoy: todos menos quien está de vacaciones y quien se sacó a mano. Si alguno de ellos igual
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

  return (
    <div
      className="eco-welcome fixed inset-0 overflow-hidden text-white flex flex-col"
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
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-full p-[3px]" style={{ background: 'conic-gradient(from 0deg, #d4ff4a, #8ee6ff, #ff9bd2, #c9b7ff, #d4ff4a)' }}>
            <img src={ecoFace} alt="ECO" className="w-full h-full rounded-full object-cover bg-[#f3eefc]" />
          </div>
          <div>
            <p className="text-[13px] font-bold uppercase tracking-[0.18em] text-[#d4ff4a]">La Colonia en vivo</p>
            <h1 className="text-[clamp(26px,3.2vw,46px)] font-black leading-none tracking-[-0.03em]">¡Bienvenida a ECO!</h1>
          </div>
        </div>
        <div className="text-right" aria-live="polite">
          <p className="text-[clamp(44px,6vw,92px)] font-black leading-none tracking-[-0.04em] text-[#d4ff4a] tabular-nums">
            {arrived.length}
            <span className="text-white/60 text-[0.45em] font-bold"> de {total}</span>
          </p>
          <p className="text-[clamp(13px,1.2vw,18px)] font-semibold text-white mt-1">{done ? '¡Toda la Colonia llegó! 🎉' : 'ya llegaron a la Colonia'}</p>
        </div>
      </header>

      {/* Avance */}
      <div className="relative shrink-0 mx-[4vw] mt-[2.5vh] h-2.5 rounded-full bg-white/15 overflow-hidden">
        <div
          className="h-full rounded-full transition-[width] duration-700 ease-out"
          style={{ width: `${total ? (arrived.length / total) * 100 : 0}%`, background: 'linear-gradient(90deg, #8a4dff, #4be5ff 55%, #d4ff4a)' }}
        />
      </div>

      <main className="relative flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-[3vw] px-[4vw] py-[3vh]">
        {/* Constelación del equipo: cada persona es una estrella; se enciende cuando llega */}
        <section aria-label="Constelación del equipo" className="relative min-h-[320px]">
          <svg aria-hidden="true" className="absolute inset-0 w-full h-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
            {arrivedPoints.length > 1 && (
              <polyline
                points={arrivedPoints.map((p) => `${p.x},${p.y}`).join(' ')}
                fill="none"
                stroke="rgba(212,255,74,0.45)"
                strokeWidth={1.2}
                strokeDasharray="2 3"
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
                    <span aria-hidden="true" className="eco-arrive-glow absolute top-0 w-12 h-12 rounded-full bg-[#d4ff4a]/60" />
                    <div className="eco-card-in relative w-12 h-12 rounded-full p-[2.5px] shadow-[0_0_24px_rgba(212,255,74,0.6)]" style={{ background: 'linear-gradient(145deg, #d4ff4a, #4be5ff)' }}>
                      <UserAvatar user={u} size="custom" className="w-full h-full !rounded-full" imageClassName="!rounded-full" fallbackClassName="!rounded-full !text-[14px]" />
                    </div>
                    <span className="eco-card-in mt-1.5 px-2 py-0.5 rounded-full bg-[#2a0a50]/60 text-[12px] font-bold whitespace-nowrap">{firstName(u.name)}</span>
                  </>
                ) : away ? (
                  // Hoy no cuenta (vacaciones o fuera de la sesión): estrella tenue, sin titilar.
                  <span aria-hidden="true" className="flex flex-col items-center">
                    <span className="block w-1.5 h-1.5 rounded-full bg-white/20" />
                    {onVacation(u) && <span className="mt-0.5 text-[11px] opacity-70">🏖️</span>}
                  </span>
                ) : (
                  <span aria-hidden="true" className="eco-star block w-2 h-2 rounded-full bg-white/45" style={{ ['--d' as string]: `${2.4 + ((order.get(u.id) || 0) % 5) * 0.5}s` }} />
                )}
              </div>
            );
          })}
        </section>

        {/* Mini carnets de quienes acaban de llegar */}
        <section aria-label="Acaban de llegar" className="min-h-0 overflow-hidden flex flex-col gap-3">
          <p className="text-[13px] font-bold uppercase tracking-[0.16em] text-white/80">Acaban de llegar</p>
          {latest.length === 0 && (
            <p className="text-[clamp(15px,1.3vw,19px)] text-white/90 leading-snug">
              Aquí aparece cada persona apenas termina su bienvenida. Abran ECO y… ¡a llegar a la Colonia! ✦
            </p>
          )}
          {latest.map((u, i) => {
            const hobbies = splitHobbies(u.hobbies || '').slice(0, 3);
            return (
              <article
                key={u.id}
                className="eco-card-in rounded-[22px] p-[2px]"
                style={{ background: i === 0 ? 'linear-gradient(160deg, #fff1b8, #d4ff4a 25%, #4be5ff 55%, #c9b7ff)' : 'rgba(255,255,255,0.22)' }}
              >
                <div className="rounded-[20px] px-4 py-3 flex items-center gap-3.5" style={{ background: 'linear-gradient(160deg, rgba(116,66,224,0.95), rgba(58,21,128,0.95))' }}>
                  <UserAvatar user={u} size="custom" className="w-14 h-14 shrink-0 !rounded-full" imageClassName="!rounded-full" fallbackClassName="!rounded-full !text-[16px]" />
                  <div className="min-w-0">
                    <p className="text-[clamp(16px,1.4vw,21px)] font-black leading-tight truncate">{u.name}</p>
                    <p className="text-[12.5px] text-white/85 truncate">{userRoleLabel(u)} · {u.department || 'Uhura Group'}</p>
                    {hobbies.length > 0 && (
                      <p className="mt-1 text-[12.5px] font-semibold text-white truncate">
                        {hobbies.map((h) => `${hobbyEmoji(h) ? `${hobbyEmoji(h)} ` : ''}${h}`).join(' · ')}
                      </p>
                    )}
                    {u.personalDream && <p className="mt-0.5 text-[12.5px] italic text-[#d4ff4a] truncate">«{u.personalDream}»</p>}
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      </main>

      {/* Solo del prototipo: simular que el equipo va llegando, para ver la pantalla completa */}
      <footer className="relative shrink-0 flex items-center justify-between gap-4 px-[4vw] pb-[3vh] text-[12px] text-white/75">
        <span>ECO · Espacio de Creación y Operaciones · Uhura Group</span>
        <div className="ml-auto flex items-center gap-2">
        <button
          type="button"
          onClick={() => setWhoOpen((v) => !v)}
          aria-expanded={whoOpen}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-white/25 bg-white/10 hover:bg-white/20 text-white font-semibold cursor-pointer transition-colors"
        >
          <Users className="w-3.5 h-3.5" />
          ¿Quién cuenta hoy?
        </button>
        <button
          type="button"
          onClick={() => setSimulating((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-white/25 bg-white/10 hover:bg-white/20 text-white font-semibold cursor-pointer transition-colors"
        >
          {simulating ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          {simulating ? 'Pausar simulación' : 'Simular llegadas (solo prototipo)'}
        </button>
        </div>
      </footer>

      {/* «¿Quién cuenta hoy?»: quien proyecta saca del conteo a quien no estará en la sesión. Solo cambia esta pantalla. */}
      {whoOpen && (
        <div role="dialog" aria-label="¿Quién cuenta hoy?" className="absolute right-[4vw] bottom-[calc(3vh+52px)] z-20 w-[340px] max-h-[70vh] flex flex-col rounded-2xl bg-white text-[#1c0840] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.6)]">
          <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-2">
            <div>
              <p className="text-[15px] font-bold">¿Quién cuenta hoy?</p>
              <p className="text-[12px] text-[#6b6685] leading-snug">Quita a quien no estará en la sesión. Si igual hace su bienvenida, se enciende y cuenta.</p>
            </div>
            <button type="button" onClick={() => setWhoOpen(false)} aria-label="Cerrar" className="shrink-0 w-8 h-8 inline-flex items-center justify-center rounded-full hover:bg-[#f3eefc] cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <ul className="flex-1 min-h-0 overflow-y-auto px-2 pb-3">
            {people.map((u) => {
              const vacation = onVacation(u) && !arrivedIds.has(u.id);
              const checked = counts(u);
              return (
                <li key={u.id}>
                  <label className={`flex items-center gap-3 px-2 py-2 rounded-xl ${vacation ? 'opacity-60' : 'hover:bg-[#f5f3ff] cursor-pointer'}`}>
                    <input
                      type="checkbox"
                      className="w-4 h-4 accent-[#501f92]"
                      checked={checked}
                      disabled={vacation || arrivedIds.has(u.id)}
                      onChange={() => toggleExcluded(u.id)}
                    />
                    <UserAvatar user={u} size="custom" className="w-7 h-7 shrink-0 !rounded-full" imageClassName="!rounded-full" fallbackClassName="!rounded-full !text-[10px]" />
                    <span className="min-w-0 flex-1 text-[13px] font-medium truncate">{u.name}</span>
                    {vacation && <span className="shrink-0 text-[11px] font-semibold text-[#6b6685]">🏖️ De vacaciones</span>}
                    {arrivedIds.has(u.id) && <span className="shrink-0 text-[11px] font-semibold text-[#3f6212]">✦ Llegó</span>}
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Final: toda la Colonia llegó */}
      {finale && (
        <>
          <Confetti count={170} spread={3.2} className="z-30" />
          <div className="absolute inset-0 z-40 flex items-center justify-center pointer-events-none">
            <div className="eco-pop-in text-center px-10 py-8 rounded-[32px] bg-[#2a0a50]/70 backdrop-blur-md border border-white/20" style={{ ['--delay' as string]: '0.1s' }}>
              <p className="text-[clamp(40px,6vw,96px)] font-black leading-none tracking-[-0.04em] text-[#d4ff4a]">¡Toda la Colonia llegó! 🎉</p>
              <p className="mt-3 text-[clamp(16px,1.6vw,24px)] font-semibold text-white">{total} de {total} · Le damos la bienvenida a todo el equipo</p>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
