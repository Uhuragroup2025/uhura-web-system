import React from 'react';
import { X } from 'lucide-react';
import type { UserItem } from '../types';
import { userRoleLabel } from '../userRoleLabel';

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
 * «Responsables del proyecto» (22 Dic 2026, §39.4): quién ve el proyecto completo. Es el mismo campo al
 * crear y al editar. Quien solo tiene una tarea no va aquí: ve esa tarea y nada más.
 */
export const ProjectResponsiblesField: React.FC<ProjectResponsiblesFieldProps> = ({
  id,
  value,
  onChange,
  users,
  currentUserName,
  lockCurrentUser = false
}) => {
  const options = users.filter((u) => u.status === 'Active' && u.accessLevel !== 'pending' && !value.includes(u.name));
  return (
    <div>
      <div className="min-h-9 px-2 py-1.5 rounded-xl border border-[#cbd5e1] bg-white flex flex-wrap items-center gap-1.5 focus-within:border-[#501f92]">
        {value.map((name) => {
          const isMe = name === currentUserName;
          return (
            <span key={name} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#f3eefb] text-[#501f92] text-[11px] font-semibold">
              {name}{isMe ? ' (tú)' : ''}
              {!(isMe && lockCurrentUser) && (
                <button
                  type="button"
                  aria-label={`Quitar a ${name}`}
                  onClick={() => onChange(value.filter((n) => n !== name))}
                  className="p-0.5 rounded-full hover:bg-[#e4d8f5] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </span>
          );
        })}
        <select
          id={id}
          value=""
          onChange={(e) => { if (e.target.value) onChange([...value, e.target.value]); }}
          className="flex-1 min-w-[9rem] h-6 bg-transparent text-xs text-[#64748b] focus:outline-none cursor-pointer"
        >
          <option value="">+ Agregar persona</option>
          {options.map((u) => (
            <option key={u.id} value={u.name}>{u.name} · {userRoleLabel(u)}</option>
          ))}
        </select>
      </div>
      <p className="mt-1 text-[11px] text-[#64748b]">Ven el proyecto completo. Quien solo tenga una tarea verá esa tarea.</p>
    </div>
  );
};
