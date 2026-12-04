# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Qué es este repositorio

Prototipo funcional y reglas de producto de **ECO** (*Espacio de Creación y Operaciones*, antes «Orbit»), la plataforma interna de Uhura Group. **ECO en producción lo construye y opera Indunova en otro repositorio** (backend Django/Postgres). Aquí se diseña y se documenta lo que Indunova implementa. `main` es lo aprobado.

- Los identificadores técnicos conservan el nombre viejo (`OrbitAccessLevel`, `OrbitModule`, `ORBIT_PRODUCT_STATUS.md`, claves `orbit_*` de `localStorage`). No se renombran. Todo texto visible dice **ECO**.
- Todo el texto de la interfaz va en **español (es-CO)**.
- No hay backend. Los datos del prototipo (clientes, proyectos, tareas, horas, facturas) son de ejemplo y **nunca** se llevan a producción.

## Comandos

```bash
npm install
npm run dev          # Vite en http://localhost:3000 (host 0.0.0.0)
npm run typecheck    # tsc -b (también es «npm run lint»)
npm run build        # vite build — NO hace typecheck: correr typecheck aparte
npm run preview
```

- Abrir ECO directo, sin el menú del design system: `http://localhost:3000/?app=eco`.
- Prueba unitaria existente (script plano con asserts; sale con código 1 si falla):

```bash
npx tsx src/components/taskflow/health/projectHealthEngine.test.ts
```

No hay framework de pruebas ni ESLint configurados. Para comprobar pantallas se usa Playwright contra el servidor de desarrollo.

## Arquitectura

**Dos apps en un mismo bundle.** `src/App.tsx` muestra el sitio del design system (secciones en `src/sections/`) y, en la sección `taskflow-prototype`, el prototipo de ECO (`src/sections/TaskFlowPrototype.tsx`).
- Con `?app=eco`, o instalado como PWA, `src/pwa/appMode.ts` abre ECO directo y oculta el menú del design system.
- Con `?app=eco&cronograma=1`, `src/main.tsx` renderiza solo `ClientScheduleWindow`: el cronograma que se comparte con el cliente.

**El estado vive en `TaskFlowPrototype.tsx`.** Es el contenedor de todo ECO:
- Guarda en `useState` tareas, proyectos, oportunidades, plantillas, usuarios, registros de horas, notificaciones y timers.
- El estado inicial sale de `components/taskflow/mockData.ts`, `newbusiness/mockOpportunities.ts` y `templates/templateData.ts` / `catalog2026.ts`.
- Los handlers (crear tarea, registrar horas, entregar o aprobar, convertir un negocio en proyecto…) se definen ahí y bajan por props a las vistas (`MiDiaView`, `ProjectsView`, `CapacityView`, `NewBusinessView`, `TaskDetailModal`…).
- Algunas vistas se comunican por eventos de `window`, por ejemplo `eco:open-task` con `{ taskId }`.
- `localStorage` solo guarda preferencias de interfaz y el timer activo. Al recargar, los datos vuelven al ejemplo.

**Las reglas de negocio están en módulos TypeScript puros, separados de las vistas.** Ahí va la lógica nueva:
- `components/taskflow/types.ts`: contratos de datos de todo el prototipo, que son la referencia para el backend.
- `auth/permissions.ts`: `ROLE_PERMISSIONS_MATRIX` (nivel de acceso × módulo → acciones + alcance) y `can(user, action, module, ctx)`. Es la única fuente de permisos. Se complementa con `auth/taskVisibility.ts` y `deletePermissions.ts`.
- `schedule/`: fechas en días hábiles con festivos Colombia/México (`scheduleEngine`), ciclos del fee mensual (`feeCycles`), agenda personal (`personalAgenda`), sugerencia de persona por capacidad (`teamLoadAdvisor`) y cronograma del cliente (`clientTimeline`).
- `time/`: timer, registro de horas, racha y «Cerrar mi día» (`timeTrackingEngine`, `dayStreak`).
- `health/projectHealthEngine.ts`: semáforo de salud del proyecto.
- `costRules.ts`: costo por hora. `billing/`: Alegra (facturado, por conciliar, margen).
- `buckyEngine.ts`: mensajes de la mascota.
- `auth/DevQaRoleSimulator.tsx`: el «Simulador QA», para cambiar de usuario y probar permisos. Es solo del prototipo y no va a producción.

**El design system es aparte.** Las reglas de marca están en `ai-context.md`: color 70/30/15, Liquid Glass, tipografía y motion. Los tokens y estilos están en `design-system/`. `wordpress/` es el tema del sitio web y no tiene relación con ECO.

## Documentación de producto (parte de cada cambio)

Un cambio de comportamiento en el prototipo se documenta para Indunova en el mismo cambio:

- `src/docs/BACKEND_REQUIREMENTS.md`: contrato para backend, con **una sección por ronda y la más reciente al final**. El encabezado trae las **reglas vigentes** (horas, reconciliación con producción y datos de ejemplo). Esas reglas prevalecen sobre secciones anteriores que digan otra cosa: jornada de 40 h, planeación al 80 % y costo por hora ÷ 150 h, no 42 h ni 85 %.
- `src/docs/ORBIT_PRODUCT_STATUS.md`: estado del producto. El §8.0 dice qué ya está en producción, que no se rehace.
- `ORBIT_ARCHITECTURE_SPEC.md`: arquitectura canónica 1:1:1 (un servicio ganado = un proyecto), conversión a proyecto y modo manual sin HubSpot.
- Si una pantalla demo contradice una decisión documentada, **prevalece la decisión documentada** hasta alinear el prototipo.
- **Principio de reconciliación:** lo que ya funciona en producción se conserva. Si producción tiene otra regla, prevalece producción y se avisa a Uhura para decidir.
- Frontera entre sistemas: **HubSpot** (CRM y etapas del negocio), **ECO** (alcance, cotización y operación) y **Alegra** (facturación y cartera, solo lectura).

## Flujo de trabajo con ramas

- No se trabaja directo sobre `main`. Cada ronda sale de `main` en su propia rama con prefijo `uhura/` y fecha o tema (por ejemplo `uhura/comercial-2026-12-04`), y llega por pull request. El PR resume la ronda y apunta a su sección de `BACKEND_REQUIREMENTS.md`.
- Las propuestas en evaluación viven en su propia rama hasta que se aprueban. Por ejemplo, La Colonia está en `uhura/la-colonia`.
- Los pedidos a producción van a Indunova como tickets de **errores** o **mejoras**, no como código.
