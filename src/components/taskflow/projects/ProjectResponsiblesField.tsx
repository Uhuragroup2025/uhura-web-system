import React, { useState } from 'react';
import type { UserItem } from '../types';

interface ProjectResponsiblesFieldProps {
  id: string;
  value: string[];
  onChange: (names: string[]) => void;
  users: UserItem[];
  /** Persona en sesión: se marca «(tú)». */
  currentUserName?: string;
  /** Al crear, quien crea el proyecto siempre queda incluido. */
  lockCurrentUser?: boolean;
}

/**
 * «Responsables del proyecto» (§39.4): quién ve el proyecto completo. Es el mismo campo al crear y al editar, y
 * desde el 29 Dic 2026 es una lista con casillas, como en producción (§54.2). El primero marcado es el principal.
 */
export const ProjectResponsiblesField: React.FC<ProjectResponsiblesFieldProps> = ({
  id,
  value,
  onChange,
  users,
  currentUserName,
  lockCurrentUser = false
}) => {
  // Primero los que ya están; el orden no salta mientras se marca
  const [first] = useState(() => (lockCurrentUser && currentUserName ? [currentUserName, ...value.filter((n) => n !== currentUserName)] : value));
  const names = users.filter((u) => u.status === 'Active' && u.accessLevel !== 'pending').map((u) => u.name);
  const options = [
    ...first,
    ...Array.from(new Set([...names, ...value])).filter((n) => !first.includes(n)).sort((a, b) => a.localeCompare(b, 'es'))
  ];
  return (
    <div>
      <div id={id} role="group" aria-label="Responsables del proyecto" className="max-h-52 overflow-y-auto custom-scrollbar p-1.5 rounded-xl border border-[#cbd5e1] bg-white grid grid-cols-1 sm:grid-cols-2 gap-x-2">
        {options.map((name) => {
          const isMe = name === currentUserName;
          const checked = value.includes(name);
          const locked = isMe && lockCurrentUser;
          return (
            <label key={name} className={`min-h-10 px-2 flex items-center gap-2 rounded-lg text-sm text-[#0f172a] ${checked ? 'bg-[#f8f6fd]' : 'hover:bg-[#f8fafc]'} ${locked ? '' : 'cursor-pointer'}`}>
              <input
                type="checkbox"
                checked={checked}
                disabled={locked}
                onChange={(e) => onChange(e.target.checked ? [...value, name] : value.filter((n) => n !== name))}
                className="w-4 h-4 shrink-0 accent-[#501f92]"
              />
              <span className="min-w-0 truncate">{name}{isMe ? ' (tú)' : ''}</span>
              {value[0] === name && <span className="shrink-0 text-xs text-[#475569]">principal</span>}
            </label>
          );
        })}
      </div>
      <p className="mt-1.5 text-xs text-[#475569]">Ven el proyecto completo. Quien solo está en una tarea, ve esa tarea. El principal recibe los avisos y revisa las tareas que no tienen Project Lead.</p>
    </div>
  );
};
