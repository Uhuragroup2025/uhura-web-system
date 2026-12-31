import React, { useEffect, useRef, useState } from 'react';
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
/** Computador: dos filas de cinco y el resto se abre con «+N». En celular y tablet se deslizan todas. */
const VISIBLE = 10;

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
  const hidden = showAll || items.length <= VISIBLE ? 0 : items.length - (VISIBLE - 1);
  // Celular y tablet: si quedan caras a la derecha, el borde se difumina para que se note que se desliza
  const strip = useRef<HTMLUListElement>(null);
  const [more, setMore] = useState(false);
  const checkMore = () => {
    const el = strip.current;
    if (el) setMore(el.scrollWidth - el.clientWidth - el.scrollLeft > 4);
  };
  useEffect(() => {
    checkMore();
    if (!strip.current) return;
    const seen = new ResizeObserver(checkMore);
    seen.observe(strip.current);
    return () => seen.disconnect();
  }, [items.length]);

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
    <section aria-labelledby="radar-title" className="@container bg-white rounded-2xl border border-[#e2e8f0] p-4">
      <h2 id="radar-title" className="text-base font-semibold text-[#0f172a]">Radar del equipo</h2>
      {!current ? (
        <p className="py-3 text-sm text-[#475569]">Sin ausencias ni fechas especiales por ahora.</p>
      ) : (
        /* Según el ancho de la tarjeta, no de la pantalla: si es ancha, la elegida va a la izquierda y las caras al lado */
        <div className="@[610px]:mt-3 @[610px]:flex @[610px]:items-center @[610px]:gap-6">
          <div aria-live="polite" className="mt-3 flex items-center gap-3 min-h-16 @[610px]:mt-0 @[610px]:w-64 @[610px]:shrink-0">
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
            <ul
              ref={strip}
              onScroll={checkMore}
              className={`mt-3 pt-3 border-t border-[#e2e8f0] flex gap-x-2 gap-y-2 @[610px]:mt-0 @[610px]:pt-0 @[610px]:border-t-0 @[610px]:border-l @[610px]:pl-6 @[610px]:flex-1 @[610px]:min-w-0 @2xl:gap-x-4 xl:flex-wrap max-xl:overflow-x-auto max-xl:overscroll-x-contain max-xl:snap-x max-xl:scroll-px-1 max-xl:-mr-4 max-xl:pr-4 max-xl:-ml-1 max-xl:pl-1 max-xl:@[610px]:ml-0 max-xl:@[610px]:pl-6 max-xl:pb-1 max-xl:@[610px]:pt-1 max-xl:[scrollbar-width:none] max-xl:[&::-webkit-scrollbar]:hidden ${more ? 'max-xl:[mask-image:linear-gradient(to_right,#000_calc(100%-56px),transparent)]' : ''}`}
            >
              {items.map((item, i) => {
                const on = item.key === current.key;
                return (
                  <li key={item.key} className={`flex justify-center shrink-0 snap-start ${hidden && i >= VISIBLE - 1 ? 'xl:hidden' : ''}`}>
                    <button type="button" aria-pressed={on} aria-label={`${item.title}. ${item.when}`} title={item.title} onClick={(e) => { setChosen(item.key); e.currentTarget.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' }); }} className="flex flex-col items-center gap-1 cursor-pointer group">
                      <span className={`p-0.5 rounded-full ring-2 transition-shadow ${on ? 'ring-[#501f92]' : 'ring-transparent group-hover:ring-[#c4b5fd]'}`}>{face(item, false)}</span>
                      <span className={`text-xs ${on ? 'font-semibold text-[#501f92]' : 'text-[#475569]'}`}>{item.kind === 'arrival' ? 'Llegó' : shortDay(item.days)}</span>
                    </button>
                  </li>
                );
              })}
              {hidden > 0 && (
                <li className="hidden xl:flex justify-center">
                  <button type="button" onClick={() => setShowAll(true)} aria-label={`Ver ${hidden} más`} className="flex flex-col items-center gap-1 cursor-pointer">
                    <span className="p-0.5"><span className="w-12 h-12 rounded-full bg-[#f1f5f9] hover:bg-[#e2e8f0] text-sm font-semibold text-[#475569] flex items-center justify-center">+{hidden}</span></span>
                    <span className="text-xs text-[#475569]">Más</span>
                  </button>
                </li>
              )}
            </ul>
          )}
        </div>
      )}
      {onOpenColonia && (
        <button type="button" onClick={onOpenColonia} className="mt-2 -mb-2 min-h-11 inline-flex items-center gap-1.5 text-sm font-medium text-[#501f92] hover:underline cursor-pointer">
          Ir a la colonia <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
    </section>
  );
};
