/**
 * Salida segura de un formulario (23 Dic 2026, §41.1). Un clic por fuera, la X o «Cancelar» no borran lo escrito:
 * si hay cambios, ECO pregunta antes de cerrar. Sin cambios, cierra de una vez.
 *
 * `dirty` se marca con cualquier cambio dentro del formulario: poner `onChangeCapture={guard.markDirty}` en el contenedor.
 */
import React, { useEffect, useState } from 'react';

export function useDiscardGuard({ isOpen, onClose, title, discardLabel }: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  discardLabel: string;
}) {
  const [dirty, setDirty] = useState(false);
  const [asking, setAsking] = useState(false);

  // Cada vez que se abre o se cierra, empieza sin cambios
  useEffect(() => { setDirty(false); setAsking(false); }, [isOpen]);

  const requestClose = () => (dirty ? setAsking(true) : onClose());

  const dialog = asking ? (
    <div role="alertdialog" aria-modal="true" aria-labelledby="discard-title" className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-sm w-full border border-[#e2e8f0] shadow-2xl p-5 space-y-3 text-xs">
        <h3 id="discard-title" className="font-extrabold text-base text-[#0f172a]">{title}</h3>
        <p className="text-[#475569]">Lo que escribiste se va a perder.</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-[#e2e8f0] bg-white text-[#64748b] font-semibold cursor-pointer">{discardLabel}</button>
          <button type="button" autoFocus onClick={() => setAsking(false)} className="px-4 py-2 rounded-xl bg-[#501f92] hover:bg-[#381566] text-white font-bold cursor-pointer">Seguir editando</button>
        </div>
      </div>
    </div>
  ) : null;

  return { markDirty: () => setDirty(true), requestClose, dialog };
}
