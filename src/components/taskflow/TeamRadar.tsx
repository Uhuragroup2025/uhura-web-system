import React, { useState } from 'react';
import { ArrowRight, Award, Cake, Calendar, CalendarOff, Hand, type LucideIcon } from 'lucide-react';
import { UserAvatar } from './UserAvatar';
import { UserItem } from './types';

export type RadarKind = 'arrival' | 'holiday' | 'absence' | 'birthday' | 'anniversary';
export interface RadarItem {
  key: string;
  kind: RadarKind;
  /** Días que faltan; 0 = hoy. */
  days: number;
  user?: UserItem;
  name?: string;
  title: string;
  when: string;
}

const KIND_ICON: Record<RadarKind, LucideIcon> = { arrival: Hand, holiday: Calendar, absence: CalendarOff, birthday: Cake, anniversary: Award };
/** Dos filas de cuatro; el resto se abre con «+N». */
const VISIBLE = 8;

const shortDay = (days: number) => {
  if (days <= 0) return 'Hoy';
  if (days === 1) return 'Mañana';
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }).replace('.', '').replace(' de ', ' ');
};
const dayNumber = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); return d.getDate(); };

/**
 * Radar del equipo (§60.3): caras en vez de una lista larga, como las historias de las redes. Arriba se lee la que está
 * elegida (llega con la más cercana) y abajo están las demás, cada una con su fecha.
 */
export const TeamRadar: React.FC<{
  items: RadarItem[];
  onOpenPerson?: (item: RadarItem) => void;
  onOpenColonia?: () => void;
}> = ({ items, onOpenPerson, onOpenColonia }) => {
  const [chosen, setChosen] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const current = items.find((i) => i.key === chosen) || items[0];
  const shown = showAll || items.length <= VISIBLE ? items : items.slice(0, VISIBLE - 1);

  const face = (item: RadarItem, big: boolean) => {
    const Icon = KIND_ICON[item.kind];
    const size = big ? 'w-14 h-14' : 'w-12 h-12';
    if (!item.user && !item.name) {
      return (
        <span className={`${size} rounded-full bg-[#ede9fe] text-[#501f92] flex items-center justify-center font-bold ${big ? 'text-xl' : 'text-base'}`} aria-hidden="true">{dayNumber(item.days)}</span>
      );
    }
    return (
      <span className="relative flex">
        <UserAvatar user={item.user} name={item.name} size="custom" className={`${size} !rounded-full overflow-hidden ${big ? 'text-lg' : 'text-sm'}`} />
        <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-white text-[#501f92] shadow-sm flex items-center justify-center" aria-hidden="true"><Icon className="w-3 h-3" /></span>
      </span>
    );
  };

  return (
    <section aria-labelledby="radar-title" className="bg-white rounded-2xl border border-[#e2e8f0] p-4">
      <h2 id="radar-title" className="text-base font-semibold text-[#0f172a]">Radar del equipo</h2>
      {!current ? (
        <p className="py-3 text-sm text-[#475569]">Sin ausencias ni fechas especiales por ahora.</p>
      ) : (
        <>
          <div aria-live="polite" className="mt-3 flex items-center gap-3 min-h-16">
            {face(current, true)}
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#0f172a]">{current.title}</p>
              <p className="text-xs text-[#475569] mt-0.5">{current.when}</p>
              {current.user && onOpenPerson && (
                <button type="button" onClick={() => onOpenPerson(current)} className="min-h-8 text-xs font-semibold text-[#501f92] hover:underline cursor-pointer">
                  {current.kind === 'arrival' ? 'Conocer su ficha' : 'Ver su ficha'}
                </button>
              )}
            </div>
          </div>
          {items.length > 1 && (
            <ul className="mt-3 pt-3 border-t border-[#e2e8f0] grid grid-cols-4 gap-y-2">
              {shown.map((item) => {
                const on = item.key === current.key;
                return (
                  <li key={item.key} className="flex justify-center">
                    <button type="button" aria-pressed={on} aria-label={`${item.title}. ${item.when}`} title={item.title} onClick={() => setChosen(item.key)} className="flex flex-col items-center gap-1 cursor-pointer group">
                      <span className={`p-0.5 rounded-full ring-2 transition-shadow ${on ? 'ring-[#501f92]' : 'ring-transparent group-hover:ring-[#c4b5fd]'}`}>{face(item, false)}</span>
                      <span className={`text-xs ${on ? 'font-semibold text-[#501f92]' : 'text-[#475569]'}`}>{item.kind === 'arrival' ? 'Llegó' : shortDay(item.days)}</span>
                    </button>
                  </li>
                );
              })}
              {shown.length < items.length && (
                <li className="flex justify-center">
                  <button type="button" onClick={() => setShowAll(true)} aria-label={`Ver ${items.length - shown.length} más`} className="flex flex-col items-center gap-1 cursor-pointer">
                    <span className="p-0.5"><span className="w-12 h-12 rounded-full bg-[#f1f5f9] hover:bg-[#e2e8f0] text-sm font-semibold text-[#475569] flex items-center justify-center">+{items.length - shown.length}</span></span>
                    <span className="text-xs text-[#475569]">Más</span>
                  </button>
                </li>
              )}
            </ul>
          )}
        </>
      )}
      {onOpenColonia && (
        <button type="button" onClick={onOpenColonia} className="mt-2 -mb-2 min-h-11 inline-flex items-center gap-1.5 text-sm font-medium text-[#501f92] hover:underline cursor-pointer">
          Ir a la colonia <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
    </section>
  );
};
