# Requerimientos de Backend y Modelo de Datos (ECO)

> **Nombre del producto:** **ECO** — *Espacio de Creación y Operaciones* (antes «Orbit», renombrado en noviembre de 2026). Los identificadores técnicos (`OrbitAccessLevel`, `CanonicalOrbitAccessLevel`, nombres de archivo como `ORBIT_PRODUCT_STATUS.md`) se conservan para no romper contratos de código ni enlaces.

> **Documento de Especificación Técnica para Implementación Backend (Indunova)**
> **Fecha de Actualización:** 07 de noviembre de 2026 (Cronograma calculado al «Iniciar proyecto», rondas de ajuste editables, equipo derivado de tareas, visibilidad de tareas §15.1, arranque en producción §19, Google Chat §18, Google Calendar §20, mascota §21, acceso desde el perfil §16.1.1). Anterior: 04 de noviembre de 2026 (arquitectura 1:1:1 por servicio, ticket #132 y modo desacoplado manual)
> Este documento consolida las deudas técnicas, relaciones inmutables y reglas de producto identificadas en el QA de **Proyectos, Tareas, New Business, Cotización y Conversión a Proyectos**.

> **REGLAS VIGENTES DE HORAS (30 Nov 2026, confirmadas con Administración el 1 Dic 2026):** jornada de **40 h a la semana** (8 h por día hábil); ECO planea hasta el **80 %** (6,4 h al día); registro con referencia del 80 % y recordatorio **solo al cierre de la semana**; costo por hora = costo mensual ÷ **150 h** (85 % de 176 h, solo para costos). Si una sección anterior dice 42 h, 8,4 h o 85 % de planeación, manda §34.29 y §34.33. **El 80 % se revisa a finales de marzo de 2027 con datos de enero a marzo (§38).**

> **AVISO DE PRIVACIDAD Y GOBERNANZA:**
> La documentación pública define reglas, estructuras y comportamientos. La identidad nominal de colaboradores, correos, relaciones de reporte, calendarios individuales y crosswalk con backend se administra exclusivamente mediante **Equipo Canónico Privado**.

> **COMPONENTES EXCLUSIVOS DEL PROTOTIPO (NO VAN A PRODUCCIÓN):**
> **Principio de reconciliación con producción:** lo que ya funciona en la plataforma de producción de Indunova se conserva tal cual. Esta documentación solo pide cambios donde lo dice de forma explícita («mejora», «nuevo», «reemplaza»). Si un comportamiento descrito aquí ya existe en producción con otra regla, prevalece producción y se avisa a Uhura para decidir.
> **Datos del prototipo:** los clientes, proyectos (Tienda Online BattSaver, Fee de Yamaha y demás), tareas, timers, registros de horas, facturas y cifras del prototipo son **solo un ejercicio** para mostrar las reglas. **Nada de eso se lleva a producción** ni se usa como seed: en producción los proyectos existen cuando se crean allá (§19.1).
> **Antes de implementar, leer `ORBIT_PRODUCT_STATUS.md` §8.0:** lista ticket por ticket (#132–#147) qué ya está en producción y no se rehace, y qué es nuevo en esta entrega.
>
> El **«Simulador QA»** (selector flotante para cambiar de usuario y probar visibilidad por `accessLevel`) es una herramienta de desarrollo del prototipo. **No debe implementarse en producción**: allí la identidad y el `accessLevel` se obtienen únicamente de la sesión autenticada del usuario.

---

## 1. Modelo de Jerarquía y Taxonomía Limpia

ECO adopta una jerarquía conceptual directa y sin sobrecarga taxonómica:

$$\text{Cliente} \longrightarrow \text{Proyecto} \longrightarrow \text{Frente / Fase (Opcionales)} \longrightarrow \text{Tarea} \longrightarrow \text{TimeLog (Horas inmutables)}$$

### Definición de Dimensiones:
* **Servicio (`servicio`):** Dimensión de trabajo, disciplina o entregable (e.g. *Diseño*, *Desarrollo Web*, *Pauta*, *Parrilla de Redes*). Representa **qué se hace**.
* **Fase (`phase` / `fase`):** Dimensión temporal o etapa secuencial del proyecto (e.g. *Descubrimiento*, *Diseño UX*, *Implementación*, *Lanzamiento*). Representa **cuándo se hace**. Las fases pueden solaparse.
* **Opcionalidad según Metodología:**
  * **Fee Mensual:** `Proyecto → Frente → Tarea`
  * **Proyecto Cerrado Simple:** `Proyecto → Frente → Tarea`
  * **Proyecto Cerrado Complejo / Cascada:** `Proyecto → Fase + Frente → Tarea`

---

## 2. Inmutabilidad y Snapshots en el Registro de Horas (`TimeLog`)

El modelo `TimeLog` en base de datos no debe depender de referencias dinámicas que puedan mutar en el tiempo (como cambios de tarifa del usuario o renombramiento de cargos). Cada registro de tiempo debe ser un snapshot contable inmutable:

```typescript
interface TimeLogBackendRecord {
  id: string;                      // UUID inmutable
  taskId: string;                  // Llave foránea a la tarea
  projectId: string;               // Llave foránea directa al proyecto
  clientId: string;                // Llave foránea directa al cliente
  userId: string;                  // Identificador del usuario que ejecutó
  userNameSnapshot: string;        // Nombre al momento de la ejecución
  userRoleSnapshot: string;        // Rol del usuario al momento de la ejecución (e.g. 'Web Designer')
  hourlyCostSnapshotCOP: number;   // Costo hora real del usuario en esa fecha
  frenteNameSnapshot?: string;     // Frente imputado
  faseNameSnapshot?: string;       // Fase imputada (si aplica)
  durationSeconds: number;         // Duración registrada en segundos
  loggedDate: string;              // Fecha ISO (YYYY-MM-DD) del trabajo realizado
  startTime?: string;              // Hora inicio (HH:MM)
  endTime?: string;                // Hora fin (HH:MM)
  note: string;                    // Descripción de actividades
  deliverableUrl?: string;         // Enlace de entrega (opcional)
  reworkRoundId?: string;          // Si el tiempo corresponde a una ronda de reproceso
  createdAt: string;               // Timestamp de creación
}
```

---

## 3. Desacople de Entidades (`board` vs `projectId`)

* **Eliminación de `board`:** Actualmente en el prototipo coexisten `board` y `projectName` como strings libres. En backend, la tarea debe asociarse estrictamente con `projectId: UUID` y `clientId: UUID`.
* **Integridad Referencial:**
  * El cambio de nombre de un cliente o proyecto no debe romper las consultas de tareas ni los históricos de rentabilidad.
  * Finanzas y Cotizador consultarán el progreso consolidando por `projectId`.

---

## 4. Matriz Financiera: Horas Cotizadas vs. Horas Asignadas

* **Proyecto:** Define la bolsa total de horas vendidas (`soldHours`) y valor de venta (`soldValueCOP`).
* **Cotizador:** Genera la matriz de horas por rol cotizado (`budgetedRolesBreakdown`: e.g. 40h Diseñador, 20h Copywriter, 10h Lead PM).
* **Tarea:** Consume horas contra un rol cotizado (`budgetedRole`).
* **Validación:** El backend debe emitir una advertencia o requerir autorización cuando $\sum \text{Horas Tareas} > \text{Horas Vendidas del Proyecto}$.

---

## 5. Nomenclatura Estándar de Estados de Tarea en ECO

Para mantener consistencia en todo el ecosistema (API, UI, Notificaciones, Webhooks):

1. **`Todo` (Por hacer):** Tarea creada en backlog o asignada, aún no iniciada.
2. **`In Progress` (En proceso):** Tarea en ejecución activa por el asignatario.
3. **`Review` (En revisión):** Entregable enviado por el ejecutor a revisión interna o de cliente.
4. **`Done` (Listo):** Tarea aprobada y cerrada.

---

## 6. Gestión de Perfil de Usuario y Fotografía (`avatar_url`) — Nota para Issue #6 (Indunova)

### 6.1 Contrato del Modelo de Datos (`UserProfile` en Django)
El modelo de colaborador en Django (`UserProfile` / `User`) debe incluir el soporte de URL de avatar con capacidad nullable:
```python
# orbit_core/models.py
class UserProfile(models.Model):
    # ... otros campos existentes ...
    avatar_url = models.URLField(
        max_length=500,
        null=True,
        blank=True,
        help_text="URL pública o CDN de la fotografía de perfil del colaborador"
    )
```

### 6.2 Contrato de Serialización REST
Los endpoints de consulta (`GET /api/users/`, `GET /api/users/<id>/`, `GET /api/auth/me/`) exponen el campo serializado:
```json
{
  "id": "usr-ejemplo-001",
  "email": "colaborador@ejemplo.com",
  "first_name": "Nombre",
  "last_name": "Apellido",
  "job_title": "Product Lead",
  "official_role": "Product Lead",
  "access_level": "system_admin",
  "avatar_url": "https://storage.googleapis.com/orbit-assets/team/avatar-ejemplo.webp",
  "initials": "NA",
  "avatar_bg": "bg-[#501f92]",
  "status": "Active"
}
```

### 6.3 Definición de Almacenamiento Físico
* **Desacople Arquitectónico:** El frontend de ECO consume exclusivamente la URL suministrada por el backend y **no depende ni asume** un directorio local estático como `public/assets/team/`.
* **Proveedor de Almacenamiento:** Indunova define la infraestructura física de almacenamiento persistente (ej. Google Cloud Storage, AWS S3, MinIO o CDN dedicada).
* **Manejo de Fallbacks:**
  * Si `avatar_url` es `null`, cadena vacía o si el archivo no puede cargarse (error 404 / 500 / red), el frontend ejecuta automáticamente el fallback canónico: iniciales en texto con el fondo de color institucional (`avatarBg`).
  * En ningún caso la falta de foto debe provocar excepciones en la API ni romper la navegación del usuario.

### 6.4 Especificación para el Issue #6 de Indunova
```markdown
### [Issue #6] Soporte de Carga y Exposición de Fotografía de Perfil (avatar_url)

**Objetivo:** Permitir que los colaboradores cuenten con su fotografía de perfil persistida en backend y servida vía CDN/Storage hacia el frontend de ECO.

**Alcance Técnico para Indunova:**
1. Agregar campo `avatar_url = models.URLField(null=True, blank=True, max_length=500)` al modelo `UserProfile`.
2. Actualizar `UserProfileSerializer` para incluir `avatar_url` en respuestas de lectura y listado.
3. Habilitar endpoint para actualización de imagen:
   - Opción A: `POST /api/users/{id}/avatar/` con `multipart/form-data`.
   - Opción B: Endpoint para generación de URL pre-firmada de subida directa a bucket (GCS/S3) con callback de confirmación.
4. Validaciones de subida recomendadas:
   - Formatos permitidos: `.webp`, `.png`, `.jpg`, `.jpeg`.
   - Tamaño máximo: 2 MB.
   - Normalización: Conversión a WebP y recorte centrado 1:1 o generación de thumbnail (256x256 px).
5. Migración de datos iniciales: Si se realiza seeding, cargar las 18 imágenes del equipo en el bucket asignando sus URLs a los perfiles de `INITIAL_TEAM_SEED.md` (con `null` para perfiles sin fotografía asignada).
```

---

## 7. Soporte para Múltiples Líderes (Alcance y Proyecto) y Trazabilidad (Pendiente de Backend)

> **Estado:** Pendiente backend: soporte multi-lead (por coordinar con Indunova). En frontend, el comportamiento productivo actual mantiene:
> - En New Business: `leadUserId: UUID` como campo canónico de 1 líder de alcance, con label canónico **"Líderes de alcance"**.
> - En Proyecto: `leadUserId` / `leadName` como campo canónico de 1 líder operativo, con label canónico **"Líderes del proyecto"**.
> - En Cliente / Negocio: label canónico **"Responsable comercial"** (en New Business) y **"Responsable de cliente"** (en Proyecto/Cliente).

### 7.1 Separación Canónica de Responsabilidades
1. **Líderes de alcance (`scoping_leads`):** Preventa / scoping. Bajan requerimientos técnicos, estructuran entregables, estiman horas y participan en la propuesta técnica y handoff comercial. Puede haber 1..N líderes técnicos.
2. **Líderes del proyecto (`project_leads`):** Delivery / ejecución operativa una vez el proyecto está activo o en arranque.
3. **Responsable comercial / Responsable de cliente:** Relación de cuenta y negocio (usuarios con Access Level `commercial` o `client_relationship`). No debe confundirse ni mezclarse con el liderazgo técnico.

### 7.2 Especificación para Requerimiento Backend (Indunova)

```markdown
### [Pendiente Backend] Soporte Multi-Lead (1..N) en Oportunidades y Proyectos + Trazabilidad

**1. Oportunidades Comerciales (New Business):**
* Permitir 1..N líderes de alcance en `Opportunity`:
  * Relación Many-to-Many `scoping_leads` (o `lead_users`) o array `lead_user_ids`.
  * Mantener `lead_user_id` como clave foránea para compatibilidad con datos existentes.
* Payload esperado (POST/PATCH):
  ```json
  {
    "lead_user_id": "usr-ejemplo-001",
    "lead_user_ids": ["usr-ejemplo-001", "usr-ejemplo-002"]
  }
  ```

**2. Proyectos Operativos (ECO Projects):**
* Permitir 1..N líderes del proyecto en `Project`:
  * Relación Many-to-Many `project_leads` o array `project_lead_ids`.
  * Mantener `lead_user_id` / `lead_name` como compatibilidad con el líder principal.
* Trazabilidad de Scoping:
  * Almacenar quiénes fueron los líderes de alcance que originaron el proyecto (`scoping_lead_ids` o metadatos de conversión) para conservar historial de preventa.

**3. Directriz Crítica: Responsable Comercial / Responsable de Cliente:**
* ⚠️ **NO congelar todavía nombres técnicos nuevos** (ej. `account_manager_id` o `commercial_owner_id`).
* Primero revisar qué modelo, entidad o campo equivalente ya existe actualmente en el backend de Indunova (en la entidad de Cliente, Cuenta o Negociación) para reutilizarlo sin duplicar conceptos.
* **Estado actual de contratos en frontend:**
  * En `ClientProfile`: ya existen `accountManagerId?: string;` y `accountManagerName?: string;`.
  * En `Project` / `ProjectSummaryItem`: se expone `accountManagerName?: string;` (y opcionalmente `accountManagerId?: string;` como referencia de usuario).
  * En `Opportunity`: se conserva `commercialOwner?: string;` (mapeado desde Deals de HubSpot o colaboradores comerciales).
  * **Pendiente con backend:** Validar si Indunova persistirá una FK de usuario canónica (`account_manager_id`) en la tabla de proyectos o si continuará derivándose en runtime desde la entidad `ClientProfile`.

**4. Regla de Migración y Compatibilidad:**
* **Datos existentes:** Poblar la relación múltiple con el ID del líder único existente (`lead_user_id` -> `[lead_user_id]`).
* **Escritura retrocompatible:** Si frontend o una integración externa solo envía el ID singular, backend debe actualizar automáticamente la relación múltiple con ese único miembro.
* **Filtros Mi Día:** Consultar `Q(lead_user_id=request.user.id) | Q(scoping_leads__id=request.user.id)` para que la oportunidad y el proyecto aparezcan en el panel de todos los líderes responsables.
```

### 7.3 Flujo de Conversión New Business → Proyecto
Cuando backend exponga el soporte multi-lead:
1. **Trazabilidad heredada:** `ConvertOpportunityModal` muestra a los líderes de alcance y al responsable comercial como datos heredados de solo lectura.
2. **Propuesta operativa:** Los líderes de alcance se preseleccionan automáticamente como propuesta inicial de líderes del proyecto.
3. **Confirmación / Ajuste:** El usuario puede confirmar, quitar o agregar líderes operativos reales antes de crear el proyecto.
4. **Desacoplamiento:** El responsable comercial o de cliente se mantiene por separado y nunca forma parte del selector técnico.

---

## 8. Responsabilidad Comercial vs Responsable de Cliente (Consistencia de Contratos)

### 8.1 Responsable Comercial (`commercialOwner` en New Business)
* **Contrato actual:** `commercialOwner?: string` en la entidad `Opportunity`.
* **Derivación de UI:** El selector de la interfaz se alimenta del catálogo de usuarios de ECO con nivel/capacidad `commercial` (`OrbitAccessLevel: 'commercial'` o funciones comerciales equivalentes). Al seleccionar un usuario de la lista, el valor guardado en `commercialOwner` es el nombre canónico del usuario (`user.name`), preservando compatibilidad exacta con el contrato de persistencia actual de Indunova sin crear campos no soportados (como `commercialOwnerId`).
* **Sincronización HubSpot:** Si el Deal importado trae un owner comercial (`deal.commercialOwner`), la UI busca coincidencia con los usuarios de ECO. Si no existe mapeo unívoco, se deja en blanco para selección explícita del usuario sin suposiciones ni hardcoding.

### 8.2 Responsable de Cliente (`accountManagerId` / `accountManagerName` en Proyecto)
* **Contrato en ClientProfile:** La entidad canónica de cliente almacena `accountManagerId?: string` y `accountManagerName?: string`.
* **Herencia en Nuevo Proyecto:** Al seleccionar un cliente en el Paso 1, el proyecto prellena el Responsable de cliente a partir de dicho perfil.
* **Sincronización bidireccional en UI:** Al cambiar el selector en el formulario de proyecto:
  * Si se selecciona un usuario de la lista de colaboradores con capacidad `client_relationship`, se actualizan sincrónicamente tanto `accountManagerId` (ID del usuario) como `accountManagerName` (nombre del usuario).
  * Si el cliente original tenía únicamente `accountManagerName` sin ID mapeado en runtime, se conserva dicho nombre como valor compatible.
  * Se evita en todo momento cualquier discrepancia o desincronización donde el ID corresponda a un colaborador y el nombre a otro.
* **Nota para Backend Indunova:** Actualmente la entidad `Project` en backend persiste principalmente `accountManagerName` o la relación del cliente. Mantener `accountManagerId` como referencia transitoria compatible en frontend hasta que el modelo relacional de backend confirme formalmente la clave foránea canónica para el responsable de cliente en la tabla/colección de proyectos.

---

## 9. Requerimientos Funcionales de Capacidad Semanal y Calendarios Laborales

> **Posible implementación técnica, sujeta a validación de Indunova.**
> Las definiciones funcionales aquí expresadas establecen el comportamiento esperado del sistema. Los nombres de campos (ej. `weekly_capacity_hours`, `work_calendar`, `calendar_effective_date`) y modelos son propuestas referenciales y están sujetos a la validación técnica definitiva de Indunova.

### 9.1 Reglas Funcionales de Capacidad
1. **Capacidad Semanal Base Predeterminada:** **40 horas semanales por persona** para todos los colaboradores activos (actualizado el 30 Nov 2026, antes 42 h; §34.33).
2. **Edición Restringida:** Únicamente usuarios con nivel `system_admin` pueden modificar la capacidad semanal base o el calendario laboral asignado.
3. **Estado "Sin configurar":** Solo debe presentarse en interfaz si en la base de datos el valor no existe (`null`).
4. **Fórmula Canónica de Capacidad Neta Semanal:**
   $$\text{Capacidad Neta Semanal} = \text{Capacidad Base} - \text{Horas Festivos del Calendario} - \text{Ausencias Aprobadas}$$
5. **Distribución Diaria Referencial Dinámica:** No asumir una jornada fija universal de 8 horas diarias. Para semanas estándar de 5 días hábiles (Lunes a Viernes), el valor de referencia diario se deriva dinámicamente como $\frac{\text{Capacidad Base}}{5}$ (ej. 8 h/día para una base de 40 h).
6. **Calendarios Laborales Explícitos (Colombia y México):**
   - Configuración individual explícita (`colombia` o `mexico`).
   - La ciudad de residencia es estrictamente informativa y **nunca determina el calendario laboral**.
   - Los días festivos aplicables se calculan exclusivamente según el calendario asignado (festivos colombianos con Ley Emiliani vs. feriados oficiales de la LFT mexicana).
   - Ausencias y licencias aprobadas se descuentan adicionalmente sobre la capacidad neta.
   - **Irretroactividad:** Las modificaciones de calendario o capacidad entran en vigor a partir de su fecha de vigencia (`calendar_effective_date`) y **no alteran ni recalculan periodos históricos cerrados**.
7. **Rol de Google Calendar:**
   > Google Calendar puede apoyar la sincronización de ausencias y vacaciones, pero no reemplaza el calendario laboral Colombia o México configurado explícitamente en Equipo & Accesos.

### 9.2 Propuesta Referencial de Modelo para Backend (Indunova)
```python
# orbit_core/models.py (Referencial - sujeto a validación técnica de Indunova)
class UserProfile(models.Model):
    # ... otros campos existentes ...
    weekly_capacity_hours = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=42.00,
        help_text="Capacidad semanal base contratada. Por defecto 40h para todos."
    )
    work_calendar = models.CharField(
        max_length=20,
        choices=[('colombia', 'Colombia'), ('mexico', 'México')],
        default='colombia',
        help_text="Calendario laboral oficial para cálculo de días hábiles y festivos."
    )
    calendar_effective_date = models.DateField(
        null=True,
        blank=True,
        help_text="Fecha de vigencia a partir de la cual entra en vigor la asignación."
    )
```

---

## 10. Requerimientos Funcionales de Registro de Tiempo (`TimeLog`), Edición Semanal y Auditoría

> **Posible implementación técnica, sujeta a validación de Indunova.**
> Los nombres de entidades (ej. `TimeLogAuditEntry`) y banderas (ej. `is_voided`) son propuestas referenciales. El backend de Indunova definirá el modelado relacional exacto garantizando el cumplimiento de las siguientes reglas de negocio:

### 10.1 Reglas de Autorización y Ciclo de Vida
1. **Validez Inmediata sin Aprobación Previa:** Todo registro de tiempo ingresado es válido inmediatamente; no requiere aprobación previa para impactar los consumos de la tarea, el presupuesto del proyecto y la capacidad del colaborador.
2. **Historial Completo en Tarea:** Cada tarea conserva y muestra el historial transparente de imputaciones (colaborador, fecha civil, duración, origen manual/timer, notas y estado).
3. **Ventana de Autocorrección Semanal:** Durante la semana civil en curso (hasta el cierre de semana), el propio colaborador puede corregir o anular libremente sus registros.
4. **Cierre Semanal y Modificación Restringida:** Tras el cierre semanal, la ventana de autocorrección se bloquea. Únicamente usuarios con nivel `leader`, `administrative`, `executive` o `system_admin` pueden modificar o anular registros cerrados, documentando obligatoriamente el motivo.
5. **Prohibición de Borrado Físico (Auditoría Inmutable):**
   - Los registros de tiempo nunca se eliminan físicamente mediante `DELETE` SQL.
   - Toda modificación o anulación (soft-delete) debe registrar: valor anterior, valor nuevo, usuario responsable, timestamp exacto (ISO UTC) y justificación.
6. **Recálculo Transaccional en Cascada:** Toda corrección o anulación ejecuta atómicamente el recálculo de horas ejecutadas de la tarea, horas disponibles restantes, horas acumuladas del proyecto y disponibilidad en el módulo de capacidad.

### 10.2 Propuesta Referencial de Modelos de Auditoría para Backend
```python
# orbit_core/models.py (Referencial - sujeto a validación técnica de Indunova)
class TimeLog(models.Model):
    # ... campos existentes ...
    is_voided = models.BooleanField(default=False, help_text="Marcado como anulado (soft-delete)")
    voided_at = models.DateTimeField(null=True, blank=True)
    voided_by = models.ForeignKey('UserProfile', null=True, blank=True, on_delete=models.PROTECT, related_name='+')
    void_reason = models.TextField(blank=True, null=True)

class TimeLogAuditEntry(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    time_log = models.ForeignKey(TimeLog, on_delete=models.CASCADE, related_name='audit_entries')
    field_modified = models.CharField(max_length=50) # 'duration_seconds', 'note', 'logged_date', 'is_voided'
    previous_value = models.TextField(null=True)
    new_value = models.TextField(null=True)
    modified_by = models.ForeignKey('UserProfile', on_delete=models.PROTECT)
    modified_at = models.DateTimeField(auto_now_add=True)
    reason = models.TextField(blank=True, null=True)
```

---

## 11. Cuentas duplicadas e históricas identificadas para conciliación por Indunova

> **AVISO DE PRIVACIDAD Y GOBERNANZA:**
> La documentación pública define reglas, estructuras y comportamientos. La identidad nominal de colaboradores, correos, relaciones de reporte, calendarios individuales y crosswalk con backend se administra exclusivamente mediante **Equipo Canónico Privado**.

Los pares de cuentas duplicadas y los perfiles históricos que requieren conciliación están identificados en Equipo Canónico Privado. Indunova deberá aplicar la inactivación lógica preservando todas las relaciones e historial.

Indunova deberá implementar en sus scripts de migración y conciliación de base de datos el estado esperado para los perfiles de usuario, garantizando que **bajo ninguna circunstancia se ejecuten borrados físicos (`DELETE`)**:

1. **Cuentas Duplicadas Identificadas para Conciliación:**
   - Conservar como activos (`is_active = True`) únicamente los perfiles canónicos oficiales de los 18 colaboradores activos.
   - Marcar los registros duplicados identificados en la matriz privada como inactivos (`is_active = False` / `status: 'Inactive'`), vinculados conceptualmente a la cuenta canónica activa.
   - **Preservar íntegramente las tareas, horas registradas (`TimeLog`), proyectos y relaciones pasadas** imputadas a estos registros.
   - Excluir perfiles inactivos de los selectores activos y endpoints de asignación.
2. **Colaboradores Históricos Desvinculados Identificados para Conciliación:**
   - Mantener los perfiles históricos desvinculados identificados en la matriz privada con `is_active = False` (`status: 'Inactive'`).
   - Excluirlos de los endpoints de listado de colaboradores activos para asignaciones de tareas, selectores de responsables y filtros de capacidad.
   - Preservar íntegramente su historial en proyectos pasados cerrados.
3. **Universo Canónico de Colaboradores Activos (18 Colaboradores):**
   - El universo activo queda cerrado y formalizado en **exactamente 18 colaboradores activos** según se define en *Equipo Canónico Privado*.
   - **Gobernanza del Perfil Ejecutivo (`executive`):** El perfil `executive` adicional definido en Equipo Canónico Privado forma parte de los 18 colaboradores activos y debe contar con usuario ECO. Su asociación con Backend User ID se resolverá durante el crosswalk con Indunova.
   - **Gobernanza de `system_admin`:** Existen dos usuarios iniciales con Access Level `system_admin` con idénticos permisos técnicos en plataforma. La diferenciación funcional y operativa (soporte técnico / producto digital vs. soporte administrativo y configuración de capacidades/calendarios) corresponde a su rol en la organización, según se define en Equipo Canónico Privado.
   - No afirmar que la conciliación ya fue ejecutada en base de datos: corresponde a las especificaciones y reglas para la ejecución de scripts por parte de Indunova.


---

## 12. Módulo New Business: Cotización Multidivisa por Servicio y Conversión Canónica a Proyectos (Regla 1:1:1 y Ticket #132)

### 12.1 Arquitectura Relacional 1:1:1
En la versión oficial (HEAD de la rama `feat/hubspot-commercial-sync-flow`), la propuesta comercial se descompone a nivel atómico:
* **1 Servicio en Alcance = 1 Bloque Comercial en Cotización = 1 Deal en HubSpot (si aplica) = 1 Proyecto Independiente en ECO**.
* La relación entre una Cotización (`QuoteProposal`) y sus servicios comerciales es de **1 a N** (`QuoteProposal` $\longrightarrow$ `ServiceCommercialItem[]`).
* Cada servicio define de manera independiente:
  * `modality`: `'fixed_project'` o `'fee_monthly'`
  * `totalValue` (si es proyecto único) o `monthlyValue` + `monthsDuration` (si es fee)
  * `currency`: `'COP'` o `'USD'`
  * `hubspotDealStage`: `'Presentación a cliente'`, `'Cierre ganado'`, `'Cierre perdido'`, `'Enviado para facturar'`.

### 12.2 Campos Numéricos en Base de Datos (Uso Obligatorio de `DECIMAL` / `NUMERIC`)
* **Problema detectado en pruebas (candidata `1c8f724`):** El backend tipó los valores monetarios como `INTEGER`, lo que rompe cuando se envían cotizaciones en USD con decimales o redondeos contables.
* **Requerimiento mandatorio:** Todos los campos de valores económicos (`sold_value`, `monthly_value`, `total_value`, `estimated_contract_value`) deben crearse como:
  ```sql
  sold_value NUMERIC(14, 2) NULL,
  monthly_value NUMERIC(14, 2) NULL
  ```
  En Django Models:
  ```python
  sold_value = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
  monthly_value = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
  ```

### 12.3 Endpoint de Conversión a Proyectos (`POST /api/convert-opportunity` - Ticket #132)
Al convertir una oportunidad con servicios ganados, el backend **NO DEBE crear un solo proyecto agrupado**. Debe iterar sobre el array de `projects` recibido en el payload y crear **un proyecto independiente en la tabla `projects` por cada servicio ganado**:
```typescript
interface ConvertedProjectPlanPayload {
  serviceId: string;
  serviceName: string;
  projectName: string;
  projectType: 'fixed_project' | 'fee_monthly';
  hubspotDealId?: string | null;
  hubspotDealStage?: string;
  soldValue?: number;
  soldMonthlyValue?: number;
  monthsDuration?: number;
  deliverableIds: string[];
  leadUserId?: string;       // ID del Líder Operativo asignado específicamente a este servicio
  leadUserName?: string;
}
```
**Reglas del endpoint:**
1. **Selección de Servicios Ganados:** El usuario comercial o líder selecciona expresamente cuáles de los servicios cotizados alcanzaron cierre ganado (`won`). El payload de conversión (`payload.projects`) contendrá únicamente los servicios aprobados por el cliente (pueden ser todos los servicios cotizados o solo un subconjunto, por ejemplo, 1 de 3). El backend crea proyectos única y exclusivamente para los servicios incluidos en el array recibido.
2. **Transaccionalidad Atómica Obligatoria (`@transaction.atomic`):** La creación de los N proyectos independientes, junto con la duplicación/asignación de sus entregables y tareas operativas, debe ejecutarse bajo una transacción atómica de base de datos. Si la creación de cualquier proyecto o tarea falla, la transacción completa debe revertirse (*rollback*) sin dejar registros huérfanos.
3. **Idempotencia:** Validar el campo `converted_project_id` en la oportunidad para evitar duplicidades si el usuario reenvía la petición.
4. Crear un registro en la tabla `projects` por cada elemento de `payload.projects`.
5. Asignar a cada proyecto su respectivo `lead_user_id` (proveniente de `project.leadUserId`).
6. Asociar todos los proyectos creados al mismo `client_id` (en cartera o nuevo).
7. Excluir expresamente cualquier servicio con etapa `'Cierre perdido'`: **los servicios perdidos NUNCA generan proyectos ni tareas**.
8. Duplicar o vincular los entregables y tareas del alcance exclusivamente al proyecto correspondiente a su servicio.

### 12.4 Modo Desacoplado / Operación Manual (Sin Token de HubSpot)
Para no bloquear New Business cuando la app privada de HubSpot esté caída o sin token válido:
1. Las oportunidades pueden crearse 100% de forma manual (sin ID de HubSpot).
2. En la Cotización, Comercial puede aprobar manualmente los servicios ganados pulsando **«Marcar como ganada 🏆»**, lo que dispara el flujo de conversión sin consultar la API de HubSpot.
3. Se registra una entrada de auditoría en la tabla de trazabilidad (`status: 'success'`, `source: 'orbit'`) indicando que la aprobación fue manual y que la reconciliación con el CRM queda pendiente.
4. **Orden de los botones en Cotización (13 Nov 2026).** «Crear negocios en HubSpot» y «Marcar como ganada 🏆» **nunca están activos a la vez**:

   | Situación | «Crear negocios en HubSpot» | «Marcar como ganada 🏆» |
   |---|---|---|
   | HubSpot conectado | Aparece al guardar la cotización: es el **primer paso**. Después pasa a «Sincronizar con HubSpot». | Solo **después** de crear los negocios. Lo normal es que «ganada» llegue al sincronizar (Cierre ganado). |
   | Sin HubSpot (sin credencial) | No se muestra. | Aparece al guardar la cotización: único camino para convertir. |

   Sin HubSpot tampoco se muestran «Traer desde HubSpot», «Trazabilidad HubSpot» ni las etiquetas «Sin negocio en HubSpot»: menos avisos mientras llega la credencial. Al conectarla, todo vuelve a aparecer sin cambiar código. En el prototipo se prueba con el interruptor «HubSpot conectado» del Simulador QA.

### 12.5 Estados Operativos de Proyecto («Por iniciar» vs «En ejecución»)
* **La conversión NO define fechas.** Cerrar un negocio y convertirlo en Cliente + Proyecto no lo hace ejecutable: el proyecto nace con `start_date = NULL`, `end_date = NULL`, `is_kicked_off = false` y se presenta como **«Por iniciar»** con la acción **«Iniciar proyecto 🚀»**.
* La conversión solo persiste la configuración contractual del cronograma en `schedule_config` por proyecto:
  `included_rework_rounds` (rondas de ajuste incluidas, sugerido 2), `rework_round_days` (días hábiles por ronda, sugerido 5), `production_weeks` (= `weeksRef` del servicio en el Alcance) y `client_kickoff_wait_days` (entrega de insumos del cliente tras el kickoff, sugerido 3; 0 si no aplica).
  - **Ronda de ajuste** = el cliente revisa una entrega, devuelve ajustes y aprueba. Es un único concepto: reemplaza el modelo anterior de «gates × tandas por gate» (`gate_count` y `gate_approval_wait_days` quedan obsoletos).
  - Todos los campos son **visibles y editables** por servicio en la conversión y se confirman en «Iniciar proyecto»; los valores sugeridos solo precargan.
  - **Solo proyectos únicos** tienen rondas. Fee mensual: `included_rework_rounds = 0`.
* Las tareas creadas en la conversión nacen sin fechas (`scheduled_date` y `due_date` vacíos).
* **«Iniciar proyecto 🚀»** (líder del proyecto) fija la fecha de arranque y calcula la línea base en **días hábiles** (excluye fines de semana y festivos de Colombia):
  ```
  total = client_kickoff_wait_days
        + production_weeks × 5
        + included_rework_rounds × rework_round_days
  ```
  - `baseline_start_date` / `baseline_end_date` se congelan en el primer arranque. Ajustes posteriores solo actualizan `forecast_end_date`.
  - Entregables: producción repartida según horas cotizadas; la entrega de insumos va tras el primer entregable; las rondas se ubican después de los entregables que revisa el cliente (los marcados «Gate» en la plantilla; si no hay, al final del último).
  - Tareas: reciben `scheduled_date` (inicio) y `due_date` (vencimiento) proporcionales a sus horas dentro del entregable. Mi Día muestra las tareas cuya ventana incluye hoy.
  - Las rondas incluidas **no son desvío**; solo una ronda adicional (`round_number > included_rework_rounds`) mueve el forecast y puede generar sobrecosto.
  - Proyectos Fee mensual: sin rondas.
* Referencia de implementación: `src/components/taskflow/schedule/scheduleEngine.ts`.

---

### 12.6 Equipo del proyecto derivado de tareas
* No existe endpoint de asignación manual de colaboradores a proyecto. El equipo es una **consulta agregada** sobre `tasks` (asignados, `budgeted_role`, `scheduled_date`, `due_date`, `budgeted_hours`) y `time_logs` (`user_id`, `budgeted_role_id`).
* Por persona y proyecto: roles desempeñados (horas cotizadas asignadas y ejecutadas por rol), carga de la semana (prorrateo en días hábiles sobre la ventana de cada tarea no completada), horas pendientes y ejecutadas.
* `covers_role = true` cuando `task.budgeted_role` no pertenece a los roles oficiales del usuario (insumo para costo real vs. cotizado).
* Reasignar una tarea **no** modifica sus horas cotizadas.

---

### 12.7 Cierre de proyecto
* Endpoint de cierre que **rechaza** la operación si existen tareas no completadas del proyecto.
* Persiste `status = 'closed'`, `actual_end_date` y un registro inmutable `project_closures`: `closed_by_user_id`, `closed_at`, `reason` (`delivered_approved` | `closed_early` | `cancelled_by_client`), `note` (obligatoria) y la foto final (`quoted_hours`, `executed_hours`, `included_rework_rounds`, `used_rework_rounds`, `baseline_end_date`, `deviation_business_days`).
* No modifica ni elimina `time_logs`, tareas ni asignaciones históricas. Detalle funcional: `ORBIT_PRODUCT_STATUS.md` Módulo 11 §11.7.

---

### 12.8 Catálogo de roles y recursos externos
* `budgeted_role` de tareas, presupuestos por entregable y plantillas solo acepta roles del catálogo oficial (`STANDARD_UHURA_ROLES`). Los datos heredados fuera del catálogo se migran a un rol oficial.
* Nueva entidad `external_resources` (por cotización y heredada al proyecto): `description`, `provider_name`, `cost_model` (`fixed` | `hourly`), `hours`, `hourly_rate`, `total_cost`, `currency`, `service_id`. Suma al costo real del proyecto (rentabilidad); **no** participa en capacidad, `planned_hours`, Mi Día ni la matriz de horas por rol.
* Creación de tareas: `scheduled_date` y `due_date` son **obligatorias** (`due_date >= scheduled_date`); una tarea nueva no nace bloqueada ni marcada como retrabajo (esos estados se aplican después en el detalle de la tarea).

---

### 12.9 Fee mensual: contrato y ciclos
* En `projects` (fee): `contract_months`, `contract_start_date`, `contract_end_date`, `rollover_policy` (`none` | `carry_over` | `contractual_cap` = 25 % de la bolsa mensual).
* `project_cycles` (un registro por mes de vigencia): `cycle_key` (`YYYY-MM` del mes en que empieza), `start_date` y `end_date` (actualizado 23 Nov 2026: el ciclo va del día del contrato al día anterior del mes siguiente; ver §34.1), `period_number`, `quoted_hours`, `rollover_hours_in`, `executed_hours` (rollup de `time_logs` de tareas del ciclo), `status` (`closed` | `active` | `upcoming`), `tasks_generated`.
* `project_contract_renewals`: `renewed_at`, `renewed_by_user_id`, `added_months`, `monthly_hours`, `note`. Una renovación agrega ciclos sin modificar los cerrados.
* `tasks.cycle_key` para fees. Job programado el primer día de cada ciclo (el día 1 si el contrato empieza el 1): abre el ciclo y clona las tareas plantilla del mes 1 (sin tiempo ni estado); idempotente por `(project_id, cycle_key)`.
* Endpoints con filtro `?cycle=YYYY-MM` para KPIs, tareas y matriz de horas; por defecto el ciclo activo.
* Notificación de renovación 30 días antes de `contract_end_date` al líder y a comercial.

---

### 12.10 Costos de operación: hardware, licencias y recursos externos en el P&G
* `hardware_assets`: agregar `serial_number`, `status` (`active` | `repair` | `retired`) y `assigned_user_id` (FK opcional a usuarios) a lo existente. Depreciación mensual = `purchase_value / useful_life_months`; por hora = mensual / 182.
* `software_licenses`: agregar `owner_user_id`, `next_renewal_date` y `license_seats` (relación licencia ↔ usuario, máximo `quantity`). Conversión a COP con la tabla única de TRM de Finanzas (fecha, moneda, valor).
* **Costo real del proyecto (P&G)** = horas registradas × costo hora de la persona + depreciación de hardware imputada + licencias imputadas + recursos externos (§12.8). Mientras alguna fuente de costo no esté disponible, el P&G debe mostrar «margen no disponible» en lugar de 100 %.

---

## 13. Módulo Capacidad: Jornada de 40 h (antes 42 h), Cálculo de Planificado vs. Ejecutado y Filtro por Área

### 13.1 Jornada Base y Deducción de Festivos/Ausencias
* La capacidad semanal predeterminada de todo colaborador activo en ECO es de **`42.0 horas semanales`** (`8.4h/día` hábil de lunes a viernes).
* Al descontar 1 día festivo oficial (ej. lunes festivo en Colombia), la capacidad neta de esa semana es `42.0 - 8.4 = 33.6h`.

### 13.2 Corrección de Cálculo de `Planificado` vs. `Ejecutado` (Hallazgo UAT #2)
* **Problema detectado en UAT #2:** El endpoint de Capacidad mostraba `Planificado: 0.0h` incluso cuando las tareas tenían fechas asignadas en su **Cronograma** (`startDate` / `dueDate`) y horas presupuestadas (`budgetedHours`), y no descontaba las horas ya registradas (`TimeLog`) de las horas libres.
* **Regla mandatoria para Backend:**
  1. **`planned_hours` (`Planificado`):** Debe sumar las horas presupuestadas (`budgeted_hours`) de las tareas asignadas al colaborador cuyo cronograma (`start_date` / `due_date`) se cruce con la semana/periodo consultado (además de las asignaciones semanales de proyecto si aplican).
  2. **`logged_hours` (`Ejecutado`):** Suma los `TimeLog` registrados por el colaborador en el periodo.
  3. **`free_hours` (`Libre`):** Debe calcularse como:
     ```python
     effective_load = max(planned_hours, logged_hours)
     free_hours = round(max(0, net_capacity - effective_load), 1)
     ```
     Así se evita mostrar `Libre: 33.6h` cuando el colaborador ya registró horas trabajadas en la semana.

### 13.3 Vista Unificada `Organización` y Permisos RBAC
* Se unifica la visibilidad de equipo y compañía en una sola vista **`Organización`** (eliminando la pestaña redundante *Mi Equipo*), habilitada para `leader`, `commercial`, `administrative`, `executive`, `client_relationship` y `system_admin`.
* **Todos** los perfiles ven **`Mi Capacidad`** (su capacidad individual), incluido `executive` (que abre por defecto en `Organización`).
* El perfil `collaborator` mantiene acceso exclusivo a **`Mi Capacidad`**.
* El endpoint debe devolver el campo `department` normalizado (`Área Creatividad`, `Área Growth`, `Área Producto`, `Área Administrativa`, `Área Comercial`, `C-Level`) para soportar el filtrado por área en el frontend.

### 13.4 Prorrateo Multi-Colaborador (`assigneeAllocations`) y Regla `0h` para `Seguidores` / `Project Lead`
> **Actualizado 18 Nov 2026 (§31):** una tarea tiene **un solo colaborador**; el trabajo en paralelo se hace con «Duplicar tarea» (horas a la mitad). El reparto entre varios colaboradores queda solo para tareas legadas.
> **Excepción, 14 Dic 2026 (§37.2):** en un proyecto interno se eligen varios participantes y se crea **una tarea por persona**, cada una con todas las horas. Sigue siendo una tarea = un colaborador.
* **Prorrateo de Bolsa en Tareas con Múltiples Ejecutores:**
  * Cuando una tarea tiene `N > 1` colaboradores (`Colaboradores`), el backend **no debe** sumar el 100% de `budgeted_hours` a cada colaborador.
  * Debe utilizar `assignee_allocations` (horas específicas asignadas a cada ejecutor sobre la bolsa de la tarea) o, en su defecto, prorratear `budgeted_hours / N` entre los colaboradores activos.
* **Impacto `0.0h` de `Seguidores` y `Project Lead`:**
  * Los usuarios en `followers` (`Seguidores`) o `project_lead` **nunca** suman horas a `planned_hours` en Capacidad ni descuentan horas de la bolsa de ejecución de la tarea.
  * Al reasignar una tarea (`Mover a Seguidores`), el colaborador saliente deja de sumar en `planned_hours` de esa tarea, pero sus `TimeLog` previamente registrados permanecen intactos en su `logged_hours` (`Ejecutado`).

---

## 14. Timer Global de Tareas: Estado Único, Persistencia y Cambio de Tarea

### 14.1 Unicidad y Persistencia del Timer Activo
* Solo puede existir **un timer activo por usuario** (`active_timer`) en toda la aplicación, sin importar si se inicia desde el Detalle de Tarea, `Mi Día` o `Tareas`.
* El estado debe persistir al navegar entre módulos, abrir/cerrar el modal de tarea y recargar la vista (`F5`).
* Al pausar (`is_paused = true`), el contador debe detenerse y el control debe cambiar a **Reanudar** en todos los puntos de entrada (Encabezado Global, Detalle de Tarea y miniaturas/filas).

### 14.2 Flujo `Cerrar el actual y cambiar`
* Al intentar iniciar una nueva tarea cuando ya existe un timer activo:
  1. **`Seguir con el actual`:** cierra el aviso y mantiene el timer vigente sin modificaciones.
  2. **`Cerrar el actual y cambiar`:**
     * Pausa el timer vigente y abre el flujo de **`Registrar tiempo`** para confirmar el tiempo trabajado de la **tarea anterior**.
     * Al confirmar el registro, persiste el `TimeLog` **únicamente en la tarea anterior** e **inicia automáticamente** el timer de la nueva tarea seleccionada, actualizando encabezado, detalle y listas.
     * Si el usuario **cancela el registro**, se mantiene el timer anterior y **no** se inicia el nuevo.
     * Garantizar idempotencia para no generar `TimeLog` duplicados ni dejar dos timers activos.

### 14.3 Restricción de Unicidad en Base de Datos para Timer Activo
* En el modelo `ActiveTimer`, aplicar una restricción única estricta para evitar inconsistencias cuando el usuario tiene múltiples pestañas de navegador abiertas:
  ```python
  class ActiveTimer(models.Model):
      user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='active_timer')
      task = models.ForeignKey('Task', on_delete=models.CASCADE)
      started_at = models.DateTimeField(auto_now_add=True)
      is_paused = models.BooleanField(default=False)
      paused_at = models.DateTimeField(null=True, blank=True)
      accumulated_seconds = models.PositiveIntegerField(default=0)
  ```
* Si entra una solicitud para iniciar un timer cuando el usuario ya tiene uno activo en otra tarea, el backend debe responder con `409 Conflict`, forzando el flujo de detención/cambio previo.

---

## 15. Reglas de «Mi Día», Sincronización de Colaboradores y Notificaciones

### 15.1 Regla de visibilidad de tareas (Mi Día, Tareas y bandeja de atención) — obligatoria para todos los perfiles
**Principio:** nadie ve en sus prioridades tareas que no le pertenecen. Ni por compartir rol, ni por ser líder de otra área, ni por tener el mismo primer nombre que otra persona. La relación de una persona con una tarea se calcula **siempre por `user_id`**, nunca por nombre.

| Relación con la tarea | Cómo se determina | Dónde aparece | Urgencia |
|---|---|---|---|
| **Responsable de ejecución** | `assignee_id`, `collaborators` o `assignee_allocations` | «Qué tengo que hacer hoy» (Mi Día) y «Mis tareas» | Normal: cuenta en pendientes, prioridad y capacidad |
| **Revisor** | Tarea en `Review` y el usuario está en `task_reviewers` (§33.4); si la tarea no tiene, el revisor por defecto del proyecto; si no, `project.lead_user_id` | Mi Día y «Mis tareas» | Normal |
| **Seguidor** | `followers` | «Siguiendo» (Mi Día plegado y pestaña en Tareas) | **Sin urgencia**: no suma a pendientes, contadores de atención, capacidad ni alertas |
| Ninguna | — | No aparece | — |

* **Mi Día · «Qué tengo que hacer hoy»** devuelve solo lo que **el cronograma pone para hoy**: tareas donde el usuario es responsable de ejecución con `scheduled_date == hoy` o `due_date == hoy`, **ventana en curso** (`scheduled_date <= hoy <= due_date`, no completada) o vencidas sin completar; las que le toca revisar; y la tarea con su timer activo. **Ningún nivel de acceso** (tampoco `leader` ni `system_admin`) recibe aquí revisiones de proyectos ajenos.
* **La prioridad no mete tareas al día.** ECO no clasifica urgencias: la urgencia viene marcada en la tarea (`priority = 'urgent'`, puesta por quien la pide). Una urgente con fecha de mañana no entra a Mi Día de hoy; se ordena primero en Tareas.
* **Sin tareas agendadas hoy:** Mi Día muestra «Próximas» (máx. 5) con las siguientes tareas propias, ordenadas por cercanía de fecha y prioridad, para que la persona pueda adelantar trabajo. No cambian su fecha ni cuentan como pendientes de hoy.
* **Orden (Mi Día y Tareas):** 1) vencidas; 2) urgentes con fecha hoy o mañana; 3) el resto por fecha más cercana (vencimiento; si no, inicio programado); a igual fecha, la de mayor prioridad. Completadas al final.
* **Excepciones de proyecto** en la bandeja «Qué requiere mi atención» (parte superior de Mi Día) (insumos y dependencias del cliente, bloqueos del equipo, desvíos de horas, retrabajos): solo de los proyectos de los que el usuario es **responsable** (`project.lead_user_id`, `account_manager_id` o líder comercial asignado). Así, al comercial o al líder les llegan los insumos y dependencias de **sus** proyectos aunque no ejecuten tareas. `executive` y `system_admin` ven todos los proyectos en la bandeja, pero **no** las tareas de otros en su lista personal.
* **Tareas · «Equipo»:** no existe para `collaborator`. Para `leader`, `commercial`, `client_relationship` y `administrative` muestra solo las tareas de los proyectos de los que es responsable. Para `executive` y `system_admin`, todas.
* **Seguidores:** se usan para que alguien revise o esté al tanto. Ver la tarea no la convierte en suya: no puede pedir revisión, no recibe recordatorios de vencimiento y no se cuenta en su carga.
* **Aceptación (QA):** con dos usuarios que comparten primer nombre (p. ej. dos «Diego» o dos «Laura»), cada uno ve únicamente sus tareas. Un colaborador no ve el selector «Equipo». Un seguidor ve la tarea en «Siguiendo» y no en «Qué tengo que hacer hoy». Una tarea urgente con fecha de mañana aparece primera en Tareas y no aparece en Mi Día de hoy.
* Implementación de referencia en el prototipo: `src/components/taskflow/auth/taskVisibility.ts` (la comparación por nombre del prototipo existe solo porque los datos de demostración no traen ID; en producción no se usa).

* **Mi Día personal (#147, en producción orbit-00092-jns):** la bandeja «Qué requiere mi atención» de `system_admin`, `administrative`, `commercial` y `client_relationship` incluye solo lo que la persona ejecuta o lidera directamente (sus bloqueos y ajustes, revisiones de las tareas que lidera, pendientes de cliente de sus proyectos, oportunidades que lidera o le tocan; formalizaciones fiscales solo para `administrative`). `leader` conserva las de los proyectos que lidera. **Cambio nuevo (decisión de Uhura, 07 Nov 2026): `executive` también queda personal**; ya no recibe las excepciones de toda la organización en Mi Día (antes se le dejaron en producción). La vista global de Dirección está en Tareas → Equipo y Capacidad → Organización. Desvíos de horas a Comercial y Relación con clientes según §15.4.
* **Urgentes de hoy primero (#146, en producción):** las tareas propias abiertas con prioridad `urgent`, `scheduled_date == hoy` o `due_date == hoy` van de primeras en la bandeja de atención, con su prioridad y fecha actuales.

### 15.2 Sincronización en Tiempo Real al Modificar Colaboradores y Notificaciones
* **Retiro / Reemplazo de Colaborador:** Al quitar a un usuario de `collaborators` / `assignee`, el backend debe excluir esa tarea de su carga **Planificada** en Capacidad, de **Mi Día** y de **Mis Tareas** de forma inmediata.
* **Adición / Asignación de Colaborador:** Al asignar o sumar a un usuario como colaborador o revisor:
  1. La tarea debe aparecer inmediatamente en **Mis Tareas** (y en **Mi Día** si vence hoy o requiere su revisión) respetando su **prioridad**.
  2. Se debe disparar una **notificación** (`Notification` / alerta en campanita) al usuario asignado con: `task_id`, `task_title`, `client_name`, `priority` y `type = 'TASK_ASSIGNED'` (o `'REVIEW_REQUESTED'`).
  3. Al abrir el panel de notificaciones, el cliente marca las alertas como `read = true` automáticamente.
* **Como quedó en producción (#146):** el aviso dice «{Quién} te asignó "{Tarea}" ({Cliente} · {Proyecto}). Prioridad {P}, entrega {fecha}.» y abre el detalle de la tarea. Si se retira a quien era responsable, la responsabilidad pasa al siguiente colaborador. Volver a guardar la tarea o cambiar horas a la misma persona **no** repite el aviso.
* **Comercial (#145, en producción):** crea tareas en proyectos y actualiza comentarios, adjuntos, horas, cronograma y estado; cada cambio queda en Actividad con autor, fecha, valor anterior y nuevo, y avisa al Project Lead y colaboradores (nunca a quien hizo el cambio). No reasigna personas.

### 15.3 Reglas de Transición de Estados por Rol en la Tarea
* **Gobernanza de Cierre:** Las vistas de lista (`Mi Día` y `Mis Tareas`) no deben exponer checkbox circular de completado rápido; el cierre y aprobación de tareas se ejecuta desde el detalle de la tarea.
* **Auto-transición a `In Progress` (`En proceso`):** Si una tarea está en `To Do` y un **Colaborador** ejecuta cualquier acción (iniciar timer, comentar, subir entregable o registrar tiempo), su estado debe pasar automáticamente a `In Progress`.
* ⚠ **Cambio (24 Nov 2026):** la tarea simplificada de §33 reemplaza esta sección: un solo botón según el momento (Iniciar → Entregar o Terminar → Aprobar o Pedir ajustes), sin selector de estado salvo para Dirección.
* **Visibilidad de Acciones por Rol:**
  * **Colaborador:** puede ejecutar `Iniciar tarea` (`To Do → In Progress`) y `Solicitar revisión` (`In Progress → Review`).
  * **Project Lead / Seguidor / Revisor:** **no** debe ver `Solicitar revisión`; tiene habilitado `Completar y aprobar` (y al marcar manualmente la tarea como completada, se asume aprobada en `Done`). Cuando la tarea entra en `Review`, se le habilitan **`Devolver`** (`Review → In Progress`) y **`Aprobar y Completar`** (`Review → Done`).

### 15.4 Visibilidad de Desvíos Presupuestales
* Cuando una tarea supera sus horas cotizadas (`logged_hours > budgeted_hours`), el endpoint de alertas/atención debe exponer el desvío (`Desvío X.Xh / Yh cotizadas`) **a Comercial (`commercial` / `client_relationship`) y al Líder del proyecto asignado (`project_lead_id` / `leader` de ese proyecto)**, siempre limitado a los proyectos de los que cada uno es responsable (§15.1); `executive` y `system_admin` ven todos.

---

## 16. Imputación por Fecha de Trabajo, Perfil Personal y La Colonia

### 16.1 Imputación de `TimeLog` por Fecha de Trabajo Ejecutado (`work_date`)
* Cada `TimeLog` debe persistir `user_id` (usuario autenticado que ejecuta el registro) y `work_date` (**Fecha del trabajo ejecutado**, por defecto la fecha actual, o la fecha seleccionada en el registro manual).
* El endpoint de **Mi Capacidad** debe agrupar y sumar `logged_hours` por `work_date` dentro de la semana laboral vigente (`Lunes` a `Viernes`) para alimentar tanto las tarjetas diarias como el desglose **`Timesheets · [Día]`**.

### 16.1.1 Acceso a ECO desde el perfil (solo `system_admin`)
* Campos en `users`: `login_username` (único, minúsculas, `[a-z0-9._-]{3,32}`), `last_login_at`, `password_hash`, `must_change_password`. La API expone `has_password` (booleano), nunca el hash.
* `POST /users/{id}/username` → valida unicidad; no toca la contraseña.
* `POST /users/{id}/temporary-password` → recibe la contraseña temporal por HTTPS, la guarda con hash, marca `must_change_password = true` e invalida las sesiones activas. Mínimo 8 caracteres.
* `POST /users/{id}/deactivate` / `reactivate` → sin borrado físico; desactivado no inicia sesión ni aparece para asignar trabajo.
* Cada acción queda en `UserProfileAuditEntry` (quién y cuándo), **sin** el valor de la contraseña. Nada de esto se registra en logs.
* **Pantalla de ingreso (13 Nov 2026, prototipo: `auth/LoginScreen.tsx`, se ve con `?login=1` o al cerrar sesión).** Fondo degradado a pantalla completa (lila → blanco → lila). Computador: a la izquierda un panel morado con bordes redondeados con el saludo «¡Hola, soy ECO!» en Playfair Display itálica (fuente de acento de ECO) y «Somos el Espacio de Creación y Operaciones de Uhura» (E, C y O resaltadas en lima), más ECO animado; a la derecha el formulario directamente sobre el fondo, sin tarjeta. Celular: solo el formulario con el logo arriba y un ECO animado pequeño encima. **ECO animado** (`auth/AnimatedEco.tsx`, sprite de 6 poses `src/assets/images/eco/eco-walk-sprite.webp`) reemplaza la imagen fija del panel: entra caminando desde fuera del panel (pasos alternados con leve rebote) se pone las manos en la cintura y guiña (lo mismo al terminar cada paseo); cada 2,5–4 s hace algo distinto (guiña, mira de frente o da un paseo corto de ida y vuelta, volteándose al regresar); guiña al pulsar «Ingresar» (~0,65 s antes de entrar) y se pone de frente si falta un dato. Con «reducir movimiento» activo (`prefers-reduced-motion`) queda quieto. Campos «Usuario» (`login_username`) y «Contraseña» con botón para mostrarla; botón «Ingresar». «¿Olvidaste tu contraseña?» muestra: pedirle a Administración una contraseña temporal (sin autoservicio por correo mientras no exista el buzón de notificaciones). Si la cuenta tiene `must_change_password`, el siguiente paso es «Crea tu contraseña» (nueva + confirmación, mínimo 8 caracteres) antes de entrar. Errores en línea, sin revelar si el usuario existe. Pie: «Uhura Group · ECO» (no el nombre del proveedor).

### 16.2 Gobernanza de Perfil Personal (`Mi Perfil`) y Vacaciones
* **Autoservicio limitado:** Cualquier usuario autenticado puede consultar y editar **únicamente su propio perfil** (`user_id == request.user.id`), restringido a los campos `hobbies` (pasatiempos e intereses), `personal_dream` (sueño o meta personal) y `pet_names` (mascotas; ya existe en la Ficha humana de producción, ver §36.6, 12 Dic 2026).
* **Restricción de edición cruzada:** Ningún rol (incluidos `leader` o `system_admin`) puede editar perfiles de terceros desde `Mi Perfil` o `La Colonia`; la edición de perfiles de otros colaboradores es exclusiva del **Administrador desde `Equipo & Accesos`**.
* **Vacaciones:** El campo de vacaciones en `Mi Perfil` es de solo lectura en autoservicio y se sincroniza automáticamente desde **Google Calendar / Equipo & Accesos**.

---

## 17. Módulo de Dirección y Finanzas: Metas Comerciales, Recálculo y Hook con Alegra

### 17.1 Persistencia de Metas Comerciales y Recálculo Automático
Indunova debe proveer dos tablas relacionales para gobernar las metas sin depender del estado del frontend:
```python
class CommercialTarget(models.Model):
    year = models.PositiveSmallIntegerField(unique=True) # ej. 2026
    annual_target_cop = models.DecimalField(max_digits=14, decimal_places=2, default=4200000000.00) # $4.200M COP
    monthly_target_cop = models.DecimalField(max_digits=14, decimal_places=2, default=350000000.00) # annual_target / 12
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)
    updated_at = models.DateTimeField(auto_now=True)

class MonthlyCommercialOverride(models.Model):
    year = models.PositiveSmallIntegerField() # ej. 2026
    month = models.PositiveSmallIntegerField() # 1 a 12
    override_amount_cop = models.DecimalField(max_digits=14, decimal_places=2) # Ajuste manual reportado por Dirección
    note = models.CharField(max_length=255, blank=True, default='')
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ('year', 'month')
```
* **Recálculo Automático:** Al actualizar `annual_target_cop`, el backend recalcula automáticamente `monthly_target_cop = annual_target_cop / 12`.
* **Prioridad de Cifra Efectiva Mensual:** Si existe un registro en `MonthlyCommercialOverride` para un mes específico, ese valor sustituye al cálculo automático de ECO (salvando delays con contabilidad mientras no haya integración). Si no existe, se calcula como: `Vendido New Business ganado en el mes + Base mensual de fees activos`. **Actualizado el 30 Nov 2026:** el cumplimiento de la meta se mide sobre **lo facturado en Alegra** (así se liquidan comisiones); lo vendido queda como indicador (§34.35).

### 17.2 Stub / Hook Desacoplado de Alegra (Cero Datos Simulados)
* **Regla estricta:** Indunova **NO debe crear modelos de cartera ficticia, saldos en mora ni facturas simuladas**.
* El endpoint de facturación real debe responder de manera honesta como stub hasta la entrega de credenciales contables:
  `GET /api/v1/finance/alegra/invoices-summary/?month=2026-11`
  ```json
  {
    "status": "pending_integration",
    "connected": false,
    "message": "Integración con Alegra pendiente de configuración de API Key contable",
    "total_invoiced_cop": null,
    "total_collected_cop": null
  }
  ```

### 17.3 Capacidad base (actualizado el 30 Nov 2026)
* **Reemplazado:** la jornada es de **`40.0 horas semanales`** (`8h/día` de lunes a viernes) para todos los colaboradores activos, configurable por persona, y ECO planea hasta el 80 % (§34.29, §34.33). Ya no aplica «42 h inmutables».
* La deducción de capacidad descuenta horas según la **`work_date`** (fecha real del trabajo ejecutado) y no según la fecha en que se envió la solicitud.

---

### 17.4 Mejoras de lógica en «Tablero» y «Finanzas» (07 Nov 2026)
Detalle funcional en `ORBIT_PRODUCT_STATUS.md` §11.9 (punto 3). Requisitos de backend:
* **P&G con costos reales:** `project_cost = Σ(time_logs.hours × person_hourly_cost vigente a la work_date) + depreciación de hardware imputada + licencias imputadas + external_resources`. Si alguna fuente no tiene datos para el periodo, la respuesta incluye `margin_available = false` y la UI no muestra 100 %.
* **Tabla de costos por persona/rol:** `person_hourly_costs` (`user_id` o `role`, `hourly_cost_cop`, `effective_from`). Retirar el costo hora de `financial_goals`.
* **Facturas:** `invoices.project_id` (o `client_id` + `service_id`) obligatorio al causar; las facturas importadas de Alegra sin vínculo quedan en estado `unreconciled` y se listan como «Por conciliar».
* **Metas:** `financial_goals` anual con distribución mensual automática (`monthly_goals`), sobrescribible por mes con auditoría (`changed_by`, `changed_at`, `reason`).
* **Proyección:** `forecast(month) = Σ fees activos (contract monthly value, mientras month ≤ contract_end_date) + hitos de facturación pendientes de proyectos únicos + Σ(oportunidades abiertas × probabilidad)`. Mantener la proyección lineal como referencia opcional.
* **TRM:** tabla única `exchange_rates` (`date`, `currency`, `rate_to_cop`), usada por licencias, cotizaciones, recursos externos y P&G; consulta por la fecha del hecho económico.
* **Alertas:** endpoint de alertas que devuelve solo proyectos en riesgo con `recommended_action`; el semáforo usa conteos agregados.

---

## 18. Integración con Google Chat (Ticket #149)
Especificación funcional y permisos en `ORBIT_PRODUCT_STATUS.md` §11.8. Requisitos de backend:

### 18.1 Modelo
* `client_google_chat_integrations` (1:1 con `clients`): `space_name`, `webhook_url_encrypted`, `webhook_last4`, `status` (`pending_test` | `active` | `inactive` | `error`), `is_default_for_projects` (default `true`), `last_test_at`, `last_test_result`, `last_test_error`, `updated_by_user_id`, `updated_at`.
* En `projects`: `google_chat_enabled` (boolean, **default `false`**). Activado = usa el webhook del cliente. No hay webhook propio por proyecto ni `is_default_for_projects` (simplificado 07 Nov 2026). En el prototipo: `googleChatMode` `inherit_client` (activado) / `disabled`.
* Bitácora de cambios de integración (quién, cuándo, acción) sin almacenar la URL.

### 18.2 Seguridad
* **Autogestión:** el webhook lo registra `system_admin` desde la ficha del cliente. Indunova **no** necesita recibir los webhooks de los clientes; solo construye la pantalla, el guardado cifrado y el envío. Para probar, usar un espacio de prueba propio.
* La URL del webhook se guarda **cifrada** y **nunca** se devuelve por API; las respuestas solo incluyen `webhook_last4` / máscara.
* Solo `system_admin` puede crear, probar, activar, desactivar, reemplazar o eliminar el webhook (también desde el proyecto, si el cliente no tiene uno: se guarda en el cliente). `leader` solo puede activar o desactivar `google_chat_enabled` en sus proyectos.
* Las URLs no se registran en logs, tickets ni documentación.

### 18.3 Envío
* Resolución del destino según §11.8: proyecto sin activar → no se envía; activado → webhook activo del cliente; si el cliente no tiene uno activo → solo in-app.
* «Guardar y probar» envía un mensaje real de prueba; si falla, `status = error` con el detalle.
* Eventos que se publican: nueva tarea/asignación relevante, solicitud de revisión, comentario con mención o solicitud de revisión, devolución, aprobación, cambio a prioridad urgente y recordatorio de pendientes sin repetición. **No** se publican eventos de timer ni cambios sin acción requerida.
* Envío asíncrono con reintentos **idempotentes** (clave por evento y destino): un reintento no duplica mensajes. Una falla de Google Chat **no** impide guardar la acción en ECO.
* Formato: mensaje corto y amigable con estructura reconocible y enlace directo a la tarea (ej.: «👋 ¡Hola, equipo! Soy ECO 🦫. … [Ver tarea en ECO]» (ECO es un castor: usar 🦫, no 🐻)).
* Pruebas controladas (espacio de prueba) para no notificar al equipo por error.

---

## 19. Arranque en producción y migración desde COR (07 Nov 2026)
Especificación funcional en `ORBIT_PRODUCT_STATUS.md` §9.4.

### 19.1 Qué se migra y qué no
* **Sí se migra:** usuarios (perfiles, roles, calendario laboral) y **clientes** (datos fiscales, contactos, integraciones). Nada más.
* **No se migra:** proyectos, entregables, tareas, comentarios, timers ni registros de horas de COR ni de la plataforma que hoy opera Indunova. Ningún script de seed o migración puede crear proyectos o tareas con fecha anterior al arranque (**corte: 1 de noviembre de 2026**).
* Los datos de demostración del prototipo (proyectos, tareas, oportunidades, mocks) **no** se cargan en producción, igual que el Simulador QA.
* COR queda como archivo histórico de solo lectura. Antes de apagarlo, Uhura exporta (CSV/PDF) las horas y proyectos que finanzas necesite conservar; esos archivos no se importan a ECO.

### 19.1.1 Dominio y URL anterior
* Dominio final de producción: **`app.uhuragroup.com`**. Indunova debe enviar a Uhura los registros DNS requeridos (CNAME del subdominio, TXT de verificación de dominio y los que pida el certificado TLS). Uhura los configura; Indunova confirma la emisión del certificado y el despliegue.
* Solo HTTPS. Las URLs de la app (enlaces de Google Chat, correos, notificaciones) se generan con este dominio.
* La URL anterior de producción se retira cuando `app.uhuragroup.com` esté activo; durante la transición puede redirigir (301) al dominio nuevo.
* El acceso a **Equipo & Accesos** (módulo `administracion`) queda solo para `executive` (consulta) y `system_admin` (administración).

### 19.2 Proyectos vigentes al arranque
* Se crean **a mano desde la interfaz** por el líder o comercial responsable, con el flujo normal: proyecto nuevo (o conversión desde New Business si existe la oportunidad) → «Iniciar proyecto».
* «Iniciar proyecto» debe aceptar una **fecha de inicio pasada**: es la fecha real del contrato. El cronograma y los ciclos se calculan desde ahí.
* **Fee mensual iniciado antes del arranque** (caso Cristar: inicia el 1 de noviembre y se crea en ECO en diciembre): `contract_start_date` real; los meses anteriores existen como ciclos **sin tareas** («Mes 1 · fuera de ECO»); las tareas se generan solo desde el ciclo actual. Si el contrato tiene la excepción de acumular horas, el saldo inicial se registra como un ajuste manual con nota y usuario, no como horas importadas.
* Cada proyecto guarda su origen: `origin = 'new_business' | 'manual_go_live'`, y los creados con `manual_go_live` registran quién los creó y cuándo.
* Primer proyecto en producción: **Rediseño web Neroli**, creado manualmente (su cierre comercial ocurrió fuera de ECO).

### 19.3 Si hubiera muchos proyectos vigentes
Si al momento del arranque hay más proyectos vigentes de los que se pueden crear a mano en un día, se habilita una **carga única por plantilla** (CSV) con: cliente, nombre, tipo (único / fee), fecha de inicio, vigencia en meses, horas contratadas por rol, líder y responsable de cuenta. La carga:
* Solo crea el proyecto y su configuración; **nunca** tareas, horas ni comentarios.
* Corre primero en modo de prueba (`dry_run`) y devuelve un informe para que Uhura lo apruebe.
* Rechaza filas con fecha de fin anterior al corte o cliente inexistente.
* Marca los proyectos con `origin = 'import'` y deja al líder la tarea de revisar e «Iniciar proyecto».

---

## 20. Sincronización con Google Calendar · Ausencias del equipo (Ticket #149)
Especificación funcional en `ORBIT_PRODUCT_STATUS.md` §11.5 y §11.5.1.

### 20.1 Conexión
* Cuenta de servicio de Google Workspace con **solo lectura** sobre el calendario corporativo de ausencias. Uhura comparte el calendario con la cuenta que indique Indunova. Las credenciales viven en el gestor de secretos del backend; nunca en el repositorio, tickets, logs ni respuestas de API.
* `calendar_integrations`: `calendar_label`, `status` (`active` | `pending_access` | `paused` | `error`), `last_sync_at`, `last_sync_result`, `last_sync_error`, `imported_count`, `updated_by_user_id`, `updated_at`. El ID del calendario no se expone al frontend.

### 20.2 Sincronización
* Mecanismo a criterio de Indunova (notificaciones push o tarea periódica). Idempotente por `external_calendar_event_id`: re-sincronizar no duplica ausencias.
* **Asociación a la persona:** por el correo del invitado (`attendee.email` = `users.email`). Si no hay coincidencia única, el evento se guarda en `calendar_unmatched_events` (`external_event_id`, `title`, `start_date`, `end_date`, `all_day`, `reason`, `status` = `pending` | `resolved` | `ignored`) y **no** descuenta capacidad hasta que `system_admin` lo asocie.
* **Tipo e impacto por título:** «Vacaciones» → `vacation`, «Incapacidad» → `sick_leave`, «Permiso» → `personal_leave` (8 h/día); «Medio día» → `personal_leave` 4 h/día; otro → `other` 8 h/día. Reglas configurables en backend. **Cambio del 23 Dic 2026 (§41.8):** «otro» ya no descuenta hasta que alguien lo confirme.
* Evento cancelado o eliminado en el calendario → `TeamAbsenceEvent.status = 'cancelled'` (sin borrado físico).
* Fechas en día civil (sin corrimientos por zona horaria).

### 20.3 API y permisos
* `GET /integrations/google-calendar` (`system_admin`, `executive`): estado y contadores.
* `POST …/test`, `POST …/pause`, `POST …/resume` (`system_admin`).
* `GET …/unmatched` y `POST …/unmatched/{id}/resolve` con `user_id` o `ignore = true` (`system_admin`). Resolver crea el `TeamAbsenceEvent` con `source = 'google_calendar'` y queda en bitácora (quién, cuándo).

---

## 21. Mascota ECO: apariencia de temporada (07 Nov 2026)
Especificación funcional en `ORBIT_PRODUCT_STATUS.md` (Módulo 18, reglas de la mascota).
* **Valor por defecto según la fecha:** noviembre y diciembre = `christmas`; enero a octubre = `standard`. No hace falta que nadie lo active.
* Configuración de organización `mascot_skin` (`christmas` | `standard`) como **cambio manual para la temporada en curso**, editable **solo por `system_admin`**; lectura para todos los usuarios autenticados. Se guarda junto con la temporada (`navidad-2026` / `regular-2027`) y deja de aplicar al empezar la siguiente (1 de noviembre o 1 de enero). En el prototipo vive en el navegador (`eco_mascot_skin`); en producción debe persistirse en backend y quedar en bitácora (quién y cuándo la cambió).
* Imágenes: las 13 de `src/assets/images/eco/` (8 estándar + 5 navideñas `eco-christmas` y `eco-xmas-*`) van en el build; no se cargan desde backend.
* Preferencias personales (no requieren backend o pueden ir en el perfil): mascota apagada, sonido y nieve.
* Las emociones de la mascota se calculan en el frontend con las tareas propias del usuario (§15.1); no requieren endpoints nuevos.
* **Moods de ambiente (cafecito, hola, crack, agua) y la duración de las emociones:** son solo frontend (imágenes y frases en `mascot/ecoMascot.ts`, rotación aleatoria por persona en el navegador). **No requieren backend ni endpoints.** Producción solo debe incluir las imágenes `eco-xmas-*.webp` en el build. Si a futuro Uhura quiere editar las frases sin desplegar, se haría como configuración de organización (igual que `mascot_skin`); hoy no es necesario.

---

## 22. La Colonia: retos y ranking (07 Nov 2026)
Especificación funcional en `ORBIT_PRODUCT_STATUS.md` Módulo 18.
* `game_results` (`id`, `user_id`, `game_id` = `torre` | `nenufar`, `score`, `created_at`). Ranking semanal = `MAX(score)` por `user_id` y `game_id` desde el lunes 00:00 (hora Colombia) de la semana en curso; desempate por quien lo logró primero. Sin tabla propia de ranking.
* `colony_challenges` (`id`, `game_id`, `challenger_user_id`, `challenger_score`, `challenged_user_id`, `challenged_score` null hasta jugar, `status` = `pending` | `completed`, `created_at`, `completed_at`). Ganador derivado: mayor puntaje; igual = empate. Un reto se resuelve una sola vez.
* Rivales: solo usuarios activos de Equipo & Accesos, nunca uno mismo.
* Notificaciones en la campana: «X te retó en {juego} con N pts» (al retado) y «{Resultado} contra X» (a ambos, al resolverse).
* **Recordatorio de horas (ya existe en producción):** no se reimplementa. Lo que hace hoy la plataforma de Indunova (hora, canales) es la referencia; el prototipo solo replica la reacción de la mascota. **Única excepción, decidida por Uhura (07 Nov 2026): el umbral se unifica en 80 %**; si producción usa otro porcentaje, se ajusta solo ese valor.

---

## 23. ECO como PWA instalable (07 Nov 2026)
Especificación funcional en `ORBIT_PRODUCT_STATUS.md` §9.5. **Fase 1 no requiere cambios en el backend.**
* **Qué incluye el frontend (ya listo en el prototipo):** `vite-plugin-pwa` en `vite.config.ts` genera `manifest.webmanifest` y el service worker `sw.js`. Nombre «ECO · Uhura Group», íconos en `public/pwa/` (192, 512, maskable 512 y `apple-touch-icon` 180), colores `#140b24` / `#0d0718` y `start_url` `/?app=eco`. Se precargan solo el código, los estilos, los íconos y las imágenes de ECO (~2,8 MB). Las fotos del equipo (`public/assets/team`) y los logos grandes de `public/brand` no se precargan.
* **Requisitos de hosting (Indunova):**
  * Servir solo por **HTTPS** en `app.uhuragroup.com` (§19.1.1). Sin HTTPS no se puede instalar.
  * `sw.js`, `registerSW.js`, `index.html` y `manifest.webmanifest` con `Cache-Control: no-cache` (si quedan en caché del CDN, las actualizaciones no llegan). Los archivos con hash de `/assets/` pueden ir con caché larga (`immutable`).
  * `manifest.webmanifest` con `Content-Type: application/manifest+json`.
  * Si la SPA tiene rutas, todas responden con `index.html`; las llamadas a `/api/...` **nunca** pasan por el service worker (hoy no las intercepta: solo precarga archivos estáticos y fuentes).
* **Actualizaciones:** al publicar una versión nueva, la app muestra «Hay una versión nueva de ECO · Actualizar». Nunca recarga sin preguntar, para no perder un cronómetro o un formulario a medias. Revisa si hay versión nueva cada hora.
* **Al lanzar producción:** quitar del build el Simulador QA (ver nota al inicio de este documento) y el atajo `?ecoMoods=fast`; el modo app (`?app=eco` / instalada) se conserva.
* **Fuera de la fase 1 (requieren backend, a decidir):**
  * **Notificaciones push** (retos, horas por cargar, aprobaciones): llaves VAPID, endpoint para guardar la suscripción por usuario y dispositivo, y un servicio que envíe. En iPhone solo funcionan con la app instalada en la pantalla de inicio (iOS 16.4+).
  * **Registrar horas sin conexión** con sincronización posterior: necesita resolver conflictos en el backend. No se recomienda por ahora.

---

## 24. Racha de días cargados y cierre del día (07 Nov 2026)
Especificación funcional en `ORBIT_PRODUCT_STATUS.md` §9.4.1. Lógica de referencia en `src/components/taskflow/time/dayStreak.ts`.
* **Racha:** se calcula con `time_logs` existentes por usuario y día (`SUM(duration_seconds)` por `date`). Un día hábil cuenta si suma ≥ 80 % de la jornada diaria (capacidad semanal ÷ 5). Se saltan fines de semana, festivos de Colombia y días con ausencia activa (§20); no rompen la racha. Puede calcularse en el frontend con los registros de las últimas semanas o exponerse como `GET /api/me/streak` → `{ current, today_counts, today_is_workday }`. No hay ranking ni comparación entre personas.
* **Día cerrado:** tabla `day_closures` (`user_id`, `date`, `closed_at`), única por usuario y fecha. `POST /api/me/day-closures` con la fecha de hoy; idempotente. Es solo un registro de confirmación: **no bloquea ni modifica** `time_logs` (las reglas de corrección y cierre semanal no cambian). En el prototipo vive en el navegador (`eco_day_closed_v1`).
* **Aviso de las 5:00 p. m.:** es del frontend (mascota); se muestra una vez por día y no requiere backend. Si a futuro se quiere enviar también por Google Chat o push, se reutiliza el canal del recordatorio de horas de producción, sin duplicarlo.

---

## 25. Racha de equipo y logros de racha (07 Nov 2026)
Especificación funcional en `ORBIT_PRODUCT_STATUS.md` §9.4.1. Lógica de referencia en `src/components/taskflow/time/dayStreak.ts` (`computeTeamStreak`, `computeMilestones`).
* **Requiere cálculo en servidor:** cada persona solo puede leer sus propios `time_logs` (§15.1), así que la racha de equipo y los logros se calculan en el backend y se exponen ya agregados, sin horas individuales:
  * `GET /api/team/streak` → `{ current, today_loaded, today_expected, week_pct }`. Nunca devuelve quién faltó.
  * `GET /api/team/streak-milestones` → `[{ user_id, user_name, current, milestone, achieved_on, claps_count, clapped_by_me }]`. Se publica solo por comportamiento (sin preferencia de compartir).
* **Equipo esperado por día:** usuarios activos con `capacity_hours > 0`, sin ausencia activa ese día (§20). Días hábiles de Colombia. Un día cuenta para la persona si suma ≥ 80 % de `capacity_hours / 5`.
* **Hitos:** 5, 10, 20, 50 y 100 días seguidos. `achieved_on` = día en que la racha vigente alcanzó el hito. Si la racha se rompe, el hito deja de mostrarse (se celebran rachas vigentes).
* **Aplausos:** `streak_milestone_claps` (`milestone_key`, `user_id`, `created_at`), único por persona y hito; no se puede aplaudir el propio. `POST`/`DELETE /api/team/streak-milestones/{key}/clap`. En el prototipo: `eco_streak_claps_v1`.
* Opcional (fase 2): avisar en un espacio interno de Google Chat cuando alguien llega a un hito.

---

## 26. Notificaciones por correo y recordatorio semanal de horas (Ticket de integraciones, 07 Nov 2026)
Las notificaciones in-app siguen siendo la fuente principal; el correo y Google Chat (§18) son complementarios. Todas las URLs usan `app.uhuragroup.com` (§19.1.1).

### 26.1 Eventos por correo (al correo corporativo del usuario, con enlace directo al elemento)
| Evento | Destinatarios | Información mínima |
|---|---|---|
| Nueva asignación | Colaborador asignado | Tarea, cliente, proyecto, fecha de entrega, quién asignó |
| Reasignación | Colaborador agregado y colaborador retirado | El cambio y enlace a la tarea |
| Solicitud de revisión | Project Lead, revisor y seguidores habilitados | Tarea, quién solicita, enlace |
| Tarea devuelta | Colaboradores responsables | Observación, quién devolvió, enlace |
| Tarea aprobada y completada | Colaboradores responsables | Confirmación, quién aprobó, enlace |
| Comentario o mención | Responsables y mencionados con @ **que tengan acceso a la tarea** (§15.1) | Autor, fragmento, enlace |
| Cambio a prioridad urgente | Colaboradores responsables | Prioridad, fecha de entrega, quién cambió |
| Cambio relevante de cronograma | Responsables, Project Lead y seguidores | Fecha anterior, fecha nueva, enlace |
* Quien realiza la acción **no** recibe correo por su propia actividad. Si una persona cumple varios roles en el mismo evento, recibe **un solo** correo (deduplicar por `user_id` y `event_id`).
* Envío asíncrono e idempotente: una falla del proveedor no impide guardar la acción en ECO y un reintento no duplica correos.

### 26.2 Recordatorio semanal de horas (viernes, después de la jornada)
* A cada persona con **menos del 80 % de su capacidad neta semanal** registrada. Capacidad neta = capacidad − festivos − vacaciones y permisos aprobados (§20). Horas vigentes según `work_date`; los registros anulados no cuentan. Si la capacidad neta es 0 o ya alcanzó el 80 %, no se envía.
* Contenido: semana evaluada, horas registradas y capacidad neta, porcentaje, horas pendientes para el 80 %, resumen por tarea y proyecto, y botón **«Completar mis horas»** que abre esa semana en Mi Capacidad / Timesheets.
* **Resumen semanal:** `leader` → solo las personas de su área o alcance; `executive` y `system_admin` → consolidado de toda la organización.
* **Meta única de 80 % (decisión de Uhura, 07 Nov 2026):** el correo del viernes (80 % de la capacidad neta semanal), el recordatorio diario de la mascota, la racha y «Cerrar mi día» (80 % de la jornada diaria) usan el mismo porcentaje. Definirlo como una sola configuración de organización (`hours_min_ratio = 0.8`) para no tener valores distintos.

### 26.3 Proveedor de correo
* Si se requiere un proveedor, Indunova lo escala a Ana con copia a Pao indicando: servicio propuesto, accesos requeridos, remitente, registros DNS (SPF, DKIM, DMARC) y costos o límites.

### 26.4 Criterios de aceptación (del ticket)
* Los correos llegan a los destinatarios indicados y abren el elemento correcto en ECO.
* El recordatorio usa la capacidad neta y los registros vigentes de la semana evaluada.
* Una novedad de prueba de Neroli se publica **una sola vez** en el espacio correcto de Google Chat; el webhook se registra, prueba, activa y desactiva desde la plataforma (§18).
* Las vacaciones y permisos de Calendar se reflejan en el usuario y su capacidad; cambios y cancelaciones se actualizan sin duplicados (§20).
* Una falla externa no impide guardar en ECO; los reintentos no duplican notificaciones ni registros.
* Credenciales y webhooks protegidos: nunca en tickets ni documentación abierta. Pruebas controladas para no notificar al equipo por error.
* HubSpot: pendiente de credenciales y autorizaciones de Ana (§12.4 cubre la operación manual mientras tanto).

---

## 27. Métricas de la ficha del cliente (07 Nov 2026)
Especificación en `ORBIT_PRODUCT_STATUS.md` §9.4; lógica de referencia en `src/components/taskflow/clientMetrics.ts`.
* **Todo calculado, nada fijo:** proyectos (total, activos, cerrados), valor vendido (suma de `sold_value_cop`), margen promedio (proyectos cerrados con margen real), salud por dimensión y salud general. No persistir `projects_count`, `average_margin_percent`, `billed_cop`, `receivable_cop`, `health_status` ni `behavior` como valores editables; si se guardan, que sea como caché recalculada.
* **Facturado y por cobrar:** solo cuando exista la integración con Alegra (§ Módulo 10). Mientras tanto la API devuelve `null` y la UI muestra «Pendiente de la integración con facturación».
* **Salud general:** requiere al menos 2 dimensiones con datos; si no, `null` («Sin datos suficientes»). Mismo cálculo para la ficha y la lista de clientes.
* Endpoint sugerido: `GET /api/clients/{id}/metrics` y, para la lista, las mismas métricas resumidas en `GET /api/clients`.

## 28. Ronda 2 de mejoras del prototipo (10 Nov 2026)
Especificación funcional en `ORBIT_PRODUCT_STATUS.md` §8.0 puntos 3b, 3c y 3d. Esta sección reúne **todo lo que impacta backend** de esa ronda; lo puramente visual (íconos, textos, tamaños) no se repite aquí.
* **Versiones de la cotización:** tabla `quote_commercial_versions` (`quote_id`, `version`, `saved_at`, `saved_by`, `total`, `currency`, `synced_to_hubspot`, snapshot de la estructura comercial). Cada «Guardar cotización» / «Guardar cambios» crea una versión; nunca se sobrescribe la anterior.
* **Sincronización con HubSpot al editar:** si el servicio ya tiene `hubspot_deal_id`, al guardar se actualiza el monto (y la modalidad) del negocio en HubSpot. Dirección única por campo: ECO es dueño de valores y servicios; HubSpot es dueño de la etapa. Si falla, se aplica la cola de reintentos y el aviso de #133.
* **Eliminar servicio del alcance:** borra el servicio, sus entregables y actividades de la cotización y su línea comercial; si la cotización estaba guardada, pasa a «desactualizada» (exige guardar de nuevo). Si el servicio tenía negocio en HubSpot, se marca «Cierre perdido» en HubSpot con motivo «Retirado del alcance» (no se borra el negocio).
* **Costos externos y licencias:** ampliar `external_resources` con `kind` (`external` | `license`), `recurrence` (`one_time` | `monthly`), `monthly_cost` y `months`; `total_cost` = costo mensual × meses cuando es mensual. Los crea el líder en Alcance; Comercial los lee en Cotización. Se copian al proyecto al convertir y suman al costo real del P&G (§12.8).
* **Iniciar proyecto:** permiso para `commercial`, `client_relationship`, `executive`, `leader` (del proyecto) y `system_admin`.
* **Insumos del cliente (por fase, sin sumar días):** el catálogo de servicios guarda una plantilla de insumos por servicio (`title`, `type` = `access` | `client_input`, `blocking`, `phase_hint`: nombre o tipo de fase). Al iniciar el proyecto (primer arranque, sin dependencias previas) los confirmados se crean como `project_dependencies` con `deliverable_id` = fase para la que se necesitan y `expected_date` = inicio planeado de esa fase (`owner_type = client`, `requested_at` = kickoff, seguimiento del líder). **No** modifican `client_kickoff_wait_days` (queda en 0 para proyectos nuevos): un insumo solo genera desvío si su fase empieza sin él. Si la fase se reprograma, se recalcula `expected_date`.
* **Entregables:** «Enviar a revisión» pone la tarea en `Review` (nunca `Done`), crea un comentario del autor con el enlace y notifica (campana y correo, §26) al líder del proyecto, al revisor y a los seguidores. Solo líder o revisor pasan a `Done` («Aprobar») o devuelven a `In Progress` («Devolver», cuenta como ajuste).
* **Cerrar sesión:** disponible en todas las resoluciones; invalida la sesión de Google y vuelve al ingreso.
* **Montos:** aceptar decimales (2) en valores de cotización y costos externos; la UI muestra separador de miles con punto y decimales con coma.
* **Registro de tiempo:** `description` es opcional en carga manual y al detener el timer.
* **Menciones en la entrega:** el comentario de entrega admite @menciones; las personas mencionadas se suman a los destinatarios del aviso de revisión.
* **Iniciar proyecto (primer arranque):** recalcula siempre `start_date`, `scheduled_date` y `due_date` de todas las tareas del proyecto según el plan por fase; no es opcional. Al reprogramar un proyecto ya iniciado, el recálculo de tareas es opcional.
* **Conversión con varios servicios (3b):** solo se crean proyectos para los servicios con estado ganado; nunca «todos los no perdidos». Con un solo servicio, se aprueba automáticamente al convertir (#132). La selección de ganados / perdidos se guarda en la misma operación que el estado «ganada» (evitar dos escrituras donde la segunda pise la primera).
* **Fee mensual antes de iniciar (3b):** las tareas convertidas nacen sin `cycle_key`; se les asigna el mes de inicio al «Iniciar proyecto». Antes de eso, la API debe devolver todas las tareas del proyecto (no filtrar por mes).
* **Alcance con varios líderes:** cada líder guarda su servicio (`scope_services.saved_by`, `saved_at`). «Marcar alcance listo» lo puede hacer cualquier líder del alcance y exige confirmación en la UI; el backend valida antes de cambiar la oportunidad a `internal_review`: enlace de la presentación, al menos un servicio con actividades y horas, semanas ≥ 1 en cada servicio y todos los servicios guardados. Si falla, responde 422 con la lista de campos faltantes (la UI los resalta). Al pasar a `internal_review` notifica a Comercial (owner comercial) para cotizar.
* **Validación de la cotización en el servidor:** las mismas reglas de la UI (enlace válido de la calculadora; proyecto único: valor > 0; fee: valor mensual > 0 y meses ≥ 1); 422 con los campos faltantes. Estado `outdated` cuando cambia el alcance (servicio eliminado o agregado) después de guardada.
* **HubSpot, crear negocios idempotente:** «Crear negocios» solo crea los de servicios sin `hubspot_deal_id` y no perdidos (permite «Crear negocio faltante» si se agrega un servicio después); nunca duplica.
* **Esfuerzo de preventa:** endpoint `GET /api/opportunities/{id}/presales-effort` con horas registradas por persona en la tarea de preventa (no cobrables). El costo (horas × costo hora de `person_hourly_costs`, §12.10) solo para `system_admin`, `commercial`, `executive` y `administrative`.
* **Aviso de revisión:** tipo de notificación `task_review_requested` (en el prototipo, alerta «REVISIÓN») con tarea, quien entregó, revisor y mencionados.
* **Emojis más usados (opcional):** el prototipo los recuerda en el navegador; en producción pueden guardarse como preferencia del usuario (`user_preferences.frequent_emojis`). No es requisito.
* **Fechas:** la API entrega fechas en ISO (`YYYY-MM-DD` o ISO 8601 con hora); la UI las muestra como «2026-Nov-18». No guardar fechas ya formateadas como texto.
* **Lista de proyectos por estado:** `GET /api/projects?status=active|closed|archived|all` (predeterminado `active`) y conteos por estado para el filtro.
* **Eliminar tarea:** `DELETE /api/tasks/{id}` solo para `leader` (del proyecto) y `system_admin`; responde 409 si la tarea tiene registros de tiempo (se debe archivar).
* **Responsables del proyecto:** guardar `commercial_owner_id` (owner de la oportunidad) al convertir y heredar `account_manager_id` (Relación con clientes) de la cuenta. Las alertas de tareas bloqueadas (`task_blocked`) van al líder, al Comercial responsable y a Relación con clientes del proyecto.
* **Eliminar entregable:** `DELETE /api/projects/{id}/deliverables/{deliverableId}` (leader y system_admin) elimina también sus tareas; 409 si alguna tiene registros de tiempo. Tras eliminar una tarea o un entregable en un proyecto único iniciado, el servidor replanifica entregables y tareas no completadas desde `start_date` con el mismo motor del «Iniciar proyecto» (sin tocar la línea base).
* **Crear tarea:** el servidor valida título, entregable, rol, fecha de inicio y de entrega (entrega ≥ inicio) y responde 422 con los campos faltantes.
* **Insumos por gestionar (Mi Día):** endpoint con las dependencias `owner_type = client` y `status = pending` de los proyectos de los que la persona es responsable (líder, Comercial o Relación con clientes), filtradas a vencidas o con `expected_date` dentro de 5 días hábiles, ordenadas por atraso, bloqueante y `expected_date`, con el nombre de la fase (`deliverable_id`) y el conteo de las que quedan más adelante.

## 29. Catálogo de servicios 2026 y cantidad en servicios por unidad (12 Nov 2026)

Fuente: `servicios-uhura-2026-para-eco.xlsx` (catálogo normalizado: 24 servicios + 17 tiempos sueltos, solo roles existentes de ECO). En el prototipo se genera en `templates/catalog2026.ts` desde ese mismo archivo.

* **Carga (sin desarrollo):** cada servicio es una plantilla (fase = entregable, actividad = tarea con rol y horas). La columna *Alcance incluido* es la descripción. Cada tiempo suelto (ej. «Página adicional en sitio web WordPress», 4,5 h) es una plantilla de una unidad.
* **Modalidad sugerida:** la plantilla guarda `service_type` (`fixed_project` | `fee_monthly`); al agregarla al alcance, la cotización preselecciona esa modalidad y el comercial la puede cambiar.
* **Cantidad (mejora, ticket aparte):**
  * `template_activities.unit` (texto, opcional: «PDP», «post», «SKU», «artículo», «campaña»…): si existe, `estimated_hours` es por unidad. `templates.unit_label` = la unidad del servicio.
  * `scope_services.quantity` (entero ≥ 1, por defecto 1) en la línea del servicio en Alcance.
  * Al cambiar la cantidad: en las actividades con `unit`, `estimated_hours = unit_hours × quantity` y el título lleva la cantidad («Diseño gráfico · post (estático) (× 5 posts)»). Las actividades sin `unit` (gestión, aprobación, informe) no se multiplican. Guardar `unit`, `unit_hours` y `quantity` en la actividad cotizada para trazabilidad.
  * El **nombre del servicio y del entregable** también cambia con la cantidad (se guarda el nombre original del catálogo como `base_name`): «Diseño de 1 post (estático)» × 18 → «Diseño de 18 posts (estático)»; «1 campaña de email» × 3 → «3 campañas de email»; «Creativos de pauta (por creativo)» × 3 → «Creativos de pauta (× 3 creativos)»; si el nombre no dice «1 …» ni «por …» se agrega «(× N unidades)». Ese nombre es el que llega a Cotización, al nombre del proyecto y a la fase de las tareas al convertir. Con cantidad 1 vuelve al nombre original.
  * Al convertir se crea **una** tarea por actividad con las horas ya multiplicadas y el título con la cantidad (no N tareas). El rollup por rol que va a la calculadora no cambia de forma.
  * Si el líder edita a mano las horas de una actividad por unidad, `unit_hours = horas / quantity`.

## 30. Ronda 3: ajustes tras la validación en producción (12 Nov 2026)

Salen de la prueba de punta a punta en producción (`orbit-00167-dij`). Aquí van solo las reglas; la diferencia con producción está en el ticket.

**Cambios del prototipo (nuevos):**
* **Fase sugerida de los insumos:** la fase de recolección («Onboarding», «Insumos», «Kickoff», «Kick Off», «Kick-off») nunca es la fase sugerida. Comparar sin importar espacios ni guiones.
* **«Solicitar revisión» abre el panel de solicitud:** el botón rápido ya no pasa la tarea a `review` sin más. Abre el panel con enlace, archivo, mensaje y @menciones, **todos opcionales** (a veces la revisión es solo confirmar cambios hechos en una plataforma externa). Al enviar: la tarea pasa a `review`, queda un mensaje «Solicitó revisión a @revisor» (con el enlace o el mensaje si los hay) y se avisa al líder, al revisor y a los mencionados. Solo se crea un `task_deliverables` si hay enlace o archivo.
* **Timer en las filas de tareas:** mismos controles que el detalle: ▶ iniciar; corriendo: punto, ⏸ pausar / ▶ reanudar y ⏹ detener. La fila debe mostrar el estado «en pausa» y permitir detener sin abrir la tarea.
* **Detalle de la tarea en celular y tablet:** la X de cerrar va arriba a la derecha, en la línea de la ruta (cliente › proyecto › entregable); debajo el título y luego timer y «···». En escritorio, las acciones y la X quedan a la derecha del título.
* **Vista previa de «Iniciar proyecto» = plan real:** la entrega que muestra el modal sale del mismo motor que planifica las tareas (cada entregable mínimo 1 día hábil, festivos de Colombia, rondas). Si el reparto necesita más días que las semanas indicadas, la producción y la entrega mostradas crecen. Nunca mostrar una fecha distinta a la que queda guardada.
* **Iniciar el timer inicia la tarea:** al arrancar un timer sobre una tarea `todo`, pasa a `in_progress` (con registro en Actividad). Las tareas en revisión, listas o bloqueadas no cambian de estado. Iniciar la tarea no reinicia un timer que ya está corriendo.
* **«Pendiente» en Equipo del proyecto:** horas por ejecutar de las tareas abiertas = asignado − ejecutado (nunca negativo).
* **Horas sin asignar (Capacidad → Organización):** tareas abiertas sin responsable, agrupadas por rol cotizado: horas por ejecutar, horas de esta semana (tareas cuyo rango cae en la semana), número de tareas y proyectos. No suman a la carga de ninguna persona.

**Reglas que ya estaban en el prototipo y producción debe cumplir:**
* **Fee: el mes 1 cabe en el mes.** Las tareas del alcance son la plantilla del mes 1 y se planifican en 4 semanas desde el kickoff (`productionWeeks = 4`, sin rondas de ajuste). Ninguna tarea del mes 1 puede vencer después del fin del ciclo.
* **Decimales en la cotización:** se guardan y se muestran con decimales (formato es-CO: `4.500.000,50`); los totales no se redondean.
* **Carga planificada por proyecto (Mi capacidad):** agrupa las horas planificadas de las tareas abiertas de la persona por proyecto; si hay horas planificadas, el desglose no puede quedar vacío.
* **Dependencia manual con fase:** el formulario de «Nueva dependencia» permite elegir el entregable (`deliverable_id`); la fecha esperada sugerida es el inicio de esa fase.
* **Mi Día · «¿Qué requiere mi atención?»:** una tarjeta con contador y filas compactas; la acción es un enlace de texto a la derecha («Ver tarea →», «Listo para revisar →», «Gestionar insumo →»). Los insumos dicen «para {fase} · faltan N días hábiles para que bloquee».
* **Modelo de la propuesta:** el Resumen de la oportunidad muestra el tipo general (Proyecto único, Fee mensual o Mixta) según los servicios; no fijarlo en «Proyecto único».


## 31. Ronda 4: inducción con Dirección y prueba en producción (17–18 Nov 2026)

> **Estado vigente del cronograma de proyecto único (lean esto primero; 19 Nov 2026).** Las subsecciones 31 a 31.12 muestran cómo evolucionó el modelo; donde se contradicen, manda este resumen y la subsección más reciente.
> 1. **Una sola fuente de verdad:** los pasos por fase (`phase_steps`). El modal «Iniciar proyecto», su resumen, «Cronograma y acuerdos», las fechas de las tareas, el aviso de tarea fuera de fase y el insumo tardío salen del mismo cálculo (`schedule/clientTimeline.ts`).
> 2. **Total = semanas de producción × 5 + Σ días de QA del cliente.** El QA interno y los ajustes internos son tareas: van dentro de la producción. El QA del cliente es tiempo del cliente y es lo único que suma días. Días hábiles con los festivos de Colombia.
> 3. **Presentaciones al cliente** por fase, con nombre, tipo (checkpoint o aprobación) y días de QA del cliente y de ajustes. Por defecto según el área del servicio (§31.10). Quitar o agregar presentaciones no cambia la producción total (§31.12).
> 4. **Tareas:** se reparten en los días de trabajo de su fase (producción + trabajo previo a cada presentación; nunca en el QA del cliente). Las tareas de ajustes del cliente van en la ventana de ajustes de la aprobación formal de su fase.
> 5. **Cambios después de iniciar:**
>    - una tarea que pasa el último día de trabajo de su fase pide «Extender la fase» (§31.6);
>    - un insumo bloqueante recibido tarde pide «Recalcular cronograma» (§31.9);
>    - una fecha editada en «Cronograma cliente» recalcula todo lo que sigue y se aplica con «Aplicar al cronograma».
>    - La línea base no cambia; el forecast sí.
> 6. «Rondas incluidas por presentación» ya no es un campo: cada presentación incluye una ronda; una adicional es otra presentación que se cotiza (§31.9).
> 7. «Cronograma y acuerdos» se abre en una **pestaña propia** con su propia dirección, conectada en vivo al proyecto (§31.16). Si el navegador la bloquea, se muestra como modal. Es el primer paso hacia un portal del cliente.

Salen de la presentación de ECO a Dirección y RR. HH. y de la prueba con «PRUEBA CLIENTE». Aquí van las reglas; la diferencia con producción va en el ticket.

**Agenda por capacidad (motor del cronograma, `schedule/scheduleEngine.ts`):**
* Cada tarea tiene una **ventana**: desde que puede empezar (su turno en el entregable) hasta su **fecha límite** (`due_date`, protege la entrega). El **día de trabajo** (`scheduled_date`) es el primer día hábil de la ventana en que al colaborador le cabe la tarea, según lo que ya tiene agendado en **todos** sus proyectos (hasta el 80 % de la jornada: 6,4 h con 40 h/semana; sin festivos).
* Reparto de horas para «Plan» (Capacidad y motor): desde el día de trabajo se llena la jornada y lo que sobra pasa al día siguiente, sin pasar de la fecha límite (`allocateTaskHours`). Reemplaza el prorrateo uniforme entre inicio y vencimiento.
* Si una tarea no cabe en su ventana, queda en el día con más espacio y se reporta como **conflicto** en «Iniciar proyecto», con una persona sugerida **del mismo rol** que sí tenga espacio en esa ventana («Asignar a …»). La persona propuesta en el Alcance puede haberse ocupado entre la cotización y el arranque: la revisión se hace al iniciar.
* Mi Día muestra la tarea desde su día de trabajo hasta la fecha límite (no toda la ventana), así no se acumulan tareas de varios días.

**Cronograma para el cliente en «Iniciar proyecto»:**
* Cada insumo tiene una **fecha acordada con el cliente** (editable en vivo en el kickoff; por defecto, el inicio de la fase). Si un insumo **bloqueante** se acuerda después del inicio de su fase, esa fase y las siguientes se corren hasta esa fecha (`deliverableNotBefore`), y la entrega se recalcula.
* La dependencia se crea con la fecha acordada como `expected_date`.
* El panel «Cronograma para el cliente» muestra fases, rondas, compromisos y entrega final; se **descarga** (PDF desde el navegador) y se **envía por correo** (en producción, con el buzón de ECO). Queda como compromiso de ambas partes, base de las penalidades del contrato.

**Conversión a proyecto:**
* **Líder operativo por área del servicio:** Producto Digital → Product Lead; Creativo → Creative Strategy Lead; Growth → Growth Manager. El área sale del catálogo (por nombre del servicio) y, si no aparece, del área de los roles con más horas. Prefiere a los líderes asignados a la oportunidad. Comercial lo puede cambiar.
* Las notas «Las fechas no se definen aquí…» y «Pendiente de formalización…» pasan a un tooltip («¿Y las fechas?»).
* La ventana de «Propuesta ganada» muestra **todos** los líderes del alcance y **todos** los comerciales asignados.
* El aviso «Oportunidad ganada: la cotización V1 quedó aprobada y congelada» se cierra solo (como los demás avisos).

**Tareas:**
* **Un solo colaborador por tarea.** Elegir otra persona la reasigna. Para trabajo en paralelo (p. ej. dos propuestas de logo) se usa **«Duplicar tarea»**: crea una copia sin colaborador ni horas cargadas y reparte las horas cotizadas a la mitad. Quien solo hace seguimiento va en Seguidores (0 h, notificado solo si lo mencionan).
* **Aprobar y completar / Devolver:** solo el **Project Lead de la tarea** (o su revisor asignado). Los seguidores y colaboradores no ven esos botones. Si el Project Lead se ausenta, se cambia el Project Lead. Tareas legadas sin Project Lead: aprueba un líder o administrador. ⚠ *Cambio (24 Nov 2026, §33.4): «Aprobar» y «Pedir ajustes» los ven los revisores de la tarea; por defecto revisa el líder del proyecto; si el revisor está ausente, ECO sugiere otro.*
* **Retrabajos:** el formulario cambia con el origen. Cliente: causa «Feedback del cliente» (cuenta como ronda; si supera las incluidas se cobra) o «Cambio de alcance» (avisar a Comercial para cotizarlo); «Solicitado por (cliente)». QA/Interno: causa «Error interno detectado en QA» (no consume rondas ni se cobra); «Detectado por». Campo `rework.root_cause`: `client_feedback | scope_change | internal_error`. ⚠ **Cambio (29 Dic 2026, §55.2):** ya no se pide «Solicitado por» ni «Detectado por»; lo registra quien está en sesión, y solo el feedback del cliente lleva número de ronda.
* Al guardar horas (cronómetro o manual) el usuario **se queda donde estaba** (tarea o proyecto); no se navega a Mi Día.

**Horas:**
* **Mes cerrado no recibe horas** («si no se cargó a tiempo, se perdió»). Se puede cargar del mes en curso hasta hoy; el mes anterior queda abierto solo hasta el final del **primer día hábil** del mes nuevo. Nada a futuro. Validar también en el servidor (`work_date`). Aplica a todos los perfiles; las correcciones después del cierre semanal siguen la regla de §10.
* **Horario por calendario:** Colombia 8:00–18:00; México 9:00–19:00 (hora Colombia). El recordatorio de horas sale a las 4:00 p. m. (Colombia) o 5:00 p. m. (México), hora Colombia.

**Capacidad:**
* **Ritmo personal** = horas cargadas ÷ horas **planeadas** hasta hoy en la semana (incluye tareas ya completadas). Sin tareas planeadas hasta hoy: «Sin plan aún» (nunca «Rezagado»). La vista Organización mantiene el ritmo contra la capacidad.
* Al elegir un día: lista **«Agendado»** (tareas de la persona con horas planeadas ese día, con su proyecto y fecha límite; clic abre la tarea) además de los registros del día. Sirve para adelantar trabajo de otros días.
* Las tarjetas de entregable del proyecto muestran **horas cargadas / cotizadas** además del avance por tareas completadas.

**Fee mensual:**
* Al abrir cada mes, el líder decide qué pasa con las horas no usadas del mes anterior: **regla del contrato** (por defecto) o excepción solo para ese mes (no pasan / pasan todas / hasta 25 %). Campo `projects.rollover_overrides` (clave = mes que recibe, `YYYY-MM`).

**New Business:**
* **Pedir ajuste de alcance** (Comercial, después de marcar el alcance listo y antes de ganar): nota obligatoria; la oportunidad vuelve a «en elaboración» y les llega a los líderes del alcance en Mi Día («🔁 Ajustar alcance: …»). Se limpia al volver a «Marcar alcance listo». Campo `opportunity.scope_change_request`.
* En Alcance la columna de la persona se llama **«Colaborador»** (es quien ejecuta la tarea que se crea).
* El brief **no** se sincroniza desde HubSpot (las notas del lead/negocio no traen el brief): Comercial lo escribe en ECO.
* Aviso de cotización: se recalcula al corregir los campos (no queda el texto de un intento anterior).

**Proyectos internos:** un proyecto del cliente Uhura nace **no facturable** (`internal_non_billable`), por ejemplo Administrativo, Finanzas o RR. HH., para que esas áreas puedan crear tareas y cargar horas.

**Perfil:** «Sueño» pasa a **«Mi propósito»** (campo `personal_dream` sin cambio de nombre).

**Correo semanal a líderes (pendiente del buzón):** los viernes, a cada líder, cómo cerró la semana su equipo: quién cargó sus horas (meta diaria de §24) y quién no, con enlace a Capacidad. Se configura en Correos.

### 31.1 Ajustes tras la revisión del prototipo (19 Nov 2026)

**Cronograma y acuerdos para el cliente (`projects/ClientKickoffView.tsx`, `schedule/clientTimeline.ts`):**
* Vista amplia para proyectar en el kickoff. Se abre desde «Iniciar proyecto» y, con el proyecto ya iniciado, desde el botón «Cronograma cliente» del encabezado. Si algo quedó mal, se corrige con «Ajustar» (fechas, rondas, insumos) y se vuelve a abrir. Se descarga como PDF y se envía por correo.
* **Nunca muestra horas internas ni tarifas** (regla del SOW).
* Contenido de un **proyecto único**: quién está a cargo (líder, **líder suplente**, comercial o relación con el cliente, equipo); cómo se trabaja cada fase; cronograma por fase con sus hitos; insumos del cliente con la fecha acordada y qué pasa si no llegan; y los acuerdos.
* Pasos de cada fase: producción → QA interno → presentación → aprobación del cliente → ajustes de Uhura.
* Hitos de una fase que revisa el cliente: producción (inicio → fin) → QA interno (último día de producción) → **presentación** al cliente (fecha tentativa; asisten el líder y el comercial o relación con el cliente, más los técnicos de esa fase si hace falta) → **ventana de aprobación** del cliente (días por ronda − 2) → **ajustes de Uhura** (2 días hábiles, una ventana, no 16 h). Una ronda = presentación + aprobación + ajustes. El total de días no cambia.
* **Las rondas se reparten entre las fases que el cliente revisa.** Prioridad: fases marcadas «gate/aprobación»; si no hay, todas menos las de arranque o cierre (Onboarding, Insumos, Kickoff, Entrega, Cierre). Antes todas caían en la última fase. La fecha de entrega no cambia.
* Contenido de un **fee mensual**:
  * cómo funciona cada mes: semana 1, planeación y aprobación de la parrilla en 3 días hábiles; semanas 2 y 3, producción y QA; durante el mes, publicación o ejecución; semana 4, reporte y reunión de resultados;
  * lo que recibe cada mes: las tareas del primer ciclo agrupadas por frente, sin horas;
  * los acuerdos del fee.
* **Acuerdos sugeridos** (resumen del SOW; prevalece el contrato firmado; validar con Dirección):
  * rondas incluidas; las adicionales se cotizan;
  * aprobación tácita si el cliente no responde en la ventana;
  * comentarios consolidados por un solo interlocutor;
  * un insumo bloqueante tardío corre la fase y la entrega los mismos días;
  * si la espera supera 10 días hábiles, el proyecto se pausa y se reprograma;
  * los cambios de alcance se cotizan antes de ejecutarse;
  * el líder suplente asume en ausencias.
* **Líder suplente** (`projects.backup_lead`): se elige en «Iniciar proyecto» entre líderes, dirección y administración. Asume el proyecto si el líder está de vacaciones o ausente.

**New Business:**
* **Responsables del alcance = líderes de área** (`leader`, `executive`, `system_admin`). Comercial y Client Relationship van solo en «Responsable comercial». Así «Solución & Scoping» y «Comercial estrella» coinciden con lo asignado al crear la oportunidad.
* **Sugerencia de colaborador en Alcance:** solo personas con **el mismo rol oficial**. Dos roles oficiales distintos nunca son equivalentes: Creative Designer ≠ Digital Designer y Content Creator ≠ Digital Content Specialist. Sin candidatos, la actividad queda «Sin colaborador». Antes caía a todo el equipo.
* Personas inactivas (p. ej., quien ya no está en Uhura) nunca se sugieren ni se asignan.
* **Confirmar servicios ganados** (ventana previa a la celebración): Comercial marca qué servicios aprobó el cliente; solo esos se convierten. Producción hoy celebra sin preguntar: implementar esta ventana antes de la celebración.
* Las horas se muestran con un decimal y formato es-CO, por ejemplo «42,1 h». Nunca el número crudo, como «42.10000000000001 h».
* El botón de la conversión dice **«Crear proyecto»** o **«Crear proyectos»**.
* **Edición después de ganar:** la cotización ganada queda congelada y no se reescribe en silencio el negocio cerrado en HubSpot. Un cambio pedido por el cliente después de ganar se maneja como **orden de cambio**: nueva versión o nueva oportunidad (upsell) con su propio negocio en HubSpot; los proyectos ya creados no se modifican solos. Antes de ganar, cada guardado crea una versión y actualiza los valores en HubSpot (ECO → HubSpot); de HubSpot a ECO solo llega la etapa.

**Interfaz:** «Iniciar proyecto», «Ver proyecto» y «Cronograma cliente» son botones tipo píldora, compactos y en una sola línea, también en tablet. El encabezado de cada servicio en Alcance tiene dos filas: título con acciones a la derecha, y horas, semanas y cantidad debajo.

### 31.2 Cronograma y acuerdos editable (19 Nov 2026)

* **Fases con pasos editables** (días hábiles; Colombia: sin fines de semana ni festivos): producción → QA interno → por cada ronda: presentación + QA del cliente (aprobación) → ajustes. Se pueden agregar o quitar presentaciones por fase. Las fases van una tras otra desde el arranque. **Cualquier cambio recalcula las fases, la entrega final y las tareas** (las tareas se reparten dentro de la producción de su fase, con agenda por capacidad). Campo `projects.phase_steps` (por fase: `production_days`, `qa_days`, `rounds[{review_days, adjust_days}]`).
* **Antes de iniciar:** lo que se edita en «Ver cronograma y acuerdos» se usa al confirmar «Iniciar proyecto».
* **Proyecto iniciado:** «Cronograma cliente» → «Editar» → **«Aplicar al cronograma»**. Reprograma las fases y las tareas abiertas (no las completadas), la fecha de fin y el forecast. La línea base no cambia.
* **Insumos («Lo que necesitamos de ti»):** la fecha sugerida es el inicio de la fase y se puede editar. Un insumo bloqueante con fecha posterior al inicio de su fase corre la fase.
* **Acuerdos:** lista simple (sin tarjetas) que se puede editar; se agregan o se quitan. Campo `projects.client_agreements`.
* **Quién está a cargo:**
  * líder del proyecto;
  * **equipo líder**: las personas con más horas asignadas, sin el líder ni Comercial;
  * relación y aprobaciones con el cliente (Comercial);
  * **encargado del cliente** y su **suplente**, por si sale a vacaciones. Por defecto, el contacto del cliente (HubSpot).
  * Campos `projects.client_approver_name` y `client_approver_backup_name`.
  * Se elimina el «líder suplente» de Uhura.
* **Acuerdo de continuidad:** si el encargado del cliente no está, aprueba su suplente; si ninguno responde dentro de la ventana, la entrega se da por aprobada.
* **Responsable comercial** (New Business): Comercial, Client Relationship y Dirección, p. ej. Catalina, Luisa y Ana María. Es quien sale en «Comercial estrella».
* **Capacidad:**
  * «Tu avance» / «Avance del equipo», con estados «Vas al día», «Vas adelantado», «Tienes horas por cargar» y «Sin plan aún» (nunca «Rezagado»);
  * los encabezados del día son «Agendado» y «Tiempos registrados»;
  * el **próximo festivo** se muestra en la barra lateral de **Mi Día**.
* **Mensaje al convertir:** «🎉 N proyectos creados. Siguiente paso: «Iniciar proyecto»».
* En un proyecto, «Iniciar proyecto» es el único botón principal; «Nuevo insumo» y «Nuevo entregable» son secundarios (contorno).
* Perfil: «Mi propósito y/o sueño es…».

### 31.3 Ajustes del 19 Nov 2026 (segunda revisión)

* **Mi Día · Radar del equipo** = vacaciones y ausencias + **cumpleaños** + **aniversarios en Uhura**, de los próximos 30 días y con la **fecha real de hoy** (cruzando meses y años). El prototipo tenía los cumpleaños fijos al 19 de octubre y no mostraba aniversarios. Fuentes: `birth_date` y `anniversary_date`/fecha de ingreso. Personas inactivas, nunca.
* **Semana corta (Mi Día):** «Se viene semana corta: el {día} es festivo; esa semana tienes {capacidad − 1 día} h en vez de {capacidad} h». Según el calendario de la persona (Colombia o México).
* **Pedir ajuste de alcance → notificación obligatoria** (en la app y por correo cuando exista el buzón) a **todos los líderes del alcance** de la oportunidad (`lead_user_ids`), con la nota de Comercial. Se marca como atendida al volver a «Marcar alcance listo». Botón con ícono de devolver (↶).
* **Alcance listo:** una vez marcado, solo se ve el tag «Listo para cotizar», sin un botón que invite a hacer clic.
* **Aviso de conversión:** el texto corto lleva solo un enlace de texto «Ver proyecto». «Ver cliente» y «Ver proyecto» ya están en el encabezado.
* **Encabezado del proyecto:**
  * Fila 1: cliente y tipo a la izquierda; acciones («Iniciar proyecto» o fechas, «Cronograma cliente», ⋮) a la derecha, en la misma línea también en tablet.
  * Fila 2: título a todo el ancho con corte equilibrado (`text-wrap: balance`).
* **Modal «Iniciar proyecto»:**
  * Campos en grilla simétrica, con la misma altura y la etiqueta arriba. Fee: kickoff · vigencia · horas no usadas. Proyecto único: kickoff · semanas.
  * Cada insumo se puede **quitar** con un ícono sutil. Desmarcarlo lo excluye sin borrarlo.
* **Proyecto único: siempre por fases.**
  * Arranque, vista previa y cronograma salen del mismo cálculo: producción → QA interno → por ronda: presentación + aprobación del cliente → ajustes. Sin edición, los pasos se derivan del reparto automático.
  * Las **tareas de ajustes del cliente** («Aplicación de ajustes», «Ajustes de/del cliente», «Ronda…», «Post-entrega», «Retrabajo») se ubican en la **ventana de ajustes** de las rondas de su fase, no en producción.
  * Las tareas de producción que dicen «ajustes» (p. ej. «Ajustes visuales sobre base») se quedan en producción.
* **Catálogo:** solo 10 de 35 servicios de proyecto único cotizan horas de ajustes de cliente. Las ventanas de ajustes están en el cronograma, pero sin una actividad cotizada esas horas no existen en el presupuesto. Recomendación para los líderes: agregar «Ajustes ronda de cliente» en cada fase que el cliente revisa.
* **«Cronograma y acuerdos» compacto:**
  * Encabezado más bajo, con «Inicio» y «Entrega final» siempre visibles.
  * Flujo de una línea: producción → QA interno → presentación → tu aprobación → ajustes → siguiente fase.
  * Tabla **«Entregables y fechas»**: fase, qué incluye (títulos de sus tareas, sin horas), producción, presentaciones con su aprobación y sus ajustes, y fin de fase. Es editable en línea.
* **«Lo que necesitamos de ti» resaltado:** un insumo bloqueante tardío corre la fase y la entrega; más de 10 días hábiles pausa el proyecto. Acuerdo nuevo: si la pausa supera 30 días calendario, se factura lo ejecutado y el reinicio se agenda de común acuerdo.

**Dónde cargar el tiempo que no es de un proyecto de cliente.** Todos son proyectos internos del cliente Uhura, no facturables; así cuentan en Capacidad sin ensuciar la rentabilidad de los clientes:

| Tiempo | Dónde |
|---|---|
| Comité operativo, weekly general, 1:1, dailies | Proyecto interno **«Rituales del equipo»** (una tarea recurrente por ritual) |
| Reuniones con leads o prospectos, aun sin HubSpot o si resultan «lead basura» | **«New Business · Prospección»** (tarea general); cuando ya existe la oportunidad, su tarea de scoping |
| Innovación, ECO, formación, retos al equipo | **«Innovación y retos»** |

> **14 Dic 2026 (§37.2):** una reunión de equipo o una capacitación conjunta se crea una sola vez con todos los participantes (o «Todo el equipo»). No es una ausencia: es tiempo de trabajo que se registra.

| Administrativo, Finanzas, RR. HH. | Su proyecto interno |
| Seguimientos y weeklies **de un cliente** | El proyecto de ese cliente (regla de Dirección), en la tarea «Gestión y seguimiento con el cliente» |

### 31.4 Cronograma editable por fechas y aprobación del cliente (19 Nov 2026)

* **«Cómo avanza tu proyecto»:** el flujo real, fase por fase y con fechas: fase (producción) → QA interno → **Presentación** (destacada) → **QA del cliente · N días** (otro color, con borde: es la ventana crítica) → Ajustes · N días → siguiente fase.
* **«Entregables y fechas»:** fase · qué incluye · fechas de la fase · QA interno · presentación · QA del cliente (días y fecha límite) · ajustes. No muestra la columna de producción.
* **Edición por fechas** (en la reunión se habla de fechas, no de días). Cada fecha se traduce a días hábiles y **todo lo que sigue se corre**, incluidas la entrega final y las tareas:
  * fecha de la **presentación 1** → días de producción de la fase (sin contar el QA interno);
  * fecha de la **presentación 2 o siguientes** → días de ajustes de la ronda anterior;
  * **«QA del cliente hasta»** → días de aprobación de esa ronda;
  * **fin** de una fase sin presentaciones → sus días de producción;
  * el QA interno y los ajustes se editan en días.
  * Se guarda como pasos (`phase_steps`), no como fechas sueltas: así un cambio arriba arrastra todo lo de abajo.
* **Aprobación del cliente** (`projects.client_schedule_approval {name, date}`): al final de la vista, «Registrar aprobación» con el nombre de quien aprueba. En el PDF sale una línea de firma si aún no está aprobado. Si alguna fecha no le sirve al cliente, se mueve en la misma reunión antes de aprobar.
* **Acuerdo de facturación** (sugerido, editable): 50 % al iniciar y 50 % en la entrega final; si la entrega se corre más de 15 días hábiles por causas del cliente, el segundo pago se factura en la fecha original.
* **Mi Día:**
  * cumpleaños y aniversarios dicen «Hoy», «Mañana» o «En N días»;
  * el aviso de semana corta ya no menciona horas;
  * en Alcance, las horas y semanas del servicio van al lado del título.

### 31.5 Modelo único de cronograma para proyecto único (19 Nov 2026; reemplaza lo de rondas de §31–31.4)

**Problema:** las fechas salían de dos modelos y el término «ronda» mezclaba dos cosas.
* El modal partía «rondas × días» en aprobación + ajustes (3 días = 1 de QA del cliente + 2 de ajustes).
* La vista del cliente calculaba sus pasos por otro camino.
* «Ronda» se usaba a la vez para las veces que el cliente puede pedir cambios (contrato) y para los momentos del cronograma.

**Modelo único (una sola fuente de verdad: los pasos por fase, `phase_steps`):**
* **Producción:** las semanas del alcance × 5 días hábiles, repartidas entre fases según sus horas (mínimo 1 día por fase).
* **Cada fase que revisa el cliente** (todas menos Onboarding, Insumos, Kickoff, Entrega y Cierre) tiene: QA interno (1 día) → **una presentación** → **QA del cliente (N días)** → **ajustes de Uhura (N días)**.
* **En el modal «Iniciar proyecto»:** «QA del cliente __ días · Ajustes __ días · Rondas incluidas __, por presentación». Cambiar el QA o los ajustes se aplica a todas las presentaciones, también si ya se editaron fases.
* **«Rondas incluidas» es contrato, no cronograma:** cuántas veces el cliente puede pedir cambios en cada presentación. Si usa una ronda extra, se agrega otra ventana de QA y ajustes, corre el forecast y se cotiza.
* El modal, su resumen («Producción X d · QA interno Y d · N presentaciones…»), «Ver cronograma y acuerdos», el plan de tareas y lo que se guarda al iniciar salen del **mismo** cálculo. Se guardan `phase_steps` al iniciar, aunque no se hayan editado.
* **Tareas → cronograma:** las fechas de las tareas se derivan de las fases. Mover una tarea dentro de su fase no cambia los hitos. Recomendación para la siguiente iteración: si una tarea se mueve más allá del fin de su fase, ECO avisa «esto corre la presentación del {fecha}» y ofrece extender la fase (se guarda en `phase_steps` y recalcula lo que sigue).
* Vista del cliente con un solo tamaño de texto (13 px). Los títulos de sección son de 16 px.

### 31.6 Tarea → cronograma: aviso y extensión de fase (19 Nov 2026)

> **Actualizado el 29 Dic 2026 (§52.6):** la ventana ahora también corre las tareas que dependen de la que se movió. Prevalece §52.6.

* Al cambiar la fecha límite de una tarea de un **proyecto único ya iniciado** (con `phase_steps`), si la nueva fecha **pasa el fin de la producción de su fase**, ECO no corre nada en silencio: muestra «Esta fecha corre el cronograma».
  * Muestra los días hábiles que habría que extender la fase y qué se corre: cada presentación (antes → después) y la entrega final.
  * **Extender la fase:** se suman esos días a la producción de la fase (`phase_steps`); se recalculan fases, presentaciones, entrega y forecast (la línea base no cambia); se reprograman las tareas abiertas de las **fases siguientes** con agenda por capacidad. Las tareas de la misma fase y la tarea movida no se tocan.
  * **Solo mover la tarea:** queda con su nueva fecha; el cronograma no cambia y la fase queda en riesgo.
* No aplica a tareas de ajustes del cliente (van en la ventana de ajustes) ni a fechas que caben dentro de la fase.
* Si el cambio lo pidió el cliente, se le avisa la nueva fecha; si es interno, se busca apoyo del mismo rol antes de correr la entrega.
* Prototipo: `schedule/clientTimeline.ts` (`detectPhaseOverflow`), `projects/TaskMoveModal.tsx` (§52.6); se dispara desde el cambio de fechas en el detalle de la tarea.

### 31.7 Presentaciones al cliente configurables (19 Nov 2026; precisa §31.5)

* El modal «Iniciar proyecto» ya no usa un número único de QA y ajustes. Muestra la lista **«Presentaciones al cliente»**; cada una tiene:
  * **nombre** (Wireframe, Prototipo, Implementación…);
  * **tipo:** **checkpoint** (revisión informal: el cliente comenta, ajustamos y seguimos sin exigir aprobación por correo) o **aprobación formal**;
  * **QA del cliente** (días hábiles);
  * **ajustes internos** (días hábiles; ventana, no horas);
  * se puede quitar.
* **Por defecto:** una aprobación formal por fase que revisa el cliente. La primera tiene 5 días de QA del cliente (p. ej. prototipo) y las siguientes 3 (p. ej. implementación). Ajustes internos: 2 días.
* **«+ Checkpoint de wireframe»** parte la producción de la primera fase revisada: primero el wireframe, con un checkpoint de 2 días de revisión y 1 de ajustes; luego el resto de la producción y el QA interno antes de la aprobación formal (p. ej. prototipo).
* **«+ Presentación en…»** agrega otra aprobación a la fase que se elija.
* **Rondas de cambios incluidas por presentación:** sigue siendo un dato del contrato, no del cronograma.
* **Modelo de cada presentación:** `rounds[{label, kind: 'checkpoint'|'approval', review_days, adjust_days, work_days, qa_days}]`. `work_days` y `qa_days` son el trabajo y el QA interno antes de esa presentación (desde la 2.ª de la fase).
* **Al editar la fecha de una presentación 2+** en la vista del cliente, cambian sus días de trabajo previos.
* El resumen del modal lista cada presentación: «Prototipo (aprobación: QA cliente 5 d + ajustes internos 2 d)». La vista del cliente muestra el checkpoint con borde punteado y «Revisión del cliente», y la aprobación formal destacada como «QA del cliente».
* Caso landing «presentada sobre la implementación»: se quitan las presentaciones de UX y queda una sola en Implementación con 1 día de QA del cliente.

### 31.8 Editor de presentaciones simplificado (19 Nov 2026; reemplaza los botones de §31.7)

* **«Presentaciones al cliente»** es una tabla: presentación · fase · tipo (checkpoint/aprobación) · **QA interno** · **QA del cliente** · **ajustes internos** (días hábiles) · quitar. Un solo botón **«+ Añadir presentación»**.
  * Cambiar la fase mueve la presentación a esa fase.
  * El QA interno de la 1.ª presentación de una fase es el de la fase; el de las siguientes es propio.
* **Por defecto** (proyectos con fase de UX/diseño):
  * **Wireframe** (checkpoint: QA del cliente 2 d, ajustes 1 d);
  * **Prototipo** (aprobación: QA del cliente 5 d, ajustes 2 d);
  * **Funcionalidad** en Implementación (aprobación: QA del cliente 3 d, ajustes 2 d);
  * QA interno de 1 día antes de prototipo y funcionalidad.
* Sin fase de UX: una aprobación por fase revisada.
* Se elimina el campo «Rondas de cambios incluidas»: cada presentación incluye una ronda de ajustes; una adicional se agrega como otra presentación y se cotiza.
* El resumen muestra la suma explícita: «Producción X + QA interno Y + QA del cliente Z + ajustes internos W = N días hábiles».
* **Ejemplo verificado** (landing de 2 semanas desde el 23 de noviembre, festivo del 8 de diciembre):
  * 10 d de producción + 5 + 2 (prototipo) + 3 + 2 (funcionalidad) = **22 días → 23 de diciembre**;
  * con 1 día de QA interno antes de cada aprobación son 24 días: 28 de diciembre, porque el 25 es festivo;
  * con el checkpoint de wireframe por defecto (2 + 1) son 27 días: 31 de diciembre.

### 31.9 Insumo recibido tarde y rondas adicionales del cliente (19 Nov 2026)

**Insumo recibido tarde (implementado en el prototipo):**
* «Marcar recibido» guarda `received_at`. Si el insumo **bloquea**, su fecha acordada ya pasó y la recepción **corre** la fase (es decir, la fase ya debía haber empezado), ECO pregunta «Este insumo llegó tarde».
  * Muestra los días hábiles de retraso y qué se corre: presentaciones y entrega final, antes → después.
* **Recalcular cronograma:**
  * marca `dependency.shifts_schedule = true`: la fase no empieza antes del día hábil siguiente a la recepción;
  * recalcula fases, presentaciones, entrega y forecast (la línea base no cambia);
  * reprograma las tareas abiertas.
* **Mantener fechas:** el equipo absorbe el retraso y el cronograma no cambia.
* Si llegó tarde pero la fase todavía no empezaba, no se pregunta nada.
* El aviso recuerda que es un retraso del cliente: se le informa la nueva fecha y aplica el acuerdo de facturación (segundo pago en la fecha original si el corrimiento supera 15 días hábiles).

**Rondas adicionales del cliente (recomendación, pendiente de implementar):**
* **Qué hay hoy:**
  * cada tarea registra **retrabajos** (origen cliente/QA, causa, horas);
  * el proyecto tiene el modelo `ProjectReworkRound` con `is_additional_iteration`, pero no está conectado al cronograma;
  * el chip «Rondas de ajuste» del encabezado solo informa.
* **Regla propuesta:** cada presentación incluye **una** ronda de ajustes. Si el cliente pide otra:
  1. En el proyecto, sobre esa presentación: **«Registrar ronda adicional»**. Agrega otra ventana de QA del cliente + ajustes internos, con el mismo aviso de «qué se corre», y crea el registro `ProjectReworkRound` con `is_additional_iteration = true`, la nota del cliente y las horas estimadas.
  2. **Aviso a Comercial** (en la app y en Google Chat) para cotizarla como orden de cambio: horas × tarifa. La ronda **no se ejecuta** hasta que el cliente la aprueba (acuerdo «las adicionales se cotizan antes de ejecutarlas»).
  3. El corrimiento queda atribuido al cliente (forecast ≠ línea base) y no mueve el segundo pago más de lo pactado.
  4. **Dirección y Finanzas** cuenta las rondas adicionales por cliente y por servicio, para ajustar recetas y precios.
* **Ajustes pequeños** que no justifican otra ronda: se registran como retrabajo de la tarea (origen cliente), sin mover el cronograma. Si se acumulan más de X horas, el líder los convierte en ronda adicional.

### 31.10 Presentaciones por área del servicio (19 Nov 2026)

La lógica es la misma en todas las áreas: presentación → QA del cliente → ajustes, con checkpoint (informal) o aprobación formal. Lo que cambia es el **nombre** y la **fase** donde va cada presentación. El área sale del catálogo, por el nombre del servicio, o de los roles con más horas. Reglas en `schedule/clientTimeline.ts` (`PRESETS`, `presetPresentations`).

| Área | Servicio (ejemplo) | Presentaciones por defecto |
|---|---|---|
| Producto Digital | Landing / sitio WordPress | Wireframe (checkpoint 2 d + 1 d) · Prototipo (aprobación 5 d + 2 d) · Funcionalidad (aprobación 3 d + 2 d) |
| Producto Digital | Tienda Shopify | Diseño de la tienda (5 + 2) · Funcionalidad, en «QA funcional» (3 + 2) |
| Producto Digital | Chatbot · Mercado Libre · Digital Shelf | Flujo conversacional + Funcionalidad · Publicaciones · Contenido e Imágenes de PDP |
| Creativo | Posts, parrilla, piezas, mailing, creativos de pauta | «Piezas / Mailing / Creativos para aprobación» en «Entrega de material» (3 d) |
| Creativo | Creatividad y campañas (KV) | Concepto creativo (checkpoint) · Propuestas de key visual (aprobación) |
| Creativo | Diseño de marca | Naming (aprobación) · Marca, en «Presentación de marca» (5 d) |
| Growth | SEO / GEO | Keywords (checkpoint) · Estrategia SEO / GEO (aprobación 5 d) |
| Growth | Medición y tracking | Validación de la medición · Dashboard |
| Growth | Pauta · Blog · Email · CRO · Onboarding | Plan de medios + Anuncios · Calendario editorial + Artículos · Diseño de correos · Backlog de experimentos + Resultados (checkpoint) · Objetivos |

* **Creativo:** el catálogo ya trae «Calidad» (QA interno) y «Ajustes de cliente» (el trabajo de ajustes) como fases. Por eso la presentación no suma días extra de QA ni de ajustes: esas fases ya tienen su tiempo.
* Si ninguna regla aplica (servicio nuevo o fuera del catálogo), queda una aprobación por fase revisada con el nombre de la fase.
* Todo se puede renombrar, mover, agregar («+ Añadir presentación») o quitar en «Iniciar proyecto».

### 31.11 Solo el QA del cliente suma días (19 Nov 2026; precisa §31.7–31.10)

* **Regla:** el QA interno y los ajustes internos son **tareas con horas**, así que ya están dentro de las **semanas de producción** del alcance. El **QA del cliente** no es tarea de nadie (nadie carga horas ahí): es tiempo del cliente y **es lo único que suma días hábiles**.
  * **Total = semanas de producción × 5 + Σ días de QA del cliente.**
  * Ejemplo: landing de 2 semanas, con QA del cliente de 2 + 5 + 3 días = 20 días hábiles. Desde el 23 de noviembre, con el festivo del 8 de diciembre, la entrega cae el **21 de diciembre**.
* **Cómo se ubica:** la ventana de ajustes de cada presentación se **descuenta de la producción de su fase**; las tareas de ajustes del cliente se agendan en esa ventana. El QA interno queda al final de la producción (`qa_days = 0`).
  * Si una fase corta no alcanza a absorber sus ajustes, el excedente sale de las fases con más producción, para que se cumplan las semanas del alcance.
  * Subir los días de ajustes en el editor los toma de la producción de esa fase.
* **Editor:** sin columna de QA interno. «Ajustes» indica que es una ventana de tareas, dentro de la producción. Resumen: «Producción N (incluye QA interno y ajustes) + QA del cliente M = T días hábiles».
* **Condición:** para que esto sea cierto, cada servicio debe tener cotizadas sus tareas de QA interno y de ajustes de cliente. Revisión del catálogo 2026 (servicios de varias fases):
  * **QA interno:** lo tienen todos menos «Onboarding Growth» e «Implementación de SEO».
  * **Ajustes de cliente cotizados:** solo landing, sitio web y los 5 servicios de Creativo. **Faltan** en Shopify, Chatbot, Mercado Libre, Digital Shelf y en todos los de Growth.
  * Recomendación para los líderes de Producto y de Growth: agregar «Ajustes de cliente» por cada presentación. Si no, esas horas no existen en la cotización, el proyecto se pasa de horas y la ventana de ajustes queda sin tareas.

### 31.12 Quitar o agregar presentaciones no cambia la producción (19 Nov 2026)

* **Error corregido:** al quitar la presentación de wireframe se perdían su ventana de ajustes y el trabajo previo del prototipo. En un sitio web de 8 semanas, la producción bajaba de 40 a 33 días.
* **Regla:** quitar una presentación devuelve a la producción de su fase sus días de ajustes y su trabajo previo (`removeRound`). Agregar una descuenta sus ajustes de la producción (`appendRound`). La producción total siempre es igual a las semanas del alcance × 5. Así, en el ejemplo, 40 de producción + 8 de QA del cliente = 48 días hábiles.
* El trabajo previo (`work_days`) de una presentación cuenta también si queda como primera de su fase.

### 31.13 QA de la ronda 4 (19 Nov 2026)

Errores encontrados y corregidos en el prototipo:
* **Tareas del prototipo en el día del wireframe:** las tareas solo se repartían en la producción de la fase. Con wireframe, todo caía antes del checkpoint. Ahora se reparten en todos los días de trabajo de la fase (`phaseWorkDays`).
* **Falso aviso de «corre el cronograma»:** se comparaba con el fin de la producción del wireframe. Ahora se compara con el último día de trabajo de la fase, y la extensión se suma a ese último tramo.
* **Tareas de ajustes en una ventana demasiado amplia** (del wireframe al prototipo): ahora van en la ventana de ajustes de la aprobación formal.
* **Primer día hábil del mes** para el cierre de horas: ahora salta los festivos (p. ej. el 1 de enero).
* **Quitar el wireframe** borraba 7 días de producción (§31.12).
* Se limpió estado sin uso del modal anterior: rondas × días, QA del cliente global y líder suplente.

Verificado con casos de cálculo: landing de 2 y 3 semanas, sitio web de 8 semanas, ocho servicios de las tres áreas, tarea dentro y fuera de su fase, insumo tardío y ventana de horas en enero. **Falta recorrer las pantallas.**

### 31.14 Enlace vencido y pedir un enlace nuevo (19 Nov 2026; existe en producción, ahora también en el prototipo)

* **«Este enlace ya no sirve»:** el enlace de un solo uso para crear o recuperar la contraseña ya se usó o venció. Ofrece «Pedir un enlace nuevo» (botón principal) y «Volver a ingresar».
  * Usa el mismo diseño de la pantalla de ingreso: panel con ECO y el pie «By Uhura Group · ECO».
  * Prototipo: `?app=eco&login=enlace-vencido`.
* **Pedir un enlace nuevo** (mismo texto que producción): «¿Olvidaste tu contraseña?», «Escribe tu correo corporativo o tu usuario de ingreso y te enviamos un enlace para crear una contraseña nueva.», campo «Correo o usuario», botón «Enviar enlace» y «Volver a ingresar».
  * La respuesta es siempre la misma, exista o no la cuenta (para no revelar usuarios): «Si hay una cuenta con ese usuario, te enviamos un enlace nuevo. Sirve una sola vez y vence pronto».
  * Ofrece «Volver a ingresar» y la ayuda «¿No te llegó? Revisa spam o pídeselo a Administración».
* **«¿Olvidaste tu contraseña?»** en el ingreso lleva directo a esa pantalla, como en producción. La contraseña temporal de Administración queda como alternativa si el correo no llega.
* Depende del buzón de notificaciones de ECO (§26). Recomendado: enlace válido 30 minutos, un solo uso, y máximo 3 solicitudes por hora por usuario.

### 31.15 Las semanas del alcance mandan (19 Nov 2026)

* **Producción total = semanas del alcance × 5 días hábiles, siempre que quepa.** Incluye el trabajo, el QA interno y los ajustes internos, que son tareas. Solo el QA del cliente se suma aparte.
  * Ejemplo: 1 semana = 5 días de producción + 3 días de QA del cliente = 8 días hábiles; desde el 23 de noviembre, la entrega cae el 2 de diciembre.
* **Editar presentaciones** (agregar, quitar, cambiar días de ajustes o mover de fase) no cambia el total de producción. Lo que sobra o falta se compensa en la fase con más producción (`rebalanceToTarget`).
* **Si no cabe**, se avisa en el modal en vez de alargar en silencio: «No cabe en N semanas: F fases (mínimo 1 día cada una) y sus ajustes necesitan al menos M días. Sube las semanas o quita presentaciones». El mínimo es 1 día por fase más los días de ajustes.
* **Alcance corto por defecto:** si las presentaciones sugeridas no caben (p. ej. landing de 1 semana), ECO deja solo la presentación final, con 1 día de ajustes (o 0 si aun así no cabe).
* El resumen dice «Producción X de Y (N semanas, incluye QA interno y ajustes) + QA del cliente Z = T días hábiles».
* **Cambios hechos a propósito en «Cronograma y acuerdos»** después del kickoff (mover una presentación más tarde, extender una fase) sí pueden pasar del alcance: quedan como forecast frente a la línea base.

### 31.16 Revisión del 19 Nov 2026 (tarde)

**«Cronograma y acuerdos» en pestaña propia.**
* Antes la ventana nueva quedaba en blanco y «Cronograma cliente» no hacía nada: la ventana se abría vacía y se le «pintaba» el contenido desde ECO, y algunos navegadores no lo permiten.
* Ahora es una **página con su propia dirección**.
  * Prototipo: `?app=eco&cronograma=1`. Los datos van entre pestañas por `BroadcastChannel`, con localStorage de respaldo (`projects/clientScheduleBridge.ts`, `projects/ClientScheduleWindow.tsx`).
  * Lo que se edita en una pestaña se ve en la otra. Si ECO se cierra, la pestaña muestra la última versión con el aviso «no está conectada a ECO».
* **Producción:** la ruta `/proyectos/:id/cronograma` lee el proyecto del backend (misma pantalla, sin canal entre pestañas). Con permiso de solo lectura, es la base del portal del cliente.

**Vista más liviana.**
* Encabezado blanco: nombre del proyecto, inicio y entrega final.
* Acciones discretas: Editar, PDF, Correo, Cerrar.
* «Quién está a cargo» sin tarjetas.
* **Una sola lista «Cronograma»**: una fila por fase con sus hitos (producción, QA interno, presentación o checkpoint, QA del cliente, ajustes). Reemplaza el flujo de chips y la tabla de 7 columnas.
* Solo tres acentos de color:
  * morado para la presentación (punto hueco si es checkpoint);
  * ámbar para el tiempo del cliente;
  * gris para el trabajo interno.
* «Lo que necesitamos de ti» con borde ámbar. Acuerdos en lista numerada.
* En «Editar», las mismas filas muestran los campos de fecha y días.

**Reglas de New Business para Indunova: alcance editado después de cotizar y volver a guardar la cotización.**

*Problema en el prototipo (y a revisar en producción):*
* El líder agregó un servicio (landing) a un alcance ya marcado listo y ya cotizado. No pudo volver a marcarlo listo y Comercial no recibió aviso.
* En Cotización, el servicio nuevo apareció para llenar su valor, pero no había botón para guardar: «Editar cotización» solo aparece si la cotización coincide con la guardada, y «Guardar» solo en modo edición.

*Regla 1. El alcance listo tiene una huella.*
* Al «Marcar alcance listo» se guarda en la oportunidad:
  * `scope_ready_signature`: servicios del alcance más las horas por entregable, redondeadas a 0,1;
  * `scope_ready_services`: id y nombre de cada servicio;
  * `scope_ready_hours`: total de horas.
* Si la oportunidad ya estaba lista antes de este cambio y no tiene huella, se toma la del alcance actual la primera vez que se abre.

*Regla 2. Si el alcance cambia después de marcarlo listo* (se agrega o quita un servicio, o cambian las horas) *y la oportunidad no está ganada ni perdida:*
* el alcance vuelve a «por marcar listo»;
* se muestra «El alcance cambió después de marcarlo listo. Guarda los servicios y vuelve a "Marcar alcance listo"…»;
* el botón «Marcar alcance listo» vuelve a estar disponible;
* la etapa del negocio **no retrocede** (si iba en propuesta enviada o negociación, se queda ahí);
* con la oportunidad ganada no aplica: los cambios van por control de cambios del proyecto.

*Regla 3. Al marcarlo listo de nuevo, Comercial recibe el aviso.*
* Se guardan la huella nueva y `scope_update_notice` (fecha, quién, servicios agregados, servicios quitados, horas antes → después).
* Mensaje al líder: «✓ Alcance actualizado (+ Landing page) · 138h. Comercial recibe el aviso para ajustar la cotización».
* **Mi Día de Comercial** (dueño de la oportunidad) y de Dirección: «🔁 Alcance actualizado: + Landing page · actualiza la cotización». Aparece aunque la oportunidad ya no esté en «En scoping».
  * «Abrir oportunidad» lleva directo a esa oportunidad, en la pestaña **Cotización** con el banner de la regla 4 (no a la lista de New Business). Para el líder abre la pestaña Alcance.
  * Etiqueta de la tarjeta según quién la ve. Líder: «🟣 Nuevo brief asignado». Comercial y Dirección ven lo que les falta: «⏳ En alcance con el líder» (en scoping) → «💰 Alcance listo · por cotizar» (alcance listo, sin cotización guardada) → «📨 Lista para enviar la propuesta» (cotización guardada). Con alcance listo, «Abrir oportunidad» también lleva a Cotización.
* Marcar listo también guarda el alcance: si el enlace de la presentación ya está y es válido, no se pide otro «Guardar». La etiqueta «Listo para cotizar» sale de la etapa del negocio + la huella (no de un flag de guardado de la pantalla).
* **Notificación:** campana y correo (§26) al comercial dueño. Nunca al cliente.

*Regla 4. Volver a guardar la cotización mientras no esté ganada.*
* La cotización está **desactualizada** cuando la guardada no coincide con el alcance actual: hay un servicio nuevo o quitado, o un valor cambió.
* Si está desactualizada y la oportunidad no está ganada:
  * se muestra «Guardar cambios» directamente, sin pasar por «Editar cotización»;
  * aparece el banner «🔁 Paola actualizó el alcance: + Landing page · 111h → 138h. Completa los valores y guarda la cotización de nuevo».
* Guardar valida igual que la primera vez (valor de cada servicio y hoja financiera) y crea una **versión nueva** (v2, v3…, con fecha y autor).
* Si hay negocios en HubSpot, se envían los valores nuevos (ECO → HubSpot) y se crea el negocio del servicio nuevo con «Crear negocio faltante».
* Al guardar se apaga `scope_update_notice`.
* Con la oportunidad ganada, la cotización queda solo lectura.

*Criterios de aceptación:*
1. Alcance listo → cotización guardada v1 → agregar un servicio en Alcance → aparecen el aviso y «Marcar alcance listo».
2. Marcar listo de nuevo → el comercial dueño ve el aviso en Mi Día y en la campana, con el servicio agregado.
3. En Cotización se ve el banner y «Guardar cambios». Llenar el valor del servicio nuevo y guardar crea la v2 y apaga el aviso.
4. Con la oportunidad ganada, nada de lo anterior se habilita.
5. Cambiar solo horas (sin servicios nuevos) también pide marcar listo de nuevo y avisa «horas antes → después».

**Quién ejecuta qué rol (Equipo asignado, selector de «Colaborador» y matriz de horas).** Regla en `projects/teamFromTasks.ts` (`roleFit`):
1. **Cualquier persona activa puede ser colaboradora de una tarea**, también Comercial y Dirección. Por ejemplo, hacen el QA o gestionan algo puntual. No se bloquea a nadie por su nivel de acceso.
2. **La tarea pertenece al rol cotizado** (`budgeted_role`), no a la persona. Para cada persona y rol, ECO marca:
   * **su rol:** la persona tiene ese rol oficial o profesional. Sin marca.
   * **rol afín:** roles distintos pero parecidos, definidos POR ROL (no por persona) en `AFFINE_ROLE_GROUPS` (tabla que mantiene Administración). Hoy: Digital Designer ↔ Front-End Dev (Laura ↔ Oscar). Sin marca ni alerta. Fuera de esos grupos no aplica: Laura no reemplaza a un Trafficker (Simón) ni a Comercial (Catalina).
   * **cubre rol:** cualquier otro caso. Se permite (p. ej. Comercial haciendo un QA), pero queda en ámbar y suma en «N cubren otro rol».
   * Ya no existe el concepto «respaldo» por persona (`backup_roles`).
3. **Asignado y quién ejecutó son datos distintos.** El asignado es `task.assignee`; quién ejecutó sale de los registros de tiempo (`time_log.user_id`). Las horas cuentan para el rol cotizado de la tarea y para la persona que las registró.
   * La «Matriz horas por rol» muestra por persona «Xh asig. · Yh ejec.».
   * Quien registró horas sin estar asignado sale como «no asignado · Yh ejec.» (y «cubre rol» si no es su rol ni un rol afín).
   * Ejemplo en el prototipo: Paola registra 1,5 h en una tarea de diseño de Laura y sale «cubre rol» en Digital Designer.
   * El prototipo ahora guarda cada registro también en la tarea (`task.timeLogs`). En backend es la relación `time_logs.task_id`.

**Sugerir a otra persona del mismo rol según la capacidad** (`schedule/teamLoadAdvisor.ts`, `suggestLoadRebalance`).
* El alcance se cotiza por rol. La persona propuesta en el alcance puede estar llena cuando el proyecto arranca, o llenarse después. **El líder no debería tener que preguntar a mano quién puede.**
* **Cuándo:**
  * al «Iniciar proyecto» (panel de conflictos, §31);
  * mientras el proyecto está en curso: tarjeta «Carga del equipo» en el Resumen del proyecto.
* **Regla de carga:**
  * Carga del día = horas de las tareas abiertas de la persona en **todos** sus proyectos.
  * ~~Cada tarea llena lo planeable del día desde su día de trabajo hasta su fecha límite.~~ **Reemplazado (27 Nov 2026 y §37.5):** las tareas de la persona se ubican juntas en su agenda (`personalAgenda.ts`): primero la más prioritaria y la de entrega más cercana, cada una en los primeros días con espacio (80 % de la jornada: 6,4 h con 40 h/semana; §34.29) antes de su fecha límite. Ninguna tarea se evalúa sola.
  * Una tarea está en sobrecarga solo si **no le cabe antes de su fecha límite** con esa agenda. Que los primeros días de la ventana estén llenos no es sobrecarga.
* **A quién sugiere:** personas activas con el rol cotizado de la tarea (o un rol afín) que tengan, en la ventana de la tarea (hoy o día de trabajo → fecha límite), horas libres ≥ horas de la tarea.
  * Gana quien tiene el rol como propio; después, el rol afín; dentro de cada grupo, quien tenga más horas libres.
  * **Ausencias** (vacaciones, incapacidades, permisos de Google Calendar) restan sus horas de la capacidad del día: no se sugiere a alguien de vacaciones en esa ventana.
  * **Solo tareas sin empezar** (por hacer y sin horas registradas). Las tareas en curso suman a la carga, pero no se propone cambiarlas de manos.
  * El detalle de las 9 reglas, en orden, está en el encabezado de `schedule/teamLoadAdvisor.ts`.
  * Al sugerirle una tarea, esas horas se le descuentan para no proponerle más de lo que le cabe.
* **Qué ve el líder:**
  * «Sara María Lagos llega al 200 % de su jornada · 1 tarea de Creative Designer», con la tarea, sus horas, la ventana y las horas por encima.
  * Botones: «Asignar a Juan Camilo · 33,6 h libres», «Aplicar las N sugerencias» e «Ignorar».
  * Si nadie del rol tiene espacio: «Nadie más del rol tiene espacio: mueve la fecha o habla con Dirección».
  * **Nada se reasigna solo.**
* **Backend:**
  * Endpoint de solo lectura `GET /api/projects/:id/load-suggestions` con la misma regla.
  * Reasignar = `PATCH` de la tarea (cambia el colaborador; las horas cotizadas no cambian).
  * «Ignorar» se guarda por tarea y por líder, y se vuelve a mostrar si cambian las fechas o la carga.

**Aviso de capacidad al asignar una tarea (nueva tarea y cambio de colaborador).** Componente `CapacityAssignWarning`, regla `checkAssignment`:
* **Día lleno:** la carga de la persona ese día ya es ≥ 80 % de su capacidad, en todos sus proyectos y descontando ausencias (actualizado el 30 Nov 2026, §34.29). El resto es para coordinación, seguimiento e imprevistos.
* Si la persona elegida tiene días llenos en las fechas de la tarea, está ausente, o con esta tarea pasa del 100 %, ECO lo avisa. Ejemplo: «Agenda llena: Sara ya tiene ocupado el 100 % del 19 nov y el 162 % del 20 nov».
* Debajo propone hasta 3 personas del mismo rol (o de un rol afín) con espacio para toda la tarea. Un clic las asigna.
* **No bloquea:** el líder puede dejar a la persona elegida o tomar cualquier otra del selector, que queda «cubre rol» si no es su rol. Se decidió así porque a veces la única persona que puede hacerlo es la que está llena.
* **Antes de este cambio:** al asignar solo se avisaba si la persona estaba de vacaciones (`checkAssigneeAvailability`); la carga no se revisaba al asignar, solo al iniciar el proyecto.
* **Backend:** `GET /api/capacity/check?userId&start&due&hours&role` con la misma regla. La validación es informativa, no rechaza el PATCH.

**Tarjeta «Carga del equipo»: elegir a mano.** (Actualizada el 29 Dic 2026, §54.1.)
* La tarea sugerida se puede abrir con un clic.
* Además de «Asignar a [sugerida]», hay un selector «Otra persona…» con todas las personas activas, agrupadas en mismo rol, rol afín y otro rol. Cada una muestra sus horas libres en esos días, o «ausente».

**Encabezado del proyecto iniciado.**
* La pastilla dice solo «Iniciado · Ajustar» («Programado» si arranca en el futuro). Las fechas están en la tarjeta «Cronograma».

**Reajustar un proyecto iniciado.**
* Se quitó el check «Programar las fechas de las N entregas y sus tareas desde el kickoff». Solo aparecía al reajustar.
* Si se desmarcaba, las fases cambiaban pero las tareas no, y quedaban fuera de su fase.
* Ahora siempre se reprograman las tareas abiertas. Las terminadas conservan sus fechas reales.

**Alcance de New Business: colaborador sugerido por capacidad real.**
* Cuando un rol lo tienen varias personas (p. ej. tres Creative Designer), el Alcance propone a la de **menor ocupación real en las próximas 4 semanas**. La ocupación son las horas de sus tareas abiertas más sus ausencias, divididas entre la jornada del día (8 h con 40 h/semana) (`withUpcomingUtilization`). Antes usaba un % fijo del perfil.
* Dentro del mismo alcance se suman las horas ya propuestas, para no cargarle todo a la misma persona.
* Se usa un rol afín solo si no hay nadie del rol, o si todos están al 100 % y la persona afín está por debajo del 80 %.
* Nunca se propone a alguien de otro rol.

**Cómo se abre «Cronograma y acuerdos».**
* «Cronograma cliente» y «Ver cronograma y acuerdos» la abren dentro de ECO, siempre conectada.
* «Pestaña nueva» abre la vista aparte con los datos en el enlace (`#d=…`):
  * en Chrome o Safari queda conectada en vivo;
  * si se abre en otro navegador o sin ECO abierto, es una vista de solo lectura para compartir.
* Motivo: el panel del navegador de la app de escritorio reemplaza la pestaña de ECO al abrir una ventana, y esa pestaña quedaba desconectada.
* Rediseño de la vista:
  * encabezado con inicio, entrega, duración y estado de aprobación;
  * personas con avatar;
  * barra de fases;
  * una tarjeta por fase con su estado (terminada o en curso) y los pasos con ícono;
  * fechas en formato «mié 4 nov 2026».

**Otros.**
* El popover «Reasignar» del responsable de alcance se cierra al hacer clic por fuera o con Esc.

**Datos de prueba del prototipo (limpios).** Solo dos proyectos, con fecha de hoy (19 Nov 2026):
1. **«Tienda Online BattSaver»** (Rock and Ride), proyecto único en curso del 3 Nov al 18 Dic. Tiene 11 tareas hechas, en curso y por hacer, y ejemplos de rol afín (Oscar en diseño), de «cubre rol» y de Comercial haciendo QA.
2. **«Fee mensual Contenido y Social · Yamaha»**, contrato de septiembre a noviembre que vence el 30 Nov. Septiembre y octubre están cerrados y noviembre en curso. Para practicar el mes siguiente: «Renovar fee» y luego «Generar tareas de Diciembre».
* Sara María Lagos queda con la agenda llena del 19 al 24 Nov, para ver la sugerencia de capacidad.
* Se quitaron los proyectos, tareas, alertas, actividad y clientes de ejemplo antiguos. Se mantienen las bolsas internas de UHURA (rituales, New Business).

Verificado en el prototipo:
* Equipo de BattSaver sin falsas alertas.
* Pestaña del cronograma conectada: la aprobación registrada en la pestaña queda en ECO y sigue después de recargar.
* Flujo completo con una oportunidad de prueba: alcance listo → cotización v1 → agregar landing → aviso y «Marcar alcance listo» → aviso en Cotización → «Guardar cambios» → v2.
* Datos limpios: carga del equipo con la sugerencia «Asignar a Juan Camilo» (y reasignación aplicada), matriz con asignado y ejecutado, fee con «Contrato vence en 11 días», renovación y «Generar tareas de Diciembre» (6 tareas).
* **Falta ver el aviso en el Mi Día de un usuario Comercial.**


## 33. Tarea simplificada (aprobada por Paola el 21 Nov 2026; entrega del 24 Nov 2026)
**Objetivo:** que la tarea tenga solo lo necesario para trabajar, sin reglas escondidas y sin acciones manuales que el sistema puede hacer solo. Lo automático ya existe: al ganar una oportunidad se crean cliente, proyectos por servicio y tareas con su colaborador (§12.3); «Iniciar proyecto» programa las fechas por capacidad y sugiere a otra persona del mismo rol si alguien pasa del 80 % de su jornada. Esta sección cubre lo que pasa dentro de la tarea.

### 33.1 Un solo botón según el momento
| Estado | Quien hace la tarea | Quien revisa | Los demás |
|---|---|---|---|
| Por hacer | «Iniciar tarea» (también se inicia sola al arrancar el cronómetro o comentar) | — (sin botón ni texto; cambio del 27 Nov 2026, ver §34.19 punto 6) | — |
| En proceso | «Entregar →» (con revisión) o «Terminar» (sin revisión) | — ; si ya pidió ajustes: «Esperando ajustes de {Nombre}» | — |
| En revisión | — | «Devolver» y «Aprobar y completar» (nombres de producción, §55.3) | «Esperando a {revisores}» |
| Terminada | «Reabrir» | «Reabrir» | — |

* El banner dice quién la hace y quién revisa: «La hace Laura · revisa Paola» / «sin revisión» / «Aprobada por Paola».
* **Pedir ajustes** pide un texto (obligatorio): qué hay que ajustar. La tarea vuelve a «En proceso», el último entregable queda `changes_requested` con `changes_note`, y se publica un mensaje «🔁 Pidió ajustes a @{Nombre}: …». Ajustar es lo normal: no resta nada.
* **Aprobar** deja `approved_by` y `approved_at`, marca el último entregable `approved` y publica «✅ Aprobó la tarea».
* Las listas (Proyecto → Tareas) no tienen círculo para completar: el nombre abre la tarea (22 Dic 2026, §40.2).

### 33.2 Estado y prioridad
* **El selector de estado sale de la tarea.** Solo `executive` y `system_admin` ven «Corregir estado», para errores. Queda en la Actividad. `PATCH /api/tasks/{id}/status` queda solo para ellos. ⚠ **Cambio (29 Dic 2026, §55.1):** el selector vuelve con el nombre «Estado», como en producción, para los responsables del proyecto y Dirección.
* **Prioridad:** Baja · Media · Alta · **Urgente** (`urgent`, la que usa el orden de Mi Día, §15.1). Disponible en la tarea, en Nueva tarea y en el formulario de tareas del proyecto.

### 33.3 Entregar
* Formulario «Entregar» (o «Terminar» sin revisión): **«¿Qué hiciste?»** obligatorio (una línea, admite @menciones) · enlace (opcional) · archivo (opcional) · **«Es un paso de otra tarea»** (opcional; lista las tareas del mismo proyecto; el resultado final vive en esa tarea) · criterios de aceptación.
* Con revisión → `Review` y aviso a los revisores. Sin revisión → `Done`.
* La pestaña Entregables muestra el historial de entregas: quién, cuándo, la línea, el enlace, «Paso de: …», y el estado (Entregada · Con ajustes · Aprobada). El formulario solo lo ve quien hace la tarea mientras está por hacer o en proceso.
* `task_deliverables` suma `step_of_task_id` (opcional) y `changes_note`. `tasks` suma `approved_by`, `approved_at` y `requires_review` (por defecto `true`).

### 33.4 Quién revisa: un solo término, «Revisa»
* Cada tarea tiene **uno o varios revisores** (`task_reviewers`: `task_id`, `user_id`, `is_manual`). **Por defecto, el líder del proyecto.** El revisor puede ser cualquier persona de Uhura, del mismo equipo o de otra área. **Basta un revisor** para aprobar o pedir ajustes.
* En la tarea el campo se llama **«Revisa»**. El Project Lead **sale de la tarea**: vive en el proyecto, donde responde por bloqueos, insumos y desvíos.
* **Tres niveles:** (1) automático: al crearse la tarea la revisa el revisor por defecto del proyecto (`projects.default_reviewer_id`; si es nulo, el líder); (2) por proyecto: el líder o Dirección cambian «Revisa por defecto» y se actualizan las tareas abiertas que no se cambiaron a mano; (3) por tarea, para excepciones.
* **Quién cambia qué:** quien hace la tarea puede **sumar** revisores, no quitarlos. Quitar revisores o poner **«Sin revisión»** (`requires_review = false`) solo lo hacen el líder del proyecto o Dirección.
* **Revisor ausente:** si todos los revisores tienen una ausencia activa hoy (§20), la tarea dice «{Nombre} no está hasta el {fecha}» y ECO sugiere a otra persona (primero el líder del proyecto; si también falta, alguien del mismo rol). El líder o Dirección lo aplican con un clic; los demás ven «ECO le avisó al líder del proyecto».
* **Migración:** `reviewer_id` actual pasa a una fila de `task_reviewers` (`is_manual = true`).
* `PUT /api/projects/{id}/default-reviewer` → `{ user_id }` (solo líder del proyecto o Dirección). `PUT /api/tasks/{id}/reviewers` → `{ user_ids[] }`.

### 33.5 Qué ve cada quien en la columna derecha
* **Todos:** prioridad, horas, cronograma, bloqueo («Marcar la tarea como bloqueada» con su motivo, y «Ya se desbloqueó»), «Revisa», colaborador, seguidores (quedan enterados, sin urgencia ni carga; aviso solo si los mencionan).
* **Solo líderes y Dirección:** rol cotizado y retrabajos.
* **Ya no está:** Project Lead (vive en el proyecto) y el selector de estado (salvo Dirección).

### 33.6 Pestañas
Mensajes · Entregables · Actividad.

### 33.7 Endpoints
* `POST /api/tasks/{id}/deliver` → `{ what, url?, file_id?, step_of_task_id?, criteria_checked[] }`. Con revisión pasa a `Review`; sin revisión, a `Done`. `what` obligatorio.
* `POST /api/tasks/{id}/approve` (solo revisores) · `POST /api/tasks/{id}/request-changes` → `{ note }` (solo revisores; `note` obligatorio).
* Prototipo: `TaskDetailModal.tsx` (banner, formulario de entrega, «Revisa»), `BlockerControl.tsx`, `TaskFlowPrototype.tsx` (`handleReviewDecision`, `handleUpdateReviewSettings`, `handleChangeProjectReviewer`), `ProjectsView.tsx` («Revisa por defecto»).


## 34. Mejoras del 23 y 24 Nov 2026 (rama `claude/mejoras-2026-11-24`)
Todo lo de esta sección es independiente de La Colonia. La propuesta de La Plaza sigue en otra rama, a la espera de aprobación.

### 34.1 Correcciones tras el QA de punta a punta
* **Ciclos del fee por fechas del contrato.** Un ciclo va del día del contrato al día anterior del mes siguiente (23 Nov – 22 Dic, 23 Dic – 22 Ene…): un contrato de 3 meses tiene 3 ciclos. Si el contrato empieza el día 1, el ciclo es el mes calendario («Noviembre 2026»); si no, se nombra por sus fechas. Si el día no existe en un mes (31), se usa el último día. El estado (cerrado / en curso / próximo) sale de las fechas. El encabezado dice «Ciclo X de N». `project_cycles` suma `start_date` y `end_date` (§12.9).
* **Rondas = presentaciones.** Cada presentación al cliente trae su ronda de ajustes: al «Iniciar proyecto» (y al editar el cronograma) `schedule_config.included_rework_rounds` = número de presentaciones.
* **Fee mensual sin rondas.** Un fee nunca tiene rondas de ajuste: `included_rework_rounds = 0` (también al convertir una propuesta; antes se guardaba 2 aunque el cálculo ya las ignoraba).
* **Un solo nombre de estado** del proyecto: **Por iniciar** · **Programado** · **En ejecución** · **En pausa** · **Cerrado** · **Archivado**. La etiqueta se deriva de `status`, `is_kicked_off` y `start_date`.
* **Responsable de cliente nunca vacío** tras convertir: el del cliente si ya tiene; si no, la persona con `client_relationship`; si no hay, el comercial de la oportunidad (§8.2).
* **«Creada el»** usa `created_at` de la tarea (nuevo campo, lo fija el servidor), no su fecha de trabajo.
* **Comercial por defecto** en una oportunidad nueva = quien la crea, si trae negocios (`commercial`, `client_relationship` o `executive`); si no, queda vacío y se elige.
* **«Pedir ajuste de alcance»** solo para Comercial: el comercial de la oportunidad, su equipo comercial, `commercial`, `client_relationship`, `executive` y `system_admin`. `POST /api/opportunities/{id}/scope-change-request` responde 403 a los demás.
* **Comercial no reasigna personas** (#145): en «Iniciar proyecto» y en «Carga del equipo» ve la sugerencia como texto («Sugerido: Laura · lo decide el líder»).
* **Capacidad semanal:** la vista semanal suma solo lo que el cronograma pone en esa semana (mismo reparto que el motor, desde el día de trabajo hasta la fecha límite). Antes sumaba todas las tareas asignadas, de cualquier fecha (119 % de «sobrecarga» sin plan).

### 34.2 Proyecto → Tareas: las tareas primero
* **Orden:** primero entregables y tareas; debajo, **«Insumos del cliente»** (antes «Dependencias, insumos y aprobaciones de cliente», arriba de todo). El texto aclara: «Lo que el cliente nos debe entregar… No son tareas del equipo: las tareas se crean arriba, en cada entregable». Motivo: una persona creó un insumo pensando que era una tarea.
* **Sin filtros** (Todas · Bloqueantes · Pendientes): un proyecto tiene 3 o 4 insumos. Orden fijo: pendientes que bloquean, pendientes por fecha, recibidos al final. La sección se abre sola si hay algo que bloquea.
* **Eliminar un insumo** creado por error: 🗑 con confirmación («¿Eliminar este insumo?»). `DELETE /api/projects/{id}/dependencies/{dep_id}` (líder del proyecto, Comercial, Relación con clientes, Dirección y Admin).
* **«Frentes» → «Entregables»** en el selector de vista, el filtro, el formulario de tarea y la importación de tareas. Un solo término en toda ECO.
* **Proyecto interno:** la sección de insumos no aparece (no hay cliente que entregue), salvo que ya tenga alguno.

### 34.3 «Cronograma de cliente» en tablet
En celular y tablet las acciones (Editar, PDF, Correo, Pestaña nueva, ✕) van arriba y el título del proyecto ocupa todo el ancho; desde escritorio, lado a lado. Antes el título quedaba en una columna angosta con un espacio en blanco al lado.

### 34.4 New Business: mismos nombres en todo el alcance
* Botones del alcance: **«Importar alcance»** (desde el catálogo de servicios) y **«Crear alcance»**. Los mismos al empezar y debajo de los servicios ya agregados (antes «Agregar alcance», «Crear alcance a medida» y «Servicio a medida»). Un alcance creado desde cero se llama «Alcance a medida». Solo cambian los nombres; la lógica es la misma.
* **«Actividad» → «Tarea»** en el alcance, la cotización y el catálogo de servicios (agregar, duplicar y eliminar tarea; «N tarea(s)»). Lo que se cotiza en el alcance es exactamente la tarea que se crea al ganar. El SOW (documento para el cliente) no cambia.
* **Esfuerzo de preventa solo en horas.** El resumen de la oportunidad muestra las horas por persona; **no** muestra costo en pesos (generaba ansiedad). Se retira el costo de preventa de §28 / §12.10 de la vista de la oportunidad.

### 34.5 Mi Día: botones cortos
En las oportunidades de «¿Qué requiere mi atención?»: el timer de preventa es solo el ícono ▶ (el nombre va en el tooltip y en `aria-label`, como el resto de timers de ECO) y «Abrir oportunidad →» pasa a **«Abrir →»**.

### 34.6 Nuevo proyecto desde Proyectos = mismo flujo que New Business
Antes «Nuevo proyecto» tenía su propio formulario («Frentes», equipo a mano, tipo «Interno» como tercera opción y fecha fin a mano). Ahora sigue el mismo modelo que un proyecto que nace en New Business:
1. **Proyecto:** cliente, razón social (opcional), nombre, líder del proyecto, responsable de cliente (opcional), brief (opcional) y **tipo: Proyecto único o Fee mensual**, elegido con **radios (uno u otro), igual que en Cotización de New Business**. **«Interno · no facturable» es una característica**, no un tipo: se marca sola si el cliente es UHURA Group y se puede cambiar. Este paso **no pide fechas**.
2. **Alcance:** el mismo editor de New Business («Importar alcance» / «Crear alcance»): entregables, tareas, rol, colaborador, horas y semanas por servicio. En un fee, son las tareas del primer mes.
3. **Fechas y revisión** (25 Nov 2026: **todas las fechas viven en este paso**, para los dos tipos).
   * **Fee mensual:** fecha de inicio, **meses del contrato** y qué pasa con las **horas no usadas del mes** (regla general: no pasan; pactado: todas o hasta 25 %). El fee **no** tiene fecha fin ni rondas.
   * **Proyecto único:** fecha de inicio, semanas de producción y entrega. La **entrega sugerida** sale del **mismo cálculo de «Iniciar proyecto»**: semanas de producción + QA del cliente de cada presentación (las presentaciones se sugieren por el área del servicio; cada una trae su ronda de ajustes), en días hábiles sin festivos. Se muestra el desglose («producción 10 días + QA del cliente 5 días (1 presentación) = 15 días hábiles»). **La entrega se puede editar:** los días que gana o pierde van a la producción, así «Iniciar proyecto» llega a la misma fecha. Se muestran los **nombres de las presentaciones** sugeridas («Estrategia SEO / GEO», «Piezas para aprobación», «Flujo conversacional», «Prototipo»…). Interno: sin presentaciones; todo el tiempo es producción.
   * **Aplica a cualquier área, no solo a producto digital.** Un proyecto único puede ser una web, un chatbot, una estrategia SEO o una campaña de Navidad; un fee puede ser soporte y mantenimiento web, administración de parrillas o SEO mensual. Una **presentación al cliente** es cada vez que el cliente revisa y aprueba un avance, sea del área que sea, y trae su ronda de ajustes. Los textos de la pantalla lo dicen con ejemplos de varias áreas.
* El proyecto nace **«Por iniciar»** con sus entregables, tareas y horas cotizadas por rol, y `schedule_config` (`production_weeks`, `included_rework_rounds` = presentaciones, `client_kickoff_wait_days = 0`). **«Iniciar proyecto»** programa cada tarea con el mismo motor que un proyecto convertido.
* **Backend:** `projects.non_billable` (boolean, por defecto `false`). Los proyectos con `project_type = 'internal_non_billable'` se leen como no facturables (sin migración obligatoria). El filtro «Proyectos internos» usa `non_billable` o el tipo antiguo.
* **Proyecto interno en «Iniciar proyecto»:** sin presentaciones al cliente, sin rondas y sin «Insumos a solicitar al cliente». El encabezado del proyecto muestra «Interno · no facturable» y no muestra «Rondas de ajuste». Motivo: al iniciar «Gerencia UHURA» producción mostraba 2 rondas de 5 días e insumos de un proyecto web.
* Prototipo: `NewProjectModal.tsx` (reemplaza el formulario anterior), `isInternalProject()` en `types.ts`, `ProjectsView.tsx` (iniciar proyecto interno), `ProjectOverviewTab.tsx`.

### 34.7 Reportado en producción (para Indunova)
* **Detener el timer en el encabezado de una propuesta (New Business):** en producción se detiene sin abrir la ventana para confirmar el tiempo, y lleva a Mi Día. Debe abrir la misma ventana «Registrar tiempo» que el resto de ECO y, al guardar, dejar a la persona en la propuesta (§31: «se queda donde estaba»). En el prototipo funciona así.
* **«Plazo del alcance» (Editar) en el encabezado de la oportunidad:** al elegir día y hora y hacer clic afuera, se cierra sin guardar; el calendario tapa «Guardar plazo». Debe guardarse al elegir la fecha y la hora (sin botón), con un aviso «Plazo guardado», y cerrar solo con Esc o ✕ sin perder lo elegido.
* **Esfuerzo de preventa con costo en pesos ($32.986):** quitarlo; solo horas (§34.4).
* **Plazo del alcance en el encabezado de la oportunidad:** hoy dice «Plazo del alcance: 28 h hábiles · quedan ~12 h hábiles (Editar)». Pasa a un texto corto: **«⏱ Quedan ~12 h hábiles»** (ver §34.8), con el detalle en el tooltip y «Editar» como ícono ✏️ al lado.

### 34.8 Plazo del alcance en palabras simples (25 Nov 2026)
* Una sola etiqueta en todos los lugares (encabezado de la oportunidad, tabla de New Business y Mi Día): **«Quedan ~12 h hábiles»**. Si ya pasó: **«Vencido hace ~3 h hábiles»** (en rojo). Con menos del 25 % del plazo: en ámbar. Si el alcance ya se entregó: «Alcance entregado». Sin fecha límite: «Plazo: ~36 h hábiles».
* **Tooltip:** «Plazo del alcance: 28 h hábiles · vence mié 25 nov, 6:00 p. m. (lun–vie, 8–12 y 2–6, hora Colombia)».
* Horas hábiles: lunes a viernes, 8:00–12:00 y 14:00–18:00 hora Colombia, sin festivos. Se calcula desde `handoff_deadline`.
* El número es el real de cada momento (horas hábiles que quedan hasta `handoff_deadline`) y se actualiza solo cada 5 minutos, sin recargar.
* Reemplaza «SLA ~36h handoff» (Mi Día) y «vence en ~24h» (fijo en la tabla).
* Prototipo: `newbusiness/scopeDeadline.ts` (`scopeTimeLeft`, `businessHoursBetween`).

### 34.9 Revisión del cliente y ajustes: una sola regla para todas las áreas (25 Nov 2026)
Antes la tabla de presentaciones decía «QA cliente», «Ajustes» y «Checkpoint». «QA» suena a probar software y no lo entienden igual creatividad, SEO o contenidos, y en «Ajustes» no se sabía si eran días del cliente o del equipo. Ahora hay una sola regla, con las mismas palabras para cualquier área (producto, creativo, growth/SEO):

> **Cada presentación incluye una ronda: el cliente revisa (X días) y nosotros ajustamos (Y días).** Una segunda ronda de comentarios, o una respuesta tarde del cliente, mueve la entrega o se cotiza.

| Antes | Ahora | Qué significa |
|---|---|---|
| QA cliente / QA del cliente | **Revisión del cliente** | Días hábiles que tiene el cliente para revisar y mandar todos sus comentarios en un solo envío. **Suman días a la entrega.** |
| Ajustes | **Nuestros ajustes** | Días que tiene el equipo para aplicar esos comentarios. Son tareas dentro de la producción: **no suman días.** |
| Tipo: Checkpoint / Aprobación | **Avance / Aprobación** | Avance: el cliente valida el rumbo, sin aprobación formal. Aprobación: el cliente aprueba formalmente y se pasa a lo siguiente. |

* **Fee mensual:** no tiene presentaciones ni rondas. Los ajustes del día a día con el cliente salen de la bolsa de horas del mes. Se agrega el acuerdo «Los ajustes del día a día salen de la bolsa de horas del mes» y los acuerdos del fee dejan de hablar de «parrilla» y «piezas» (no aplican a soporte web): «El plan del mes…», «Lo que esté fuera del plan del mes…».
* **Sin cambios:** «QA interno» (la revisión de nuestro equipo antes de presentar) y «ronda de ajustes» como concepto. Los nombres de cada presentación siguen saliendo del área del alcance (§34.6).
* **Backend:** solo etiquetas. Los campos no cambian: `review_days` = revisión del cliente, `adjust_days` = nuestros ajustes, `kind` `checkpoint` (se muestra «Avance») / `approval`.
* Pantallas: «Iniciar proyecto» (tabla de presentaciones y resumen de días), «Ver cronograma y acuerdos» (el documento del cliente) y el paso 3 de «Nuevo proyecto».
* **Unidades y ayudas en la tabla:** junto a cada número dice «días» («5 días», «2 días»), y los títulos «Tipo», «Revisión del cliente» y «Nuestros ajustes» tienen un ícono «i»: **al hacer clic** se abre la explicación corta (se cierra con otro clic, clic fuera o Escape). Sirve en tablet y móvil, donde no hay «pasar el mouse».
* **«Aprobación del cliente» en el cronograma:** el texto ya no mezcla a quién le habla. En ECO, al líder: «¿El cliente está de acuerdo? Si alguna fecha no le sirve, muévela con «Editar». Cuando apruebe, escribe su nombre y pulsa «Registrar aprobación».» En el documento impreso o en PDF, al cliente: «Si alguna fecha no te funciona, avísanos y la ajustamos.», con la línea para firmar.
* **Qué es una «presentación» (26 Nov 2026):** el término se mantiene, con su definición donde aparece. En ECO, junto a «Presentaciones al cliente» (paso 3 de «Nuevo proyecto» e «Iniciar proyecto») y en la columna «Presentación», hay un ícono «i»: «Cada vez que le mostramos al cliente un avance para que lo revise y apruebe: un concepto, un diseño, una estrategia, una parrilla… Cada una incluye una ronda: el cliente manda sus comentarios en un solo envío y nosotros ajustamos. Si vuelve a pedir cambios sobre lo mismo, es una ronda adicional.» En el documento del cliente (que también se imprime) va como frase fija: «Una presentación es cada vez que te mostramos un avance para que lo revises y apruebes. Cada una incluye una ronda…».
* Prototipo: `ProjectsView.tsx`, `projects/ClientKickoffView.tsx`, `NewProjectModal.tsx`.

### 34.10 Sonido leve al llegar una notificación (25 Nov 2026)
* Cuando llega una notificación nueva a la campana suena un **tono leve**: dos notas suaves, de medio segundo y a volumen bajo.
* **No suena** con las notificaciones que ya estaban al abrir ECO, ni más de una vez cada 2 segundos si llegan varias juntas.
* **Cada persona lo puede apagar** desde la campana con «Sonido / Silencio». La preferencia queda guardada en su navegador y por defecto está **activado**. Al reactivarlo suena una vez de prueba.
* Si el navegador bloquea el audio (por ejemplo, antes de que la persona haga su primer clic), no pasa nada: la notificación se ve igual.
* **Backend:** nada obligatorio. Si se quiere que la preferencia siga a la persona entre equipos, guardar `notification_sound` (boolean, por defecto `true`) en las preferencias del usuario.
* Prototipo: `notificationSound.ts` (tono con Web Audio, sin archivo de audio) y `TaskflowHeader.tsx` (campana).

### 34.11 «Mi Día»: la oportunidad sigue el rol de cada persona (25 Nov 2026)
Reportado en producción: la responsable del alcance marcó el alcance listo, la notificación le llegó a Comercial, pero la oportunidad le siguió apareciendo en «Mi Día». En el prototipo pasaba lo mismo por dos razones: «Mi Día» filtraba por estado y nivel de acceso (no por rol dentro de la oportunidad), y la **tarea de preventa** «Scoping · cliente · oportunidad» seguía abierta.

**Regla (por rol dentro de la oportunidad, no por nivel de acceso):**

| Estado de la oportunidad | Responsables del alcance | Responsable comercial / quien la creó |
|---|---|---|
| Dimensionando (`discovery`, `quoting`) | **Sí** | Sí |
| Alcance listo / cotizando (`internal_review`) | **No** | **Sí** |
| Alcance actualizado después de cotizar (`scope_update_notice`) | No | Sí |
| `proposal_sent`, `negotiation`, `won`, `lost`, `converted` | No | No |

* Cuando **cualquier** responsable del alcance pulsa «Marcar alcance listo», la oportunidad sale del «Mi Día» de **todos** los responsables del alcance.
* Si una persona es responsable del alcance **y** comercial en la misma oportunidad, la sigue viendo hasta que se cotice.
* **Tarea de preventa:** se cierra al marcar el alcance listo (o al cerrarse el negocio) y **se reabre** si Comercial pide un ajuste de alcance (la oportunidad vuelve a `quoting`). Su texto de plazo dice «Plazo del alcance: ~36 h hábiles» (antes «SLA ~36h handoff», §34.8).
* Prototipo: `newbusiness/opportunityMyDay.ts` (`isOpportunityInMyDay`, la regla en un solo lugar), `MiDiaView.tsx`, `TaskFlowPrototype.tsx` (`onUpdateOpportunity` cierra/reabre la tarea de preventa).

### 34.12 Presentación del alcance opcional, con aviso al confirmar (25 Nov 2026)
Reportado en producción: Ana le asignó a Catalina un alcance que solo era bajar horas (8 h). No requería presentación, y no pudo marcarlo listo porque el enlace era obligatorio.
* El enlace «Presentación / Propuesta (Drive)» pasa a ser **opcional**: no bloquea «Guardar» ni «Marcar alcance listo». El campo dice «(opcional)» con la ayuda «Súbela cuando el alcance la necesite (propuesta, solución técnica). Si solo son horas, puedes dejarla vacía.»
* **Para que no se le pase a ningún líder:** si no hay enlace, la confirmación de «Marcar alcance listo» muestra un aviso en amarillo: «**No adjuntaste presentación ni propuesta.** Está bien si este alcance es solo de horas. Si el cliente espera una propuesta o una solución técnica, pulsa «Falta algo» y agrega el enlace antes de enviarlo a Comercial.»
* Sin enlace, la oportunidad muestra «Sin presentación (opcional)» en vez de «Pendiente» o «Sin registrar por líder».
* **Backend:** `commercial_proposal_url` deja de ser requerido para pasar a `internal_review`.
* Prototipo: `teamCandidates.ts` (`isScopeReadyForReview` sin el enlace), `NewBusinessView.tsx`.

### 34.13 New Business: «Nuevo negocio», como en HubSpot (25 Nov 2026)
* El botón principal pasa de «Nueva oportunidad» a **«Nuevo negocio»**, igual que el título de la ventana. Es el mismo nombre que usa HubSpot en español para los *deals* («Negocios», «Crear negocio»), y New Business se sincroniza con los negocios de HubSpot: así Comercial habla el mismo idioma en las dos herramientas. «Lead» o «prospecto» en HubSpot es otra cosa (un contacto antes de calificar), por eso no se usa.
* Se quita el botón «Crear manualmente» de la pantalla vacía: repetía «Nuevo negocio». Dentro de la ventana siguen las dos pestañas «Traer desde HubSpot» / «Crear manualmente».
* Pantalla vacía: «No hay negocios con estos criterios» y «Comercial puede traerlo desde HubSpot o crearlo con «Nuevo negocio» para iniciar el dimensionamiento técnico».
* **Todos los textos de pantalla dicen «negocio» en vez de «oportunidad»**, con su concordancia («el negocio», «un negocio calificado», «Marcar negocio como perdido», «Negocio registrado como perdido», «Cuenta / Negocio», «Crear negocio», «Abrir el negocio», «Seleccionar negocio de New Business»…). En el modelo de datos no cambia nada: la entidad sigue siendo `opportunity` (y en HubSpot, `deal`).
* **Mismos nombres en «Traer desde HubSpot» y «Crear manualmente»**, como en producción: «Nombre del negocio / requerimiento», «Brief (opcional)», «Responsables del alcance» (antes «Líder asignado para scoping») y «Responsable comercial» (antes «Owner Comercial en Uhura»). En el detalle del negocio, «Owner Comercial» pasa a «Responsable comercial».

### 34.14 «Nueva tarea»: entregables del proyecto, menos ruido y rol ↔ persona (26 Nov 2026)
* **Entregable según el proyecto elegido.** Antes el campo «Servicio / Entregable» mostraba una lista inventada y no cambiaba al cambiar de cliente o proyecto (quedaba «Parrilla del mes» de otro proyecto). Ahora:
  * Si el proyecto **tiene** entregables (los del proyecto y los que ya usan sus tareas): el título es **«Elige el entregable»** y se elige de una lista desplegable. Si tiene uno solo, viene elegido. La última opción es «+ Nuevo entregable…».
  * Si el proyecto **no tiene** entregables: el campo es igual que en producción, «Servicio / Entregable del Proyecto» con un campo de texto, **sin** el enlace «Seleccionar existente» (no hay nada que seleccionar).
  * Al cambiar de cliente o de proyecto, el entregable y la dependencia se **reinician**. Un cliente sin proyectos ya no toma un proyecto de otro cliente «de relleno».
* **Se quita «Sugerencias rápidas»**: confundía y repetía información.
* **Equipo, en dos líneas:** arriba **Project Lead** y **Seguidores**; abajo **Colaborador** y **Rol cotizado**, uno al lado del otro.
  * Al elegir el **rol cotizado**, se propone la **persona de ese rol con más capacidad disponible** (la misma regla que el alcance de New Business).
  * Al elegir el **colaborador**, se llena su **rol cotizado** (si ya cumple el rol elegido, se respeta).
  * Rol y colaborador empiezan vacíos y son obligatorios. Si falta algo, se dice en rojo: «Falta el proyecto, el entregable…».
* **«Depende de otra tarea (opcional)»** (antes «Dependencia / Bloqueada por»): solo lista las tareas **abiertas** del **mismo proyecto**, primero las del mismo entregable, con el formato «Entregable · Tarea · Persona». Ayuda: «Úsalo cuando esta tarea no pueda empezar hasta que la otra termine: en la tarea verás «Depende de…» y cuándo queda libre». Es el mismo comportamiento que dentro de un proyecto: solo registra la relación; no bloquea el timer.
* Prototipo: `NewTaskModal.tsx`.

### 34.15 Cliente › Proyectos: columna «Documentos» (SOW + cronograma) (26 Nov 2026)
* La columna «SOW» pasa a **«Documentos»** con dos indicadores por proyecto:
  * **SOW:** «SOW» (abre el documento) o «Sin SOW».
  * **Cronograma:** «Cronograma» en verde si el cliente lo aprobó (al pasar el mouse: quién y cuándo), «Cronograma pendiente» en amarillo si el proyecto ya inició sin aprobación, o «Cronograma por iniciar». Clic: abre el proyecto.
  * Proyecto interno: «—».
* **Regla:** el SOW dice qué se hace y cuánto cuesta (se firma al ganar); el cronograma dice cuándo y con qué reglas (se aprueba en el kickoff). Se recomienda que el SOW diga: «El cronograma aprobado en el kickoff hace parte de este acuerdo».
* **Backend:** usa `client_schedule_approval` (nombre y fecha) e `is_kicked_off` del proyecto; no hay campos nuevos.
* Prototipo: `ClientDetailView.tsx`.

### 34.16 El comité operativo puede eliminar tareas (requerimiento de producción) (26 Nov 2026)
* **Hoy en producción no se puede.** En el prototipo sí, con la regla completa (decisión de Uhura, 26 Nov 2026):
  * **Comité operativo** (líderes, Comercial, Dirección/executive) y **system_admin**: siempre.
  * **Quien creó la tarea**, cualquiera que sea su rol: **solo mientras no tenga horas cargadas ni esté entregada** (en revisión o terminada). Así un colaborador puede borrar su propio duplicado, pero nunca trabajo con horas. Si ya tiene horas o está entregada, ve la opción deshabilitada con el motivo: «Ya tiene horas cargadas: pídele a tu líder que la elimine.»
  * Nadie más.
  * Desde el detalle de la tarea (menú ⋯, con confirmación: «¿Seguro? Clic para eliminar») y desde la lista de tareas del proyecto (con su ventana de confirmación).
  * Requiere guardar `created_by` en cada tarea. Las horas se cuentan con los `time_logs` no anulados de la tarea.
* Pide confirmación antes de eliminar. Recomendado para producción: borrado lógico (`deleted_at`, `deleted_by`) para no perder horas cargadas ni el historial, y que las horas ya registradas sigan contando en el costo del proyecto.
* Prototipo: `deletePermissions.ts` (`taskDeleteBlock`, `dependencyDeleteBlock`), usado en `TaskFlowPrototype.tsx`, `TaskDetailModal.tsx` y `projects/ProjectTasksTab.tsx`. Eliminar un **entregable** sigue siendo solo del comité.
* **Insumos (dependencias del cliente), misma regla:** el comité operativo y system_admin siempre; **quien lo agregó, solo mientras no esté recibido**. Requiere `created_by` en cada insumo. Marcar «Recibido» y agregar insumos no cambia. Respuesta a la propuesta de Indunova («creadores, líderes comerciales y system_admin»): **sí al creador, pero con límite** (sin horas y sin entregar; en insumos, sin recibir), y el comité completo, no solo los líderes comerciales. Prototipo: `projects/ProjectDependenciesSection.tsx`.

### 34.17 Acuerdos de la reunión con Indunova (26 Nov 2026)
Resumen de Indunova: tickets, flujo New Business → proyecto, permisos y fechas. Lo que toca al prototipo y a producción:

**1. Doble guardado (error en producción: un doble clic creó la tarea dos veces)**
* **Pantalla:** al pulsar «Crear tarea», «Crear proyecto», «Crear negocio» o «Crear proyecto(s)» (convertir negocio), el botón se bloquea y dice **«Guardando…»** hasta que termina. Un segundo clic no hace nada.
* **Servidor (obligatorio, la pantalla sola no basta):** cada creación lleva una llave única por envío (`Idempotency-Key` en el encabezado, generada al abrir el formulario). Si llega otra petición con la misma llave en los siguientes minutos, el servidor devuelve lo ya creado y no crea otro. Respaldo: rechazar una tarea con el mismo título, proyecto, entregable y colaborador creada por la misma persona en los últimos 10 segundos.
* Prototipo: `ui/useSubmitOnce.ts` en `NewTaskModal.tsx`, `projects/ProjectTasksTab.tsx`, `NewProjectModal.tsx`, `newbusiness/NewOpportunityModal.tsx`, `newbusiness/ConvertOpportunityModal.tsx`.

**2. Quién elimina tareas e insumos:** ver §34.16. Comité operativo (líderes, Comercial, Dirección) + system_admin siempre; quien la creó, solo mientras no tenga horas ni esté entregada (insumos: mientras no esté recibido).

**3. Insumos, rondas y fechas: sugeridos, no automáticos**
* **Proyectos internos:** sin insumos, sin presentaciones al cliente y 0 rondas (ya estaba, §34.6).
* **Proyectos con cliente:** los insumos salen como **sugerencias sin marcar**: «Sugeridos para {servicio} · marca los que necesites». Solo se crean como dependencias los que el líder marca. Se pueden editar (fase, «Bloquea») y agregar otros.
* **La sugerencia depende del proyecto, para cualquier área (no solo web):** sale del servicio (`service_base`), del nombre del proyecto y de sus entregables. Plantillas: tienda online, web/landing, pauta, marketplace, chatbot, **SEO**, **campaña/creatividad**, **video/foto**, **email/CRM**, **analítica** y redes. Sin coincidencia, una lista general: «Información del negocio (brochure, presentación o web actual)», «Manual de marca / branding», «Accesos o materiales que el equipo necesite», ninguno bloqueante.
* **Producción:** estas plantillas deben vivir en el catálogo de servicios (cada área define las suyas), no en código.
* Las presentaciones y sus rondas siguen sugeridas por el área del alcance (§34.6) y se pueden quitar o agregar; las fechas se recalculan.
* Prototipo: `schedule/clientInputs.ts`, `ProjectsView.tsx` («Iniciar proyecto»).

**4. Plazo del alcance en el encabezado del negocio (ajuste a lo que ya existe en producción)**
* **Texto:** hoy «Plazo del alcance: 28 h hábiles · quedan ~12 h hábiles (Editar)». Pasa a **«🕒 Plazo: 28 h · quedan ~12 h ✏️»**. «quedan» toma el color del estado (azul normal, ámbar con menos del 25 %, rojo «vencido hace ~3 h»). Sin fecha límite: «Plazo: 36 h». El detalle completo (horas hábiles, fecha y hora en que vence, horario) va en el tooltip. Reemplaza en este encabezado la etiqueta de §34.8; la tabla y Mi Día siguen con «Quedan ~12 h hábiles».
* **Editar sin perder el cambio:** hoy hay que pulsar «Guardar plazo», pero el calendario del navegador tapa ese botón; la gente hace clic por fuera, la ventana se cierra y el cambio se pierde («parece que no funciona»). Ahora **se guarda al elegir la fecha**: aparece «✓ Guardado · plazo de N h hábiles». Clic por fuera, Escape o «Listo» solo cierran. «Deshacer» vuelve a la fecha que había al abrir. No se acepta una fecha pasada.
* **Al cambiar la fecha** se recalcula el plazo total: horas hábiles desde que se creó el negocio hasta la nueva fecha (`handoff_hours`), y «quedan» se cuenta hasta `handoff_deadline`.
* Prototipo: `newbusiness/ScopeDeadlineChip.tsx` (encabezado en `NewBusinessView.tsx`).
* **Regla general para editar cualquier fecha o plazo en ECO** (tarea, entrega del proyecto, plazo del alcance; aprobada por Uhura): se edita **en el mismo lugar**, no en una ventana aparte; **se guarda al elegir el valor**, con un «✓ Guardado» visible; hacer clic por fuera, Escape o «Listo» solo cierran, **nunca descartan** lo elegido; «Deshacer» vuelve al valor anterior. Ningún botón de guardar puede quedar debajo del calendario del navegador. Si el cambio corre otras fechas (fases, entrega), se avisa antes y se pide confirmar, como ya hace el cronograma.

**5. Solo producción (tickets de error, sin cambios en el prototipo)**
* **Meta comercial:** el tablero muestra 7.000 millones acumulados contra una meta de 2.600 millones. La regla está en §17.1: lo vendido del mes = New Business **ganado en ese mes** + base mensual de los fees activos. Revisar que no se sume el pipeline abierto, los negocios perdidos, los duplicados de HubSpot ni el valor total de contratos de varios meses, y que todo esté en la misma unidad (pesos, no millones).
* **Alegra:** Indunova explora la integración; el contrato ya está en §17.2.
* **Módulos nuevos (p. ej. nómina):** análisis aparte, fuera de esta rama.


### 34.18 Reportado otra vez y por validar (26 Nov 2026)
**1. Notificaciones: se marcan leídas al abrir la campana (error, ya pedido en §15.2 punto 3)**
* **Hoy en producción:** al abrir la campana, las notificaciones siguen apareciendo como no leídas y hay que dar clic en cada una.
* **Debe ser:** al abrir el panel de la campana, **todas las que se ven quedan leídas** (`read = true`, `read_at`) y el número rojo se va a 0. No hay que dar clic en cada una. Dar clic en una sigue abriendo su tarea o negocio.
* «Marcar todas como leídas» se mantiene como botón, por si llegan nuevas con el panel abierto.
* **Aceptación:** con 3 notificaciones sin leer, abrir la campana → el contador queda en 0; cerrar y recargar la página → siguen leídas (se guarda en el servidor, no solo en pantalla). Una notificación que llega después sí cuenta como nueva.
* Prototipo: `TaskflowHeader.tsx` (`markAllAsRead` al abrir).

**2. Capacidad: todo debe leer la capacidad del perfil (validación)**
* Si Administración cambia la capacidad semanal de una persona (p. ej. de 40 h a 36 h por un contrato distinto), debe cambiar **todo** lo que depende de ella, no solo la vista de Capacidad: las fechas de «Iniciar proyecto», el día en que cae cada tarea, el aviso de sobrecarga, la persona que se sugiere por tener espacio, la meta diaria de horas (80 %) y la racha.
* La jornada diaria es la capacidad semanal ÷ 5 (40 h → 8 h). Los festivos y ausencias se descuentan (§13).
* El **80 %** (mínimo de horas cargadas) y el **80 %** de planeación (lo que se planea en tareas; §34.29) son **una sola configuración de la organización cada uno**, no números repetidos en el código.
* En el prototipo la planeación es un solo valor (`PLANNING_RATIO`) y la jornada por defecto otro (`DEFAULT_WEEKLY_HOURS`, `scheduleEngine.ts`). Pedimos que producción lo haga igual desde el inicio y que confirme cómo está hoy.
* **Aceptación:** una persona con 21 h semanales recibe la mitad de horas por día al iniciar un proyecto, su meta diaria es 3,4 h y su capacidad muestra 21 h.


### 34.19 Capacidad de semanas futuras y aviso de asignación (27 Nov 2026)
En Capacidad no hay forma de ver las semanas siguientes, y a la persona asignada no le llega ninguna notificación. **En producción tampoco aparece: hay que construirlo.**

**1. Capacidad: ver semanas futuras (mejora)**
* En la vista Semana, «Mi Capacidad» y «Organización» tienen **‹ Esta semana ›**: se avanza a «Próxima semana», «En 2 semanas»… y al tocar el texto se vuelve a la semana actual. No se navega hacia atrás (lo pasado está en los tiempos registrados). **Actualizado en §50.7:** el mes también avanza y los controles van en una sola línea.
* En la semana elegida, la carga de cada persona es **solo lo que el cronograma pone en esa semana** (mismo reparto que el motor de fechas: desde el inicio de la tarea, llenando la jornada, sin pasar de la fecha límite). Lo ejecutado de una semana futura es 0.
* «Avance» en una semana futura dice «Semana futura · Planeado para esa semana: N h. El avance se mide cuando empiece.»
* **Para qué:** quien asigna trabajo para la semana siguiente ve si a esa persona le cabe antes de asignarlo, no cuando ya empezó la semana.
* **Aceptación:** crear una tarea con inicio y entrega en la semana siguiente → en Capacidad › Organización › Próxima semana las horas disponibles de esa persona bajan en las horas de la tarea, y su «Mi Capacidad» de esa semana las muestra en esos días. La semana actual no cambia.
* Prototipo: `CapacityView.tsx` (`weekOffset`).

**2. «Nueva tarea»: fecha de inicio y fechas como fecha (mejora + error del prototipo)**
* El formulario pide **Inicio** (por defecto, hoy) y **Fecha límite**; la fecha límite no puede ser antes del inicio. Sin inicio, ECO asume que la tarea arranca hoy y la carga cae en la semana actual aunque la entrega sea la semana siguiente.
* Las fechas se guardan como fecha (`AAAA-MM-DD`), no como texto. En el prototipo la entrega se guardaba como texto y Capacidad no podía ubicar la tarea en ninguna semana; además la contaba como «Horas sin asignar». Revisar que producción no tenga el mismo problema.
* Prototipo: `NewTaskModal.tsx`.

**3. Aviso de asignación a la persona asignada (error: ya pedido en §15.2 punto 2)**
* **Hoy en producción:** al asignar una tarea, a la persona no le llega la notificación.
* **Debe ser:** al crear una tarea con responsable, o al cambiar de responsable, le llega a esa persona (y solo a ella) el aviso: «{Quién} te asignó "{Tarea}" ({Cliente} · {Proyecto}). Prioridad {P}, entrega {fecha}.». Al hacer clic se abre la tarea. No se avisa a quien se asigna a sí mismo ni se repite si se vuelve a guardar la tarea sin cambiar de persona.
* Cada persona ve en la campana solo sus avisos.
* **Aceptación:** al crear una tarea para otra persona, la campana de quien la crea no cambia; la persona asignada ve 1 aviso nuevo con el texto de arriba; al hacer clic se abre la tarea.
* Prototipo: `TaskFlowPrototype.tsx` (`notifyAssignment`) y `TaskflowHeader.tsx` (filtro por destinatario).

**4. Una sola «Nueva tarea» (mejora de consistencia)**
* La tarea que se crea dentro del proyecto (botón «+ Tarea» de un entregable) usa el mismo modal que «Nueva tarea» de Tareas: encabezado morado, mismo orden y mismos nombres (Cliente y proyecto · Elige el entregable · Título de la tarea · Colaborador (ejecuta) y Rol cotizado · Horas cotizadas · Prioridad · Inicio · Fecha límite). Dentro del proyecto, el cliente y el proyecto ya vienen dados y no se editan.
* Ya no se ofrece «+ Asignar múltiples personas»: **una tarea, un rol, una persona** (si la hacen dos roles, se separan en dos tareas al cotizar). Las tareas antiguas con varias personas se muestran con el aviso y la opción «Dejar una sola persona».
* Crear o reasignar una tarea desde el proyecto también envía el aviso de asignación del punto 3.

**5. Equipo y revisión en los dos modales de tarea (27 Nov 2026, pedido de Uhura)**
Aplica a todo lugar donde se crea una tarea (Tareas › «Nueva tarea» y Proyecto › «+ Tarea»):
* **«Colaborador *»** (antes «Colaborador (ejecuta)» / «Colaborador(es) y Estimación») y **«Rol cotizado *»** (antes «Rol Cotizado (Consume Horas)»). La lista de personas muestra **solo el nombre**, sin el rol (el rol se ve en «Rol cotizado»); solo se marca «De vacaciones» si aplica.
* **Rol → persona:** al elegir el rol, ECO pone a la persona de ese rol con **más horas libres en las fechas de la tarea** (en todos sus proyectos y descontando ausencias). Si nadie tiene el rol, una de rol afín.
* **Persona → rol:** al elegir la persona, ECO pone su rol (primero uno que tenga horas en el entregable; si no, su rol oficial). Si la persona ya cumple el rol elegido, no se cambia.
* **No cabe antes de la entrega** (reemplaza al aviso de «día lleno», ver §34.20): con la persona, la prioridad y las fechas puestas, ECO agenda la tarea con todo lo que la persona ya tiene. Si no le cabe antes de la entrega: «{Nombre} no tiene espacio antes del {fecha}»; si cabe pero, por ser más prioritaria, deja otra tarea suya sin alcanzar su entrega: «Cabe, pero se corre otra tarea de {Nombre}». Detalle al pasar el mouse y **«Sugerencia:»** hasta 3 personas del rol con espacio (un clic la asigna). Si nadie del rol tiene espacio: «mueve la fecha o habla con el líder». No bloquea.
* **«Requiere validación»** con su casilla (marcada por defecto) y un ícono «i» que al pasar el mouse explica: marcada, se entrega con «Entregar» y el líder aprueba o pide ajustes; sin marcar, quien la hace la cierra con «Terminar». Solo el líder decide qué tareas van sin revisión.
* Prototipo: `NewTaskModal.tsx`, `projects/ProjectTasksTab.tsx`, `CapacityAssignWarning.tsx`, `schedule/teamLoadAdvisor.ts` (`bestPersonForRole`), `ui/InfoTip.tsx` (`hover`).
* Prototipo: `projects/ProjectTasksTab.tsx`.

**6. «Aprobar» solo después de la entrega (error del prototipo, 27 Nov 2026)**
* **Antes:** quien revisa veía «Aprobar» desde «Por hacer» y «En proceso», y podía aprobar una tarea que nadie había empezado ni entregado.
* **Debe ser:** «Aprobar» y «Pedir ajustes» aparecen **solo cuando la tarea está «En revisión»**, es decir, cuando quien la hace pulsó «Entregar». Antes de eso, quien revisa no ve ningún botón ni texto extra: el banner ya dice el estado («Por hacer» / «En proceso»). Corrige la tabla de §33.1.
* Una tarea «sin revisión» la cierra quien la hace con «Terminar»; nadie la aprueba.
* **Aceptación:** en una tarea «Por hacer» con revisión, quien revisa no ve ningún botón (solo el estado en el banner); cuando quien la hace la inicia y la entrega, quien revisa ve «Pedir ajustes» y «Aprobar».
* Prototipo: `TaskDetailModal.tsx`. Revisar que producción no tenga el mismo botón temprano.


### 34.20 Agenda de cada persona: la entrega es el límite y lo urgente va primero (27 Nov 2026, aprobado por Paola)
**Por qué:** una fecha de entrega no es el día en que se hace la tarea. Si la persona tiene espacio antes, la tarea se le agenda antes. Y una tarea urgente debe pasar delante de una que tiene más margen. Antes cada tarea llenaba la jornada desde su inicio sin mirar las demás: si un día estaba lleno, igual se apilaba ahí (sobrecarga falsa) y la prioridad no movía nada.

**Reglas (en orden)**
1. **Orden:** primero lo más prioritario (Urgente → Alta → Media → Baja). A igual prioridad, la que se entrega antes; luego la que empieza antes.
2. **Primeros días con espacio:** cada tarea ocupa los primeros días con espacio entre su inicio (o hoy, si ya empezó) y su entrega, contando todas las tareas de la persona en todos sus proyectos. Se llena hasta el **80 %** (§34.33; antes 85 %) de la jornada (el 15 % es para chats, correos y reuniones). *Actualizado el 28 Nov 2026 (§34.29): ya no se sigue hasta el 100 %; si no cabe al 85 %, es «no cabe».*
3. **La entrega es el límite:** nunca se agenda después de la entrega. Si no cabe, lo que falta queda en el día de entrega y la tarea se marca «no cabe antes de la entrega».
4. **Vencidas:** se agendan desde hoy y se marcan.
5. **Horas que faltan:** se agenda lo que falta (horas de la tarea − horas ya cargadas). Las terminadas quedan donde estaban, como historia.
6. **Lo urgente corre lo demás, solo:** al entrar una tarea Urgente o Alta, las de menor prioridad con margen se corren a los días siguientes de su ventana. Si alguna ya no alcanza su entrega, aparece en el aviso.
7. La jornada sale del perfil (capacidad semanal ÷ 5) menos ausencias y festivos (§34.18 punto 2).

**Dónde se ve**
* **Capacidad:** el «Plan» de cada día y la carga de la semana (Mi Capacidad y Organización) salen de la agenda. «Agendado» lista lo que la agenda pone ese día.
* **Mi Día:** las tareas van en el orden de la agenda (vencidas, luego prioridad, luego entrega) y cada una dice «Hoy ~N h» (lo que le toca hoy). La carga de hoy es la de la agenda. En «¿Qué requiere mi atención?»: «No te cabe antes del {fecha} · faltan N h» (propias) y, para quien lidera el proyecto, «A {Nombre} no le cabe antes del {fecha}» → «Reasignar o mover».
* **Al asignar** (los dos modales de tarea y el detalle): aviso «no tiene espacio antes del {fecha}» o «Cabe, pero se corre otra tarea» (§34.19 punto 5). La persona sugerida al elegir el rol es la de más horas libres en esas fechas según la agenda.
* «Iniciar proyecto» sigue programando las fechas de cada tarea por capacidad (§31); la agenda decide qué día se trabaja cada tarea dentro de su ventana.

**Aceptación**
* Tareas de igual prioridad que caben antes de su entrega → sin aviso; la que se entrega antes va primero y las demás ocupan los días siguientes con espacio (hasta el 80 % por día).
* Al crear una tarea Urgente que deja sin espacio a otra de menor prioridad de la misma persona → aviso «Cabe, pero se corre otra tarea de {Nombre}» con «Sugerencia:» de personas del rol con espacio. Al crearla igual: la Urgente va primero; la otra muestra «faltan N h»; en el Mi Día de la persona aparece «No te cabe antes del {fecha} · faltan N h»; el líder del proyecto ve «A {Nombre} no le cabe…».
* Una tarea con inicio hoy y espacio hoy aparece en Mi Día con «Hoy ~N h» (las horas que la agenda le pone hoy).

**Backend (Indunova):** `GET /api/agenda?userId&from&to` → por día: tareas y horas; y `late[] {taskId, missingHours, due, overdue}`. Se recalcula al crear, mover, reasignar o terminar una tarea, y al cambiar prioridad, horas, fechas, ausencias o la capacidad del perfil. Mismo cálculo en `GET /api/capacity/check` (aviso al asignar) con la prioridad de la tarea nueva.
* Prototipo: `schedule/personalAgenda.ts` (motor), `schedule/teamLoadAdvisor.ts` (`buildLoadContext`, `checkAssignment`), `CapacityView.tsx`, `MiDiaView.tsx`, `CapacityAssignWarning.tsx`.


### 34.21 «Se habilita cuando termine…»: dependencias entre tareas con «go» automático (27 Nov 2026, aprobado por Paola)
**Por qué:** en los fee mensuales hay cascadas (una tarea se habilita cuando terminan otras) que hoy se coordinan por Google Chat. El «go» se da por chat y nadie lo ve en ECO. Antes el campo «Depende de otra tarea (opcional)» solo mostraba la relación: no avisaba, no esperaba en la agenda y admitía una sola tarea. En proyecto único casi no se usa: la cascada la ordena el cronograma de «Iniciar proyecto».

**Reglas**
1. **Campo «Se habilita cuando termine…»** (antes «Depende de otra tarea»), en los dos modales de crear tarea y al editar: se eligen **una o varias** tareas abiertas del **mismo proyecto** (`tasks.depends_on_task_ids[]`; `dependency_task_id` queda por compatibilidad). Siempre empieza como el enlace «Se habilita cuando termine otra tarea», en fee y en proyecto único, y se puede quitar (23 Dic, §41.4). Ícono «i» con la explicación.
2. **Se habilita** cuando **todas** quedan terminadas: aprobadas, o terminadas sin revisión. Entregada a revisión no basta.
3. **«Go» automático:** en ese momento, a quien hace la tarea le llega «Ya puedes empezar «{Tarea}»» con «Terminó lo que esperaba: {tareas}». Al hacer clic abre la tarea. Reemplaza el mensaje de Google Chat.
4. **Mientras espera:** en Mi Día va en la sección «En espera · N tareas que se habilitan cuando terminen otras» (con «Espera: {tarea} ({persona})»), no en «¿Qué tengo que hacer hoy?». En el detalle de la tarea: «En espera de: {tareas}. Cuando terminen, te llega «Ya puedes empezar»». Ya habilitada: «Habilitada: terminó {tareas}».
5. **Agenda (§34.20):** no se agenda antes del día hábil siguiente a la entrega de la última tarea que espera (o de hoy, si esa ya se venció). Si la anterior se corre, esta también; si ya no alcanza su fecha, sale el aviso de siempre.
6. **No bloquea del todo:** si alguien la inicia antes, ECO avisa «Ojo: todavía espera a {tarea}. Puedes empezar igual.» y deja seguir.
7. Tres cosas distintas que no se mezclan: **«Se habilita cuando termine…»** (espera a otra tarea del equipo) · **Insumos del cliente** (espera algo del cliente) · **«Marcar bloqueada»** (algo frena la tarea ya, a mano y con motivo).

**Aceptación**
* Una tarea que se habilita cuando termine otra (de otra persona): en el Mi Día de quien la hace va en «En espera» con «Espera: {tarea} ({persona})», no en lo de hoy. Su agenda no la pone antes del día hábil siguiente a la entrega de la otra. El detalle dice «En espera de: {tarea} ({persona})».
* Cuando la otra queda terminada → a quien hace la tarea le llega «Ya puedes empezar «{Tarea}»» y la tarea pasa a lo de hoy.

**Aviso de entrega solo a quien revisa (error del prototipo, corregido)**
* Al entregar a revisión, el aviso «{Nombre} envió un entregable a revisión» le llegaba a **todos**, y también salía al terminar una tarea **sin revisión**. Debe llegar solo a quien revisa, al líder del proyecto y a los mencionados, y solo si la tarea lleva revisión. Revisar que producción lo haga así.

* Prototipo: `tasks/taskDependencies.ts` (reglas), `tasks/DependsOnPicker.tsx` (campo), `NewTaskModal.tsx`, `projects/ProjectTasksTab.tsx`, `TaskDetailModal.tsx`, `MiDiaView.tsx`, `schedule/teamLoadAdvisor.ts` y `CapacityView.tsx` (agenda), `TaskFlowPrototype.tsx` (`notifyUnlocked`, aviso de entrega).


### 34.22 Eliminar un entregable: debe desaparecer (error del prototipo, 27 Nov 2026)
* **Pasaba:** al eliminar un entregable (ícono de basura → «Eliminar entregable»), el entregable no desaparecía. Se guardaba el proyecto sin el entregable y, enseguida, otro guardado (el de las tareas) lo volvía a poner con una copia vieja del proyecto.
* **Debe ser:** eliminar el entregable y sus tareas es **una sola operación** (`DELETE /api/projects/{id}/deliverables/{del_id}`), que borra el entregable y sus tareas sin horas y, en un proyecto único iniciado, recalcula las fechas de los demás. Lo mismo al eliminar una tarea que obliga a recalcular el cronograma.
* Reglas que se mantienen: solo el comité operativo puede eliminar entregables; si alguna tarea del entregable tiene horas registradas, no se puede eliminar («se perdería el registro de tiempo»).
* **Aceptación:** crear un entregable sin tareas, en un fee mensual y en un proyecto único, y eliminarlo → desaparece de la lista y no vuelve al recargar.
* Prototipo: `projects/ProjectTasksTab.tsx` (`confirmDeleteDeliverable`, `confirmDeleteTask`) y `ProjectsView.tsx` (`onUpdateTasks` con `projectPatch`).


### 34.23 Solo quien puede crear tareas ve «Nueva tarea» (27 Nov 2026)
* **Pasaba (prototipo):** «Nueva tarea» aparecía para todos los perfiles, también para colaboradores y Dirección, aunque la matriz de permisos solo da «crear» en Tareas a `leader`, `client_relationship`, `commercial`, `executive` (Dirección, decisión del 28 Nov 2026) y `system_admin`. Un colaborador podía crear tareas sueltas, sin cotizar y fuera de lo planeado.
* **Debe ser:** «Nueva tarea» (Tareas y menú móvil), «+ Tarea» y «Nuevo entregable» (Proyecto › Tareas) y «Nueva tarea» rápida (Proyectos) solo se muestran a quien tiene `tareas:create`. El backend rechaza `POST /api/tasks` y `POST /api/projects/{id}/deliverables` de los demás con 403.
* El colaborador sigue pudiendo ejecutar, entregar, cargar horas, comentar y marcar bloqueos en sus tareas. Si falta una tarea, la pide a su líder.
* **Dirección crea tareas** (decisión de Uhura, 28 Nov 2026): `executive` pasa a tener `tareas: ['view', 'create']`.
* **Quién crea tareas (confirmado el 1 Dic 2026):** el comité operativo (líderes, Comercial, Dirección y administrador del sistema) y **Relación con clientes**. Los colaboradores y Administración no crean tareas, para que no aparezcan actividades sin horas cotizadas.
* **Aceptación:** con el perfil de un colaborador no aparece ningún botón para crear tareas ni entregables; con un líder o con Dirección sí.
* Prototipo: `TaskFlowPrototype.tsx` (`canCreateTasks`), `projects/ProjectTasksTab.tsx`, `ProjectsView.tsx`.


### 34.24 Tarea creada desde «Nueva tarea» dentro de su entregable, y consumo del fee por mes (27 Nov 2026)
**1. La tarea debe quedar en su entregable (error del prototipo)**
* **Pasaba:** una tarea creada desde Tareas › «Nueva tarea» guardaba solo el nombre del entregable. Existía (le salía a la persona en Mi Día) pero no aparecía dentro del entregable en Proyecto › Tareas.
* **Debe ser:** la tarea se guarda con `project_id` y `deliverable_id`. Si en el formulario se escribe un entregable nuevo («+ Nuevo entregable…»), se crea en el proyecto. En un fee mensual, la tarea queda en el ciclo (mes) en que empieza (`cycle_key`).
* **Aceptación:** crear desde Tareas una tarea en un entregable de un fee mensual → el entregable suma esa tarea y la tarea se ve dentro, en Proyecto › Tareas.

**2. Tarjeta de un fee mensual: el mes en curso contra la bolsa del mes (error del prototipo)**
* **Pasaba:** la tarjeta del fee en la lista de Proyectos sumaba las horas de todo el contrato contra la bolsa de un solo mes y salía en rojo.
* **Debe ser:** la tarjeta muestra el mes en curso: horas ejecutadas del mes contra la bolsa del mes más lo trasladado. El contrato completo se consulta dentro del proyecto (Ciclo › «Contrato completo»).

* Prototipo: `TaskFlowPrototype.tsx` (`handleAddTask`), `ProjectsView.tsx` (`viewCycleKey`).


### 34.25 A quién le llega cada aviso de la agenda y de «Se habilita cuando termine…» (28 Nov 2026, probado en el prototipo)
Para que no haya diferencias de interpretación, este es el comportamiento exacto que se probó en el prototipo.

**1. «Ya puedes empezar» (§34.21)**
| Pregunta | Respuesta |
|---|---|
| ¿A quién le llega? | A **quien hace la tarea que estaba esperando** (su colaborador). **No** a quien la creó ni a quien marcó «Se habilita cuando termine…» al crearla. |
| ¿Por dónde? | Campana de notificaciones, con «Ya puedes empezar «{Tarea}»» y «Terminó lo que esperaba: {tareas}». Al hacer clic abre la tarea. |
| ¿Cuándo? | Cuando **todas** las tareas que espera quedan **terminadas**: aprobadas por quien revisa o, si no llevan revisión, terminadas por quien las hace. **Entregar a revisión no basta.** |
| ¿Y antes? | La tarea aparece en «En espera» en el Mi Día de esa persona («Espera: {tarea} ({persona})») y no en lo de hoy. |

**2. «No te cabe antes del {fecha}» (§34.20)**
| Pregunta | Respuesta |
|---|---|
| ¿A quién le llega? | A **la persona** a la que no le cabe la tarea («No te cabe antes del {fecha} · faltan N h») y a **quien lidera el proyecto** de esa tarea («A {Nombre} no le cabe antes del {fecha} · faltan N h»). A nadie más. |
| ¿Por dónde? | En Mi Día, en «¿Qué requiere mi atención?», con «Mover fecha o avisar» (persona) o «Reasignar o mover» (líder), que abren la tarea. **No** va a la campana. |
| ¿Cuándo? | Apenas la agenda calcula que la tarea ya no alcanza antes de su fecha límite: al crear o mover una tarea más prioritaria o que se entrega antes, al cambiar horas o fechas, por una ausencia, o porque espera a otra tarea que termina después. Desaparece sola cuando vuelve a caber. |
| ¿Y al crear la tarea? | Quien la crea ve en el formulario «Cabe, pero se corre otra tarea de {Nombre}» o «{Nombre} no tiene espacio antes del {fecha}», con «Sugerencia:» de otras personas del rol (§34.19 punto 5). |


### 34.26 La persona que se elige es la que queda, y «libre» en Capacidad = lo que la agenda puede usar (28 Nov 2026)
Errores encontrados grabando la capacitación, corregidos en el prototipo. Revisar que producción no los tenga.

**1. Colaborador y revisor coherentes al crear una tarea**
* **Persona por defecto:** al abrir «+ Tarea» en un proyecto, la persona por defecto era siempre la primera de la lista, sin importar el rol. **Debe ser** la persona del rol cotizado con más horas libres en esas fechas (§34.20); si nadie tiene el rol, una de rol afín.
* ~~**El rol no pisa a la persona elegida**~~ — *reemplazado por §34.30 punto 2 (28 Nov 2026): elegir el rol siempre pone a alguien de ese rol; la persona elegida a mano solo se mantiene si tiene ese rol o uno afín.*
* **Revisor con nombre real:** la tarea se guarda con el líder del proyecto como persona real, no con el alias del proyecto (nombre con el rol entre paréntesis). En el detalle: «Revisa: {Nombre} · líder del proyecto», con sus iniciales.
* **Rol por rol oficial:** si la persona tiene rol oficial o profesional del catálogo, solo cuenta ese para saber si «tiene el rol». El cargo informal no cuenta.
* **Aceptación:** al abrir «+ Tarea» en un entregable, ECO propone a la persona del rol cotizado con más horas libres en esas fechas. Al crear y abrir la tarea, «Colaborador» es la persona elegida y «Revisa» es el líder del proyecto con su nombre real. Lo mismo desde Tareas › «Nueva tarea».

**2. Fee mensual: la tarea nueva queda en un mes visible**
* Una tarea creada en un fee queda en el mes que se está viendo (o en el mes en curso). Antes tomaba el mes de su fecha de inicio y, si ese mes no estaba en el contrato, no se veía en ningún mes.

**3. «Libre» en Capacidad = lo que todavía se puede planear**
* La agenda llena cada día hasta el 80 % de la jornada (§34.20, §34.33). Capacidad mostraba «libre» contra el 100 %: un día ya lleno seguía diciendo «+N h libre», pero la agenda ya no ponía nada ahí y la tarea aparecía al día siguiente. **Debe ser:** «+N h libre» hasta el 85 %; al llegar, «Lleno» (ámbar); por encima de la jornada, «+N h de más» (rojo). La regla se explica en el ícono «i» junto al título «Distribución de carga semanal», no en el texto (ver §34.29).
* **Aceptación:** una tarea con inicio en un día que muestra «+N h libre» se agenda ese día (hasta N h); si el día dice «Lleno», pasa al siguiente día con espacio dentro de su ventana.

* Prototipo: `projects/ProjectTasksTab.tsx`, `NewTaskModal.tsx`, `newbusiness/teamCandidates.ts` (`matchesQuotedRole`), `ProjectsView.tsx`, `TaskFlowPrototype.tsx`, `CapacityView.tsx`.

**4. Capacidad: «ejecutado» del periodo, y los días con lo que se hizo (28 Nov 2026)**
* **Pasaba (prototipo):** el balance de la semana mostraba horas ejecutadas, pero los cinco días decían «Plan: 0 h · Pendiente». El balance sumaba todo lo que la persona había cargado desde siempre y los días leían otro registro; además, el plan del día solo mostraba tareas abiertas.
* **Debe ser:**
  * **Ejecutado = horas registradas en el periodo elegido** (hoy, la semana elegida o el mes en curso), en «Mi Capacidad» y en «Organización». Una sola fuente de registros de tiempo.
  * **Plan del día:** las tareas abiertas desde hoy según la agenda (§34.20); las **terminadas**, en los días en que se registraron sus horas (con «✓ Terminada» en «Tareas agendadas»); y en días pasados, lo ya trabajado en tareas abiertas. Así un día pasado nunca dice «Hecho: N h» con «Plan: 0 h».
* **Aceptación:** en una semana con tareas terminadas, el ejecutado del balance es la suma de las horas registradas en esa semana; cada día con horas muestra su plan y lo hecho, con la tarea marcada «✓ Terminada». En Organización, la persona muestra el mismo ejecutado.
* Prototipo: `CapacityView.tsx` (`allLogs`, `logsOf`, `inPeriod`), `schedule/personalAgenda.ts` (`actualByDay`).

### 34.27 Capacidad: Hoy, Semana y Mes con la misma regla, y calendario del mes (28 Nov 2026, probado en el prototipo)
Revisión de las tarjetas de «Mi Capacidad» y «Organización» al cambiar entre Hoy, Semana y Mes. Varias medían cosas distintas o no cambiaban con el periodo. Revisar que producción no lo tenga.

**Regla base: el periodo es una lista de días hábiles.** Hoy = hoy (vacío en fin de semana); Semana = lunes a viernes de la semana elegida; Mes = días hábiles del mes en curso. Todo se calcula sobre esos días.

**1. Capacidad del periodo** = días hábiles × jornada (horas semanales del perfil ÷ 5) − ausencias día por día (vacaciones, incapacidades, permisos). Antes el mes era «42 h × 4,2» y Hoy «semanal ÷ 5» aunque fuera sábado; las ausencias usaban una fecha fija.

**2. «Mi balance de horas» / «Capacidad global»**
* Asignado = horas que la agenda (§34.20) pone en los días del periodo. Antes, en Mes, sumaba todas las tareas de la persona de cualquier fecha.
* Ejecutado = horas registradas en esos días (§34.26 punto 4). El % al lado es **ejecutado ÷ capacidad**; antes en Organización mostraba el % asignado junto a las horas ejecutadas.
* Lo que cargó alguien en vacaciones también cuenta como ejecutado (son horas reales). Su asignado sí queda en 0.

**3. «Disponibilidad neta» (personal)** = lo que todavía se puede planear: 80 % de la capacidad neta − asignado, desde hoy (misma regla que la agenda y los días). Al llegar al 80 %: «Lleno» (ámbar). Por encima de la capacidad: «+N h de más» (rojo). En fin de semana con Hoy: «—». Antes se medía contra el 100 % y decía «Carga liviana» aunque la agenda ya no pusiera nada.

**4. «Estado de carga de la organización»** = asignado ÷ capacidad del equipo. Estado por persona con su carga (la mayor entre asignado y ejecutado): menos de 70 % «con disponibilidad»; 70–80 % «En ritmo»; 80–100 % «Al límite»; más de 100 % «Sobrecarga». Cada tarjeta del mapa dice «+N h para planear» (hasta el 85 %), igual que «Libre» en su detalle.

**5. «Tu avance» / «Avance del equipo»: una sola regla**
* Horas cargadas en los días hábiles **ya cerrados** del periodo vs. la **meta del 80 % de la jornada** (la misma de la racha y de Bucky), descontando ausencias. Hoy no cuenta hasta que termine.
* ≥ 90 % de la meta: «Vas al día» / «Equipo al día» (verde). Menos: «Tienes horas por cargar» / «Faltan horas por cargar» con las horas que faltan (ámbar). Nada de «Rezagado».
* Sin días cerrados (lunes en Semana, o Hoy): «Día en curso» con lo cargado hoy. Semana futura: «Semana futura» con lo planeado.
* Antes: el equipo usaba «día de la semana × 20 %» contra el 85 % de la capacidad y no cambiaba con el periodo; la persona se medía contra un reparto de horas que no era el de su agenda.

**6. Calendario del mes en «Mi Capacidad»**
* Con **Mes**, «Distribución de carga» pasa de 5 columnas a un calendario: columnas lunes a viernes, una fila por semana, un cuadro pequeño por día hábil del mes.
* Cada cuadro: número del día, horas del plan, barra y estado. Desde hoy: «N h libre» (verde), «Lleno» (ámbar), «+N h de más» (rojo). Días pasados: barra morada con «Hecho N h» o «Sin registro» (es historia, no semáforo). Ausencia: gris.
* Al tocar un día se ven abajo «Tareas agendadas» y «Tiempos registrados» de ese día. La selección es por fecha (AAAA-MM-DD), no por nombre de día.
* Con Hoy y Semana se mantienen las 5 columnas de la semana; con Hoy queda elegido el día de hoy.
* El encabezado de la página dice el periodo: «Hoy, {día mes}», «Semana {lunes} – {viernes} {año}» o «{Mes} {año}».
* En celular el calendario mantiene 5 columnas con cuadros compactos (sin texto de estado) y no hay desplazamiento horizontal.

**Aceptación:**
* Mes: balance, disponibilidad, avance y calendario se calculan sobre los días hábiles del mes en curso; en el calendario, los días pasados muestran «Hecho N h» con lo registrado ese día y los días desde hoy, lo agendado con su estado.
* Organización, Semana: «Ejecutado» del balance = horas de «Avance del equipo». Hoy en fin de semana: todo en 0 y «Hoy no es día hábil».
* Prototipo: `CapacityView.tsx` (`periodDays`, `absenceHoursOn`, `myProgress`, `planFree`, `expectedLogged`, `loggedClosed`, `gridDays`, `selectedDayIso`).

### 34.28 Una persona, un rol en todo ECO (28 Nov 2026, probado en el prototipo)
* **Pasaba:** cada persona tenía tres campos de rol (cargo, rol oficial, rol profesional) que no coincidían, y cada pantalla leía uno distinto: la misma persona salía con un rol en el encabezado y con otro en Capacidad.
* **Debe ser:** el rol que se muestra es el **rol oficial del catálogo** (el que se cotiza). Si tiene varios, unidos con « / » (Simón: «Trafficker Media / DigiOps Specialist»). Quien no tiene rol cotizable usa su rol interno: CEO (Ana María), Representante Legal (Álvaro), Administrativa (Laura Viviana). El mismo texto en el encabezado, Mi Día, Capacidad, tareas, proyectos, Usuarios, New Business y La Colonia.
* Al guardar un perfil, cargo = rol oficial = rol profesional (ya lo hacía «Editar perfil»). **Producción:** un solo campo de rol para mostrar, o el mismo cálculo en el backend; revisar los datos de las personas para que coincidan.
* Consecuencia: las sugerencias de persona por rol usan el rol oficial. Esmeralda es la única Content Creator; Nayeliz (Digital Content Specialist) ya no aparece como «mismo rol» para tareas de Content Creator.
* Roles por persona: Ana María CEO · Paola Product Lead · Luisa Client Relationship Strategist · Diego Cadavid Creative Strategy Lead · Esmeralda Content Creator · Nayeliz Digital Content Specialist · Laura Isabel Digital Designer · Catalina Directora Comercial · Juan Sebastián Trafficker Media · Oscar Front-End Dev · Sara Rivera Community Manager · Simón Trafficker Media / DigiOps Specialist · Camilo Growth Manager · Juan Camilo Creative Designer · Diego Alejandro Creative Designer · Sara Lagos Creative Designer · Laura Viviana Administrativa · Álvaro Representante Legal.
* **Aceptación:** para cada persona, el encabezado muestra el mismo rol que Capacidad › Organización y el detalle de sus tareas.
* Prototipo: `userRoleLabel.ts` (usado en todas las pantallas), `mockData.ts` (usuarios), `types.ts` (`INTERNAL_SYSTEM_ROLES` + «Representante Legal»).

### 34.29 ECO agenda hasta el 80 % de la jornada real, en todo (actualizado el 30 Nov 2026)
Cambia la regla 2 de §34.20. Un solo valor global: `PLANNING_RATIO = 0,8` sobre la jornada real de 40 h a la semana (8 h × 80 % = 6,4 h por día; 32 h a la semana entre todos los proyectos). Antes era 85 % sobre 42 h.
* **Agenda de cada persona:** llena cada día hasta el 80 %. El resto queda para coordinación, seguimiento e imprevistos y **no se usa**: si no cabe antes de la entrega, es «no cabe» (aviso a la persona y a quien lidera, §34.20 regla 3).
* **Cronograma de «Iniciar proyecto»:** el día de trabajo se elige con 6,4 h por día. Al convertir una propuesta ganada en proyecto se conservan todas las horas cotizadas y se reparten en el cronograma de cada persona.
* **Festivos:** ajustan el cronograma (no son días hábiles), no el costo por hora.
* **Sugerencias de persona** (al crear una tarea y en el proyecto): «N h libres» = 80 % de la jornada − lo agendado, redondeado por día.
* **Mi Día:** «Carga saludable: X h / 6,4 h».
* **Capacidad:** «libre», «Lleno» y «para planear» usan el mismo 80 %, contado desde hoy.
* No cambia: la capacidad total del periodo (100 % de la jornada) ni la regla de registro (§34.33).
* **El porcentaje no se muestra en la interfaz** (decisión de Uhura, 28 Nov 2026). Las pantallas dicen horas («N h libre», «Lleno», «Puedes planear N h más en este periodo»). La regla solo se explica en el ícono «i» (tooltip) junto al título «Distribución de carga semanal» y junto a «Disponibilidad neta».
* **Aceptación:** si una tarea Urgente llena un día hasta el 80 %, otra tarea de menor prioridad con entrega ese mismo día no recibe más horas ese día y muestra «faltan N h».
* Prototipo: `schedule/scheduleEngine.ts` (`DEFAULT_WEEKLY_HOURS`, `PLANNING_RATIO`, `PLANNABLE_DAILY_HOURS`), `schedule/personalAgenda.ts`, `schedule/teamLoadAdvisor.ts`, `ProjectsView.tsx`, `MiDiaView.tsx`.

### 34.30 Crear tarea: el rol siempre pone a la persona (28 Nov 2026, probado en el prototipo)
Errores encontrados grabando la capacitación. Aplica a «Nueva tarea» (Tareas) y a «+ Tarea» (proyecto).

**1. El formulario empieza limpio cada vez que se abre**
* **Pasaba:** «Nueva tarea» guardaba lo de la tarea anterior (persona, rol, título, fechas) y, sobre todo, la marca «la persona la eligió quien crea la tarea». Al abrirlo otra vez y elegir el rol cotizado, **no se ponía ningún colaborador**.
* **Debe ser:** al abrir, todo en blanco o en su valor por defecto (horas 4, prioridad Media, inicio hoy, entrega en 5 días, con revisión). El cliente y el proyecto sí se precargan según desde dónde se abre.

**2. Rol y persona siempre coinciden**
* Elegir el **rol cotizado** pone a la persona de ese rol con más espacio en las fechas de la tarea (§34.20).
* Si quien crea la tarea ya eligió a una persona a mano, se mantiene **solo si tiene ese rol o un rol afín**. Si no, se cambia por alguien del rol. Antes, una vez elegida la persona, ningún rol la cambiaba: la persona quedaba con un rol que no era el suyo.
* Elegir la **persona** pone su rol (si ya cumple el rol elegido, se respeta).
* **Aceptación:** al abrir «Nueva tarea» por segunda vez, el colaborador está vacío y elegir un rol pone a alguien de ese rol. Con una persona elegida a mano, elegir un rol que no tiene (ni afín) la cambia por alguien de ese rol; si tiene ese rol o uno afín, se mantiene. Igual en «+ Tarea» del proyecto.

**3. Vacaciones del perfil solo dentro de sus fechas**
* **Pasaba:** una marca «de vacaciones» ya vencida en el perfil seguía activa: la persona salía «🏖️ De vacaciones» al asignarle tareas, con aviso de descanso, y con capacidad 0 en Capacidad. La verificación usaba además una fecha fija en vez de hoy.
* **Debe ser:** las vacaciones cuentan solo entre su inicio y su regreso, en todas las pantallas (lista de personas, aviso al asignar, Capacidad, perfil del equipo, Bucky). Siempre con la fecha de hoy.
* Prototipo: `NewTaskModal.tsx`, `projects/ProjectTasksTab.tsx`, `copilot/teamLifeEngine.ts` (`isOnVacationOn`), `CapacityView.tsx`, `TaskDetailModal.tsx`, `copilot/TeamHumanProfileModal.tsx`.

### 34.31 Personas que ya no están en Uhura no aparecen en ninguna parte (28 Nov 2026)
* Melisa Gil ya no está en Uhura. En el prototipo seguía saliendo (inactiva) en Capacidad › Organización, Usuarios, La Colonia, cumpleaños y aniversarios. Se quitó del prototipo por completo (datos, listas y foto).
* **Producción:** una persona que sale de Uhura queda **inactiva** (no se borra: sus horas y tareas pasadas siguen en los reportes), pero **no aparece** en listas para asignar, Capacidad, Mi Día, «Hoy en el equipo», cumpleaños, aniversarios, La Colonia ni Usuarios activos. Solo un administrador la ve, en Usuarios › inactivos. Revisar que Melisa Gil esté inactiva en producción.

### 34.32 Nombres: «Entregable» en vez de «Fase», «Aprobaciones del cliente» en vez de «Presentaciones» (28 Nov 2026)
* **«Fase» → «Entregable»** en toda la interfaz: «Iniciar proyecto» (columna «Entregable», «N entregables», insumos «se necesita para este entregable», «Bloquea el entregable»), «Ver cronograma y acuerdos» del cliente, gestión del backlog («Configurar entregables», «Todos los entregables», «Entregable 1…»), «Configuración de Entregables del Proyecto», el aviso de tarea que no cabe («Extender el entregable») y Mi Día («está frenando ese entregable»). El cronograma ya se arma por entregables; «fase» era el mismo concepto con otro nombre. En el código y la API pueden seguir llamándose `phase`.
* **«Presentaciones al cliente» → «Aprobaciones del cliente»** en «Iniciar proyecto», «Nuevo proyecto» y la vista del cliente: columna «Aprobación», «Añadir aprobación», «Sin aprobaciones: el cliente solo recibe la entrega final». El tipo sigue siendo «Avance» (valida el rumbo, sin aprobación formal) o «Aprobación».
* Excepción: en «Importar backlog» (pegar desde Excel) la primera columna se llama «Etapa», porque la segunda ya es «Entregable».

### 34.33 Horas, costos, permisos y reglas de margen (decisiones de Dirección, 30 Nov 2026)
Jornada, planeación al 80 % y costo por hora (176 h ÷ 150 h) **confirmados con Administración el 1 Dic 2026**; no cambian la calculadora de costos que usa finanzas.

**1. Jornada, planeación y registro**
* **Jornada real:** 40 h a la semana (8 h por día hábil). Es la base de la capacidad y de los cronogramas.
* **Planeación:** hasta el 80 % de la disponibilidad real de cada persona (32 h a la semana entre todos los proyectos), §34.29.
* **Registro de tiempo:** cada persona registra a diario el tiempo real trabajado, en proyectos de clientes y en actividades internas. La referencia diaria es el 80 % de la jornada (6 h 24 min con jornada de 8 h). **El 80 % no es un tope.** El recordatorio solo sale **al cierre de la semana** (último día hábil, a las 4 p. m. Colombia / 5 p. m. para México) si lo registrado en la semana queda por debajo del 80 % de la capacidad neta de la semana (días hábiles sin festivos, menos ausencias). Ya no hay recordatorio diario.
* La racha de días cargados (§24) se mantiene como está.

**2. Costo por hora**
* La calculadora de costos usa **176 h al mes** de referencia (Administración: la ley da 42 h semanales ≈ 182 h al mes, o 169 h sin festivos; 176 h queda en el punto medio y se mantiene).
* **Costo por hora = costo mensual de la persona ÷ 150 h productivas** (85 % de 176, redondeado). Ese 85 % se usa **solo para costos**, para comparar lo cotizado con lo que costó ejecutar y medir el margen con el mismo criterio. Si Dirección cambia la base, se ajusta un solo valor.
* La depreciación por hora de equipos usa la misma base (150 h al mes).
* **Factor prestacional:** uno por tipo (Administración, 1 Dic 2026): **nómina Colombia 47 %**; **equipo que atiende México 57 %** (47 % + recargo por trabajar festivos de Colombia); **prestación de servicios: por confirmar**. Costo mensual = salario × (1 + factor). Los valores se editan en Administración. El historial de compensación guarda el tipo (`contractType`) junto con el factor.
* **Salario en la ficha de la persona:** se guarda en la ficha, con historial de vigencias. Lo ven **solo Dirección y Administración, con un permiso aparte** (no por ser administrador del sistema). En el prototipo: tarjeta «Compensación» en el perfil (salario, tipo de contrato y factor, costo empresa al mes y costo hora ÷ 150 h, con historial de vigencias); campo `users.can_view_compensation`. Con prestación de servicios no deja registrar hasta tener el factor.
* Licencias y recurso externo en prestación de servicios: se registran con sus horas y su costo por hora. *Por confirmar con Administración si se les suma un porcentaje o si se deja a la calculadora actual.*

**3. Comercial y finanzas**
* **Cumplimiento comercial** se mide sobre **lo facturado** (así se liquidan las comisiones). Lo vendido se muestra como indicador.
* **Alegra:** Indunova importa los clientes y los une por NIT. Mostrar el facturado histórico 2025–2026 por cliente.
* **Proyectos vigentes al arrancar:** Comercial los crea con las horas y el valor que **faltan por ejecutar y facturar**, para que no salgan con margen del 100 %. Por eso Comercial tiene `proyectos:create`; «Nuevo proyecto» pide el valor sin IVA en el paso 3.
* **Dirección y Finanzas:** Comercial ve el **margen agregado**, no el costo por persona. En el prototipo: tabla «Margen agregado por proyecto» con facturado, horas y margen (en rojo bajo 25 %). Margen = facturado sin IVA − costo de las horas registradas; costo de cada hora = costo empresa de la persona vigente en la fecha del registro ÷ 150 h. Horas de personas sin salario registrado: «Sin costos» o margen «parcial». Nunca muestra el costo de una persona.
* **Fechas de facturación por proyecto**, para ver lo ejecutado que no se ha facturado.

**4. Reglas para cuidar el margen**
* Una cotización por debajo del **25 % de margen** pide aprobación de Dirección antes de enviarse. En el prototipo: el margen es obligatorio al guardar la cotización en New Business; si es menor al 25 % queda «Pendiente de aprobación de Dirección» (aprueba Dirección o administración) y no se puede marcar como ganado hasta aprobarlo. Campos `quote.margin_percent` y `quote.margin_approval` (estado, quién pidió, quién aprobó, fecha).
* **Alerta al 80 % de las horas cotizadas** de una tarea y de un proyecto, no solo cuando ya se pasaron (en el prototipo: tarea en curso «Ya usó el 80 % de las horas cotizadas»; proyecto en amarillo desde el 80 %).
* **La ronda 3 siempre se cotiza**, con aviso automático a Comercial. En el prototipo: al pedir la tercera ronda del cliente (o una que supere las incluidas) sale la alerta «Cotizar» al responsable comercial del proyecto si es de Comercial (si no, a todo Comercial). Se cuentan solo las rondas pedidas por el cliente; los retrabajos internos no suman. Tipo de alerta `COTIZAR`.
* **Fee mensual:** alerta al 80 % de la bolsa del mes y aviso de renovación 60 días antes del fin del contrato (en el prototipo: aviso en «Contrato y ciclos mensuales» y botón «Renovar» resaltado desde 60 días antes).

**5. La Colonia:** después del arranque. Pasaporte: opción 1 (comida y aprendizaje).

* Prototipo: `costRules.ts`, `schedule/scheduleEngine.ts`, `buckyEngine.ts` (`LOW_TIME_LOGGED` semanal), `FloatingBeaverWidget.tsx`, `TaskFlowPrototype.tsx`, `assets/HardwareView.tsx`, `tasks/taskEngine.ts`, `ProjectsView.tsx`, `types.ts` (`UserCompensationHistoryEntry.contractType`, `UserItem.canViewCompensation`, `QuoteProposal.marginPercent`/`marginApproval`), `profile/CompensationCard.tsx`, `newbusiness/NewBusinessView.tsx`.

### 34.34 Permisos y coherencia corregidos en el QA del 28–30 Nov 2026 (probado en el prototipo)
Revisar que producción no tenga estos errores.

**Permisos**
* **Equipo & Accesos:** Administración (Laura Viviana) lo ve en lectura, como ya ocurre en producción, para abrir perfiles y registrar salarios con su permiso aparte. Editar perfiles y niveles de acceso sigue siendo solo del administrador del sistema.
* **Nuevo proyecto:** solo con `proyectos:create`: líderes, Comercial (proyectos vigentes y conversión de negocios ganados, §34.33) y administrador del sistema. Antes lo podía usar cualquiera, también un colaborador.
* **Perfil de otra persona y nivel de acceso:** solo el administrador del sistema los edita; los demás lo ven en modo lectura. «Invitar colaborador», solo el administrador del sistema. Antes Dirección podía cambiar el nivel de acceso de cualquiera, incluso a administrador del sistema.
* **New Business:** el alcance lo editan Comercial y el líder **de ese negocio**; guardar la cotización, «Marcar como ganado» y «Convertir» son de Comercial (o del responsable comercial del negocio). Antes cualquiera que no fuera colaborador podía todo.
* **Catálogo de servicios:** crea y edita el Product Lead; eliminar plantillas, administración.
* **Clientes:** «Nueva cuenta» con `clientes:create`; editar cuenta, NIT y contactos con `clientes:edit`; «Habilitar portal», administración.
* **Dirección y Finanzas:** «Ajustar meta anual» solo con `direccion-finanzas:edit`.
* **Reforecast del proyecto:** líderes, Dirección y administración (antes también Comercial por tener rol «Admin»).
* **Insumos del cliente:** los gestiona quien puede editar el proyecto (antes un colaborador veía «Nuevo insumo»).
* **Tareas:** renombrar, duplicar y archivar una tarea solo quien puede crear tareas o quien la creó. «Sin revisión» solo lo decide un líder o Dirección, en los dos formularios.
* **Horas:** cada persona ve y borra solo sus propios registros (antes la vista sumaba y dejaba borrar los de todos).

**Coherencia**
* «Hoy» es la fecha local (Colombia) en la agenda, Mi Día, Capacidad y los avisos; antes, después de las 7 p. m., ECO creía que ya era mañana.
* Capacidad descuenta ausencias al agendar y no cuenta festivos como días hábiles; los días pasados se muestran como historia («Hecho N h» / «Sin registro»); «para planear» se cuenta desde hoy; el detalle de cada persona lista solo las tareas del periodo, con estados en español.
* Mi Día: el radar de ausencias incluye las que están en curso.
* El aviso de entrega llega a todos los que revisan (revisores de la tarea, los del proyecto por defecto, los etiquetados y el líder).
* «Nueva tarea» usa la lista real de personas (nombre completo y rol), abre limpia y con un cliente que tenga proyectos; sin prioridad «Crítica» (las prioridades son Baja, Media, Alta y Urgente). «+ Tarea» del proyecto abre con entrega a 5 días.
* Actividad de la tarea: autor real, estados y prioridades en español, sin entradas duplicadas; «Creación» con quien la creó y cuándo.
* «Ajustar» un proyecto ya iniciado parte del cronograma guardado (aprobaciones, días, insumos); el modal se llama «Ajustar cronograma». En un fee en curso, ajustar no reprograma las tareas de los meses ni cambia el mes que se está viendo.
* Los conflictos de capacidad al iniciar o ajustar solo incluyen tareas sin empezar y con ventana desde hoy.
* Eliminar un entregable no reprograma lo demás; la vista del cliente deja de mostrarlo. Para reprogramar se usa «Ajustar».
* **Fechas propuestas siempre en día hábil:** al abrir «Nueva tarea» o «+ Tarea», el inicio es hoy (o el siguiente día hábil) y la entrega, 5 días hábiles después, sin fines de semana ni festivos. Antes la entrega podía caer en sábado.
* Encabezado: nivel de acceso en español («Líder», «Comercial», «Relación con clientes»…).
* Restos de «Fase» y «Presentación» cambiados a «Entregable» y «Aprobación» (§34.32), incluida la vista del cliente y el correo del cronograma.

**Pendiente (no corregido en el prototipo, para que Indunova lo construya bien)**
* ~~«Recalcular cronograma» por insumo tarde debe mover también las tareas y la vista del cliente.~~ Corregido el 29 Dic 2026: ver §52.
* Cambiar las semanas de producción no debe borrar aprobaciones; si no caben, avisa.
* Fee › «Contrato completo» debe comparar contra la bolsa del contrato completo (meses × bolsa + traslados).
* «Nuevo proyecto» y la conversión desde New Business deben dar la misma estructura (rondas, insumos sugeridos, líder por área, reparto de personas).
* Vista del cliente: los días de aprobación por cada aprobación (no solo la primera) y la persona de Relación con clientes.
* New Business: el selector de colaborador del alcance filtra por el rol cotizado; avisos en la campana al marcar el alcance listo y al pedir ajuste de alcance.

### 34.35 Sincronización con Alegra (Dirección, 30 Nov 2026)
Hasta tener credenciales sigue vigente el stub honesto de §17.2 (sin datos simulados).

**1. Acceso**
* Uhura entrega el token y los datos de la API de Alegra. Se guardan como secreto del servidor, nunca en el frontend. ECO solo lee.
* **Estado al 1 Dic 2026:** Dirección (Ana María) **no autorizó** crear un usuario ni un rol aparte para ECO en Alegra, por seguridad. Entregó directamente a Indunova el token y los datos de la API.
* Como ese token no está limitado a solo lectura, **ECO solo puede hacer consultas** (clientes, facturas, pagos y notas crédito): ninguna llamada que cree, edite, anule o borre en Alegra. El token se guarda solo como secreto del servidor; no va en el código, el frontend, los registros (logs) ni los tickets.
* Como el token viajó por mensajería, se recomienda que Uhura lo rote (genere uno nuevo) cuando Indunova lo tenga guardado, y que se borre de los chats.
* Si Indunova necesita un usuario o un rol propio en Alegra, lo debe pedir a Dirección (Ana María): requiere su aprobación.
* Pantalla de estado (solo administración): conectado / sin conectar, última sincronización, errores.

**2. Clientes: importar y unir por NIT**
* Importar los contactos tipo cliente de Alegra y **unirlos con los clientes de ECO por NIT** (normalizado: sin puntos, guiones ni dígito de verificación).
* Coincide el NIT → se vincula (`clients.alegra_id`); no se crea otro cliente. Alegra manda en los datos fiscales (razón social, NIT, dirección fiscal); ECO manda en lo operativo (contactos del proyecto, líder, estado).
* No coincide → queda en una lista «Por conciliar» para que Administración lo una a mano o lo cree. Nunca se crean duplicados automáticos.
* Un cliente de ECO puede tener varios NIT (§ Gestionar NITs): todos se usan para el cruce.

**3. Facturas**
* Importar las facturas de **2025 y 2026** (histórico) y luego sincronizar a diario (más un botón «Sincronizar ahora»).
* Por factura: número, fecha de emisión, fecha de vencimiento, NIT del cliente, subtotal, impuestos, total, moneda y TRM de la fecha, estado (abierta, pagada, anulada), pagos recibidos y notas crédito.
* **Vínculo con el proyecto:** obligatorio para el P&G (§17.4). Cada factura lleva el código del proyecto de ECO en un campo de Alegra que se acuerde con Administración (p. ej. referencia u observaciones). Sin código → «Por conciliar», y Administración la asigna a mano.
* Anuladas no cuentan; las notas crédito restan del facturado del mes en que se emiten. USD se convierte con la TRM de la fecha de la factura (tabla `exchange_rates`, §17.4).

**4. Dónde se usa**
* **Cumplimiento comercial** (Dirección y Finanzas): sobre lo **facturado** del mes; lo vendido (New Business ganado + fees) se muestra como indicador aparte.
* **Ficha del cliente:** facturado histórico 2025–2026, facturado del año y por cobrar (§27).
* **Proyecto:** fechas de facturación por proyecto y **ejecutado no facturado** (horas × tarifa o avance contra lo facturado).
* **Margen:** P&G del proyecto con lo facturado contra el costo real (costo por hora ÷ 150 h, §34.33).
* Permisos: Dirección y Administración ven montos completos; Comercial ve el facturado y el margen agregado, no el costo por persona.

**5. Cómo se ve en el prototipo (rama `uhura/alegra-2026-12-01`)**
* **Usuarios › Integraciones › Alegra** (administración): estado de la conexión, última sincronización, «Sincronizar ahora» y «Por conciliar»: NIT sin cliente en ECO («Unir con el cliente…») y facturas sin código de proyecto («Asignar al proyecto…»). Al unir un NIT, sus facturas desde que ECO está en uso piden proyecto.
* **Dirección y Finanzas:** el cumplimiento del mes y del año se calcula con lo **facturado en Alegra**; al lado, vendido del mes (indicador), por cobrar y cuántos documentos hay por conciliar.
* **Ficha del cliente:** facturado 2026, 2025 y por cobrar; tabla de facturas con proyecto, «Histórico» (antes de ECO) o «Por conciliar».
* **Resumen del proyecto** (no lo ven colaboradores): valor vendido o fee, facturado, por cobrar, **ejecutado no facturado** y fechas de facturación (hitos) con su estado: facturado (número), próximo, se factura hoy o sin facturar con fecha pasada.
* Reglas del prototipo: facturado = subtotal sin IVA; por cobrar = total con IVA menos pagos de las abiertas; anuladas no cuentan; notas crédito restan; USD × TRM de la factura. Ejecutado (proyecto único) = valor vendido × horas ejecutadas ÷ cotizadas (máx. 100 %); ejecutado (fee) = fee × meses transcurridos del contrato, sin pasar de su fecha de fin (un mes después del fin solo cuenta si el contrato se renueva), menos las notas crédito del proyecto (ajustes por lo no entregado). Ejecutado no facturado = ejecutado − facturado.
* Prototipo: `billing/alegraBilling.ts` (datos de ejemplo y reglas), `billing/AlegraIntegrationCard.tsx`, `billing/ProjectBillingCard.tsx`, `DireccionFinanzasView.tsx`, `ClientDetailView.tsx`. En producción no hay datos de ejemplo: sin conexión, el stub de §17.2.

**6. Preguntas para Indunova**
* ¿Usan la API de Alegra o una exportación? ¿Hay límite de llamadas para importar el histórico?
* ¿En qué campo de la factura de Alegra conviene poner el código del proyecto?
* ¿Cuánto tarda la importación inicial y cómo muestran el resultado del cruce por NIT?

## 35. Comercial y rentabilidad (4 Dic 2026, rama `uhura/comercial-2026-12-04`)

Ajustes que pidieron Comercial (Catalina) y Dirección (Ana María) después de la reunión del 3 Dic. Prevalece sobre lo anterior donde lo contradiga (§12.1 estados de HubSpot y moneda, §28 «Crear negocios», §31.16).

### 35.1 Horas por rol de cada servicio (alcance → proyecto)
* Cada servicio guarda **sus propias horas por rol** desde el alcance. No se agrupan entre servicios. Un mismo rol (p. ej. Digital Content Specialist) puede estar en dos servicios con horas distintas, una por cada calculadora.
* El resumen del alcance (panel derecho) muestra un bloque por servicio: nombre, horas totales, semanas y horas por rol. El total de horas de la propuesta va arriba. Las horas por rol de toda la propuesta quedan plegadas, solo como consulta.
* **El servicio se llama como lo nombre el equipo.** Al importar una plantilla toma su nombre. Al crear un alcance a la medida queda «Alcance a medida». En los dos casos el equipo lo cambia mientras edita el servicio, por ejemplo «Branding de marca Neroli». No se puede guardar sin nombre. Ese nombre es el que aparece en el resumen, en la cotización, en el negocio de HubSpot y en el proyecto. Si el equipo lo renombró, cambiar la cantidad de un servicio por unidad ya no se lo reescribe.
* **Sin plazo total en el resumen.** Los servicios corren en paralelo, así que cada servicio muestra sus semanas destacadas junto a sus horas. Arriba solo va el esfuerzo total en horas. Si hace falta un plazo de la propuesta (por ejemplo, para HubSpot), es el del servicio más largo, nunca la suma.
* Al ganar, cada proyecto nace con las horas por rol de **su** servicio, tal cual. No se reparten «mitad y mitad» y los roles no llevan sufijos de área.
* Fuente: `quote_deliverables.role_budgets` de los entregables que forman el servicio (`scope_services.deliverable_ids`).

### 35.2 Pipeline real de HubSpot
* Etapas del «Pipeline de ventas», en orden:
  1. Cita programada
  2. Reunión presentación UHURA y captura de necesidad
  3. Elaboración de propuesta y cotización
  4. Presentación de propuesta y envío a cliente
  5. Ajustes cotización o propuesta
  6. Contrato o acuerdo enviado para firma
  7. Cierre ganado
  8. Cierre perdido
  9. Información enviada para facturación
* Las etapas 1 y 2 pasan antes de ECO. **ECO crea los negocios (uno por servicio) en «Elaboración de propuesta y cotización»** cuando la cotización está lista. Comercial los mueve a «Presentación de propuesta y envío a cliente» cuando envía la propuesta, y desde ahí los avanza en HubSpot.
* **El mapeo es por configuración, no por nombre.** En Integraciones › HubSpot, el administrador del sistema elige el pipeline y a qué etapa corresponde cada momento:
  * crear el negocio
  * ganado
  * perdido
  * enviado para facturar
  
  Ganado = «Cierre ganado» o «Información enviada para facturación». Si falta la configuración, no se reintenta en silencio: se avisa al administrador del sistema (ticket de error de HubSpot del 3 Dic).

### 35.3 Estado del negocio después de cotizar: «Cotizado»
* Nuevo estado `quoted` («Cotizado»). Se pone cuando se crean los negocios en HubSpot (`discovery` / `quoting` / `internal_review` → `quoted`). Si falta crear el negocio de algún servicio activo, se muestra «Cotizado · falta N negocio(s)».
* **ECO no copia las 9 etapas de HubSpot.** La etapa comercial es de HubSpot. Cada servicio muestra la suya, que llega con la sincronización. ECO solo lleva su propio ciclo:
  * por dimensionar
  * en alcance
  * listo para cotizar
  * cotizado
  * ganado o perdido, que se calcula por servicio como hoy
* «Cotizado» no retrocede si después se vuelve a marcar el alcance listo. Cuenta como «esperando respuesta» en New Business. En Mi Día de Comercial sale «Cotizado · enviar la propuesta».

### 35.4 Moneda: precio oficial en COP (propuesta de Ana, 4 Dic)
* **El precio oficial de cada servicio es en COP** (`total_value` / `monthly_value`). Con él se mide la rentabilidad y es el valor que va a HubSpot. Desaparece el selector COP/USD de la cotización.
* Campos informativos **por servicio**, en `service_commercial_items`:
  * `billing_currency`: COP, MXN o USD; por defecto COP.
  * `billing_value`: valor en esa moneda, con la misma unidad que el valor COP (total o mensual).
  * `quote_exchange_rate`: COP por 1 unidad de esa moneda. Es obligatoria si la moneda no es COP.
  * `quote_exchange_rate_fixed_at`: la tasa queda fija al guardar la versión de la cotización; si la tasa no cambia, se conserva la fecha.
  * `billing_value` = COP ÷ tasa, editable. Si se edita, la tasa se recalcula.
  * La moneda y la tasa del primer servicio se precargan en los demás mientras no tengan una propia.
* Al convertir, el proyecto hereda esos cuatro campos y `sold_value_cop` siempre queda con el valor COP.
* **Valor sin IVA (11 Dic 2026, confirmado por Comercial):** el valor de cada servicio es el de la calculadora de Finanzas **sin IVA**. El campo dice «Valor total del servicio (COP, sin IVA)» o «Valor mensual (COP, sin IVA)», igual que «Valor del proyecto sin IVA» en Nuevo proyecto. Ese valor es el que va a la rentabilidad y a HubSpot; el «Total con IVA 19 %» del Resumen es solo informativo (valor × 1,19).
* **Moneda cotizada en el Resumen (11 Dic 2026):** en la tarjeta «Precio / Valor Cotizado Acordado», debajo del valor en COP, dice «Sin IVA · precio oficial» y, por cada moneda distinta de COP, «Cotizado al cliente: {moneda} {suma de `billing_value`} · tasa {`quote_exchange_rate`} COP». Si los servicios de esa moneda tienen tasas distintas: «varias tasas (ver Cotización)». No cuenta los servicios en «Cierre perdido».
* **La tasa se guarda y se carga exacta (11 Dic 2026):** la que se escribe (p. ej. 175,67) es la que vuelve al editar, con coma decimal (§35.14), sin redondear ni rellenar decimales.
* **Alegra:** también se aceptan facturas en MXN. En las facturas en otra moneda de un proyecto con tasa cotizada:
  * **Facturado operativo** = subtotal en esa moneda × tasa cotizada. Entra al margen.
  * **Diferencia cambiaria** = subtotal × (tasa de la factura − tasa cotizada). Se muestra aparte, en el proyecto y en Dirección y Finanzas, y **no entra en el margen**.
  * Las notas crédito restan en los dos valores y las anuladas no cuentan.
  * Sin tasa cotizada, todo es operativo (como en §34.35).

### 35.5 Matriz rol cotizado vs. rol ejecutado (Dirección y Finanzas)
* Cada mes: horas que los **líderes** (`access_level = leader`) registraron en tareas de otro rol (`roleFit = cover`: ni su rol ni uno afín, §31.16) y lo que costaron.
* Se agrupa por el **área del rol cotizado** de la tarea (Producto Digital, Creativo, Growth u otros), que es donde faltaría gente. El detalle por rol cotizado va en el tooltip.
* Se ven los últimos 3 meses hasta el mes elegido.
* **Alerta:** si un área pasa de **20 h al mes dos meses seguidos**, se revisa si se contrata o se apoya con externos.
* El costo sale de la misma regla de §34.33 (salario × factor ÷ 150 h). **Lo ven solo Dirección, Administración y el administrador del sistema**, porque con un solo líder por área revelaría su salario. Comercial ve las horas.
* Fuente: registro de horas (`time_logs.user_id`, `date`, duración) contra el rol cotizado de la tarea (`tasks.budgeted_role_id`).

### 35.6 Rondas de ajuste: consolidadas y desde la ronda 3 se cotiza
* El kickoff y el cronograma del cliente lo dicen explícito. El cliente manda sus comentarios en un solo envío, y **Uhura entrega los ajustes de cada ronda consolidados, en una sola entrega (no por partes)**.
* Acuerdo por defecto (proyecto único): «Desde la ronda N de ajustes, cada ronda se cotiza aparte y se aprueba antes de ejecutarla». N es la siguiente a las incluidas, máximo 3.
* El fee lleva el acuerdo equivalente: «Nosotros entregamos los ajustes de cada entrega consolidados».
* El aviso a Comercial para cotizar desde la ronda 3 sigue igual (§34.33).
* Los acuerdos ya guardados en un proyecto no se reescriben.

### 35.7 Inducción
* Nuevo campo `users.induction_completed_at` (fecha o vacío). En Equipo & Accesos va la columna «Inducción» (Pendiente o Completa con fecha) y el filtro «Inducción pendiente (N)».
* La marcan el administrador del sistema y el comité operativo (líderes, Comercial y Dirección). **No bloquea el acceso.** Es para que el comité vea quién la tiene pendiente.
* **Actualizado el 11 Dic 2026 (§36):** también se marca sola cuando la persona termina la guía de bienvenida. El administrador y el comité la siguen pudiendo marcar o desmarcar a mano.
* **Enero 2027 es mes de ensayo** de los indicadores de rentabilidad. En Dirección y Finanzas, el margen y la matriz de roles muestran el sello «Mes de ensayo»: sirven para ajustar, no para evaluar.

### 35.8 Cotización alineada con producción
* **HubSpot va arriba de la cotización**, como en producción, en una tarjeta «HubSpot · un negocio por servicio». Muestra:
  * la empresa vinculada;
  * cuántos negocios están creados;
  * cada servicio con su etapa, o «Sin negocio en HubSpot».
* **Vincular empresa:** si el negocio se creó a mano y no tiene empresa de HubSpot, la tarjeta muestra el buscador «Empresa en HubSpot» (mínimo 2 letras) y el botón para vincularla. Sin empresa no se crean negocios.
* **Un solo botón, siempre visible.** Dice «Crear negocios en HubSpot (N)», o «Crear negocio(s) faltante(s)» si falta alguno. Cuando ya están todos, pasa a «Sincronizar con HubSpot».
  * Mientras no se pueda usar, está deshabilitado y dice el motivo:
    * «Vincula la empresa de HubSpot.»
    * «Guarda la cotización para crear los negocios.»
    * «Los negocios los crea Comercial.»
  * Ya no aparece abajo, junto a «Guardar cotización».
* **Solo lectura para quien no cotiza.** La cotización la llenan y la guardan Comercial, el responsable comercial del negocio, **Dirección (`executive`), aunque no sea la responsable comercial**, y el administrador del sistema. Los demás (por ejemplo, el líder que hizo el alcance) la ven sin campos editables y con el aviso «Solo lectura. La cotización la llena y la guarda Comercial (nombre)».
  * Antes los campos se podían editar, pero no había botón para guardar.
* **Nombres como en producción:** «Sheet oficial de Finanzas».
* **Formulario más corto:**
  * En pantallas anchas, cada servicio muestra los valores a la izquierda y la moneda de facturación a la derecha. En tablet y celular van uno debajo del otro.
  * La moneda en COP queda contraída. Con MXN o USD se despliegan la tasa y el valor.
  * «Margen operativo (%)» va en la misma fila que «Sheet oficial de Finanzas».
* **Margen operativo (%):** sigue obligatorio (antes se llamaba «Margen calculado»; ver §35.10), aunque producción no lo tiene. Es la regla de §34.33: por debajo del 25 %, Dirección aprueba antes de enviar la cotización. Va a Indunova como mejora (decisión del 4 Dic).
* **Conexión con HubSpot:** el prototipo arranca con HubSpot conectado, igual que producción. El modo manual (§12.4) solo aplica si se desconecta.

### 35.9 Prototipo
* Alcance: `newbusiness/BacklogScoper.tsx` (panel por servicio). Cotización y tarjeta de HubSpot: `newbusiness/NewBusinessView.tsx`, `newbusiness/hubspotConnection.ts`.
* Estados y HubSpot:
  * `types.ts`: `OpportunityStatus.quoted`, `HubSpotDealStage`
  * `newbusiness/hubspotSimulatedData.ts`: etapas, `HUBSPOT_INITIAL_STAGE`
  * `newbusiness/NewBusinessView.tsx`
* Moneda:
  * `billing/billingCurrency.ts` (reglas puras, con prueba `billing/billingCurrency.test.ts`)
  * `newbusiness/BillingCurrencyFields.tsx`
  * `billing/alegraBilling.ts`: `invoiceExchangeSplit`, `PROJECT_QUOTED_RATE`
  * `billing/ProjectBillingCard.tsx`
* Matriz: `billing/roleCoverage.ts` (con prueba `billing/roleCoverage.test.ts`) y `DireccionFinanzasView.tsx`.
* Rondas: `projects/ClientKickoffView.tsx`. Inducción: `UsersView.tsx`.
* Aviso de margen: `handleMarginApprovalEvent` en `sections/TaskFlowPrototype.tsx` (alerta `RENTABILIDAD` con `opportunityId`) y el prop `onMarginApprovalEvent` de `NewBusinessView`.

### 35.10 Decisiones con Ana (reunión ECO / Alegra, 4 Dic 2026)
* **Margen operativo, no «calculado».** El campo de la cotización se llama «Margen operativo (%)». Es el que da la calculadora oficial al cotizar. El margen real del proyecto se evalúa después, en Dirección y Finanzas, como **margen esperado**. Son dos datos distintos y no se mezclan.
* **Aviso a Dirección por debajo del 25 %.**
  * Si se guarda una cotización con margen operativo por debajo del 25 %, queda pendiente de aprobación (§34.33) y a los usuarios `executive` les llega una notificación: «Margen de X % en {negocio}: necesita tu aprobación».
  * Al hacer clic, se abre la cotización del negocio.
  * Cuando Dirección aprueba, a quien pidió la aprobación le llega «Margen de X % aprobado en {negocio}».
  * Cada versión nueva por debajo del 25 % vuelve a pedir la aprobación y vuelve a avisar.
  * Datos de la notificación: tipo `RENTABILIDAD`, destinatarios, `opportunity_id`.
* **Moneda por servicio (se mantiene §35.4).**
  * Un mismo proyecto puede tener servicios en monedas distintas (por ejemplo, uno en COP y otro en MXN).
  * Cada moneda se factura por separado en Alegra.
  * La tasa de referencia queda fija al guardar la cotización. La diferencia cambiaria se calcula por factura.
* **Lista de clientes en Nuevo negocio (error de producción).** Debe mostrar todos los clientes activos, con búsqueda por nombre y NIT. El prototipo ya lo hace. En producción la lista está limitada y faltan clientes activos. Va a Indunova como ticket de error.
* **Migración a ECO.**
  * Antes de migrar, Uhura limpia los clientes inactivos. Solo se migran los clientes activos.
  * Se migran los proyectos activos (fees mensuales y proyectos únicos) con su historial de horas por rol.
  * Los nombres de las tareas quedan **idénticos a Core**, para poder cruzar el historial.
  * El detalle del flujo se define con Ana y Laura antes de pasarlo a Indunova.

### 35.11 Aprobación de Dirección y HubSpot (5 Dic 2026)
* **Check «Requiere aprobación de Dirección».**
  * Está en la cotización, debajo de «Sheet oficial de Finanzas» y «Margen operativo». Lo usan quienes cotizan.
  * Al marcarlo, el **motivo es obligatorio** (por ejemplo, un descuento o condiciones especiales).
  * Al guardar, la cotización queda pendiente de aprobación si el margen operativo está por debajo del 25 % **o** si el check está marcado. Se guardan las dos causas (`reasons: margen | comercial`) y el motivo (`note`).
  * Mientras esté pendiente, no se puede marcar como ganado. Cada versión nueva que cumpla alguna de las dos causas vuelve a pedir la aprobación.
* **Quién recibe el aviso.**
  * Al pedir la aprobación, el aviso les llega a los usuarios `executive` y `system_admin` (Dirección). Así le llega a Ana aunque en producción tenga nivel de administradora.
  * El aviso dice la causa: el margen, el motivo de Comercial o los dos. Al hacer clic se abre la cotización. El botón se llama «Aprobar cotización».
  * Al aprobarla, el aviso «Cotización aprobada en {negocio}» les llega al **responsable comercial** del negocio y a quien pidió la aprobación, sin repetir.
* **Celebración al ganar por HubSpot.**
  * Si Comercial cambia la etapa a «Cierre ganado» desde «Sincronizar con HubSpot», aparece la misma ventana de ECO celebrando que cuando se marca ganado a mano.
  * Si el cambio llega solo desde HubSpot (webhook), el negocio queda con `won_via_hubspot_at`. La primera vez que el responsable comercial o alguien de Comercial abre el negocio, le aparece la celebración.
  * Cada usuario la ve una sola vez (`won_celebration_seen_by`). Los líderes no la ven por el webhook.
* **«Sincronizar con HubSpot» más simple.**
  * Una fila por servicio con nombre, valor e ID del negocio, y un desplegable con las etapas del pipeline.
  * Ya no hay una caja por etapa.
* **Se quita el botón «Trazabilidad HubSpot».** El historial de cambios de etapa (quién, cuándo, de qué etapa a cuál y si vino de ECO o de HubSpot) queda como sección plegable, «Historial de cambios», dentro de «Sincronizar con HubSpot».
* **Desacoplamiento.** El texto de qué datos toca HubSpot pasa a un tooltip (ⓘ) en la tarjeta de HubSpot. La regla no cambia: HubSpot solo toca datos comerciales, nunca los operativos.
* **Fila de valor y moneda.**
  * Desde tablet, el valor y «Se factura en» van en el mismo renglón. La moneda es un selector estrecho, sin texto extra cuando es COP.
  * Con MXN o USD, la tasa y el valor en esa moneda aparecen debajo.
  * En celular, todo va uno debajo del otro.
* **Encabezado del negocio.** Desde tablet, el timer y la carga manual van a la derecha, en la misma fila.
* Prototipo:
  * `NewBusinessView.tsx`: check, `MarginApprovalEvent`, celebración y efecto del webhook; el evento `eco:qa-hubspot-won` es solo para QA.
  * `HubSpotSyncModal.tsx`
  * `BillingCurrencyFields.tsx`
  * `TaskFlowPrototype.tsx`: `handleMarginApprovalEvent`.

### 35.12 Nuevo negocio: HubSpot manda, con respaldo manual (5 Dic 2026)
* Con HubSpot conectado hay **un solo botón, «Nuevo negocio»**, que abre la búsqueda de la empresa en HubSpot. Ya no hay dos pestañas («Traer desde HubSpot» y «Crear manualmente») ni un botón aparte.
* **Respaldo en el mismo flujo:** si la empresa no aparece o HubSpot no responde, el enlace **«Crear sin HubSpot»** abre el formulario manual, con el nombre que se buscó ya escrito. Un aviso explica que el negocio queda «Sin vincular».
* **Se concilia después**, como en producción: en la Cotización, la tarjeta de HubSpot pide vincular la empresa («Vincular a HubSpot») antes de crear los negocios. Sin empresa vinculada no se crean negocios.
* Con HubSpot desconectado, «Nuevo negocio» abre directo el formulario manual (§12.4).
* **Esta etapa es de prospección.** La empresa puede ser un cliente actual o una empresa nueva. El encabezado del formulario lo dice: «Prospección · la empresa y el contacto vienen de HubSpot».
* **Formulario manual sin «Cliente nuevo / Cliente existente».** Hay un solo campo, **«Empresa»**:
  * mientras se escribe, sugiere los clientes de ECO que coinciden («Ya es cliente en ECO»), para no duplicar;
  * si se elige uno, o si el nombre coincide exacto, el negocio se enlaza a ese cliente (`clientId`, tipo *upsell*);
  * si no, queda como prospecto (`clientId = null`, `prospectAccountName`, tipo *new_client*).
* **Contacto manual:** nombre y correo son obligatorios, y el cargo es opcional (`contactName`, `contactEmail`, `contactRole`). Al vincular en HubSpot, empresa y contacto se concilian con los de HubSpot.
* **Al prospectar no se crea cliente en ECO.** El cliente se crea al ganar el negocio, en la conversión a proyecto.
* **Lista de negocios:** la columna «Responsable de alcance», en la tabla y en las tarjetas, muestra **todos** los responsables (`leadUserIds`), no solo el principal.
* La explicación de qué es un nuevo negocio va en un ⓘ junto al título del formulario, no como subtítulo.
* Prototipo: `newbusiness/NewOpportunityModal.tsx` y `newbusiness/NewBusinessView.tsx`.

### 35.13 Negocios que cambian en HubSpot sin pasar por ECO (5 Dic 2026)
* **Webhook de HubSpot (deal creado o cambio de etapa):** ECO lo recibe siempre, venga o no de ECO.
* **Negocio huérfano:** si el deal no existe en ECO, se crea un negocio en «Por dimensionar» con `hubspotOrphanDeal` (dealId, nombre, empresa, dueño, monto, etapa e historial) y una etiqueta visible, p. ej. «Ganado en HubSpot · sin alcance en ECO».
* **Alertas:** al dueño comercial (o a Comercial si no hay) y a Dirección/system_admin: «Ganado en HubSpot sin alcance en ECO», «Negocio nuevo desde HubSpot» o «X pasó a «etapa» en HubSpot».
* **Comercial decide:** completarlo (alcance → cotización → «Crear negocios», que reutiliza ese mismo deal en vez de crear otro) o **unirlo** con un negocio existente de ECO (el huérfano desaparece y el deal queda en el destino).
* **La etapa de HubSpot se refleja siempre en ECO**, también hacia atrás: si un ganado se devuelve (p. ej. a «Ajustes cotización o propuesta»), el negocio pasa de «Ganado» a «Cotizado». Si todos los servicios quedan perdidos, pasa a «Perdido». Nunca se revierte un negocio ya convertido en proyecto: en ese caso solo se alerta.
* Un mismo deal nunca crea dos negocios: los webhooks siguientes actualizan el existente.
* Prototipo: `TaskFlowPrototype.tsx` (`handleHubspotDealWebhook`, `handleMergeHubspotOrphan`), `newbusiness/NewBusinessView.tsx` (banner y unir). El botón «QA · Webhook HubSpot» es solo del prototipo: en producción el cambio llega por el webhook real de HubSpot.


### 35.14 Cifras de dinero: cómo se escriben y cómo se leen (7 Dic 2026)
**Por qué:** la meta del mes se escribía en millones, sin puntos, y se leía en pesos. Así, «216.666» se guardó como 216 mil millones y en enero quedó $810.000 (9.118 % de cumplimiento). Para que no vuelva a pasar:
* **Se escribe en pesos completos, con los puntos que se ponen solos al teclear** («2.600.000.000»). Ningún campo de dinero se escribe en millones ni en miles.
* **Debajo del campo se lee en millones:** «= 2.600 millones COP · 216,7 millones al mes».
* **Si el valor se aleja mucho de lo esperado, se pide confirmar** antes de guardar: menos de la mitad o más del doble. Lo esperado es la meta anual vigente (al cambiar la meta anual) o la meta anual ÷ 12 (al ajustar la meta de un mes).
* **Resúmenes en «X millones»** («Meta anual: 2.600 millones COP», «Facturado: 73,9 millones»); por debajo de un millón, en pesos («$810.000»). **El detalle va en pesos completos:** factura, salario, cotización, activo.
* **Aplica a todos los campos de dinero:** meta anual, ajuste de la meta de un mes («Ajustar la meta de {mes}» en producción), valor del proyecto, fee, tasa y valor en otra moneda, salario, hardware y licencias.
* **El facturado del mes no se ajusta a mano:** viene de Alegra, como ya funciona en producción (sin lápiz). Si Alegra se atrasa, se sincroniza de nuevo.
* **«Ajustar la meta de {mes}»:** la meta de un mes se escribe en pesos y se compara con la meta base (meta anual ÷ 12). Al ajustarla, la tarjeta dice «Ajustada a mano» y aparece «Auto» para volver a la meta base. El % del mes y la meta esperada del año usan la meta ajustada de cada mes.
* Prototipo: `ui/MoneyInput.tsx` (puntos al teclear), `utils/formatters.ts` (`formatMillions`, `isOutOfExpectedRange`, pruebas en `formatters.test.ts`), `DireccionFinanzasView.tsx` (meta anual y «Ajustar la meta de {mes}» al final del panel del mes, con lectura y confirmación; el facturado es solo lectura), `NewProjectModal.tsx`, `newbusiness/BillingCurrencyFields.tsx`, `profile/CompensationCard.tsx`, `assets/HardwareView.tsx`, `assets/LicensesView.tsx`.

## 36. Guía de bienvenida (11 Dic 2026)

Pedido de Uhura: cuando alguien entra a ECO por primera vez, una guía le muestra la plataforma paso a paso, como en otras herramientas. Es la inducción de §35.7.

### 36.1 Cuándo aparece
* Se abre sola al entrar, en Mi Día, si la persona tiene la inducción pendiente (`users.induction_completed_at` vacío).
* Si la «Bienvenida a ECO» está pendiente (§36.6), la guía no se abre sola: arranca al tocar «Conocer ECO», al final de la bienvenida, aunque la inducción ya estuviera completa.
* **«Saltar por ahora»** la cierra y no vuelve a abrirse sola. La inducción sigue pendiente y el comité la ve en el filtro «Inducción pendiente (N)». Quien la salta tampoco recibe las guías de los módulos solas (§36.7): las tiene en su foto.
* Siempre se puede volver a ver desde la foto (arriba a la derecha) › **«Ver la guía de ECO»**, aunque la inducción ya esté completa.
* **No bloquea nada.** Mientras está abierta solo oscurece la pantalla; al cerrarla, todo sigue igual.

### 36.2 Cómo se ve
* Oscurece la pantalla y resalta la parte real de ECO que explica. La mascota ECO lo cuenta en una burbuja con «Guía de ECO · {n} de {total}», puntos de avance y los botones «Saltar por ahora», «Atrás» y «Siguiente» («Empezar» en el primero y «Terminar» en el último).
* **Burbuja (rediseño 12 Dic 2026):** blanca y limpia, esquinas muy redondeadas y sombra suave. Arriba a la izquierda va **solo la cara de la mascota ECO**, en un círculo lila, siempre la misma imagen y **sin la apariencia de temporada** (nada de Navidad): `assets/images/eco/eco-face.png`, recortada de la mascota estándar de buzo morado. Al lado, la etiqueta en píldora lila («Guía de ECO · 1 de 7» o «Guía · Proyectos · 2 de 4») y el título grande. Debajo, el texto, los puntos de avance y la fila de botones: «Saltar por ahora» en texto morado; «Atrás» discreto; «Siguiente →» en píldora morada («Empezar →» en el primero y «Terminar ✓» en el último). La X de cerrar va en un círculo gris.
* En el menú lateral la burbuja sale a la derecha, para no tapar el menú. En el celular los módulos se señalan en la barra de abajo («Mi Día», «Tareas» y «Más»).
* **La burbuja nunca tapa la parte resaltada (QA de diseño, 12 Dic 2026):** va debajo o encima; si la parte es muy alta (por ejemplo, «¿Qué requiere mi atención?»), al lado, donde haya más espacio. En el celular, si no cabe en ningún lado, va abajo y el resaltado se recorta hasta donde empieza la burbuja.
* **Acentos de la bienvenida (QA de diseño, 12 Dic 2026):** arriba, una línea fina en tonos Holographic Flow (violeta, cian y lima), como el horizonte de la bienvenida; la cara de ECO con un aro lima, y el punto de avance actual en degradado morado. Al tocar «Conocer ECO», la bienvenida se desvanece y la guía aparece suave sobre Mi Día.
* Todos los botones se pueden tocar en al menos 44 px de alto (mínimo de Apple), aunque algunos se vean más pequeños, como la X de cerrar o «Saltar por ahora».
* Teclado: flechas para avanzar y retroceder, Esc para cerrar. Tab da la vuelta dentro de la burbuja y no se va a la app de atrás.
* Mientras la guía está abierta, la mascota flotante y sus avisos se ocultan, para que no haya dos a la vez.

### 36.3 Pasos
**Guía corta: 7 pasos (QA de diseño, 12 Dic 2026).** Todos ven, en este orden: bienvenida («¡Hola, {nombre}! Soy ECO») · Mi Día · «¿Qué requiere mi atención?» · «¿Qué tengo que hacer hoy?» · «¿Cómo voy?» (también explica las horas de HOY, arriba) · Tareas · cierre.
* Si una parte no está en la pantalla de esa persona, el paso se salta solo. Por ejemplo, Dirección no tiene «¿Cómo voy?» y «¿Qué requiere mi atención?» solo sale si hay algo pendiente.
* Salieron de esta guía Buscar, Notificaciones, las horas de HOY como paso aparte y los módulos según el nivel. Cada módulo tiene su propia guía (§36.7), que se abre al entrar por primera vez.
* Los textos de cada paso están en `onboarding/tourSteps.ts`. Uhura puede ajustarlos.

### 36.4 Al terminar
* «Terminar» (o cerrar en el último paso) guarda la guía de Mi Día como terminada. **Reemplazado el 14 Dic 2026 (§36.9):** la inducción ya no queda completa aquí, sino cuando la persona termina también la guía de cada módulo al que tiene acceso. Antes: «guarda `users.induction_completed_at`».
* Saltarla no guarda nada en el backend. Que no vuelva a abrirse sola es una preferencia del navegador (`localStorage`, clave `orbit_tour_skipped_{userId}`). En otro dispositivo vuelve a salir hasta que la termine.

### 36.5 Referencia en el prototipo
`onboarding/tourSteps.ts` (pasos de la bienvenida por nivel y guías de cada módulo), `onboarding/GuidedTour.tsx` (resaltado y burbuja), `TaskFlowPrototype.tsx` (cuándo se abre cada guía y la marca de inducción), `TaskflowHeader.tsx` (entradas de la foto). Las partes que se resaltan llevan el atributo `data-tour` (menú lateral, header, Mi Día, barra inferior del celular y las vistas de cada módulo).

### 36.6 Bienvenida a ECO (lanzamiento del 18 Dic 2026)
> **Cambio del 28 Dic 2026 (§42.6):** el lanzamiento fue una sola vez. Ya no van «Lanzar bienvenida al equipo», `org.welcome_launch_at` ni sus excepciones. La bienvenida sale sola a quien entra nuevo. Las pantallas y el diseño de esta sección siguen iguales.

Pedido de Uhura: el día del lanzamiento todos instalan la PWA, entran y viven la misma experiencia: unas pantallas de bienvenida con preguntas y después la guía (§36).

**Orden al ingresar:** cambio de contraseña, si aplica (`must_change_password`, §16.1.1) → **Bienvenida a ECO** → Mi Día → guía de bienvenida (§36.1).

**Pantallas** (una pregunta por pantalla, con la mascota ECO de buzo morado, sin la apariencia de temporada; barra de avance de 5 pasos, «Atrás» y «Siguiente»):

| # | Pantalla | Qué pide | Dónde se guarda | Obligatorio |
|---|---|---|---|---|
| 1 | «¡Hola, {nombre}!» y debajo «Te doy la bienvenida a ECO» (saludo sin género: ECO no sabe si la persona es mujer u hombre y no lo adivina por el nombre; cambio del 12 Dic 2026, antes decía «¡Bienvenido/a a ECO, {nombre}!») | Nada. ECO se presenta en primera persona: «Soy ECO y mi nombre viene de Espacio de Creación y Operaciones…» y cierra, en negrita y separada del párrafo, con «Pero primero quiero conocerte. ¿Me cuentas un poco de ti?». Botón «Empezar». | — | — |
| 2 | «¿Cuáles son tus gustos y pasatiempos?» | Pocos gustos sugeridos, en palabras cortas con emoji, tono Gen Z y los deportes repartidos (📺 K-dramas, ⚽ Fútbol, 🍥 Anime, 🎤 Conciertos, 💪 Gym, 🎮 Gaming, ✈️ Viajar, 📚 Leer, 🎾 Tennis, 🏖️ Playa, 🎧 Podcasts, ☕ Café; el emoji es solo visual y se guarda el nombre), en burbujas pequeñas, y debajo un **campo de texto libre** «Cuéntalo a tu manera» (no solo etiquetas: se puede escribir «armar Lego, ver memes y estudiar en las mañanas» y **queda como texto, no se vuelve burbuja**; crece hasta unas 5 líneas; cambio del 13 Dic 2026, antes lo escrito se volvía burbuja). El campo empieza vacío. Las burbujas son solo los sugeridos y empiezan sin marcar; al tocar una se pone blanca y sube a «tu constelación», y al tocarla allá se quita. **Se guarda un solo texto:** las burbujas elegidas que no estén ya escritas en el campo, y después el texto del campo tal cual (p. ej. «Gym, Playa, armar Lego, ver memes y estudiar en las mañanas»). Basta con una burbuja o con texto para seguir. **Reemplaza los gustos que tenía el perfil** (decisión de Uhura, 13 Dic 2026); después se editan en «Editar mi perfil». Al mostrarlo (carnet y «La Colonia en vivo»), los gustos sugeridos salen como burbujas con emoji y el resto con las palabras de la persona; la Ficha humana y Mi perfil lo muestran como texto, igual que hoy. | `users.hobbies` | Sí |
| 3 | «¿Cuál es tu propósito o sueño?» | Texto. | `users.personal_dream` | Sí |
| 4 | «¿Tienes mascotas? ¿Cómo se llaman?» | Texto, o el botón «No tengo mascotas» (guarda vacío y pasa a la siguiente). | `users.pet_names` | Una de las dos |
| 5 | «¡Listo! Así te verá el equipo» | Vista previa de su Ficha humana como «Carnet de la Colonia» (nombre, rol, área, ciudad, cumpleaños, fecha de ingreso, las burbujas de gustos que eligió y debajo su texto, propósito y mascotas; al pie «✦ Este soy yo en Uhura» y el año de ingreso) y el botón «Conocer ECO». | — | — |

* **Si la persona ya tenía datos (13 Dic 2026):** propósito y mascotas vienen llenos con lo que ya tenía en su Ficha humana de producción. Si da «Siguiente» sin tocar nada, queda igual; si escribe algo nuevo, eso reemplaza lo anterior (es lo que ve antes de guardar). «No tengo mascotas» deja las mascotas vacías. Los gustos empiezan vacíos y lo que elija y escriba reemplaza lo anterior.
* **Mismos campos de producción:** pasatiempos, propósito y mascotas ya existen en la Ficha humana (`/app/equipo/fichas/`: «Pasatiempos e intereses», «Mi propósito y/o sueño es…» y «Mascotas»). `hobbies`, `personal_dream` y `pet_names` son los nombres del prototipo: la bienvenida lee y escribe esos mismos campos de producción, sin crear campos nuevos ni copiar datos. Si producción tiene un límite de caracteres, prevalece el de producción.
* Sin gustos o sin propósito, «Siguiente» queda deshabilitado y se explica por qué. La bienvenida no se puede saltar.
* **«Conocer ECO»** guarda las tres respuestas y `users.welcome_completed_at` (fecha y hora), abre Mi Día y arranca la guía de bienvenida (§36), **aunque la inducción ya estuviera completa**. Al terminar la guía queda «Inducción completa» (`users.induction_completed_at`, §36.4), como hoy.
* Mientras la bienvenida está abierta no salen la guía, las guías de los módulos (§36.7) ni la mascota flotante.

**Diseño «Amanecer ECO» (12 Dic 2026).** La referencia visual es el prototipo; Indunova puede igualarla con su propia técnica.
* **Un solo cielo que cambia** de una pantalla a otra, sin cortes (las capas aparecen y desaparecen en 1,4 s):
  1. Bienvenida: las capas de «4. Deep Cosmic Glow» del design system con los tonos de la referencia que eligió Uhura (12 Dic 2026): lavanda `#bf9ef8` arriba a la izquierda, violeta `#722ed8` al centro, morado `#501f92` a la derecha, lima `#def669` abajo a la izquierda y cian `#29c0d5` abajo a la derecha. Con estrellas y una estrella fugaz.
  - **Cada pantalla cabe completa, sin scroll (12 Dic 2026).** La bienvenida ocupa toda la pantalla y es un solo bloque: barra de avance arriba, contenido en el medio y «Atrás / Siguiente» abajo, siempre a la vista. Si el contenido no cabe en el alto disponible, se encoge un poco (hasta 72 %) sin cambiar el diseño; solo por debajo de eso (celular acostado o muy bajo) se permite scroll. En celular el carnet pone la foto al lado del nombre para que quepa. Probado en 375×667, 375×812 y 1280×800.
  - **Textura tipo «Wrapped» (12 Dic 2026).** Solo queda en el propósito. Es decoración, va detrás del texto y no cambia los colores de fondo:
    - Propósito: la línea de horizonte se vuelve tres ondas holográficas finas (violeta `#8a4dff`, cian `#4be5ff`, lima `#d4ff4a`) que se mueven como sonido, debajo de lo que se escribe.
    - Se probaron y se descartaron (Uhura, 12 Dic 2026): cintas onduladas en la bienvenida, un aro holográfico alrededor de la constelación y una trama de puntos en gustos y «ECO» cromado en el título (se dejó en blanco como el resto).
    - El contraste del texto se mantiene AA (≥4,5:1). Solo se anima movimiento y opacidad. Con «reducir movimiento» las ondas quedan quietas.
  2. Gustos: «1. Gradient Violet Deep», con una aurora en tonos «5. Holographic Flow» (violeta, cian y lima).
  3. Propósito: noche de estrellas en tonos Deep Cosmic, con dos estrellas fugaces.
  4. Mascotas: fondo claro lila con un amanecer lima suave abajo (`#d4ff4a` muy transparente, base `#f3fbdc`). El durazno se quitó porque no está en el design system (12 Dic 2026).
  5. Final: amanecer lavanda con un destello lima.
  Los fondos y el grano («film grain») salen de Foundations del design system (`src/sections/Foundations.tsx`). En las pantallas 1 a 3 el texto va en blanco; en la 4 y la 5, en oscuro. Una aurora suave se mueve lento detrás.
* **Sin huecos al cambiar de pantalla:** el cielo anterior queda quieto debajo mientras aparece el nuevo, sobre un color sólido. Nunca se ve la app de atrás.
* **Gustos:** las burbujas flotan y, al tocarlas, vuelan a la constelación, donde quedan unidas por una línea punteada.
* **Propósito:** se escribe en letra grande y centrada. Debajo va una línea de horizonte en tonos Holographic Flow; nada se dibuja encima de las letras. Enter pasa a la siguiente pantalla.
* **Carnet (rediseño 12 Dic 2026, inspirado en las tarjetas tipo «resumen del año»):** marco holográfico (crema, lima, cian y lavanda) y superficie que va de un destello crema arriba a violeta abajo, con escarcha suave. Foto redonda grande con aro plateado, nombre grande en blanco y debajo rol · área · ciudad. Una línea separa los datos: cumpleaños y «En Uhura desde» en cifras grandes, gustos en burbujas de vidrio con su emoji, propósito y mascotas; al pie «✦ Este soy yo en Uhura» en lima. A la derecha, una franja clara con **la cara de la mascota ECO** en un círculo holográfico (ya no las letras «ECO»), «Carnet de la Colonia» y «Uhura Group · ECO» en vertical, y el año de ingreso. La mascota celebrando asoma por la esquina de arriba a la izquierda.
* **Carnet, movimiento:** se inclina con el mouse, con el dedo o con el movimiento del celular (solo donde el navegador no pide permiso; en iPhone, con el dedo). Quieto, se mece solo y tiene un brillo de arcoíris. Los datos entran volando, uno tras otro.
* **«Atrás» y «Siguiente»** quedan fijos abajo y siempre a la vista. Detrás llevan un desenfoque a todo el ancho que se desvanece hacia arriba, sin recuadros que enmarquen la pantalla.
* **Movimiento:** solo se animan movimiento y opacidad, como pide el sistema de diseño. Si el teléfono tiene activado «reducir movimiento», todo queda quieto. Las burbujas de gustos flotan poco (unos 2 px), para que las filas se vean parejas y sea fácil atinarles.

**QA de diseño (12 Dic 2026).** Ajustes para que la bienvenida cumpla lo que pide Apple y la norma de accesibilidad WCAG AA:
* **Contraste:** todo texto sobre el cielo mide al menos 4,5:1. En la bienvenida, el texto va en blanco pleno y el cielo lleva una penumbra violeta suave justo detrás de la letra (antes, «Antes de empezar…» bajaba a 2,9:1; ahora mide al menos 6,6:1).
* **Colores de marca:** «Empezar», «Siguiente», las burbujas elegidas, «No tengo mascotas» y «Atrás» usan su color de marca (morado o gris lila). En el prototipo, una regla vieja de la hoja de estilos los volvía casi negros; la bienvenida quedó por fuera de esa regla.
* **Área para tocar:** las burbujas de gustos y «No tengo mascotas» se pueden tocar en al menos 44 px de alto, aunque se vean más pequeños.
* **Teclado y lector de pantalla:** Tab da la vuelta dentro de la bienvenida y no se va a la app de atrás. Al cambiar de pantalla, el foco va a la pregunta (o al campo donde se escribe) y se anuncia «Paso {n} de 5».
* **Salida:** al tocar «Conocer ECO», la bienvenida se desvanece en medio segundo y aparece Mi Día con la guía (amanecer → app).

**Datos nuevos**
* `users.welcome_completed_at` (fecha y hora, vacía por defecto).
* **`users.pet_names` (texto, vacío por defecto) — ya existe en producción; no se crea un campo nuevo (corregido 13 Dic 2026).** Producción ya guarda las mascotas en la Ficha humana (`/app/equipo/fichas/`, «Mascotas»). `pet_names` es solo el nombre en el prototipo: la bienvenida y el perfil escriben en **ese mismo campo de producción**, con el nombre técnico que ya tenga. Lo llena la pantalla 4 de la bienvenida («No tengo mascotas» = vacío) y la persona lo edita después en su Ficha humana («Editar mi perfil» → «🐾 Mascotas»), igual que `hobbies` y `personal_dream` (autoservicio, §16.2); si producción todavía no deja que la persona edite sus mascotas, solo se agrega a ese autoservicio. El administrador también lo edita desde Equipo & Accesos. Se muestra en la Ficha humana (si está vacío, solo la persona dueña ve la invitación a llenarlo), en La Colonia y en el carnet. Texto libre, máximo 200 caracteres (si producción ya tiene otro límite, prevalece el de producción).
* ~~`org.welcome_launch_at`~~ Se retira (§42.6).
* **Regla vigente (§42.6):** la bienvenida sale si `welcome_completed_at` está vacío.
* **Cuándo se revisa la regla:** cada vez que la persona carga cualquier pantalla de ECO, no solo al iniciar sesión.
* **El enlace de contraseña es otra cosa:** «Enviar enlace por correo» o la contraseña temporal solo sirven para entrar (§16.1.1). No inician la bienvenida; la bienvenida sale después, sola, por la regla de arriba.

**Dónde se ve lo que respondió**
* **Mi perfil** (y el perfil que se abre desde Equipo & Accesos): «Gustos y pasatiempos», «Propósito o sueño» y «Mascotas». Se pueden editar después.
* **Ficha humana** (en producción, `/app/equipo/fichas/`): «Pasatiempos e intereses», «Mi propósito y/o sueño es…» y «Mascotas».
* **La Colonia** (fichas del equipo): «Le gusta», «Su propósito» y «Mascotas».

**Referencia en el prototipo:** `onboarding/WelcomeFlow.tsx` (pantallas), `onboarding/welcome.ts` (regla, lanzamiento y gustos sugeridos), `TaskFlowPrototype.tsx` (orden y arranque de la guía), `UsersView.tsx` (botón, confirmación y estado), `colonia/LaColoniaView.tsx` (propósito en las fichas), `UserProfileView.tsx`. Prototipo: `welcome_launch_at` y las respuestas se guardan en el navegador (`eco_welcome_launch_at`, `eco_welcome_profile_{userId}`); en producción van en el backend. En el Simulador QA, el botón se prueba con «Administrador del Sistema».

### 36.7 Guías de cada módulo (12 Dic 2026)
Pedido de Uhura: cada módulo se explica con el mismo detalle que Mi Día, sobre su pantalla real.
* **Cuándo aparece:** la primera vez que la persona entra a un módulo, después de un instante, se abre su guía, **solo si ya terminó la guía de bienvenida** (`users.induction_completed_at` lleno). Si la bienvenida está pendiente, va primero la bienvenida y la del módulo espera. **Si la persona saltó la guía de bienvenida, las de los módulos no se abren solas** (QA de diseño, 12 Dic 2026): no se le llena el recorrido de guías sueltas y las tiene en su foto. Cuando termine la guía de bienvenida, vuelven a abrirse solas.
* **Saltar o terminar** la da por vista: no vuelve a abrirse sola en ese módulo. **Cambio del 14 Dic 2026 (§36.9):** «Terminar» sí cuenta para la inducción; «Saltar» no. Se guarda como preferencia del navegador (`localStorage`, clave `orbit_guide_seen_{userId}_{módulo}`), igual que «saltar» la bienvenida.
* **Repetirla:** desde la foto › «Ver la guía de {módulo}». En un módulo con guía, la de bienvenida queda como «Guía de bienvenida de ECO».
* **Cómo se ve:** la misma burbuja de §36.2, con la etiqueta «Guía · {módulo} · {n} de {total}». El primer paso va centrado («Así funciona {módulo}») y los siguientes resaltan partes de la pantalla tal como se ve al entrar, sin abrir nada.
* **Pasos que no aplican se saltan solos:** si la persona no tiene un botón (por ejemplo, «Nuevo equipo» para quien solo ve Hardware) o una parte no está en su pantalla (por ejemplo, «Horas sin asignar» solo en la vista Organización), ese paso no sale.

| Módulo | Pasos (después de «Así funciona…») |
|---|---|
| Proyectos | Buscar y filtrar · Nuevo proyecto · Cada tarjeta es un proyecto |
| Tareas | Mis tareas, Siguiendo y Equipo · Nueva tarea · Buscar · Estados y proyecto · Tu lista, en orden |
| Capacidad | Qué estás mirando · Los números clave · La carga en detalle · Dónde se va tu tiempo · Horas sin asignar |
| New Business | Nuevo negocio · Filtrar y buscar (barra única de §37.19) · Los negocios |
| Clientes | La cartera en cifras · Nueva cuenta · Buscar y filtrar · Las cuentas |
| Servicios | ¿Cómo funciona? · Buscar y filtrar · Las plantillas |
| Dirección y Finanzas | La meta del año · Mes a mes · El mes y el año · Alegra · Margen por proyecto · Clientes más activos · Semáforo de consumo |
| Equipo & Accesos | El equipo en cifras · Directorio, Matriz e Integraciones · Invitar colaborador · Buscar y filtrar · El directorio |
| Licencias | Nueva licencia · Buscar · Las licencias |
| Hardware | Nuevo equipo · Buscar · Los equipos |
| La Colonia | Cumpleaños y aniversarios · Jugar en La Colonia · Racha del equipo · Las fichas |

* Los textos están en `onboarding/tourSteps.ts` (`MODULE_GUIDES`). Uhura puede ajustarlos.
* El último paso de la guía de bienvenida avisa que cada módulo tiene su guía y cuántas le faltan para completar la inducción (§36.9).

### 36.8 Efecto «wow» de la bienvenida (12 Dic 2026, propuesta)
> **Cambio del 28 Dic 2026 (§42.6):** se retiran el número de llegada (#1) y «La Colonia en vivo» (#5), con sus datos: eran para el día del lanzamiento. Siguen el confeti (#2), «Guardar mi carnet» (#3) y las reacciones de ECO (#4). Lo que esta sección dice de #1 y #5 queda solo como historial.

Pedido de Uhura: que el lanzamiento del 18 Dic se sienta como un momento del equipo, no solo un formulario. Son 5 mejoras sobre la bienvenida de §36.6. **Es una propuesta en evaluación (rama `uhura/bienvenida-wow-2026-12-12`)**: se pide a Indunova por separado, después de la bienvenida básica, y cada una se puede hacer o dejar sola.

| # | Qué es | Dónde | Cómo funciona |
|---|---|---|---|
| 1 | «Eres la persona #N en llegar a la Colonia» | Última pantalla (carnet) | El texto de arriba dice «Eres la persona #N en llegar a la Colonia» y el carnet lleva una etiqueta lima «#N en llegar» junto a «✦ Este soy yo en Uhura». N = personas que ya terminaron la bienvenida en esta ronda + 1. (No se muestra «de M»: el total de la sesión lo decide quien proyecta, ver #5.) |
| 2 | Confeti | Última pantalla | Al aparecer el carnet cae una lluvia de confeti en colores de marca (lima, violeta, cian, lavanda, morado y blanco), una sola vez, en unos 3 segundos. No tapa los botones. |
| 3 | «Guardar mi carnet» | Última pantalla | Botón debajo del carnet. Crea una imagen PNG del carnet (nombre `carnet-colonia-{nombre}.png`). En el celular abre «Compartir» (WhatsApp, Instagram, galería); en computador la descarga. Si falla, dice «No se pudo guardar. Tómale una captura de pantalla.» Reemplaza el texto «📸 Tómale una captura…». |
| 4 | ECO reacciona a tus gustos | Pantalla de gustos (la misma donde los elige) | Una burbuja blanca debajo de ECO, sobre la pregunta. Antes de elegir dice «Toca uno y te digo qué pienso 👀». **Cada vez que la persona toca un gusto sugerido**, ECO responde con la frase de ese gusto (ver tabla). Si quita el último que eligió, responde al que queda de último; si quita todos, vuelve al texto inicial. Lo que escribe en «Cuéntalo a tu manera» no cambia la burbuja de ECO: es texto libre, no una burbuja (13 Dic 2026). (Ajuste de Uhura, 12 Dic 2026: antes salía en la pantalla siguiente.) |
| 5 | «La Colonia en vivo» | Pestaña aparte, para proyectar | Pantalla 16:9 para la sesión del lanzamiento: contador grande «N de M ya llegaron a la Colonia», barra de avance, la constelación del equipo (cada persona es una estrella que se enciende con su foto y nombre al terminar la bienvenida, unidas en el orden de llegada) y los mini carnets de las 3 personas que acaban de llegar (foto, nombre, cargo y área, 3 gustos con emoji y el propósito). Cuando llegan todos los que cuentan ese día: lluvia grande de confeti (unos 5 s, una sola vez) y en el centro «¡Toda la Colonia llegó! 🎉 · {M} de {M} · Le damos la bienvenida a todo el equipo»; luego el encabezado queda con «¡Toda la Colonia llegó!». No hay confeti por cada persona que llega (solo el brillo de su estrella). |

**Frases de ECO (#4)** — Uhura puede ajustarlas:

| Gusto | Frase |
|---|---|
| K-dramas | ¿Fan de los K-dramas? 📺 Yo también, sin spoilers. |
| Fútbol | ¿Fútbol? ⚽ Ya tenemos tema para el lunes. |
| Anime | ¿Anime? 🍥 Tenemos que hablar de eso. |
| Conciertos | ¿Conciertos? 🎤 Avísame del próximo. |
| Gym | ¿Gym? 💪 Yo también entreno: cargando horas. |
| Gaming | ¿Gaming? 🎮 Respeto total. |
| Viajar | ¿Viajar? ✈️ Llévame en la maleta. |
| Leer | ¿Leer? 📚 Me caes muy bien. |
| Tennis | ¿Tennis? 🎾 Buen saque. |
| Playa | ¿Playa? 🏖️ Yo también sueño con vacaciones. |
| Podcasts | ¿Podcasts? 🎧 Pásame tu favorito. |
| Café | ¿Café? ☕ Somos dos. |

**«La Colonia en vivo» (#5)**
* **Quién la abre:** solo **system_admin**, con el botón «Abrir «La Colonia en vivo»» de la franja «Bienvenida lanzada el…» (Equipo & Accesos › Directorio). Se abre en una pestaña nueva para ponerla en pantalla completa en el proyector o en la llamada.
* **De dónde lee:** personas no inactivas con `welcome_completed_at` igual o posterior a `org.welcome_launch_at`, en orden de llegada, con sus gustos y propósito. Se refresca sola cada pocos segundos (en producción basta con consultar cada 3–5 s; no hace falta tiempo real).
* **Solo muestra lo que la persona ya compartió en su carnet** (nada de horas, cargas ni datos de clientes).
* **Diseño para proyector (QA de diseño, 12 Dic 2026; solo de pantalla, sin backend):**
  * Todo escala con el tamaño de la pantalla. A 1920×1080, título de ~64 px, contador de ~128 px y ningún texto de contenido por debajo de ~18 px.
  * Estrellas encendidas de ~85 px con el nombre debajo, unidas por una línea punteada lima bien visible.
  * **Quien acaba de llegar sale en grande**: foto, «#N en llegar», nombre, cargo, gustos y propósito. Las dos llegadas anteriores van más pequeñas, con su número.
  * **Antes de la primera llegada**, en el centro: «Abran ECO y lleguen a la Colonia ✦» y la dirección app.uhuragroup.com.
  * **Final:** ECO celebrando (con la apariencia vigente: en diciembre, la de Navidad), el mensaje y el confeti, sobre un recuadro casi transparente.
  * El propósito va en texto normal entre «…», sin cursiva (regla de marca: Montserrat nunca en cursiva). Lo mismo en el carnet.
  * Los botones del pie se esconden solos si nadie mueve el mouse en 3 s, y el cursor también.
* **Quién cuenta (12 Dic 2026):** el contador es «N de M», donde M = las personas que se esperan ese día:
  * **Inactivas** (ya no trabajan en Uhura): no aparecen. Ejemplo: Luisa Fernanda Urazán, inactiva en Equipo & Accesos.
  * **De vacaciones ese día** (estado «De vacaciones» del perfil, con fechas): salen como estrella tenue con 🏖️ y no cuentan.
  * **Marcados al lanzar (cambio del 12 Dic 2026):** la ventana «¿Lanzar la bienvenida al equipo?» de Equipo & Accesos trae la lista del equipo activo con casillas: «¿Alguien no cuenta en «La Colonia en vivo»?». El system_admin marca **una sola vez**, antes de la sesión, a quien no estará (por ejemplo, un socio). Quien está de vacaciones aparece marcado y no se puede cambiar. Después del lanzamiento, el aviso «No cuentan en vivo: …» en Equipo & Accesos permite corregir la lista sin relanzar. Marcar a alguien **no le quita la bienvenida**: solo lo saca del conteo.
  * **La pantalla en vivo no tiene controles para esto.** Antes tenía un botón «¿Quién cuenta hoy?» para elegir en el momento; se quitó por ser un paso innecesario el día de la sesión.
  * Si alguien que no contaba igual hace su bienvenida, se enciende y pasa a contar.

**Datos nuevos para backend**
* **Número de llegada (#1):** al guardar `welcome_completed_at` de esta ronda, el backend asigna `welcome_arrival_number` (siguiente número de la ronda) y lo devuelve. Así dos personas que terminan a la vez no quedan con el mismo número. Se reinicia en cada lanzamiento.
* **Pantalla en vivo (#5):** un endpoint de lectura solo para system_admin con la lista del equipo activo (id, nombre, foto, cargo, área, si está de vacaciones hoy) y las llegadas de la ronda (gustos, propósito, número y hora). Ese endpoint también devuelve quién no cuenta en esta ronda.
* **Quién no cuenta:** `org.welcome_launch_excluded_user_ids` (lista de ids), se guarda junto con `org.welcome_launch_at` al lanzar y se puede editar después, solo system_admin. Se vacía o reemplaza en cada lanzamiento nuevo. En el prototipo, `eco_welcome_launch_excluded` en el navegador.
* **#2, #3 y #4 son solo de pantalla:** no guardan nada nuevo. La imagen del carnet (#3) se crea en el navegador; no se sube al servidor.

**Accesibilidad y movimiento:** con «reducir movimiento» del sistema, el confeti no sale y las demás animaciones quedan quietas. La reacción de ECO es texto normal (lo leen los lectores de pantalla). «Guardar mi carnet» avisa el resultado con texto, no solo con color.

**Teclado en celular (12 Dic 2026, probado en iPhone):** al llegar a «¿Cuál es tu propósito?» o «¿Tienes mascotas?», en celular el teclado **no se abre solo** (tapaba el campo); se abre cuando la persona toca el campo. Mientras la persona escribe (el campo tiene el foco), ECO se esconde y la pregunta y el campo suben a la parte de arriba, encima del teclado; si el iPhone informa el alto visible, «Siguiente» también queda encima. Al cerrar el teclado (✓) o tocar «Siguiente», la pantalla vuelve a la normalidad de inmediato. Corrección del mismo día: la primera versión adivinaba el teclado solo por el alto de la pantalla y en iPhone se quedaba congelada a media pantalla al cerrarlo. En computador, el cursor sigue entrando solo al campo. Solo de pantalla, sin backend.

**Probado en el prototipo:** la pantalla de gustos con la burbuja de ECO cabe sin scroll (375×667 se reduce al 85 %). La pantalla del carnet, con el botón y la etiqueta nuevos, sigue cabiendo sin scroll (375×667 se reduce al 75 %, 375×812 y 1280×800). La imagen guardada sale completa: foto, datos, gustos, propósito, mascotas y «#N en llegar».

**Referencia en el prototipo:** `onboarding/WelcomeFlow.tsx` (número, confeti, «Guardar mi carnet» con `html-to-image` y reacción de ECO en la pantalla de gustos), `onboarding/welcome.ts` (`arrivalNumber`, `ecoReaction`, ruta de la pantalla en vivo), `onboarding/ColoniaLiveWindow.tsx` (pantalla en vivo), `main.tsx` (ruta `?app=eco&colonia-vivo=1`), `UsersView.tsx` (botón y quién no cuenta, en la ventana de lanzamiento), `index.css` (animaciones). En el prototipo, la pantalla en vivo lee las respuestas guardadas en el navegador y tiene un botón «Simular llegadas (solo prototipo)» para verla con todo el equipo; ese botón y sus datos de ejemplo no van a producción.

### 36.9 La inducción queda completa con todas las guías (14 Dic 2026)
Decisión de Uhura (14 Dic 2026), al revisar la entrega de Indunova (ticket #229): la inducción no termina con la guía de Mi Día. **Queda completa cuando la persona termina la guía de Mi Día y la guía de cada módulo al que tiene acceso.** Reemplaza lo dicho en §36.4 y §36.7.

**Qué guías le tocan a cada persona:** la de Mi Día y la de cada módulo de §36.7 que ve en su menú, según su nivel de acceso (la misma regla de permisos del menú). En el prototipo:

| Nivel de acceso | Guías | Cuáles |
|---|---|---|
| Colaborador | 5 | Mi Día, Proyectos, Tareas, Capacidad, La Colonia |
| Líder | 8 | Las del colaborador + New Business, Clientes, Servicios |
| Administrador del sistema | 12 | Todas: además Dirección y Finanzas, Equipo & Accesos, Licencias y Hardware |

Producción usa sus propios permisos por nivel: la lista sale de lo que cada persona ve en su menú, no de esta tabla.

**Reglas**
* **Solo cuenta «Terminar».** «Saltar» cierra la guía y hace que no vuelva a abrirse sola en ese módulo, pero esa guía sigue pendiente.
* **Con la última guía que le faltaba**, el backend guarda `users.induction_completed_at` y en Equipo & Accesos la persona pasa a «Completa» con la fecha.
* **Cuándo se abren solas:** igual que antes (§36.7). La de Mi Día, al entrar con la inducción pendiente o después de «Conocer ECO». La de cada módulo, la primera vez que entra a él, solo si ya terminó la de Mi Día.
* **Quien ya tenía la inducción completa** (con la regla anterior o marcada a mano por el comité) sigue completa. No se le vuelve a pedir nada.
* **Si a una persona le dan acceso a un módulo nuevo** después de completar la inducción, la inducción sigue completa. La guía del módulo nuevo se abre sola la primera vez que entra, como siempre.
* «Marcar completa» y «Desmarcar» del comité en Equipo & Accesos siguen igual.

**Lo que ve la persona**
* En su foto, arriba a la derecha, el recuadro **«Tu inducción · {n} de {total} guías»** con una barra de avance y «Te faltan:» con un botón por cada guía pendiente. Al tocarlo, ECO abre ese módulo y su guía. El recuadro desaparece cuando la inducción queda completa.
* El último paso de la guía de Mi Día dice: «La primera vez que entres a los otros {N} módulos que tienes, te muestro cómo funciona, igual que aquí. Tu inducción queda completa cuando termines todas las guías. En tu foto ves cuáles te faltan.» Si no tiene otros módulos: «Tu inducción queda completa.»

**Lo que ve el comité:** en Equipo & Accesos, columna «Inducción», debajo de «Pendiente» sale «{n} de {total} guías». Al pasar el mouse muestra cuáles le faltan.

**Datos nuevos para backend**
* `users.guides_completed`: las guías terminadas, cada una con su fecha. Clave `mi-dia` o la del módulo (`proyectos`, `tareas`, `capacidad`, `finanzas`, `usuarios`, `licencias`, `hardware`, `new-business`, `clientes`, `plantillas-producto`, `la-colonia`). Debe guardarse en el servidor, no solo en el navegador, para que cuente en cualquier dispositivo y lo vea el comité.
* `users.induction_completed_at` se llena sola cuando están todas las guías que le tocan.
* Que no vuelva a abrirse sola después de «Saltar» sigue siendo preferencia del navegador (`orbit_tour_skipped_{userId}`, `orbit_guide_seen_{userId}_{módulo}`).

**Para producción:** depende de que estén las guías de cada módulo (Parte C del ticket #229). Mientras no estén, producción sigue marcando la inducción al terminar la guía de Mi Día.

**Probado en el prototipo (14 Dic 2026):** con Paola (líder) la foto mostró «0 de 8 guías». Después de terminar Mi Día, mostró «1 de 8» y el último paso decía «los otros 7 módulos». Después de terminar Tareas desde «Te faltan», mostró «2 de 8». Como administrador del sistema, en Equipo & Accesos salió Paola «Pendiente · 2 de 8 guías», un colaborador «0 de 5» y Luisa (nivel «Relación con clientes») «0 de 9», porque ese nivel ve otros módulos. Una prueba de la regla con los tres niveles confirmó que con una guía pendiente la inducción no se completa, con todas sí, y que quien ya la tenía completa sigue así.

**Referencia en el prototipo:** `onboarding/tourSteps.ts` (`requiredGuides`, `inductionProgress`, texto del último paso), `TaskFlowPrototype.tsx` (`completeGuide`, `openPendingGuide`), `TaskflowHeader.tsx` (recuadro «Tu inducción»), `UsersView.tsx` (columna Inducción), `types.ts` (`guidesCompleted`).

## 37. Ronda del 14 Dic 2026 (rama `uhura/ronda-2026-12-14`)

### 37.1 Fotos en el Radar del equipo (Mi Día)

* **Antes:** el Radar del equipo (ausencias en curso y próximas, y próximos cumpleaños) mostraba un cuadro con las iniciales, aunque la persona tuviera foto. En Equipo & Accesos sí salían las fotos.
* **Ahora:** cada tarjeta muestra **la foto de la persona**, con el mismo componente de avatar del resto de ECO. Si no tiene foto, o la foto no carga, salen sus iniciales.
* Aplica a las tarjetas de ausencias (las que vienen de Google Calendar o del perfil) y a las de cumpleaños.
* **Backend:** el endpoint del Radar devuelve `avatar_url` de cada persona (el mismo campo del directorio). No hay datos nuevos.
* **Quién aparece en el Radar:** solo el equipo de Uhura. No salen los usuarios de prueba (`qa_…`, `QA_E2E_…`, «QA Indunnova …», «admin») ni las personas de Indunova. La misma regla aplica a las listas del equipo: «¿A quién corresponde?» en Integraciones › Google Calendar, Capacidad, La Colonia y el conteo de la bienvenida. Hoy esas listas incluyen usuarios de prueba y personas de Indunova. Por ejemplo, Andrea Velásquez sale dos veces, una con el nombre mal escrito.
* Prototipo: `MiDiaView.tsx` (Radar del equipo, `UserAvatar`).

### 37.2 Tareas con varios participantes en proyectos internos

**Para qué:** una capacitación, una reunión de equipo (por ejemplo, la de fin de año) o una sesión de innovación la hacen varias personas a la vez. Antes había que crear la tarea y duplicarla persona por persona.

**Cómo funciona:**

* En «Nueva tarea», si el proyecto es **interno** (cliente interno de Uhura o proyecto marcado «no se cobra»), el campo «Colaborador» se convierte en **«Participantes»**. Se eligen varias personas, o se pulsa **«Todo el equipo»**. El mismo botón pasa a «Quitar a todos».
* Al crearla, ECO crea **una tarea por participante**, cada una con **todas las horas** (el campo pasa a llamarse «Horas por persona»). Ejemplo: reunión de 3 h con 18 personas = 18 tareas de 3 h, no una de 3 h repartida.
* Cada persona la ve en Mi Día y en Mis tareas, **registra su propio tiempo** y la termina por su cuenta. Capacidad le cuenta esas horas, así que ECO no le agenda otro trabajo encima.
* Con varios participantes, el rol es opcional: cada tarea toma el rol de su persona.
* En un proyecto de cliente no cambia nada: **una tarea = un colaborador** (§13.4 y §31). Si se cambia de un proyecto interno a uno de cliente con varias personas elegidas, queda solo la primera.

**Reglas:**

* Una reunión de equipo o una capacitación **no es una ausencia**. Es tiempo de trabajo, y se registra en el proyecto interno («Rituales del equipo» o «Innovación y retos», §31.3). En Integraciones › Google Calendar, ese evento se **ignora**: asociarlo a alguien le descontaría el día como ausencia. Así el tiempo de gestión queda medido para la revisión del 80 % de marzo de 2027.
* Un día en que **nadie trabaja** (día libre de la empresa) no va aquí: va en Sistema › Festivos.
* «Todo el equipo» = las personas activas que pueden ejecutar tareas. No incluye usuarios de prueba ni personas de Indunova (§37.1).

**Backend:**

* `tasks.participant_group_id` (texto, opcional): el mismo valor en todas las tareas creadas juntas. Sirve para verlas como un grupo, por ejemplo «18 participantes · 12 registraron horas». Cada tarea sigue teniendo un solo `assignee`.
* Crear las N tareas en una sola operación (todo o nada), con el mismo entregable y el mismo ciclo. Si el entregable es nuevo, se crea una sola vez.
* Un aviso de asignación por persona: sigue la regla de avisos en cola fuera del horario laboral (ticket #209).

**Prototipo:** `NewTaskModal.tsx` (participantes, «Todo el equipo», una tarea por persona), `TaskFlowPrototype.tsx` (`handleAddTask` acepta varias tareas y crea el entregable una sola vez), `types.ts` (`TaskItem.participantGroupId`).

### 37.3 Ganar un negocio: un solo paso, en los dos sentidos, y un solo aviso

Hallazgo del 15 Dic 2026 (Cata y Pao, Yamaha «Portada informe de gestión 2026»): «Marcar como ganada 🏆» celebró en ECO pero **no movió el negocio en HubSpot**. Hubo que cambiar también la etapa en «Sincronizar con HubSpot», y el correo «Ganamos…» llegó dos veces (16:37 y 16:38).

* **Desde ECO, un solo paso.** Si el negocio ya tiene negocios en HubSpot, «Marcar como ganada» **mueve en HubSpot** cada servicio elegido a «Cierre ganado», y los no elegidos a «Cierre perdido» si se marcó esa opción. Es la misma llamada que hace «Sincronizar con HubSpot» al elegir «Cierre ganado». No hace falta volver a cambiar la etapa. Si HubSpot falla, el negocio queda ganado en ECO y la tarjeta de HubSpot muestra «No se pudo enviar a HubSpot · Reintentar».
* **Desde HubSpot, sin tocar ECO.** Si Comercial lo marca «Cierre ganado» en HubSpot, ECO lo refleja solo (webhook o lectura al abrir el negocio, §35.13). Tampoco hace falta hacerlo dos veces.
* **Un solo aviso.** La celebración, la notificación y el correo «Ganamos…» salen **la primera vez** que el negocio pasa a ganado, venga de donde venga. Si después se sincroniza otra vez la misma etapa, o llega el webhook de un cambio que hizo ECO, no se repiten. Backend: `won_notified_at` en el negocio; si ya tiene valor, no se vuelve a avisar.
* Precisa §12.4 punto 4 («lo normal es que ganada llegue al sincronizar»): con HubSpot conectado, cualquiera de los dos caminos sirve y el otro sistema queda igual.
* Prototipo: `newbusiness/NewBusinessView.tsx` («Marcar como ganada» deja cada servicio en «Cierre ganado» con origen ECO; al sincronizar, si el negocio ya estaba ganado, no se celebra otra vez).

> **Actualizado por §37.7 (15 Dic 2026):** con HubSpot conectado ya no hay botón «Marcar como ganada». Se gana eligiendo «Cierre ganado» en el desplegable de etapa de la tarjeta de HubSpot. Lo de «un solo paso» y «un solo aviso» sigue igual.

### 37.4 «Responsable de cliente» en Nuevo proyecto: Comercial y Relación con clientes

* **Producción hoy:** el desplegable solo muestra «QA Indunnova client_relationship». Como Luisa Urazán (la única con ese nivel) ya no está, no aparece ni Cata.
* **Debe ser:** personas activas con nivel `commercial` o `client_relationship` (§1 y §8.2), sin usuarios de prueba ni de Indunova (§37.1). Si el cliente ya tiene responsable, viene puesto y se conserva aunque tenga otro nivel. Si no tiene, sugerir al comercial del cliente (§34, «Responsable de cliente nunca vacío»).
* Prototipo: `NewProjectModal.tsx` (antes mostraba a todo el equipo; ahora solo esos dos niveles).

### 37.5 Aviso «Agenda llena» falso en tareas con fecha límite lejana

* **Producción hoy:** en el fee «FEE CREATIVIDAD 2027» (Cristar), una tarea de 8 h para Sara Rivera con inicio el 1 Ene y fecha límite el 31 Ene muestra «Agenda llena: Sara Rivera ya tiene ocupado el 80 % del 4, 5, 6 y 7 ene» y «Nadie más del rol tiene espacio». Sara no tenía más trabajo en enero que otra tarea del mismo fee.
* **Debe ser (regla vigente, `schedule/personalAgenda.ts` y `CapacityAssignWarning.tsx`):** la fecha límite es el límite, no el día de trabajo. Si la tarea le cabe en **cualquier** día con espacio entre el inicio y la fecha límite (hasta el 80 % de cada día y contando todos sus proyectos), **no hay aviso**. Solo se avisa si no cabe antes de la fecha límite, si la persona está ausente toda la ventana o si una tarea más prioritaria deja a otra sin alcanzar su entrega. La sugerencia de otras personas solo sale cuando no cabe.
* El aviso dice cuántas horas faltan y antes de qué fecha («Le faltan 3 h para terminarla antes del 31 ene»), no la lista de días ocupados.
* **La tarjeta «Carga del equipo» del Resumen del proyecto usa la misma regla (15 Dic 2026).** En producción, el mismo fee muestra «13 sin espacio»: una alerta por tarea (Sara Rivera: 30 h, 8 h y 6 h; Esmeralda Duque: 1, 6, 16, 8 y 6 h…), todas con ventana del 1 al 31 de enero. Sara tiene 44 h de Cristar en un mes con unas 120 h planeables: no está llena. Con la regla vigente la tarjeta sale **vacía** (comprobado en el prototipo con esas mismas tareas: 0 alertas; la agenda de Sara ocupa del 4 al 12 de enero y le quedan libres el resto de días).
* Causa probable: producción evalúa cada tarea por separado contra los primeros días de su ventana, como decía un texto viejo de este documento (§ «Sugerir a otra persona del mismo rol», ya corregido). Debe calcular la agenda de la persona con todas sus tareas y avisar solo de las que no caben antes de su fecha límite.

### 37.6 Alcance vacío para quien no lo arma

* **Regla vigente (1 Dic 2026, `auth/permissions.ts` › `canEditOpportunityScoping`):** el alcance lo editan Comercial, el administrador del sistema y el **líder que es responsable de alcance de ese negocio**. Un líder que no es el responsable lo ve en solo lectura, sin «Importar alcance» ni «Crear alcance».
* **Antes:** si el alcance todavía estaba vacío, quien no tenía permiso veía la pantalla vacía («0 h · Sin servicios incorporados») sin saber por qué.
* **Ahora:** ve «Todavía no hay alcance. Lo arma {responsable de alcance}. Aquí lo verás cuando lo guarde». También ve que Comercial puede cambiar el responsable con «Reasignar».
* Prototipo: `newbusiness/BacklogScoper.tsx` (`scopeOwnerName`), `newbusiness/NewBusinessView.tsx`.

### 37.7 Un solo lugar para la etapa de HubSpot

Hallazgo del 15 Dic 2026 (Pao): en la Cotización había **tres** lugares para cambiar la etapa del negocio en HubSpot. Por eso Cata hizo lo mismo dos veces y llegó doble correo (§37.3):
1. la ventana de «Sincronizar con HubSpot», con un desplegable por servicio;
2. el desplegable de cada servicio en «Estructura comercial por servicio»;
3. el botón verde «Marcar como ganada 🏆».

**Decisión de Pao (opción B):** queda **un solo desplegable de etapa por servicio, en la tarjeta de HubSpot** (arriba en la Cotización). Reemplaza la ventana de etapas de §35.

> **Ajuste del mismo día (§37.8):** el desplegable sigue siendo único, pero queda **en el renglón de cada servicio**, en la lista «Servicios». La tarjeta de HubSpot pasó a ser una sola línea.

| Dónde | Antes | Ahora |
|---|---|---|
| Tarjeta de HubSpot | Etiqueta con la etapa | **Desplegable de etapa** de cada servicio (solo Comercial y Dirección; los demás ven la etiqueta) |
| «Sincronizar con HubSpot» | Abría una ventana para cambiar etapas | **Solo trae y envía**: lee las etapas de HubSpot y envía los valores de la cotización. Muestra cuántos negocios leyó y cuántas etapas cambiaron. No cambia etapas |
| «Estructura comercial por servicio» | Desplegable de etapa | **Solo la etiqueta**, con candado y la ayuda «La etapa se cambia en la tarjeta de HubSpot, arriba» |
| «Marcar como ganada 🏆» | Botón verde abajo | **Ya no sale si HubSpot está conectado.** Sigue igual en el modo manual sin HubSpot (§12.4) |

**Reglas del desplegable:**
* **Etapas intermedias** (presentación, ajustes, negociación…): se envían directo a HubSpot, sin ventana.
* **«Cierre ganado»** cuando el negocio todavía no está ganado: abre la ventana «Confirmar servicios ganados». Ya viene marcado el servicio elegido y los que ya estaban ganados. Por defecto, los no elegidos se dejan en su etapa. Al confirmar, en un solo paso:
  * los servicios elegidos pasan a «Cierre ganado» en ECO **y** en HubSpot;
  * salen una celebración, una notificación y un correo (§37.3);
  * se habilita «Convertir a Cliente & Proyecto».
  * Si se cancela, no cambia nada.
* **«Cierre ganado» en otro servicio** de un negocio que ya está ganado: se envía directo, sin ventana y sin celebrar otra vez.
* **«Información enviada para facturación»** cuenta como ganado (igual que hoy).
* **«Cierre perdido»:** se envía directo. Si todos los servicios quedan perdidos, el negocio queda «No ganado» (§35.13).
* **Margen sin aprobar:** si la aprobación de Dirección está pendiente, no deja elegir «Cierre ganado» ni «Información enviada para facturación». Avisa: «Falta la aprobación de Dirección…».
* Desde HubSpot sigue igual: si Comercial cambia la etapa allá, ECO lo refleja solo (§35.13), sin avisos dobles.

**Backend:**
* Un solo endpoint para cambiar la etapa de un servicio. Con «Cierre ganado» recibe la lista de servicios ganados y lo que se hace con los demás.
* Guarda la auditoría (origen ECO, quién y cuándo) y marca `won_notified_at` la primera vez.
* El botón «Sincronizar» solo lee y envía: nunca cambia etapas.

Prototipo:
* `newbusiness/NewBusinessView.tsx`: `handleStageChange` y `renderStageControl`. El desplegable está en la tarjeta de HubSpot y la ventana `HubSpotSyncModal` ya no se usa.
* `auth/DevQaRoleSimulator.tsx`: texto de ayuda.

### 37.8 Cotización más simple: siguiente paso, servicios y detalles internos

Hallazgo del 15 Dic 2026 (Pao): la pestaña Cotización tenía demasiados botones y datos repetidos. No quedaba claro qué hacer en cada momento:
* el servicio aparecía dos veces (tarjeta de HubSpot y «Estructura comercial»);
* había tres cajas de totales con la misma cifra;
* se veían códigos técnicos («Deal: hs-deal-…», «v1», «Precio oficial COP»);
* los botones estaban repartidos arriba y abajo.

**Ahora la pestaña tiene tres bloques:**

**1. «Siguiente paso»**, arriba. Dice qué toca ahora y trae **el único botón principal**. Es discreto: **solo se destaca (tarjeta con botón) cuando la persona que lo ve tiene algo que pulsar.** Si no, es una línea gris con un punto de color: «**Por cotizar.** Valor, Sheet y margen; luego «Guardar cotización»». No se muestra «Paso N de M».

| Cómo va el negocio | Paso | Qué dice | Botón |
|---|---|---|---|
| Sin guardar, editando o desactualizada frente al alcance | 1 | «Por cotizar» (línea discreta) | (el de guardar está abajo, junto a los campos) |
| Margen o aprobación pendiente | 1 | «Esperando aprobación de Dirección» y el porqué | «Aprobar cotización», solo para quien puede aprobar |
| Guardada, sin negocios en HubSpot | 2 | **Reemplazado el 16 Dic (§37.15):** un solo módulo «HubSpot · un negocio por servicio» que dice qué va a pasar. Si la empresa no está vinculada, pide vincularla primero | «⟳ Sincronizar con HubSpot» |
| Con negocios creados | 3 | «Esperando respuesta del cliente: cambia la etapa de cada servicio» | — |
| Sin HubSpot (modo manual) | 2 | «Cuando el cliente acepte, márcala como ganada» | «Marcar como ganada 🏆» |
| Ganada | 4 | «¡Ganada! Conviértela en proyecto» | «Convertir a Cliente & Proyecto» |
| Convertida | 4 | «Ya está en operación» | «Ver proyecto» |
| No ganada | — | «No ganado» y el motivo | — |

La columna «Paso» es solo para backend: no se muestra. Quien no es Comercial ni Dirección ve la línea discreta, sin botón.

**2. «Servicios».** Una sola lista con el nombre, el valor y el **desplegable de etapa** de cada servicio (§37.7):
* El estado de HubSpot va **junto al título «Cotización Comercial»** (antes «Cotización Comercial & Pricing Oficial»): punto de color, «HubSpot» ⓘ, empresa, «N de N negocios» y «⟳ Sincronizar con HubSpot». **Cambió el 16 Dic (§37.15):** mientras falten negocios en HubSpot, en vez de esa línea va un solo módulo de HubSpot con el botón «Sincronizar con HubSpot»; la línea vuelve cuando todos los servicios tienen su negocio.
* La modalidad solo se muestra si la propuesta mezcla proyecto y fee.
* Las semanas y el código del negocio de HubSpot salen del renglón.
* **Total:** si no hay fee, una sola línea: «Total de la cotización $X · COP, sin IVA». Con fee siguen las tres cifras (proyectos, fee mensual, valor del contrato). El «Total con IVA 19 %» del Resumen no cambia.

**3. «Detalles internos»:** Sheet de Finanzas, margen, «Requiere aprobación», notas y costos externos.
* **Abierto y obligatorio mientras se llena o se edita la cotización.** Comercial llena el Sheet y el margen antes de guardar, según el uso de Cata.
* **Plegado después de guardar.** El título dice solo «Detalles internos». Se abre con «Ver».
* Quien no puede cotizar ve estos campos inhabilitados.

**Además:**
* **No hay aviso «Solo lectura».** Comercial y Dirección editan todo. Los líderes y los demás niveles ven los campos inhabilitados, y la línea de «Siguiente paso» dice quién la llena («La llena Comercial (Catalina Tejada)»).
* El botón «Convertir a Cliente & Proyecto» de la cabecera no sale en la pestaña Cotización, porque ya está en «Siguiente paso». Sigue saliendo en Resumen y Alcance.
* El mensaje al guardar dice «El siguiente paso está arriba».
* En «Costos externos y licencias», la explicación pasa a un tooltip ⓘ junto al título, en Alcance («Proveedores o freelance…») y en Cotización («Los agrega el líder en Alcance…»).
* Menos texto (15 Dic, pedido de Pao):
  * Quien puede cotizar no ve la barra «Por cotizar»: ya tiene los campos y «Guardar cotización» a la vista. Quien no puede cotizar sigue viendo «Por cotizar. La llena Comercial (nombre).».
  * En edición, «Servicios» va sin subtítulo. En lectura queda «Valor y etapa de cada servicio. La etapa se cambia aquí.».
  * ~~El paso «Crea los negocios en HubSpot» va sin ayuda debajo~~ Reemplazado por el módulo de HubSpot (§37.15), que sí dice qué va a pasar.
  * En el modal «Crear negocios en HubSpot», el aviso de privacidad ya no es una caja fija: es un tooltip ⓘ «Privacidad y separación de datos» junto a «Datos comerciales comunes en HubSpot». La regla no cambia: a HubSpot solo van nombre, empresa, contacto, valor, moneda, pipeline y etapa.
* **Enlaces que se rescatan de producción** (15 Dic, aprobado por Pao): (1) el nombre de la empresa, junto a «HubSpot» en el título, abre la empresa en HubSpot; (2) cada servicio con negocio creado muestra «Ver en HubSpot ↗», que abre ese negocio; (3) la línea de HubSpot dice «Sincronizado hoy, 8:57 p. m.» (o «15 Dic, 8:57 p. m.» si no es de hoy) con la última sincronización, y «Sincronizar con HubSpot» la renueva (16 Dic: se llama igual que en producción, antes «Actualizar»); (4) con la cotización guardada, «Detalles internos» muestra «Abrir planilla ↗» sin tener que abrirlo. Los enlaces usan el portal de HubSpot de la conexión (en el prototipo es un marcador). No se rescatan los fondos de color grandes ni la etapa repetida en pastilla y desplegable. Con «Editar cotización» pasa lo mismo que en la cabecera: va arriba a la derecha, en la línea del título; en panel angosto queda solo el lápiz.
* **Tablet y celular** (15 Dic): los totales y las filas de servicios se acomodan al ancho real del panel, no al de la pantalla. Panel angosto (menos de ~576 px, celular o tablet con menú abierto): los tres totales van uno debajo del otro. Más ancho: tres columnas. Las cifras no se parten («$ 32.456.723» siempre en una línea; «/ mes» puede bajar). En la fila del servicio, valor, vigencia y total estimado van a la izquierda y bajan de línea si no caben.
* **«Ganado» y «No ganado» en la barra** (15 Dic, pedido de Pao: el desplegable de etapa no se entendía como el siguiente paso):
  * Cuando ya existen los negocios en HubSpot, quien puede cotizar ve «¿El cliente respondió?» con dos botones: **«Ganado 🏆»** y **«No ganado»**.
  * «Ganado» va en el **verde lima de Uhura** (`#d4ff4a`, token `uhura.lime` del design system; al pasar el mouse `#c5f03a`) con letra morado oscuro (`#140b24`). «No ganado» queda blanco con borde (16 Dic, pedido por Pao).
  * «Ganado» abre «Confirmar servicios ganados»: todos los servicios vienen marcados y los que se desmarquen pasan a «Cierre perdido». Mismo flujo que §37.7 (un solo festejo y un solo aviso).
  * «No ganado» pide el motivo y las notas, pasa **todos** los servicios a «Cierre perdido» en HubSpot y deja el negocio en «No ganado» con ese motivo. Si solo se perdió una parte, se usa «Ganado» y se desmarcan los perdidos; el modal lo dice.
  * Quien no puede cotizar ve «Esperando respuesta del cliente. Lo marca Comercial (nombre)…».
  * El desplegable de cada servicio sigue, para etapas intermedias (propuesta enviada, negociación). «Cierre ganado» desde ahí sigue abriendo la misma confirmación.
  * Backend: «No ganado» es un solo cambio de etapa para todos los negocios del grupo, con `loss_reason` y `loss_notes` en la oportunidad; se registra en el historial de sincronización como cambio hecho desde ECO.

**Backend:** no cambia el modelo. El paso se calcula con el estado del negocio, `margin_approval.status`, los negocios de HubSpot creados y si hay servicios ganados o un proyecto convertido. Producción debe mostrar **un solo botón principal** según esa tabla.

Prototipo: `newbusiness/NewBusinessView.tsx` (pestaña Cotización: «Siguiente paso», tarjeta de HubSpot en una línea, renglón del servicio, total y `<details>` de detalles internos).

### 37.9 «Nueva tarea» desde Proyecto › Tareas: Project Lead y Seguidores (15 Dic 2026)
Producción ya tiene Project Lead y Seguidores en esta ventana; el prototipo no los mostraba (ponía al líder del proyecto sin que se viera y no dejaba agregar seguidores). Se alinea el prototipo y se fija cómo deben verse.

* **Equipo, en dos líneas** (igual que §34.14): arriba **Project Lead** y **Seguidores**; abajo **Colaborador** y **Rol cotizado**.
* **Project Lead \*:** viene lleno con el **líder del proyecto**, con nombre real y cargo («Paola Monsalve · Product Lead»). Se puede cambiar. Es obligatorio: si falta, «Falta el Project Lead». Ayuda ⓘ: aprueba o devuelve la tarea cuando se entrega.
* **Seguidores (opcional):** un desplegable «Elige quién la sigue…» y cada persona elegida queda debajo como etiqueta con su foto y una ✕ para quitarla. Luego dice «+ Agregar otro seguidor…». No se ofrecen el Project Lead ni el colaborador de la tarea. Ayuda ⓘ: quedan enterados, sin urgencia (no suman horas, no reciben recordatorios de vencimiento, no la entregan; §13.4).
* Al editar una tarea se cargan su Project Lead y sus seguidores.

**Backend:** sin cambios de modelo (`project_lead`, `followers`). Producción: ajustar estilos a los del prototipo (desplegables, etiquetas con foto y orden de los campos).

Prototipo: `projects/ProjectTasksTab.tsx` (formulario de tarea del proyecto).

### 37.10 Bolsa de horas por rol al crear tareas, Matriz por rol y salud (15 Dic 2026)
Decidido por Pao el 15 Dic. Caso: Comercial crea el proyecto con la bolsa general y las horas aprobadas de cada rol (p. ej. Content Creator 30 h, Diseñador gráfico 40 h). Luego Comercial o el líder (p. ej. Diego, con el enlace del proyecto) baja el alcance a tareas y necesita saber cuánto le queda de cada rol.

**1. Medidor en «Nueva tarea» (Proyecto › Tareas)**
* Debajo de Colaborador y Rol cotizado hay un medidor siempre visible que se actualiza mientras se escriben las horas: «Diseñador gráfico · 20 h de 40 h usadas en el proyecto · te quedan 20 h», con una barra.
* Colores: **verde** si hay espacio; **ámbar** si con esta tarea se llega al 90 % o más («Con esta tarea: 36 h de 40 h»); **rojo suave** si se pasa («Esta tarea pasa la bolsa del rol por 2 h (42 h de 40 h). Puedes crearla igual»).
* Rol sin horas aprobadas: rojo suave, «Este rol no tiene horas aprobadas: las N h de esta tarea quedan por fuera de la bolsa. Puedes crearla igual».
* Proyecto sin horas por rol: nota gris, «Este proyecto no tiene horas aprobadas por rol, así que no hay bolsa con qué comparar». No se pinta nada en rojo.
* **Nunca bloquea:** «Crear tarea» sigue activo. Reemplaza el aviso anterior («Aviso de presupuesto del rol»), que solo salía cuando ya se había pasado.
* En el desplegable de rol, cada opción dice «N h aprobadas» (en fee, «al mes») o «sin horas aprobadas».

**2. Qué bolsa se mide**
* La del **proyecto por rol**: la suma de las horas aprobadas de ese rol en todos los entregables. Ya no se mide por entregable.
* Planeado = suma de las horas estimadas de las tareas del rol (sin contar la tarea que se edita).

**3. Fee mensual: la bolsa por rol es POR MES**
* Cada ciclo arranca de cero. En el fee solo cuentan las tareas del ciclo de la tarea (por su `cycle_key` o, si no lo tiene, por su fecha de inicio frente al día de inicio del contrato).
* **Cada mes se vuelven a crear las mismas actividades del alcance inicial** (la plantilla del primer ciclo; ya existe en `generateCycleTasks`). Las tareas creadas en el mes descuentan de la bolsa de ese mes, no de la del contrato.
* El medidor dice «… usadas este mes (Diciembre 2026)».

**4. Exceso: solo en la salud del proyecto, sin notificaciones**
* No se avisa a nadie al crear la tarea.
* Motor de salud: nueva regla **G-A9 (Atención)**, «Horas X % · Avance Y % · Digital Designer pasa su bolsa por 4 h (46 h de 42 h)» o «… tiene N h en tareas sin horas aprobadas». Solo aplica si ninguna otra regla se activó. Si ya hay otro motivo, el exceso va como motivo secundario. En fee se mide el ciclo actual.
* En la lista de Proyectos, el proyecto pasa a amarillo («En riesgo / atención») con la nota del rol.

**5. Matriz Horas por Rol**
* «Horas cotizadas» ahora es la **bolsa aprobada** del rol. Antes era la suma de las tareas, y por eso nunca mostraba exceso.
* Columna nueva **«Horas planeadas»** (suma de las tareas del rol), en rojo si pasa la bolsa.
* Aparecen todos los roles con bolsa, aunque no tengan tareas.
* Rol con tareas u horas pero sin bolsa: etiqueta «Sin horas aprobadas» y estado «Fuera de la bolsa».
* Estado nuevo **«Planeado de más»** (ámbar): las tareas pasan la bolsa aunque todavía no se hayan ejecutado esas horas.
* Si registra horas otra persona: sigue la regla del 19 Nov. Las horas cuentan para el rol cotizado de la tarea y para quien las registró.
  * La persona sale como «no asignado».
  * Si no es de ese rol (ni de un rol afín), sale «Cubre el rol · su rol: Developer». Si ese rol suyo no tiene horas aprobadas en el proyecto, se agrega «(sin horas aprobadas)».
* Fee: la Matriz muestra el mes en curso («Mes: Diciembre 2026»). Si ese mes aún no tiene tareas (contrato por renovar), muestra el último mes con tareas.
* Sin bolsa por rol en el proyecto, las cotizadas se toman de lo planeado (comportamiento anterior).

**6. Actividad de la tarea**
* Si registra horas alguien que no es el colaborador de la tarea, la línea dice «Registró 2,0 h de ejecución · no es el colaborador asignado».

**Backend**
* Sin cambios de modelo: se usan `deliverable.role_budgets`, `task.budgeted_role`, `task.cycle_key` y los registros de tiempo.
* Hay que exponer por proyecto (y en fee, por ciclo) el planeado y la bolsa de cada rol, para el medidor y la Matriz.
* La regla G-A9 se suma al motor de salud.
* El umbral del ámbar (90 %) es un valor de configuración.

Prototipo: `tasks/roleBag.ts` (reglas), `projects/ProjectTasksTab.tsx` (medidor), `ProjectsView.tsx` (Matriz y salud en la lista), `health/projectHealthEngine.ts` (G-A9), `TaskDetailModal.tsx` (actividad).

### 37.11 Carpeta de Drive: del negocio al proyecto y al cliente (15 Dic 2026)
Pedido por Pao el 15 Dic. La carpeta de Drive que se pide al crear el negocio en New Business es donde vive todo. Al principio sirve para bajar el alcance; después, para que Comercial deje los insumos del cliente y el equipo guarde los entregables. Por eso viaja con el proyecto.

**Al crear el negocio (New Business › Nuevo negocio)**
* «Carpeta Google Drive \*» pasa a ser **obligatoria** (decidido por Pao el 15 Dic). Sin un enlace https completo, «Crear negocio» queda desactivado. Si el enlace está incompleto, dice «Pega el enlace completo de la carpeta (empieza por https://)».
* La ayuda del campo explica que, si se gana, la carpeta pasa al proyecto y al cliente.

**Al ganar (Convertir a Cliente & Proyecto)**
* Cada proyecto que nace del negocio hereda `drive_folder_url` del negocio (ya existía en el modelo; ahora se muestra).
* El cliente guarda la carpeta si no tenía una (`client.drive_folder_url`). Si ya tenía, se conserva la suya.
* El historial de proyectos del cliente guarda la carpeta de cada proyecto.

**Proyecto creado a mano (Nuevo proyecto, paso 1)**
* Campo nuevo **«Carpeta de Drive \*»**, obligatorio. En proyectos internos (no facturables) es opcional.
* Si el cliente ya tiene carpeta, viene propuesta y se puede cambiar por la del proyecto.
* Sin un enlace válido (https://…) no deja seguir: «Falta: el enlace de la carpeta de Drive».

**Dónde se ve**
* **Proyecto:** botón **«Ver carpeta»** en la cabecera, junto a «Cronograma cliente». Si el proyecto no tiene carpeta (proyectos viejos o negocios sin enlace), quien puede editar el proyecto ve **«Agregar carpeta»** y pega el enlace ahí mismo.
* **Cliente:** botón **«Ver carpeta»** en la cabecera, con la carpeta del cliente (o la del proyecto más reciente que tenga). En la tabla de proyectos, columna Documentos, cada proyecto con carpeta muestra **«Carpeta»**.

**Backend**
* Campo nuevo `client.drive_folder_url` (texto, opcional).
* `project.drive_folder_url` ya existe: se copia del negocio al convertir, se pide en «Nuevo proyecto» y se edita desde el proyecto.
* Validación: URL https. No se valida que sea de Drive, por si el cliente usa otra carpeta compartida.

Prototipo: `newbusiness/NewOpportunityModal.tsx` (obligatoria al crear el negocio), `NewProjectModal.tsx` (campo), `TaskFlowPrototype.tsx` (conversión y proyecto manual), `ProjectsView.tsx` («Ver carpeta» / «Agregar carpeta»), `ClientDetailView.tsx` (cliente y tabla), `types.ts`.

### 37.12 «Nuevo proyecto» manual: alcance opcional, horas vendidas y horas por rol (15 Dic 2026)
> **Actualizado por §37.14:** el alcance y el líder ya no están en este modal; cada líder arma sus entregables en Proyecto › Tareas. Lo demás de esta sección sigue vigente.

Pedido por Pao el 15 Dic. Comercial crea el proyecto a mano con lo que sabe: el cliente, las horas vendidas y, si las tiene, las horas por rol. El alcance (entregables y tareas) lo puede armar después el líder.

**Paso 2 · Alcance**
* Tarjeta nueva **«Horas aprobadas»**, arriba del alcance:
  * **«Horas vendidas \*»** (en fee: «Horas vendidas al mes»). Obligatoria, salvo en proyectos internos. Es la bolsa del proyecto («Presupuesto · Bolsa cotizada»). Producción ya la pide como «Horas vendidas»; aquí se conserva.
  * **«Horas por rol (opcional)»:** filas con rol (catálogo oficial de roles) y horas, «+ Agregar rol» y quitar. Debajo: «Repartidas 40 de 60 h · sin repartir 20 h». Si la suma pasa las vendidas, sale en rojo y no deja seguir. Tampoco deja un rol repetido.
  * Si se armó alcance: «Usar las del alcance (N h)» llena las horas vendidas y «Tomar las del alcance» llena las horas por rol con lo que suman sus tareas.
* **El alcance es opcional.** El texto dice «Alcance (opcional)… Si no lo tienes, sigue: el líder lo arma después en el proyecto». Si se arma, siguen las reglas de antes: cada tarea con su rol y cada servicio con sus semanas.

**Paso 3 · Fechas**
* Proyecto único sin alcance: **«Semanas de producción \*»** se escribe a mano («Sin alcance: escríbelas tú») y la entrega sale de esas semanas en días hábiles desde el inicio. Se recalcula en «Iniciar proyecto» cuando ya hay alcance.
* El resumen muestra «Horas vendidas: 60 h · 2 roles» y «Alcance: Por definir: lo arma el líder en el proyecto».

**Después de crearlo**
* El proyecto nace «Por iniciar», con su bolsa de horas, sin entregables ni tareas.
* La **bolsa por rol** de §37.10 (medidor al crear tareas, Matriz por rol y salud) usa las horas por rol del proyecto. Probado: «Digital Designer · 0 h de 40 h usadas en el proyecto · te quedan 40 h», en verde, y la Matriz con Digital Designer 40 h y Front-End Dev 20 h.
* **Qué manda:** si el proyecto tiene horas por rol propias, esas son la bolsa (en fee, por mes) y no se suman las de los entregables. Si no tiene, la bolsa es la suma de los entregables, como en §37.10.
* Corrección de paso: cuando el proyecto no tiene entregables, el medidor ya no usa los roles de relleno del entregable «Ejecución General».

**Backend**
* `projects.role_budgets` (lista de `{role_name, quoted_hours}`, opcional). En fee, horas por mes.
* `projects.sold_hours` y `projects.budgeted_hours` = horas vendidas. Sin horas vendidas (internos), las del alcance.
* Crear el proyecto sin entregables ni tareas es válido.

Prototipo: `NewProjectModal.tsx` (pasos 2 y 3), `tasks/roleBag.ts` (`quotedHoursByRole` con la bolsa del proyecto), `projects/ProjectTasksTab.tsx`, `ProjectsView.tsx`, `TaskFlowPrototype.tsx` (`handleAddProject`), `types.ts` (`ProjectSummaryItem.roleBudgets`).

### 37.13 Fee mensual: actividades «Todo el mes» repartidas parejo (15 Dic 2026)
Decidido por Pao el 15 Dic (opción B). En un fee, la mayoría de actividades se trabajan a diario (publicar, gestionar comentarios, pauta). Ponerlas todas al inicio del mes no es real y llena la primera semana de cada persona.

**Dos formas de trabajar una tarea del fee**
* **«Todo el mes»:** la agenda reparte sus horas **parejo** en los días hábiles entre el inicio y la fecha límite. Ejemplo: 30 h del 1 al 31 de enero ≈ 1,6 h por día hábil.
* **«Con fecha»:** algo que se entrega en una fecha (un informe, una campaña). Va como cualquier tarea: en los primeros días con espacio antes de su fecha límite.

**Dónde se marca**
* Las actividades del alcance del fee nacen en **«Todo el mes»**: al ganar el negocio, al crear el proyecto a mano y en cada ciclo nuevo, que copia la marca.
* En «Nueva tarea» y «Editar tarea» de un proyecto fee: «¿Cómo se trabaja en el mes?» con dos opciones, «Todo el mes · se reparte parejo por día hábil» y «Con fecha · se entrega en la fecha límite». Una tarea nueva arranca en «Con fecha».
* Al elegir «Todo el mes», la fecha límite pasa al último día hábil del mes y se muestra «≈ 2,5 h por día durante 12 días hábiles, hasta fin de mes».
* **Ajuste del 16 Dic (pedido por Pao):** «¿Cómo se trabaja en el mes?» va **antes** de horas y fechas, porque decide la fecha límite.
  * «Todo el mes»: la fecha límite queda **fija** en el último día hábil del mes (gris, con la etiqueta «· fin de mes»). Si cambia el inicio, sigue al fin del mes de ese inicio.
  * «Con fecha»: la fecha límite se elige. Al pasar de «Todo el mes» a «Con fecha» vuelve a la de siempre: 5 días hábiles después del inicio.
  * La diferencia en la agenda: con 20 h del 16 al 31 de diciembre, «Todo el mes» pone ≈ 1,8 h cada día hábil; «Con fecha» las pone en los primeros días con espacio antes de la fecha límite.
* No se marca en la cotización: es una decisión de operación del líder.

**Regla de la agenda** (`schedule/personalAgenda.ts`, regla 7)
1. Primero la prioridad, como siempre (Urgente → Alta → Media → Baja).
2. A igual prioridad, las tareas «Todo el mes» reservan su parte de cada día antes que las tareas con fecha. Las tareas con fecha llenan lo que queda hasta el 80 % del día.
3. La parte de cada día = horas que faltan ÷ días hábiles que quedan. Si un día no tiene espacio, esa parte pasa a los días siguientes. Lo que no quepa en ningún día es «no cabe» y se avisa, como hoy.
4. La sobrecarga de la tarjeta «Carga del equipo» se mide en los días en que la agenda ubica cada tarea, no en los primeros días de su ventana (§37.5).

**Comprobado en el prototipo con el fee de Cristar**
* Sara Rivera (Publicación 30 h, Gestión de comentarios 6 h y Informe mensual 8 h con fecha, del 1 al 31 de enero): Publicación queda en 1,6 h por día y el informe se ubica en los primeros días con espacio. 0 alertas.
* Si le entra a Sara otra tarea de 20 h del 4 al 8 de enero, cabe: las tareas «Todo el mes» conservan su parte de cada día y la otra tarea llena el resto. 0 alertas y nada queda «no cabe».

**Backend**
* Campo nuevo `tasks.spread_evenly` (booleano). `true` en las actividades del alcance de un fee; cada ciclo nuevo lo copia.
* La agenda (`GET /api/agenda`, `GET /api/capacity/check`, `GET /api/projects/:id/load-suggestions`) aplica la regla 7.
* Mi Día muestra de la tarea «Todo el mes» solo la parte de hoy.

Prototipo: `schedule/personalAgenda.ts`, `schedule/teamLoadAdvisor.ts`, `CapacityAssignWarning.tsx`, `CapacityView.tsx`, `projects/ProjectTasksTab.tsx`, `NewProjectModal.tsx`, `TaskFlowPrototype.tsx` (conversión del fee), `types.ts` (`TaskItem.spreadEvenly`).

### 37.14 Proyecto manual sin alcance ni líder único: cada líder arma sus entregables en Proyecto › Tareas (16 Dic 2026)
Decidido por Pao el 15 y 16 Dic: «Nuevo proyecto» ya no pide el alcance ni el líder del proyecto. Comercial crea el proyecto con lo que sabe, y cada líder arma sus entregables dentro del proyecto. Un proyecto o un fee puede tener varios líderes (por ejemplo, Esme en un entregable y Diego en otro).

**«Nuevo proyecto» en 2 pasos**
* «1. Proyecto»: cliente, razón social, nombre, responsable de cliente (opcional), tipo, «Interno · no facturable», carpeta de Drive y brief. **Ya no está «Líder del proyecto».**
  * Dos columnas parejas: Cliente | Razón social; Nombre | Responsable de cliente; Tipo de proyecto | Carpeta de Drive; y Brief a todo el ancho.
  * «¿Qué tipo de proyecto es?» es un control de dos partes («Proyecto único» | «Fee mensual») de la altura de un campo. «Interno · no facturable» va en la misma línea del título, a la derecha.
  * Las descripciones de «Proyecto único», «Fee mensual» e «Interno · no facturable» van en un tooltip (ícono «i»). Títulos, opciones y campos usan el mismo tamaño de letra.
* «2. Horas y fechas»: tarjeta «Horas aprobadas» (horas vendidas a la izquierda y horas por rol a la derecha, en dos columnas alineadas), valor, fechas y resumen. Las semanas de producción se escriben a mano y la entrega sale de ellas.
* **«Siguiente» y «Crear proyecto» quedan inactivos** (gris) hasta llenar lo obligatorio. Debajo, en gris, dice qué falta: «Para seguir falta: el nombre del proyecto, el enlace de la carpeta de Drive».
* El resumen dice «Alcance: Lo arma cada líder en Proyecto › Tareas (catálogo o a la medida)».
* El proyecto nace «Por iniciar», **sin entregables ni tareas**. Antes, la pestaña Tareas mostraba un entregable falso «Ejecución General» con horas inventadas (Cot: 50 h); ya no existe.

**Líderes del proyecto**
* El líder de cada tarea es su **Project Lead** (§37.9). Al crear una tarea en un proyecto sin líder, viene quien la crea; al importar del catálogo, quien importa. Se puede cambiar en cada tarea.
* El encabezado del proyecto muestra «Líderes: Esme, Diego» (los Project Lead de sus tareas, sin repetir). Sin tareas: «Líderes: los define cada entregable».
* Los proyectos que nacen en New Business y los que ya tienen líder siguen igual.

**Proyecto › Tareas, sin ventana intermedia y con el mismo inicio de New Business**
* Proyecto vacío: la misma tarjeta de «Alcance» de New Business: «¿Cómo quieres iniciar el alcance?» con **«Importar alcance»** y **«Crear alcance»**.
  * «Importar alcance» muestra ahí mismo el desplegable del catálogo con «Importar» (se activa al elegir un servicio) y «Cancelar». Sus entregables y tareas entran directo al proyecto, con la bolsa por rol de cada entregable y la persona sugerida por capacidad. Luego el líder los pule: renombra, borra, cambia horas o persona.
  * «Crear alcance» abre «Nuevo entregable»; las tareas se crean con «+ Tarea» en cada entregable.
* Proyecto con entregables: botón **«Importar alcance»** en la barra. Abre el mismo desplegable en una franja arriba de los entregables.
* **Barra de Tareas más limpia (16 Dic, pedido por Pao):** en una sola línea, también en celular.
  * Búsqueda «Buscar tarea, rol o persona…».
  * Vistas solo con íconos: «Por entregable», «Kanban» y «Lista». Al pasar el mouse, un tooltip oscuro dice «Vista por entregable», «Vista kanban» o «Vista lista».
  * «Importar alcance» como ícono de libro, con tooltip «Importar alcance» (o «Cerrar importar alcance» si la franja está abierta).
  * Una sola acción principal: **«+ Entregable»**. En celular queda solo el «+».
  * «Bloqueadas» ya no está siempre: aparece solo cuando hay tareas bloqueadas, como ícono de alerta con su número.
* Botón «Iniciar proyecto» del encabezado: ícono de play blanco en un círculo suave (antes verde) y ayuda en español: «Fija la fecha de arranque y programa las fechas de las tareas del equipo».
* **Agrega, nunca borra:** se puede importar varias veces.
* «Nuevo entregable»: «Agrupa tareas. Sus horas son las de las tareas que le crees con «+ Tarea»». La descripción es opcional y se ve en las tarjetas de entregables del Resumen del proyecto.
* Fechas de las tareas importadas:
  * Proyecto «Por iniciar»: sin fechas; «Iniciar proyecto» las programa.
  * Proyecto único ya iniciado: desde hoy (o el inicio, si es futuro) hasta la entrega. Para ubicarlas en sus fases, el líder usa «Ajustar».
  * Fee: en el mes que se está viendo, como «Todo el mes» (§37.13).
* Quien no puede crear tareas ve «Lo arma el líder de cada entregable».
* «Insumos del cliente» no aparece en proyectos internos (no hay cliente que entregue). «Se habilita cuando termine…» aparece en «Nueva tarea» cuando el proyecto ya tiene otra tarea abierta. Ninguna de las dos se quitó.

**Bolsa por rol en «Nueva tarea»**
* Amarillo cuando la tarea llega al 80 % o más de la bolsa del rol. Si la llena, dice: «Con esta tarea: 20 h de 20 h. Usa toda la bolsa del rol este mes (Diciembre 2026): otra tarea de este rol la pasaría. Es una guía; puedes crearla igual.» Si no la llena: «Quedan X h para otras tareas de este rol».
* Las horas no aceptan ceros a la izquierda («020» queda «20»).

**Las horas vendidas de Comercial mandan**
* Si Comercial escribió las horas vendidas al crear el proyecto, el Presupuesto es ese número, aunque lo importado sume otra cosa. Ejemplo: 40 h vendidas y una landing de 27 h dan «Presupuesto 40 h · 27 h asignadas · 13 h disp.».
* Las horas por rol del proyecto siguen mandando sobre las de los entregables (§37.10, §37.12).

**Para backend**
* `projects.lead_id` pasa a ser **opcional** en proyectos creados a mano. Quién ve y gestiona el proyecto sale de los Project Lead de sus tareas (`tasks.project_lead_id`), además de Comercial, el responsable de cliente y los niveles que ya lo ven todo. ⚠ Revisar con Indunova qué permisos de producción dependen hoy del líder del proyecto (iniciar proyecto, revisor por defecto, correos de seguimiento).
* Campo nuevo `projects.sold_hours_fixed` (booleano): `true` cuando Comercial escribió las horas vendidas. Con `true`, `budgeted_hours` = `sold_hours` y no se recalcula con la suma de los entregables.
* Endpoint para importar un servicio del catálogo a un proyecto existente (por ejemplo `POST /api/projects/:id/import-template` con `template_id`): crea sus entregables (con bolsa por rol) y tareas (rol, horas, persona sugerida, Project Lead = quien importa), sin borrar lo que hay, y devuelve el proyecto. Permiso: el de crear tareas (`can(user, 'create', 'tareas')`).
* Un proyecto sin entregables no muestra ninguno por defecto.
* Producción hoy tiene el alcance y el líder dentro de «Nuevo proyecto»: el alcance pasa a la pestaña Tareas y el líder sale del modal.

Prototipo: `NewProjectModal.tsx`, `projects/ProjectScopeImporter.tsx` (nuevo: `scopeFromTemplate` y `ProjectCatalogImportBar`), `projects/ProjectTasksTab.tsx`, `ProjectsView.tsx` (encabezado, Presupuesto y catálogo), `TaskFlowPrototype.tsx`, `types.ts` (`ProjectSummaryItem.soldHoursFixed`).

### 37.15 Negocio que Comercial ya creó en HubSpot: elegirlo en «Nuevo negocio» y no pedir «Unir» (16 Dic 2026)
Caso real (reunión de Pao con Cata, 16 Dic): Lu creó en HubSpot el negocio de 3T Medical antes que en ECO y lo dejó sin valores. Al crear el negocio en ECO, Comercial vinculó la empresa, y en la Cotización igual le tocó «Unir negocio existente» pegando el número. Lo normal sigue igual: Cata crea el negocio cuando le pasan el alcance, y ECO lo crea en HubSpot desde la Cotización. Esto es para cuando alguien se adelanta en HubSpot.

**Tres capas, de la primera a la última**
1. **Llega solo (ya existe, §35.13).** Un negocio creado directamente en HubSpot debería aparecer en New Business como «De HubSpot · sin alcance en ECO». Revisado en producción (Pao, 16 Dic): hay un solo 3T Medical y ya quedó unido a su negocio de HubSpot. No hay duplicado.
2. **«Nuevo negocio» pregunta (nuevo).** Al elegir la empresa de HubSpot, ECO muestra sus negocios **abiertos** (sin «Cierre ganado», «Cierre perdido» ni «Información enviada para facturación»):
   * Título: «Danone S.A. ya tiene un negocio abierto en HubSpot» (o «… 2 negocios abiertos …»), con un tooltip que explica por qué.
   * Cada negocio: «Usar «Danone - Ecommerce Bonafont»» con su etapa, valor («sin valor» si no tiene), responsable y fecha de creación.
   * Última opción: «Es otro negocio · ECO lo crea en HubSpot cuando la cotización esté lista».
   * **Elegir una opción es obligatorio** cuando hay negocios abiertos libres. Mientras no se elija, «Crear negocio» queda inactivo y abajo dice «Elige si es uno de los negocios que ya están en HubSpot».
   * **Nombre del negocio automático:** lo pone ECO («Propuesta Danone S.A.» o el nombre del negocio de HubSpot elegido) y cambia si se cambia la empresa o el negocio, hasta que la persona lo escriba a mano. Antes, al cambiar de empresa se quedaba el de la primera («Danone S.A. · Propuesta GeoTours Colombia»).
   * Al elegir uno, el nombre del negocio toma el de HubSpot (si no lo habían cambiado) y aparece: «Al crear los negocios desde la Cotización, el primer servicio queda en «…». No se crea otro.».
   * Un negocio de HubSpot que ya está en un negocio de ECO sale en gris, «Ya está en ECO», con **«Abrir»**: cierra la ventana y abre ese negocio, para no duplicarlo.
   * Si la empresa no tiene negocios abiertos, la ventana queda como antes.
3. **La Cotización no pide «Unir» (nuevo).**
   * **Sin franja de aviso** (revisado con Pao el 16 Dic: el naranja de alerta, a todo el ancho y en todas las pestañas, parecía un problema y le hablaba también a quien arma el alcance). El dato va donde ya vive HubSpot:
     * Encabezado del negocio: el chip «HubSpot · Ecommerce Bonafont ↗» (nombre sin la empresa delante; abre el negocio en HubSpot). Al pasar el mouse: «Ya existía en HubSpot («…», etapa). Al crear los negocios, el primer servicio queda en este.». Sin negocio pendiente, el chip muestra la empresa («HubSpot · Danone S.A. ↗») y no el código interno (antes «HubSpot: hs-comp-danone»).
     * Cotización, línea de HubSpot junto al título: «1 negocio ya existe: Ecommerce Bonafont» en vez de «Sin negocios».
     * Servicio que lo va a usar (el primero sin negocio y no perdido): «Usará: Ecommerce Bonafont» en vez de «Sin negocio en HubSpot».
     * La franja naranja queda solo para los que llegaron solos desde HubSpot (§35.13), porque ahí sí hay algo que resolver (unirlo o completarlo).
   * **Un solo módulo de HubSpot en la Cotización** (16 Dic, Pao: «hoy se ve como dos módulos y debe ser uno solo, que se entienda que se sincroniza o se crea en HubSpot»):
     * Mientras falten negocios en HubSpot, la línea «HubSpot · empresa · Sin negocios» bajo el título y la barra «Crea los negocios en HubSpot» se reemplazan por **un solo módulo**, igual al de producción: punto naranja, «HubSpot · un negocio por servicio», «Empresa vinculada: GeoTours Colombia ↗ · contacto …» y el botón con ícono de sincronizar **«⟳ Sincronizar con HubSpot»**.
     * El texto dice qué va a pasar: «Sin negocios todavía. Al sincronizar se crea 1 negocio en «Elaboración de propuesta y cotización», con el valor de la cotización.» / «1 de 2 negocios. Falta 1 negocio: al sincronizar se crea.» / si ya existe: «Se usa «Ecommerce Bonafont», que ya existe en HubSpot, y queda con el valor de la cotización. No se crea otro.» (con más servicios: «El primer servicio usa «…». Para los demás se crean 2 negocios.»). Sin empresa vinculada, el botón se apaga y dice «Primero vincula la empresa de HubSpot».
     * Cuando todos los servicios tienen su negocio, el módulo se quita y vuelve la línea corta bajo el título («HubSpot · 1 de 1 negocio(s) · Sincronizado … · ⟳ Sincronizar con HubSpot»).
     * **Una sola palabra: «sincronizar».** El botón se llama «Sincronizar con HubSpot» antes y después de crear los negocios, como en producción. En producción hace las dos cosas: crea los que faltan y trae las etapas de los que existen. La ventana también se llama «Sincronizar con HubSpot» y todos los textos dicen «al sincronizar con HubSpot» (antes «al crear los negocios»).
     * La ventana que abre se llama «Sincronizar con HubSpot», la lista «Servicios para HubSpot», cada tarjeta muestra el nombre que el negocio tiene en HubSpot y el botón dice «Confirmar: usar el negocio existente →».
     * Al confirmar: «✅ Se usó el negocio que ya existía, ahora con el valor de la cotización. El negocio queda «Cotizado».» (o «Se creó 1 negocio en HubSpot (1 por servicio) y se usó el negocio que ya existía…»). Nunca dice «se crearon» de uno que ya estaba.
   * Ventana «Crear negocios en HubSpot»: si la empresa tiene negocios abiertos libres, arriba dice «Danone S.A. ya tiene 2 negocios en HubSpot. En cada servicio elige si usa uno de esos o se crea uno nuevo.», y cada servicio trae **«Negocio en HubSpot: [Crear uno nuevo ▾]»** con la lista de esos negocios. **Reemplaza pegar el número a mano** («Unir negocio existente»).
   * El negocio elegido en «Nuevo negocio» (o el que llegó solo, §35.13) viene marcado en el primer servicio, «(el de este negocio)». Se puede cambiar a otro servicio o a «Crear uno nuevo».
   * Un negocio de HubSpot se ofrece a un solo servicio: si ya lo eligió otro servicio de la ventana, o está unido a otro negocio de ECO, no aparece (regla 1:1:1, §12.1).
   * Cada servicio dice «Usa el que ya existe» o «Se creará en HubSpot», y el botón «Confirmar: 1 nuevo(s) y 1 que ya existe(n) →».
   * Al confirmar, el negocio que ya existía queda en «Elaboración de propuesta y cotización» si venía de una etapa anterior (Cita programada, Reunión presentación…); si ya iba más adelante, conserva su etapa. ECO le escribe el valor del servicio, como a los nuevos. Si ya estaba ganado, el servicio queda ganado.

**Pendiente de decisión ⚠ (Cata / Ana)**
* Si el negocio de HubSpot ya está unido a otro negocio de ECO, hoy no se ofrece. Queda pendiente si se agrega «moverlo aquí» (ligado a la pregunta de varias cotizaciones por negocio, reunión del 16 Dic).

**Para backend**
* Endpoint para listar los negocios de una empresa en HubSpot (por ejemplo `GET /api/hubspot/companies/:id/deals?open=true`), con nombre, etapa, valor, responsable y fecha de creación. Sale de las asociaciones empresa–negocio de HubSpot. Marca los que ya están unidos en ECO (a un negocio por `hubspot_orphan_deal.deal_id` o a un servicio por `hubspot_deal_id`) con el id del negocio de ECO.
* `hubspot_orphan_deal.source` (nuevo): `'webhook'` (llegó solo, §35.13) o `'nuevo_negocio'` (elegido al crear). Con `'nuevo_negocio'` no se muestra como huérfano ni se ofrece «Únelo con un negocio de ECO».
* Crear negocio en ECO con un negocio de HubSpot elegido: se guarda igual que el que llega por webhook (§35.13), con `source = 'nuevo_negocio'`. Si después HubSpot cambia la etapa, el webhook lo encuentra por `deal_id` y lo actualiza; no crea otro.
* «Crear negocios»: por cada servicio, `deal_id` opcional. Con `deal_id`, ECO **actualiza** ese negocio (valor, nombre del servicio si aplica, etapa mínima «Elaboración de propuesta y cotización») en vez de crearlo. Rechazar si ese `deal_id` ya está unido a otro servicio.
* Producción hoy: «Unir negocio existente» por servicio pide pegar el número (#207). Se reemplaza por la lista.

Prototipo: `newbusiness/NewOpportunityModal.tsx` (bloque «… ya tiene un negocio abierto en HubSpot»), `newbusiness/HubSpotCreateDealsModal.tsx` («Negocio en HubSpot» por servicio; la ventana se monta al abrirla), `newbusiness/NewBusinessView.tsx` (chip de HubSpot, línea de la Cotización, «Usará:» y unión del servicio elegido), `newbusiness/hubspotSimulatedData.ts` (`HUBSPOT_SIMULATED_DEALS`, `getOpenHubspotDealsForCompany`, `stageAtLeastInitial`), `types.ts` (`HubSpotOrphanDeal.source`). Para probar: «Nuevo negocio» › Danone S.A. (tiene «Ecommerce Bonafont» sin valor y «Pauta Q1 2027»).

### 37.16 «Guardar cotización» dice qué falta (16 Dic 2026)
Pedido por Pao: al pulsar «Guardar cotización» sin el margen operativo no pasaba nada a la vista. El aviso salía arriba de la página, fuera de la pantalla. Regla general: **siempre que falte algo, el sistema lo dice junto al botón y señala el campo.**
* Junto al botón, en rojo: «No se guardó. Falta el margen operativo (%) de la calculadora.». Si falta más de un dato: «No se guardó. Faltan 3 datos (en rojo):» y la lista.
* Cada campo que falta queda en rojo con su mensaje debajo (margen: «Falta el margen de la calculadora.»; ya existía para valor, meses y enlace de la calculadora).
* La pantalla se mueve hasta el primer campo que falta y lo deja listo para escribir (sin animación si la persona pidió reducir movimiento).
* El aviso se actualiza mientras se corrige y desaparece cuando ya no falta nada.
* Se revisa todo de una vez: valor, modalidad y meses de cada servicio, moneda, enlace de la calculadora, margen y, si se marcó «Requiere aprobación de Dirección», el motivo. Antes se revisaba por partes y solo se veía el primer faltante.
* **Para producción:** aplicar el mismo patrón a los demás formularios con «Guardar» o «Crear» (campos con `aria-invalid`, mensaje junto al botón con `role="alert"`). En «Nuevo negocio» y «Nuevo proyecto» el botón queda inactivo y abajo dice qué falta (§37.14, §37.15).

Prototipo: `newbusiness/NewBusinessView.tsx` (`quoteSaveErrors`, `handleSaveQuote`, campo `nb-margen` y pie de la cotización).

### 37.17 Varios responsables del alcance: cualquiera lo arma (16 Dic 2026)

**Qué pasaba en el prototipo:** si un negocio tenía dos responsables del alcance (por ejemplo «Ana María Giraldo, Paola Monsalve»), ninguno de los dos podía armar el alcance. La regla comparaba el nombre de la persona con el texto completo de los dos nombres, y nunca coincidía. Solo funcionaba con un responsable.

**Regla:** todos los responsables del alcance tienen la misma responsabilidad (`leadUserIds`), así que **cualquiera de ellos puede armar y editar el alcance**. Un líder que no es responsable no puede. Si el negocio no tiene responsable, puede cualquier líder. Comercial puede siempre, como antes.

* **Producción ya funciona bien** (confirmado por Pao el 16 Dic): permite varios responsables y todos pueden armar el alcance. El error era solo del prototipo. **No va ticket.**

Prototipo: `auth/permissions.ts` (`canEditOpportunityScoping`).

### 37.18 «Pedir ajuste de alcance» avisa en la campana (16 Dic 2026)

**Qué pasaba en el prototipo:** cuando Comercial pedía un ajuste de alcance, el aviso amarillo salía en Alcance técnico y la tarea volvía a Mi Día, pero a los responsables del alcance no les llegaba nada a la campana (lo notó Pao cuando Cata pidió un ajuste).

**Regla:** al pulsar «Avisar a los líderes», a **cada responsable del alcance** (todos los de `leadUserIds`, menos quien lo pide) le llega un aviso en la campana:

| Campo | Texto |
|---|---|
| Título | «Catalina Tejada pide ajustar el alcance de {negocio}» |
| Detalle | «{nota de Comercial}». Edita los servicios y vuelve a «Marcar alcance listo» para avisar a Comercial. |
| Al hacer clic | Abre el negocio en la pestaña **Alcance** |

* La ventana para pedir el ajuste y el mensaje de confirmación dicen que el aviso llega a la campana y a Mi Día.
* **Ya se le había pedido a Indunova** en §31 y §31.3 (19 Nov: «Pedir ajuste de alcance → notificación obligatoria a todos los líderes del alcance») y en §34.1 (solo Comercial lo pide). El prototipo no tenía el aviso; ahora sí.
* **Producción hoy:** «Pedir ajuste de alcance» no existe (Pao, 16 Dic). **Va en el ticket de mejora** completo: botón, nota obligatoria, el alcance vuelve a «en elaboración», tarea en Mi Día y este aviso.

**Y al revés: «Marcar alcance listo» avisa a Comercial** (16 Dic, Pao: «¿y cuando vuelva a marcarse listo, avisa a Comercial?»). Antes solo salía el mensaje verde en pantalla de quien lo marcaba.

| Cuándo | Título | Detalle |
|---|---|---|
| Primera vez | «Alcance listo para cotizar: {negocio}» | «Paola Monsalve marcó el alcance listo (42 h). Ya puedes cotizar.» |
| Otra vez (tras un ajuste o un cambio) | «Alcance actualizado: {negocio}» | «Paola Monsalve volvió a marcar el alcance listo (se agregó X · se quitó Y · 42 h → 50 h). Revisa y ajusta la cotización.» Si no cambió nada: «… sin cambios en los servicios». |

* Le llega al responsable comercial del negocio (si hay varios, a todos). Si no tiene, a todo Comercial. Quien marca listo no recibe su propio aviso.
* **Producción ya avisa a Comercial la primera vez** (§33, «la notificación le llegó a Comercial»). Lo nuevo es el aviso «Alcance actualizado» cuando se vuelve a marcar listo, con lo que cambió; va junto con «Pedir ajuste de alcance».
* Al hacer clic abre la **Cotización** del negocio.

Prototipo: `sections/TaskFlowPrototype.tsx` (`onUpdateOpportunity` de New Business), `types.ts` (`OperationalAlert.opportunityTab`), `newbusiness/NewBusinessView.tsx` (`handleRequestScopeChange`).

### 37.19 Lista de New Business: una sola barra con filtros por etapa e íconos (16 Dic 2026)

Pedido por Pao: «así como prototipamos la visual de Proyectos (la barra de Tareas, §37.14), mejora esta con íconos».

| Antes | Ahora |
|---|---|
| Dos módulos: una línea de conteos («0 por dimensionar · 0 en scoping…») y otra con búsqueda, filtros «Todas / En Scoping / Ganadas» y «Tabla / Tarjetas» en texto | **Una sola barra:** búsqueda «Buscar empresa, negocio o contacto…», vistas como íconos (tabla y tarjetas, con tooltip) y debajo **cuatro filtros con ícono y número**: **Abiertos |** En alcance · Ganados · No ganados. Una raya separa «Abiertos» (reúne todo lo abierto) de los demás, para que no parezca una etapa más. Los conteos ya son los filtros. Simplificado con Pao el 16 Dic: se quitaron «Por dimensionar» (quedó dentro de «En alcance»; la columna Estado dice cuál es), «Esperando respuesta» (se ve en «Abiertos») y «Todos» (lo reemplaza la búsqueda). |
| Se veían todos los negocios | **Por defecto, «Abiertos»** (Pao: «si no, vamos a ver una lista muy grande»): todo lo que aún pide algo (falta el alcance, se cotiza, espera respuesta del cliente o está ganado y falta convertirlo en proyecto). Los no ganados, archivados y ganados ya convertidos se ven con su filtro. **La búsqueda mira todos los negocios**, también los cerrados, sin importar el filtro (mientras se busca, ningún filtro se ve elegido y dice «Buscando en todos los negocios, también los cerrados»). Si un filtro no tiene resultados, dice «Puede estar en otra etapa o ya cerrado. Para encontrar uno en particular, búscalo arriba» y trae «Ver abiertos». |
| «Todas / En Scoping / Ganadas» («En Scoping» mostraba todo lo no ganado) | Cada filtro es exacto: Abiertos = todo menos `lost`, `archived` y ganados ya convertidos en proyecto; En alcance (antes «En scoping») = `discovery` + `quoting` + `internal_review`; Ganados = `won` + `partial_won`; No ganados = `lost` + `archived`. Cada uno se explica al pasar el mouse. |
| Filtro elegido en morado sólido, igual a un botón | **Regla global:** el filtro elegido va con fondo suave, texto y borde morado, nunca como botón de acción (`ai-context.md` › Filtros). Se aplicó también a los filtros de estado de tareas, «Principal» de contactos e impuestos del cliente, origen del retrabajo, costos externos y el perfil del equipo. |
| «Ganada», «Perdida», «¡Ganada! Conviértela», «Marcar como No Ganada» (restos de «oportunidad») | Todo en masculino, porque es «negocio» (#209): «Ganado», «No ganado», «¡Ganado! Conviértelo en proyecto», «Marcar como ganado 🏆», «Marcar como no ganado». |
| «QA · Webhook HubSpot» y «¿Cómo funciona?» como botones con texto | Íconos con tooltip junto a «+ Nuevo negocio». El de QA es solo del prototipo. |
| «Plazo del alcance: ~36 h hábiles» en la línea de conteos | Junto a la descripción, bajo el título. |
| «¿Cómo funciona?» con términos técnicos (`QuoteProposal`, «SOW & Gates») | Cuatro pasos en palabras simples: negocio y brief, alcance, cotización y HubSpot, ganado y proyecto. |

* En celular los filtros se deslizan de lado.

Prototipo: `newbusiness/NewBusinessView.tsx` (lista de negocios, `statusFilter`, `isOppInProgress`); regla de filtros en `ai-context.md`, aplicada en `BoardView.tsx`, `CreateClientModal.tsx`, `EditClientModal.tsx`, `TaskDetailModal.tsx`, `copilot/TeamHumanProfileModal.tsx` y `newbusiness/ExternalResourcesEditor.tsx`.

## 38. Acuerdo del 80 % con Ana: qué medir desde enero para revisarlo en marzo de 2027 (16 Dic 2026)

Acuerdo de Ana (Dirección) del 3 Dic 2026, con copia a Laura (Administración). Hasta ahora no estaba documentado.

### 38.1 El acuerdo
* ECO arranca planeando al **80 %** de la jornada (§34.29). Al equipo se le comunica su jornada de 8 h, y no es un tope: si alguien termina antes, adelanta tareas (Mi Día le muestra las próximas).
* **A finales de marzo de 2027** se revisa con tres meses de datos (enero, febrero y marzo). Se sube a **85 %** si se cumplen **las dos** condiciones:
  1. **Entregas a tiempo:** al menos el **85 % de las tareas** se entrega en la fecha que calculó ECO.
  2. **Tiempo de gestión:** el tiempo que no va a tareas (correos, reuniones) queda **por debajo del 15 %** del tiempo registrado.
* Pasar a 85 % es cambiar **un solo valor de configuración** (`PLANNING_RATIO`, §34.18 y §34.29). No se toca código.
* Enero de 2027 es además el mes de ensayo de los indicadores de rentabilidad (ORBIT_PRODUCT_STATUS §35.7).

### 38.2 Qué tiene que medir producción desde el 1 de enero de 2027

**1. Entregas a tiempo**

| Qué | Regla |
|---|---|
| Fecha que calculó ECO | La fecha límite que ECO le puso a la tarea al programarla («Iniciar proyecto» o al crearla). Se guarda aparte de la fecha límite vigente (por ejemplo `tasks.eco_due_date`), porque si alguien mueve la fecha a mano, el indicador debe seguir comparando con la que calculó ECO. Si producción ya guarda una fecha parecida, se usa esa. |
| Tarea entregada a tiempo | Pasó a entregada (o a aprobada, si no tiene revisión) **ese día o antes**. |
| Qué tareas cuentan | Las que se entregaron en el mes, en proyectos de clientes. No cuentan las de proyectos internos ni las canceladas. |
| Indicador | Tareas a tiempo ÷ tareas que cuentan, por mes y acumulado. Meta: **85 %**. |

**2. Tiempo de gestión**

| Qué | Regla |
|---|---|
| Dónde se carga | Ana pidió que el tiempo de gestión (correos, reuniones) se cargue a los **proyectos internos** (§31.3). **Cuentan como gestión** (Ana, confirmado por Pao el 16 Dic): las reuniones de equipo en «Rituales del equipo» (§37.2), lo **administrativo** (Administrativo, Finanzas, RR. HH.; en producción hoy «Gerencia UHURA») e **«Innovación y retos»**. |
| Indicador | Horas registradas en los proyectos internos de gestión ÷ horas registradas en total, por mes, por persona y para todo el equipo. Meta: **menos del 15 %**. |
| No cuentan | «New Business · Prospección» (en producción hoy «APOYO NEW BUSINESS»), que es trabajo comercial, y los seguimientos de un cliente, que se cargan al proyecto de ese cliente («Gestión y seguimiento con el cliente», §31.3). ⚠ Si Ana dice otra cosa, se ajusta. |
| Antes del 1 Ene 2027 | Producción todavía no tiene el proyecto interno «Rituales del equipo» ni «Innovación y retos» (revisado el 16 Dic). Hay que crearlos para que el tiempo se cargue ahí desde enero. |

**3. Costo de la holgura (pedido de Ana para Dirección y Finanzas)**

| Qué | Regla |
|---|---|
| Qué muestra | Cada mes, en Dirección y Finanzas, **cuánto cuesta planear al 80 % en vez de al 85 %**: las horas que quedan sin planear por esa diferencia, valoradas al costo por hora de cada persona. |
| Cálculo propuesto | Por persona: capacidad neta del mes (sin festivos ni ausencias) × (85 % − 80 %) × costo por hora (costo mensual ÷ 150 h, §34.33). Se suma para todo el equipo. Con 176 h al mes, son unas 8,8 h por persona. |
| ⚠ Por confirmar con Ana | Que ese sea el cálculo que espera. |
| Quién lo ve | Los mismos que hoy ven Dirección y Finanzas. El costo por persona solo con el permiso de salarios (§34.33). |

### 38.3 Para backend
* Guardar la fecha que calculó ECO en cada tarea desde el 1 Ene 2027 (o confirmar qué campo de producción ya la tiene).
* Exponer los tres indicadores por mes (enero, febrero y marzo de 2027), para la revisión del 23 Mar 2027.
* No hace falta pantalla nueva para los dos primeros: basta con poder consultarlos (por ejemplo, un reporte en Dirección y Finanzas o un export). El costo de la holgura sí va en Dirección y Finanzas, como pidió Ana.
* Este acuerdo todavía no está en el prototipo. Es solo documentación.

## 39. Líderes, Dirección y Comercial arman cualquier proyecto, y «Agregar carpeta» para todos menos colaboradores (18 Dic 2026)

Decidido por Pao el 18 Dic, el día del lanzamiento: Catalina Tejada (Comercial) no podía agregar la carpeta de Drive en Yamaha, y ni ella ni Camilo Vélez (líder) podían crear entregables ni plantillas para montar los proyectos de 2027. Precisa §37.11, cambia lo que quedó de #145 y la matriz de `ORBIT_PRODUCT_STATUS.md` §10.5. En el portal: comentario en #236, comentario en #145 y ticket urgente de permisos (18 Dic).

### 39.1 Qué pueden hacer Líder, Dirección, Comercial y Admin de sistema

Los cuatro niveles, en **cualquier proyecto** (no solo los de «su equipo»). **Ajuste del 22 Dic (§39.4):** los líderes ven, guardan y eliminan solo en los proyectos donde son responsables; Comercial, en todos los de clientes.

| Acción | Líder | Dirección | Comercial | Admin |
|---|---|---|---|---|
| Ver todos los proyectos | ✅ (antes: su equipo) | ✅ | ✅ | ✅ |
| **Editar proyecto** (nombre, fechas, líder, ajustar arranque o cronograma, cerrar, archivar) | ✅ (antes: su equipo) | ✅ (antes: no) | ✅ (antes: no) | ✅ |
| **Eliminar proyecto** (con confirmación) | ✅ | ✅ | ✅ | ✅ |
| Fee: generar las tareas del mes y pasar horas no usadas | ✅ | ✅ | ✅ | ✅ |
| **Crear, editar y eliminar entregables** | ✅ | ✅ | ✅ | ✅ |
| **Crear, editar, reasignar y eliminar tareas** | ✅ | ✅ | ✅ (antes no reasignaba, #145) | ✅ |
| Dependencias e insumos del cliente | ✅ | ✅ | ✅ | ✅ |
| **Crear y editar plantillas de servicio** | ✅ (antes: solo el Product Lead) | ✅ (antes: no) | ✅ (antes: no) | ✅ |

* Eliminar una plantilla de servicio sigue siendo de Admin de sistema.
* Relación con clientes, Administrativa y Colaborador no cambian.

En la matriz: `leader › proyectos/tareas` pasan a alcance `all`; `executive › proyectos/tareas` y `commercial › proyectos` pasan a `view, create, edit`; las plantillas (`plantillas-producto`) las crean y editan los cuatro niveles.

### 39.2 Quién ve «Agregar carpeta»

* «Agregar carpeta» (proyecto sin carpeta de Drive, §37.11) lo ven y lo usan **todos menos los colaboradores**: Comercial, Relación con clientes, líderes, Administrativa, Dirección y admin de sistema.
* Antes dependía de poder editar el proyecto.
* «Ver carpeta» no cambia: lo ve todo el que ve el proyecto.

### 39.3 Para backend

* Proyectos y tareas: `edit` y eliminar para `leader`, `executive`, `commercial` y `system_admin` en **todos** los proyectos, con las mismas validaciones de hoy (estado del proyecto, ciclo cerrado, confirmación al eliminar).
* Reasignar el responsable, el Project Lead o los seguidores de una tarea: permitido a esos cuatro niveles.
* Plantillas de servicio: crear y editar para esos cuatro niveles; eliminar solo `system_admin`.
* Guardar `project.drive_folder_url` desde el proyecto: permitido a todo nivel de acceso menos `collaborator` y `pending`.
* Ingreso: el bloqueo por intentos fallidos («Account locked») es por usuario; un admin de sistema debe poder desbloquear a una persona desde su perfil.

Prototipo: `auth/permissions.ts` (matriz y `canEditMasterCatalog`), `ProjectsView.tsx` (`canAddDriveFolder`) y `deletePermissions.ts` (comité operativo).

### 39.4 Acceso al proyecto completo o solo a la tarea (22 Dic 2026)

Acordado por Pao con Dirección el 21 Dic. Reemplaza la primera versión de esta sección (21 Dic), en la que tener una tarea abría todo el proyecto, y lo de 39.1 para los líderes. Publicado en #238 el 22 Dic.

Funciona como Drive: se comparte la carpeta o solo un archivo.

| Acceso | Quién lo tiene | Qué ve |
|---|---|---|
| **Proyecto completo** | Las personas de «Responsables del proyecto», el Responsable de cliente y Dirección | Todo el proyecto |
| **Solo la tarea** | Quien la hace, la lidera, la revisa, la sigue o la creó, y no es responsable del proyecto | Esa tarea, no el resto del proyecto |

**Por nivel de acceso**

| Nivel | Ve completos | Guarda y elimina (proyecto, entregables y tareas), reasigna |
|---|---|---|
| Dirección y Admin de sistema | Todos | En todos |
| Comercial | Todos los de clientes. Los internos, solo si es responsable | En esos mismos |
| Líderes | Donde son responsables | En esos mismos |
| Relación con clientes | Donde es Responsable de cliente o responsable del proyecto | En esos mismos |
| Administrativa | Todos, en solo lectura (no cambia) | No |
| Colaboradores | Donde son responsables, en solo lectura | Sus tareas, como antes |

**Campo «Responsables del proyecto»**
* Varias personas activas de cualquier nivel. Obligatorio: al menos una.
* Está en **Nuevo proyecto** (paso 1) y en **Editar proyecto**. En Editar reemplaza «Líder del Proyecto» y «Otros líderes del proyecto».
* Quien crea el proyecto queda incluido y no se puede quitar al crear. Después, en Editar, sí.
* Si alguien se quita a sí mismo y va a perder el acceso, ECO le avisa antes de guardar.
* Da acceso; lo que la persona puede hacer adentro depende de su nivel.
* No cambia quién revisa: «Revisa por defecto» y el Project Lead de cada tarea siguen igual.

**Al ganar un negocio:** los responsables del alcance entran como «Responsables del proyecto». El responsable del cliente pasa como «Responsable de cliente» (§34).

**Con acceso solo a la tarea**
* La tarea se abre desde Mi Día, Tareas, el buscador o una notificación. El nombre del proyecto sale como texto, sin enlace.
* El proyecto no sale en Proyectos. Sus otras tareas no salen en Tareas ni en el buscador.
* Un líder puede editar las tareas donde está. Solo las elimina si es responsable del proyecto, o si la creó y aún no tiene horas ni está entregada.

**Dar acceso a alguien en un proyecto en curso:** Proyecto › ⋮ › Editar proyecto › «Responsables del proyecto» › marcar a la persona (§54.2). Lo hace cualquier responsable que pueda editar, Comercial, Dirección o un Admin de sistema. Sirve igual para un proyecto que nació de un negocio ganado.

**Reconciliación con producción (#238, versión orbit-00169-gqv, 22 Dic):** producción tiene la regla anterior: tener una tarea o estar en «Equipo asignado» abre el proyecto. Falta pasarla a esta. Se conserva lo que Indunova ya hizo:
* Lo ajeno no sale en Proyectos, búsqueda, Tablero, Dirección y Finanzas ni el Muro, y el enlace directo responde que no existe.
* Si el proyecto no tiene Responsable de cliente, se toma el del cliente.
* No se registran horas en proyectos o tareas sin acceso.
* Las casillas de «Líder del proyecto» en Editar pasan a ser «Responsables del proyecto».
* Laura Salazar es Admin de sistema: crea y edita proyectos y tareas. El prototipo la tenía como Administrativa; ya quedó igual que producción.

**Proyectos internos:** los ven sus responsables, Dirección, Admin de sistema y Administrativa. No hace falta la casilla «Proyecto privado» de #243.

**Antes de activarlo en producción:** agregar como responsables a los líderes que hoy lideran tareas en cada proyecto, para que nadie pierda el acceso a los fees que arrancan el 4 de enero de 2027.

**Para backend**
* Proyecto: `responsibles` (lista de usuarios, mínimo uno). Reemplaza `co_leads`. Al crear, agregar siempre a quien crea.
* Listados y detalle de proyectos: aplicar la tabla por nivel. Abrir por enlace un proyecto sin acceso: 404.
* Tareas (listado, detalle y buscador): devolver las de los proyectos con acceso completo más aquellas donde la persona está.
* Ficha del cliente y directorio de Clientes: listar y contar (total, activos, valor vendido, margen) solo los proyectos que la persona puede ver. Si la cuenta tiene proyectos pero ninguno es suyo: «No eres responsable de ningún proyecto de esta cuenta».
* Al guardar o eliminar sin acceso: 403 con «Solo puedes cambiar proyectos donde eres responsable».
* Validarlo en la API, no solo ocultar los botones.
* «Responsable de cliente»: mostrar solo personas activas de Comercial y Relación con clientes, sin usuarios de prueba ni de Indunova (#231). «Responsable comercial» (New Business) incluye también a **Dirección**, y pueden ser varias personas (reunión del 28 Dic 2026).

Prototipo: `auth/permissions.ts` (`belongsToProject`, `isInTask`, `canViewProject`, `canManageProject` y `canViewTask`), `types.ts` (`responsibleNames`), `projects/ProjectResponsiblesField.tsx`, `NewProjectModal.tsx`, `ProjectsView.tsx`, `TaskDetailModal.tsx`, `deletePermissions.ts`, `auth/taskVisibility.ts`, `clientMetrics.ts` (`canSee`), `ClientsView.tsx`, `ClientDetailView.tsx` y `TaskFlowPrototype.tsx` (`visibleProjects`, `visibleTasks` y `canSeeProject`).

---

## 40. Horas por agendar en la Matriz y lista de tareas sin círculo (22 Dic 2026)

### 40.1 Matriz Horas por Rol: «Horas planeadas» y «Por agendar»

Pedido por Pao al revisar ECO-140: en la Matriz no se ve si queda espacio para agendar más tareas. **El objetivo de la pestaña no cambia** (cotizado frente a ejecutado) y ninguna columna se quita.

| Tabla | Columnas |
|---|---|
| Consolidado de Horas por Rol | Cotizadas · Planeadas · **Por agendar** · Ejecutadas · Desviación · Asignado · Salud |
| Consolidado de Horas por Servicio | Cotizadas · **Planeadas** · **Por agendar** · Ejecutadas · Desviación · Avance · Estado |

* **Planeadas** = suma de las horas de las tareas. **Por agendar** = cotizadas − planeadas.
* Verde si queda espacio, gris en 0 y rojo con signo menos si las tareas pasan lo cotizado. No bloquea ni avisa a nadie.
* **Total del proyecto** = horas vendidas − planeadas. Es el mismo número que «N h por agendar» en «Horas vendidas» del encabezado (§53).
* **Cotizadas por entregable:** sus horas aprobadas. Si no tiene, la suma de sus tareas (como en #242).
* **Sin horas aprobadas** en el entregable, o por rol en el proyecto, «Por agendar» muestra «—»: no hay con qué comparar. El espacio se ve en el total.
* Un entregable con horas aprobadas y sin tareas también sale, con todo su espacio por agendar.
* **Fee mensual:** todo es del mes que se está viendo. Con «todos los meses», «Por agendar» muestra «—».
* Las **horas no facturables** (#243) no entran en estas columnas: van aparte.

Prototipo: `tasks/roleBag.ts` (`serviceHoursRows`) y `ProjectsView.tsx` (`rolesBreakdown`, `serviceRows` y `ToScheduleHours`).

### 40.2 Lista de tareas sin círculo

* Proyecto › Tareas ya no tiene el círculo a la izquierda. El estado se cambia con el desplegable de la fila o dentro de la tarea.
* El nombre de la tarea es un botón: abre el detalle, también con el teclado.
* En producción, quitarlo también de Tareas › Mis tareas y Siguiendo: quien solo sigue una tarea no la completa.

Prototipo: `projects/ProjectTasksTab.tsx`.

### 40.3 Qué ve quien solo tiene una tarea (aclara §39.4)

Probado por Pao en producción el 22 Dic con una colaboradora.

| Relación con la tarea | Dónde la ve | ¿Ve el proyecto? |
|---|---|---|
| Colaborador (la hace), Project Lead o revisor | Mi Día y Tareas › Mis tareas | No |
| Seguidor | Tareas › Siguiendo, sin urgencia | No |
| Ninguna | No la ve ni la puede abrir | No |
| Responsable del proyecto | Todas las del proyecto | Sí, completo |

* «No ve el proyecto» incluye la lista de las demás tareas y los **indicadores**: presupuesto, horas ejecutadas, avance, salud, equipo y Matriz.
* **Producción:** la regla quedó entregada el 22 Dic en la noche (#238, versión orbit-00172-527). Falta validarla con los usuarios del equipo.
* **Diferencia por corregir en producción:** un Colaborador puesto como responsable puede iniciar el proyecto y eliminar tareas. Debe ser solo lectura (§39.4).

### 40.4 Gestión comercial como horas no facturables del fee

* Va **dentro del proyecto del cliente**, como horas no facturables por rol (#243). No se crea un proyecto aparte por cliente.
* Los proyectos «Gestión comercial» ya creados se pasan **una sola vez** al fee de su cliente: un entregable más, «Gestión comercial», con sus tareas, sin horas cotizadas ni vendidas, y sus horas como no facturables del rol Comercial, por mes. Cuando todo está en su sitio, el proyecto aparte se **elimina** (no tiene horas registradas ni facturas).
* Conviene hacerlo antes de que tengan horas registradas (los fees arrancan el 4 de enero de 2027).
* Si el cliente tiene varios fees, cada gestión comercial va en el fee al que corresponde. Danone, definido por Pao el 23 Dic: ECO-150 → ECO-131, ECO-151 → ECO-140 y ECO-152 → ECO-141. Cristar: ECO-154 → ECO-134 (Fee Creatividad 2027). Yamaha Servicios Financieros: ECO-153 → ECO-133, su único proyecto.

### 40.5 Cambiar la bolsa de horas con el proyecto en curso (propuesta, por confirmar en producción)

> **29 Dic 2026:** el prototipo ya la cambia desde «Editar proyecto» y respeta los meses cerrados (§54.3). Siguen como propuesta: elegir «el próximo mes», el historial con motivo y editar las horas por rol.

* En **Editar proyecto** se cambian las horas vendidas, las horas por rol y las no facturables, en cualquier momento. Lo hace quien puede editar el proyecto (§39.4).
* **Fee:** se elige desde qué mes aplica («este mes» o «el próximo»). Los meses cerrados no cambian.
* **Historial:** quién la cambió, cuándo, de cuánto a cuánto y el motivo.
* Si la bolsa nueva queda por debajo de lo ya planeado, ECO lo dice y deja guardar.
* Las tareas ya creadas no cambian de horas.
---

## 41. Incidencias del equipo al usar ECO (23 Dic 2026)

Reportadas por Diego, Laura Salazar y Pao en producción.

### 41.1 Nueva tarea: no perder lo escrito

* Clic por fuera, la X o «Cancelar» con algo escrito: ECO pregunta «¿Salir sin crear la tarea?», con «Seguir editando» y «Salir sin crear». Al editar: «¿Salir sin guardar los cambios?».
* Sin cambios, cierra de una vez.

Prototipo: `ui/useDiscardGuard.tsx`, `NewTaskModal.tsx` y `projects/ProjectTasksTab.tsx`.

### 41.2 Rol «Asistente Administrativa»

* Entra al catálogo de roles, con los demás. Sale en todas las listas de rol: Servicios, alcance, horas por rol de Nuevo proyecto, tareas, perfil y Matriz.
* Es el rol de Laura Salazar. Su nivel de acceso no cambia (Admin de sistema).

Prototipo: `types.ts` (`STANDARD_UHURA_ROLES`).

### 41.3 Proyectos no facturables: sin «vendido» ni «cotizado»

En «Interno · no facturable», proyecto único o fee:

| Donde dice | Debe decir |
|---|---|
| Horas vendidas, Horas cotizadas, Presupuesto | Horas estimadas |
| Ejecución, Horas ejecutadas | Horas cargadas |
| Rol cotizado | Rol |

* **Estimadas** = lo que se planea. **Cargadas** = lo que el equipo registró. Son dos números distintos, por eso llevan dos nombres.
* Aplica en Nuevo proyecto, **Editar proyecto**, el encabezado del proyecto, la Matriz y las tareas. Tampoco pide ni muestra valor (#242), entidad fiscal ni la tarjeta «Facturación».
* **Editar un fee facturable** dice «Horas vendidas al mes», igual que al crearlo. Las horas por rol también se editan ahí (§40.5).

Prototipo: `NewProjectModal.tsx`, `ProjectsView.tsx`, `NewTaskModal.tsx` y `projects/ProjectTasksTab.tsx`.

### 41.4 «Se habilita cuando termine otra tarea»

* Al crear una tarea sale como un enlace, cerrado. Al pulsarlo se abre el desplegable «Elige la tarea que debe terminar antes…», sin ninguna elegida.
* Cada tarea elegida se quita con su X. «Quitar» las borra todas y vuelve a cerrar el campo.
* Cambia §34.21: en fee ya no empieza abierto.

Prototipo: `tasks/DependsOnPicker.tsx`.

### 41.5 Nuevo proyecto: razón social con nombre y NIT

* Al elegir el cliente queda puesta su razón social principal, con su nombre y su NIT: «Uhura Group S.A.S. · NIT 901.882.341-0». No se escribe «La principal del cliente».
* Si tiene varias, salen todas con el mismo formato y la principal dice «(principal)».
* Sin NIT: «{Razón social} · NIT por completar». Sin razones sociales: «Este cliente no tiene razón social».

Prototipo: `NewProjectModal.tsx`.

### 41.6 Avisos de revisión

* Nadie recibe avisos de lo que hace él mismo. Si quien entrega es también quien revisa, no hay aviso.
* Todo aviso de una tarea abre **esa tarea**, no una pantalla de aprobaciones.

Prototipo: `TaskFlowPrototype.tsx` (aviso al entregar).

### 41.7 Archivar y reactivar clientes

En producción existe el filtro «Archivados», pero no hay cómo archivar un cliente ni cómo reactivarlo (revisado el 23 Dic).

| | Archivar | Reactivar |
|---|---|---|
| Dónde | Ficha del cliente y menú «⋯» de la tarjeta | Ficha del cliente, menú «⋯» y «Cuentas archivadas» |
| Qué pasa | Sale de la lista, del conteo y de los selectores de Nuevo proyecto y Nueva tarea | Vuelve como «Activo», con todo su historial |

* **No borra nada:** proyectos, horas, facturas, razones sociales, NIT y contactos se conservan. La ficha se puede abrir en lectura desde «Archivados».
* **Con proyectos sin cerrar no se archiva:** ECO dice cuántos faltan por cerrar o archivar. Cuenta todos, también los que la persona no ve.
* **Quién:** Dirección, Comercial y admin de sistema. El cliente interno UHURA no se archiva.
* **Negocio ganado de un cliente archivado:** al convertirlo en proyecto, el cliente se reactiva solo.
* «Archivado» sale del desplegable de «Editar cuenta»: hay un solo camino, el que revisa los proyectos.
* Backend: `status` del cliente (`active`, `paused`, `archived`), guardar quién y cuándo, y validar los proyectos en la API. No se pide un «Eliminar».

Prototipo: `ClientArchiveDialog.tsx`, `ClientsView.tsx`, `ClientDetailView.tsx` y `auth/permissions.ts` (`canArchiveClient`).

### 41.8 Integraciones: calendario del equipo y «Por conciliar» (pedido a producción; no está en el prototipo)

**Google Calendar · Ausencias del equipo** (complementa §20)
* «¿A quién corresponde?» muestra solo personas activas del Directorio, más la opción **Todo el equipo**.
* Una reunión o capacitación de varias personas no es una ausencia (§37.2). Descuenta de la capacidad solo las **horas reales del evento**, no las 8 h del día.
* Si esa reunión ya existe como tarea de ECO con «Todo el equipo», el evento se ignora, para no descontar dos veces.
* ⚠ Propuesta sin confirmar: un título que no es vacaciones, incapacidad, permiso ni medio día no descuenta nada hasta que alguien lo confirme. Hoy sigue vigente §20.2 (8 h).

**Alegra · Por conciliar**
* Botón **«No va en ECO»** en cada NIT y en cada factura, con opción de deshacer. Sale de la lista y del conteo. La factura sigue sumando en lo facturado de la empresa.

### 41.9 Timer y tiempo registrado

**El reloj no se atrasa**
* El reloj en pantalla se calcula con la hora real: `acumulado + (ahora − inicio del tramo)`. No se suma «1 por segundo»: con la pestaña en segundo plano o el computador suspendido, el navegador frena la cuenta y el reloj muestra menos (Diego veía 16 minutos y eran 45).
* Al volver a la pestaña se pone al día de una vez. Lo que vale es lo que guarda el servidor.
* Iniciar, pausar y reanudar se ven igual, y al tiempo, en el detalle de la tarea, el encabezado y las listas, sin recargar.
* Pausar, reanudar o registrar deja a la persona donde estaba. La dirección de regreso nunca es la de una acción (`/timer/iniciar/{id}/`).
* Lo que dice el botón «Registrar X» es lo que se guarda, aunque la ventana quede abierta un rato.

**El tiempo se lee en horas y minutos**
* Lo que una persona cargó, lo ejecutado y lo disponible de una tarea se muestran como «8 min» o «1 h 25 min», no como «0.14h» ni «1.42h». Entre 0 y medio minuto: «menos de 1 min».
* Aplica en el encabezado («Hoy»), Mi Día, «Cerrar mi día», Mi capacidad, el detalle de la tarea (horas, actividad y tiempo registrado) y al corregir un registro, que se edita con horas y minutos aparte.
* Los totales de proyecto, Matriz y Dirección y Finanzas siguen en horas con un decimal.
* Backend: guardar segundos (`duration_seconds`) y redondear solo al mostrar.

**«Cargar horas» empieza en 0**
* Cambia nuestra regla inicial, que traía 1 h. Horas y minutos empiezan en 0 y no se puede guardar hasta escribir un tiempo.

Prototipo: `TaskFlowPrototype.tsx` (timer), `utils/formatters.ts` (`formatWorkedTime`), `ManualTimeLogModal.tsx`, `TaskDetailModal.tsx`, `TaskflowHeader.tsx`, `MiDiaView.tsx`, `CapacityView.tsx`, `time/DayCloseModal.tsx` y `MobileTimerMiniPlayer.tsx`.

### 41.10 Alerta al 80 % de las horas: que le llegue a alguien (pedido a producción; no está en el prototipo)

* Hoy, al 80 % de sus horas, el proyecto queda marcado en «Alerta» en Dirección y Finanzas, pero no le llega un aviso a nadie.
* Al llegar al **80 %**, ECO avisa por **campana y correo** al **Responsable de cliente** y a quienes estén en **«Responsables del proyecto»**.
* En un fee, el 80 % es sobre la bolsa de horas del mes. Un solo aviso por proyecto; en un fee, uno por mes.
* El aviso dice el proyecto, el cliente y las horas usadas de las vendidas, y abre ese proyecto. El correo se activa y se edita en Sistema › Correos.
* Pedido en el ticket #203 el 23 Dic 2026.

---

## 42. Capacitación en video para personas nuevas (28 Dic 2026) — aprobado por Pao

Módulo nuevo **Experiencia › Capacitación**. Uhura carga videos por tema; a la persona nueva se le habilitan solos y Administración ve en Equipo & Accesos si los terminó. Es **distinto de la inducción** (§36): la inducción son las guías de cada pantalla y conserva su propia cuenta.

### 42.1 Reglas
1. **Temas y videos.** Cada tema tiene nombre, descripción, sus videos en orden, «Obligatorio», «Para quién es» (§42.7) y «Publicado». En borrador o sin videos, el equipo no lo ve.
2. **Se habilita sola** al invitar a una persona. A quien ya estaba, se le habilita desde Equipo, en sus «Primeros pasos» («Habilitar») o a varias a la vez («Habilitar a varias personas»), y se le puede quitar sin borrar lo que ya vio. Si se le vuelve a habilitar a alguien que ya vio todo, queda «Terminada» de una vez.
3. **Un video cuenta como visto** al llegar al 90 % sin saltarse partes. Si adelanta, ECO avisa y ofrece volver al punto donde iba. Se guarda dónde quedó para retomar ahí.
4. **Con un enlace** (YouTube, Vimeo, Loom o Drive) ECO no puede medirlo: la persona marca «Ya lo vi», y en el detalle dice «Marcado por la persona». Por eso se recomienda subir el archivo.
5. **Termina** al ver todos los videos de los temas obligatorios publicados. Se guarda la fecha y sigue «Terminada» aunque después se agreguen, cambien o eliminen videos. Si se quita el único video que le faltaba a alguien, queda «Terminada».
6. **Avisos en la campana:** a la persona, «Tu capacitación está lista», cuando la tiene habilitada, ya tiene nivel de acceso y hay videos obligatorios para ella. Si falta algo de eso, el aviso sale cuando se cumpla (por ejemplo, al publicar el primer video); a quien administra cuando alguien termina (abre Equipo & Accesos); y los de los puntos 8 y 9.
7. **Mi Día** muestra «Tus primeros pasos» (§42.6) hasta terminar. Si ya había terminado y hay videos nuevos, dice «Hay contenido nuevo para ti».
8. **Videos nuevos para quien ya terminó.** Si se publica un video en un tema obligatorio, o se publica un tema obligatorio, a quien ya había terminado le llega «Hay contenido nuevo en tu capacitación». Conserva «Terminada» y su fecha, y en Equipo vuelve a faltarle un paso, con «1 video nuevo por ver» en el detalle, hasta que lo vea. Los temas de consulta, los borradores y los cambios de orden o de nombre no avisan.
9. **Recordar.** Quien administra puede recordar a una persona («Recordar») o a todas las que tienen videos por ver («Recordar a pendientes (n)»). El aviso dice cuántos faltan y cuál sigue. Máximo uno al día por persona; el día en que se le habilita cuenta como avisado. No se envía solo.
10. Los avisos de videos nuevos y los recordatorios reemplazan al anterior del mismo tipo: no se acumulan en la campana.

### 42.2 Quién puede
| Nivel | Ver los temas | Crear, editar, ordenar y eliminar · habilitar, recordar o quitar |
|---|---|---|
| Administrativa y Administrador del sistema | Sí, también borradores | Sí |
| Los demás niveles | Sí, los publicados | No |
| Pendiente de aprobación | No | No |

El avance de cada persona se ve en Equipo & Accesos, con los permisos que ya tiene ese módulo.

### 42.3 Datos
- `training_topic`: título, descripción, obligatorio, roles (vacío = todo el equipo), publicado, orden.
- `training_video`: tema, título, descripción, duración, orden y origen (archivo o enlace).
- `training_progress` (persona + video): segundo más lejano sin saltos, última posición, fecha de visto y si lo midió ECO o lo marcó la persona.
- `training_enrollment` (persona): fecha en que se habilitó, fecha en que terminó y fecha del último recordatorio. Los videos nuevos no se guardan: se calculan (obligatorios publicados sin ver de quien ya terminó).
- El servidor valida el avance y los permisos. Cada persona solo escribe su propio avance.
- Los archivos van en almacenamiento privado, con enlaces temporales y solo para usuarios de ECO. En el prototipo el límite es de 500 MB por video.

### 42.4 Equipo & Accesos: columna «Primeros pasos»
Pedido de Pao (28 Dic 2026): dos columnas con estados, fechas, conteos y enlaces por fila eran demasiado para leer. **Reemplaza la columna «Inducción»** (§35 y §36) y la de Capacitación. Los tres procesos conservan sus datos y sus reglas; solo cambia cómo se muestran.

- **En la tabla, una sola lectura por persona:** «Al día», «Falta 1 paso» o «Faltan N pasos». Al pasar el mouse dice cuáles. Las personas inactivas muestran «—».
- **Pasos que cuentan:** bienvenida (§36), inducción (§35 y §36.9) y capacitación, esta última solo si la tiene habilitada y hay videos obligatorios publicados para esa persona. La inducción está completa si alguien la marcó o si terminó todas las guías de los módulos a los que tiene acceso. Los videos nuevos por ver cuentan como paso pendiente.
- **Al tocarla se abre «Primeros pasos de {persona}»**, con una fila por proceso y máximo una acción en cada una: inducción («Marcar completa» o «Desmarcar») y capacitación («Habilitar» o «Recordar»). «Ver videos» despliega lo visto por tema y «Quitar capacitación».
- **«Desmarcar» la inducción:** si la persona ya había hecho todas las guías, quedan todas por repetir. Si solo la habían marcado a mano, conserva las que hizo.
- **Sin nivel de acceso** («Observador» recién invitado): no se le puede recordar la capacitación, porque todavía no puede abrirla.
- **Un solo filtro** en vez de dos: con pasos pendientes, al día, bienvenida pendiente, inducción pendiente, capacitación pendiente y capacitación sin habilitar, cada uno con su número.
- **Sobre la tabla**, solo para quien administra la capacitación: «14 sin habilitar · 2 con videos por ver», «Recordar a pendientes (n)» y «Habilitar a varias personas», con una lista para elegir a todas o a algunas.

### 42.5 Por definir ⚠
- Lista real de temas y videos. Los del prototipo son de ejemplo y **no** van a producción.
- Qué temas necesita cada rol (Laura y los líderes).
- Dónde se guardan los archivos y su costo (Indunova).
- Si el tiempo de capacitación se registra como horas y en qué proyecto interno.
- Si hay plazo para terminar, y si el recordatorio también llega por correo. Hoy no hay plazo y el recordatorio va solo a la campana.

### 42.6 Un solo recorrido para quien entra nuevo
Pedido de Pao (28 Dic 2026): «Lanzar bienvenida al equipo» ya cumplió su función. ECO debe recibir solo a cada persona nueva, sin que nadie active nada.

1. **Invitar.** Se invita desde Equipo & Accesos y la capacitación queda habilitada (§42.1).
2. **Primer ingreso.** Si `welcome_completed_at` está vacío, salen las pantallas de bienvenida (§36.6). Quien ya la hizo no la vuelve a ver.
3. **Mi Día, «Tus primeros pasos».** Sale **solo si la persona tiene capacitación pendiente** (habilitada y con videos obligatorios sin ver). Muestra bienvenida, inducción y capacitación (solo si cuenta como paso, §42.4), con lo terminado marcado, lo que sigue («Sigue la guía de Proyectos») y un solo botón, «Seguir». Primero van las guías, en su orden, y después los videos. Reemplaza la tarjeta «Tu capacitación».
4. **Al terminar la capacitación** desaparece la tarjeta. En Equipo & Accesos dice «Al día» cuando no falta ningún paso. Son los mismos pasos y nombres que ve Administración (§42.4).
5. **Sin capacitación pendiente no sale**, aunque falten guías de la inducción (decidido por Pao, 28 Dic 2026). Esas guías siguen en el menú de la foto («Te faltan») y en Equipo & Accesos. Aplica igual a personas nuevas y a quien ya estaba.
6. **Radar del equipo.** Cuando la persona termina la bienvenida, a los demás les sale «Llegó {persona} · Dale la bienvenida y conoce su ficha», que abre su Ficha humana. Dura 7 días y solo aplica si su fecha de ingreso a Uhura es de hace menos de 60. No se usa la fecha de creación del usuario: el equipo que ya estaba tiene usuarios recientes y saldría como nuevo. A ella misma no le sale.
7. **Carnet.** Sin «#N en llegar». «En Uhura desde» pasa a «En la Colonia desde», con la fecha de ingreso.
8. **Rol por definir.** Mientras no se le asigne un rol, ECO dice «Rol por definir». No muestra «Member», «Admin» ni «Viewer», que son el acceso inicial.
9. **Nivel de acceso sin definir.** En el perfil dice «Elige un nivel». Guardar otros datos no le asigna ninguno.
10. **Al publicar el cambio:** quien ya hizo la bienvenida no la vuelve a ver, y quien la tiene pendiente desde el lanzamiento la ve al entrar.

**Se retira:** «Lanzar bienvenida al equipo» y su ventana, la franja «Bienvenida lanzada el…», «La Colonia en vivo», `org.welcome_launch_at`, `org.welcome_launch_excluded_user_ids` y `welcome_arrival_number`.
**Dato que se usa:** la fecha de ingreso que ya existe en el perfil. Al invitar, queda la del día y se puede cambiar.

### 42.7 «Para quién es»: todo el equipo o algunos roles
Aprobado por Pao (28 Dic 2026). Se elige en el **tema**, no en cada video: los videos heredan lo del tema.

1. **Opciones:** «Todo el equipo» (por defecto) o «Algunos roles», con uno o varios roles profesionales. Al lado de cada rol dice cuántas personas activas lo tienen. Solo aplica a temas obligatorios; lo de consulta es para todos.
2. **Cuenta** para quien tenga al menos uno de los roles vigentes del tema. A los demás les queda «De consulta»: lo pueden ver, pero no suma a su avance ni les avisa.
3. **Orden para cada persona:** primero lo obligatorio de todo el equipo, después lo de su rol («Para tu rol») y al final lo de consulta.
4. **Al publicar un video** en un tema de un rol, el aviso de §42.1 (punto 8) solo les llega a las personas de ese rol que ya habían terminado. Quien no ha terminado lo ve en su lista, sin aviso.
5. **Al asignar o cambiar el rol** de alguien con la capacitación habilitada, se le suman los temas de su rol y le llega «Se sumaron videos a tu capacitación». Conserva lo que ya vio y, si ya había terminado, su fecha. Lo del rol anterior le queda de consulta. Si con el cambio ya no le falta nada, queda «Terminada».
6. **Sin rol asignado** («Rol por definir», §42.6) solo le cuenta lo de todo el equipo.
7. **Se usa el rol y no el área:** el rol sale de una lista única; el área es texto libre. Para un área completa se marcan todos sus roles.
8. En Equipo & Accesos, los pendientes, los filtros y los recordatorios usan los temas de cada persona. En «Ver videos», los de su rol dicen «Para su rol».

Referencia en el prototipo: `components/taskflow/training/` (reglas y prueba en `trainingRules.ts` y `trainingRules.test.ts`), `onboarding/firstSteps.ts`, `onboarding/FirstStepsDialog.tsx`, `onboarding/FirstStepsCard.tsx`, `onboarding/welcome.ts`, prueba en `onboarding/firstSteps.test.ts`, `UsersView.tsx`, `MiDiaView.tsx` y `auth/permissions.ts`.

## 43. «Cargar horas» en tareas donde la persona no está (28 Dic 2026)

Pedido en la reunión del equipo del 28 Dic. Hoy en producción «Cargar horas» solo lista las tareas propias, y quien cubre a otra persona o revisa una tarea no puede registrar ese tiempo.

### 43.1 Buscar

* Sin buscar, salen solo las **tareas propias** sin terminar: primero las empezadas y después por fecha de entrega.
* El buscador encuentra por **cliente, proyecto, entregable o tarea**, con varias palabras y sin importar tildes ni mayúsculas.
* Los resultados salen en dos grupos: «Tus tareas» y «Tareas de otras personas». Cada tarea muestra cliente, proyecto, quién la hace y, en los fees, el mes («Diciembre 2026»), porque la misma tarea se repite cada mes.
* **La búsqueda no abre accesos nuevos:** solo trae tareas que la persona ya puede ver (§39.4). Si alguien del equipo no la encuentra, ECO le dice que pida que lo agreguen a la tarea.
* No salen tareas archivadas. De proyectos cerrados, solo las propias. De los fees no salen las tareas ya terminadas de meses cerrados: son copias viejas de la de este mes.

### 43.2 Avisar

* Al elegir una tarea ajena, un aviso amarillo: «No estás en esta tarea. La hace {persona}. Puedes cargar tu tiempo igual: queda a tu nombre.» Es informativo, no bloquea.
* El registro queda **siempre a nombre de quien lo carga** (`userId`) y marcado como apoyo (`isAdHocSupport`). En la Matriz sale como «no asignado · {tiempo} ejec.».
* Cargar tiempo **no** la vuelve colaboradora de la tarea: no cambia quién la hace ni aparece en su Mi Día.
* **El apoyo no le baja lo pendiente a la persona responsable.** Las horas de apoyo suman a lo ejecutado de la tarea, del rol y del proyecto, pero la agenda y Capacidad descuentan solo lo que registró el equipo de la tarea. Ejemplo: tarea de 4 h, quien la revisa carga 1 h; a la responsable le siguen quedando 4 h.
* Vale igual para el cronómetro: iniciar el tiempo en una tarea ajena también es apoyo.
* Cada persona corrige o anula sus propios registros durante la semana, también los de apoyo (regla ya vigente).

### 43.3 Crear la tarea que falta

* «No está: crear la tarea» pide nombre, proyecto y entregable (si hay más de uno). Lo ve quien puede crear tareas, y solo en los proyectos abiertos que puede ver.
* Si en el proyecto ya hay una tarea con un nombre parecido, ECO la muestra antes de crear otra: «Ya hay una tarea parecida. ¿Es esta?».
* La tarea nace a nombre de quien la crea, «En progreso», con la fecha del trabajo, entrega hoy y el tiempo cargado como horas estimadas. En un fee cuenta en el mes del trabajo. Se termina con la revisión de siempre.
* La tarea y el registro de tiempo se guardan juntos: si uno falla, no queda ninguno.

### 43.4 «Cerrar mi día»

* «Agregar tiempo» abre la misma búsqueda. Al guardar o cancelar, vuelve al resumen del día ya actualizado.
* **Cerrar el día no es definitivo.** Con el día cerrado, el botón dice «Día cerrado · Ver» y abre el mismo resumen.
* Si después de cerrar la persona carga más tiempo **de hoy** (a mano o con el cronómetro), el día se reabre y vuelve «Cerrar mi día». Cargar tiempo de un día anterior no lo reabre.

### 43.5 Cuidados

* Un doble clic no guarda dos veces (el servidor también rechaza el duplicado, §34.17).
* Si ya hay tiempo, nota o nombre escrito, cerrar la ventana pregunta antes (§41.1).
* «Tiempos de hoy» y Capacidad abren la tarea por su **ID**, no por su nombre: en un fee la misma tarea se repite cada mes y se abría la de otro mes.
* **Pregunta para Indunova:** si hoy se carga tiempo en una tarea de fee de un mes ya cerrado que quedó sin terminar, ¿ese tiempo cuenta en el mes de la tarea o en el mes en que se trabajó? ⚠ Propuesta de Uhura, por confirmar: el mes en que se trabajó.

Las reglas de fechas (mes cerrado, futuro) no cambian.

Prototipo: `time/manualLogSearch.ts` (reglas y su prueba), `tasks/taskEngine.ts` (`teamLoggedHours`), `ManualTimeLogModal.tsx` y `TaskFlowPrototype.tsx`.

## 44. Mi Día por bloques (28 Dic 2026)

Pedido en la reunión del equipo del 28 Dic: que la persona abra ECO, vea su día en orden y empiece, sin tener que decidir por dónde.

### 44.1 Orden de la pantalla

| Bloque | Qué muestra |
|---|---|
| **Ahora** | **Una sola tarea**: cliente y proyecto, nombre, cuánto le toca hoy, cuándo se entrega y «Iniciar». Si ya tiene tiempo, «Continuar» y «Entregar» |
| **Después** | Las demás de hoy, en orden, con su duración y su entrega. Cualquiera se puede iniciar: pasa a «Ahora» |
| **Si terminas antes** | Hasta 3 tareas: las que hoy no alcanzan y se entregan después, y las próximas |
| **Ya entregadas** | Lo que está en revisión o terminado hoy |
| **En espera** y **Siguiendo** | Las que empiezan cuando termine otra tarea y las de otras personas que sigue |
| **¿Qué requiere mi atención?** | Todos los asuntos, lo vencido o bloqueado primero, cada uno con un solo botón para resolverlo |
| **¿Cómo voy?** | «Llevas 2 h de 6 h 24 min», la barra, la racha, «Cerrar mi día», «Cargar horas» y «Ver mis tiempos» |

* **Nada se esconde (pedido de Uhura, 28 Dic):** Mi Día no tiene desplegables. Todas las secciones se ven completas; la que no tiene nada, no sale. Los nombres de las tareas no se cortan y cada botón dice qué hace («Iniciar», «Revisar», «Entregar»), no solo un ícono.
* «Ver todas mis tareas» lleva a Tareas.
* **Sin hora exacta:** los bloques dicen cuánto dura cada tarea, no a qué hora va. ⚠ Por confirmar con Ana.
* **Si la persona no tiene tareas propias para hoy**, la atención va de primera: ese es su trabajo (por ejemplo, un líder con alcances o Comercial con cotizaciones).
* La fecha se dice en palabras: «Vencida hace 3 días», «Entrega hoy», «Entrega mañana»; después, la fecha.

### 44.2 Qué va en cada bloque

* **El orden por prioridad se mantiene:** es el de la agenda (vencidas, prioridad, entrega). La regla de #146 sigue vigente: lo urgente y lo de hoy va de primeras. La tarea con el cronómetro corriendo siempre es «Ahora».
* **Por revisar:** lo que espera mi revisión va en «Ahora» o «Después» con «Revisar» y quién lo hizo, porque frena a otra persona.
* **Bloqueadas:** no pueden ser «Ahora»; van en la atención con «Ver bloqueo».
* Una tarea sin espacio hoy en la agenda y con entrega posterior va en «Si terminas antes». Las vencidas y las que se entregan hoy nunca van ahí.
* **Nada sale dos veces.** Lo propio de hoy ya no se repite en la atención: «Urgente», el ajuste, las horas pasadas y «No te cabe antes del…» se ven en la misma tarea. En lo del equipo se dice a quién le falta: «Vencida · a Sara le faltan 2 h». **Sobre #146:** la prioridad es la misma; solo cambia el lugar. Las tareas propias urgentes o de hoy van de primeras en «Ahora» y «Después», no en la atención.
* En la atención quedan los insumos del cliente, los bloqueos, los alcances y cotizaciones, los datos de facturación y lo del equipo en los proyectos de los que la persona es responsable.

### 44.3 Entregar y seguir

* «Entregar» («Terminar» si no lleva revisión) abre la tarea directo en la entrega.
* **Al entregar, terminar o aprobar con el cronómetro corriendo, ECO lo pausa y pide guardar el tiempo.** Antes seguía contando sobre una tarea ya entregada.
* La siguiente sube de una vez, aunque falte guardar el tiempo de la entregada (§47.1). Sin más pendientes: «Terminaste lo de hoy.» y las tareas que puede adelantar.
* La guía de bienvenida muestra primero «¿Qué tengo que hacer hoy?» y después la atención.

### 44.4 Diseño: lo más simple posible (pedido de Uhura, 28 Dic)

* **Sin pastillas.** Cada tarea es su ícono, su nombre, una línea de texto y cuánto dura, a la derecha. Rojo solo para lo vencido, lo urgente y lo bloqueado; ámbar para lo que no alcanza.
* **Se distingue el título del grupo de las tareas:** «Después», «Si terminas antes», «En espera» y «Siguiendo» van más grandes, con ícono y el total de horas, y sus tareas dentro de una tarjeta. Lo que no es obligación de hoy lleva borde punteado y fondo gris.
* **Una sola cosa destacada:** la tarjeta «Ahora», en lila claro con letra oscura (nunca en morado fuerte), sin borde ni íconos: el nombre, una línea con sus datos («Fee mensual · Hasta 2 h hoy · Vencida hace 28 días») y el botón a la derecha. Lo secundario («Entregar», «Pausar», «Detener») va como texto. Sin barra de avance de horas (§47.4). Lo demás son renglones con una acción con palabra («Iniciar», «Revisar», «Gestionar»).
* **Íconos y colores:** los mismos de «Mi semana» (§46.2).
* **La atención usa el mismo renglón** para todo (insumos, bloqueos, alcances, equipo, facturación): qué es, qué le pasa y un botón.
* **Un solo resumen de carga:** «2 tareas, 8 h. Hoy te caben 6 h 24 min.». La segunda frase sale solo si no cabe. Cuenta lo pendiente, no lo ya entregado.
* **El cronómetro no se repite:** en Mi Día está en «Ahora»; la mascota no lo muestra ahí. En las demás pantallas sigue igual.
* **Radar del equipo:** una lista, de lo más cercano a lo más lejano, con festivo, ausencias, aniversarios y cumpleaños.

Prototipo: `schedule/dayBlocks.ts` (reglas y su prueba), `DayBlocksCard.tsx`, `TaskLook.tsx` (cómo se ve una tarea), `MiDiaView.tsx` y `handleUpdateTaskStatus` en `TaskFlowPrototype.tsx`.

## 45. Buscador de arriba: tareas, proyectos y crear la que falta (28 Dic 2026)

Pedido de Dirección: a veces la tarea no existe (por ejemplo, algo administrativo) y hoy hay que ir a buscar el proyecto a mano para crearla. Ahora se hace desde el buscador, en cualquier pantalla.

### 45.1 Qué encuentra

| Resultado | Busca en | Al tocarlo |
|---|---|---|
| **Proyectos** (hasta 4) | Nombre, cliente, marca y código | Abre el proyecto. «Crear tarea» al lado crea ahí directamente |
| **Tareas** (hasta 8) | Nombre, cliente, proyecto, entregable y persona | Abre la tarea |

* **Solo lo que la persona puede ver** (§39.4). El servidor filtra: no basta con ocultarlo en la pantalla.
* No importan tildes, mayúsculas ni el orden de las palabras: «administracion» encuentra «Administración».
* **Orden:** lo abierto antes que lo cerrado; después, las que tienen lo buscado en el nombre, las propias y la entrega más cercana. No salen proyectos ni tareas archivados.
* Cada tarea dice en texto su estado, el proyecto, el mes (si es de un fee) y quién la hace. Sin pastillas y sin nombres cortados.
* Si hay más resultados, dice cuántos faltan.

### 45.2 Crear la tarea

* El botón **«Crear tarea»** está siempre al final de la lista, también cuando hay resultados. Si no hay ninguno, es el botón principal y también funciona con Enter.
* Abre la **misma ventana «Nueva tarea»**, con lo que ya se sabe:

| Lo que se buscó | La ventana abre con |
|---|---|
| Algo que no existe: «Llamar al contador» | Ese texto como título; falta elegir cliente y proyecto |
| Un solo proyecto abierto: «administración» | Ese proyecto elegido; falta el título |
| Varios proyectos | Todo por elegir |

* La tarea queda **a nombre de quien la crea**, con su rol si tiene uno del tarifario. Se puede cambiar.
* **No se elige un proyecto «por defecto»:** antes, sin elegir nada, la tarea podía quedar en el primer proyecto de la lista.
* En un proyecto interno **el rol es opcional**: Dirección no tiene un rol del tarifario y esas horas no se cotizan.
* «Nueva tarea» muestra solo proyectos abiertos que la persona puede ver.
* Al crearla sale un aviso corto: «Tarea creada», con el proyecto, «Ver» y, si es propia, «Iniciar». La tarea aparece en Mi Día.

### 45.3 Quién puede crear

Los permisos no cambian: crea quien ya tiene «crear» en Tareas (líderes, Dirección, Comercial, Relación con clientes y admin de sistema). A los demás no les sale el botón; si no encuentran la tarea, dice «Si falta una tarea, pídesela a tu líder.».

El proyecto interno «Administración & Comités de Dirección» del prototipo es de ejemplo: no se lleva a producción.

Prototipo: `tasks/globalSearch.ts` (reglas y su prueba), `TaskflowHeader.tsx`, `NewTaskModal.tsx` (`quickStart`) y `TaskFlowPrototype.tsx`.

## 46. «Mi semana»: el calendario de Capacidad, unido a Mi Día (28 Dic 2026)

**Qué se quiere:** ver la semana como un calendario y que diga lo mismo que Mi Día. Son dos vistas de una sola agenda (`personalAgenda`): Mi Día muestra hoy y Capacidad la semana.

### 46.1 El calendario

* **Capacidad › Mi Capacidad › Semana** muestra cinco columnas, de lunes a viernes. En celular, un día debajo del otro.
* Cada tarea es un **bloque cuyo alto es su duración**, con ícono, horas, nombre completo y proyecto. Al tocarlo se abre la tarea.
* **Sin hora exacta:** los bloques van en orden, no a las 9:00 o a las 10:00. ⚠ Por confirmar con Ana, que lo pidió por horas.

| Día | Qué muestra |
|---|---|
| Hoy | Lo que la agenda pone hoy, en el **mismo orden y con las mismas horas que Mi Día**, más lo que ya se terminó |
| Los que vienen | Lo que la agenda pone ese día y, con borde punteado, las horas libres |
| Los que ya pasaron | Lo que de verdad se trabajó, sumado por tarea |
| Festivo | «Festivo» |
| Vacaciones o permiso de día completo | «No disponible», sin decir el motivo |

* Arriba de cada día va su total: «6 h 24 min, lleno», «Sin tareas» o «1 h de más». «Lleno» es el 80 % de la jornada; «de más», por encima del 100 %.
* Los avisos son los de Mi Día, con las mismas palabras: «Vencida hace 17 días», «No alcanza para el miércoles 30: faltan 48 min».
* Al tocar un día se ven debajo sus **tiempos registrados**.
* Lo que no tiene horas en la agenda de la persona, como una revisión, sale en Mi Día pero no ocupa espacio en el calendario.
* El orden es: calendario, tiempos registrados, tarjetas de números y concentración de horas. En «Organización» va la semana del equipo (§48.2). «Mes» conserva los cuadros y lista debajo las tareas del día elegido.

### 46.2 Una tarea se ve igual en las dos pantallas

* **El ícono dice qué trabajo es** y sale del rol de la tarea: diseño, contenido, comunidad, desarrollo, estrategia, pauta, producto, comercial, administrativo o relación con el cliente. Revisar tiene su propio ícono.
* **El color dice de qué proyecto es.** Se usa en Mi Día, el calendario y «Concentración de horas». El rojo no es color de proyecto.
* **Producción:** el color se guarda en el proyecto, para que no cambie al crear otros. En el prototipo se asigna por orden alfabético.
* Las horas se leen en horas y minutos en las dos pantallas: «6 h 24 min», no «6.4h». En «Organización» siguen en decimales.
* Una fecha de los próximos 7 días se dice como se habla: «el jueves 31». Las tablas y los reportes conservan «2026-Dic-31».

### 46.3 Cómo se pasa de una a otra

* En Mi Día, **«Ver mi semana»** abre el calendario, también a Dirección, que desde el menú sigue entrando a «Organización». Reemplaza a «Ver mis tiempos».
* En el calendario, **«Hoy»** abre Mi Día (§50.7).

**Aceptación:** para cualquier persona, las tareas con horas y las horas de hoy son las mismas en Mi Día y en la columna de hoy. Al registrar 30 min en una tarea, la columna de hoy baja 30 min y ese tiempo sale en «Tiempos registrados hoy».

Prototipo: `schedule/weekPlan.ts` (reglas y su prueba), `WeekCalendar.tsx`, `TaskLook.tsx` y `CapacityView.tsx`.

## 47. ECO abierto todo el día: qué sigue, quién escribió y en qué estás (28 Dic 2026)

Meta de Dirección: que líderes y equipo tengan ECO abierto todo el día y carguen lo menos posible a mano. ECO dice qué sigue, muestra lo que alguien escribió y pregunta en vez de suponer.

### 47.1 Entregaste una, sigue la otra

* Al entregar desde Mi Día, la ventana de la tarea se cierra sola. Lo que escribió en «¿Qué hiciste?» queda como comentario.
* Mi Día dice arriba «Entregaste «X». La revisa Paola.» y la siguiente ocupa la tarjeta principal con el título **«Sigue esta»**, un borde morado que solo tiene en ese momento y su botón «Iniciar».
* Si falta guardar el tiempo, esa línea trae «Falta guardar el tiempo» y **«Guardar tiempo»**. La entregada ya no ocupa la tarjeta principal.
* Vuelve a decir «Ahora» cuando arranca el cronómetro de una tarea.

### 47.2 Comentarios nuevos: primero en ECO

* Cuando alguien comenta en una tarea, le llega **a responsables, revisores (o líder), mencionados con @ y a quien ya comentó ahí**. Nunca a quien lo escribe ni a personas inactivas. Esto amplía §26.1, que solo decía responsables y mencionados.
* Se ve en tres lugares, sin recargar la página:
  1. **Mi Día › «Comentarios nuevos»**, arriba de todo: quién, qué escribió, en qué tarea y «Responder». Una fila por tarea, con el último y cuántos hay sin leer.
  2. **La campana**, con su sonido.
  3. **Un aviso corto** en las demás pantallas, con «Responder» (se cierra solo, §50.5).
* Se marca leído **al abrir la tarea**, para esa persona y no para las demás. Entrar directo a entregar no lo marca.
* Editar o reaccionar no avisa. Entregar conserva su propio aviso de revisión. Aprobar y pedir ajustes sí llegan como comentario.
* **Google Chat es una copia** con el enlace a la tarea. Si Chat falla, el comentario ya está en ECO.
* Backend: guardar leído o no leído por persona y comentario, y enviarlo en vivo.

### 47.3 «¿Estás trabajando en esta tarea?»

| Qué pasa en ECO | Qué pregunta | Respuestas |
|---|---|---|
| Abre una tarea suya y lleva 30 segundos en ella, sin cronómetro | «¿Estás trabajando en esta tarea?» | «Sí, iniciar» · «Solo la miraba» |
| Lo mismo, con el cronómetro en otra tarea | «¿Cambiaste a esta tarea?» | «Sí, cambiar» (primero guarda el tiempo de la otra) · «Solo la miraba» |
| El cronómetro cumple 2 horas, y cada 2 horas más | «¿Sigues en «X»?» | «Sí, sigo» · «No, detener» (permite corregir el tiempo) |

* **ECO pregunta, nunca supone:** no inicia, no cambia ni carga tiempo sin un «sí».
* Pregunta **una vez al día por tarea**. Solo por tareas propias, por hacer o en proceso; no por las bloqueadas, entregadas o de otra persona.
* La pregunta sale dentro de la tarea, sin tapar nada ni bloquear.
* **Solo mira lo que pasa dentro de ECO** (tarea abierta y cronómetro). No mira otras aplicaciones, la pantalla ni el teclado. Esa actividad no se guarda como reporte ni la ve el líder.
* ⚠ Por confirmar con Ana: los 30 segundos y las 2 horas. Son dos valores de configuración.

### 47.4 Las horas son un tope, no una meta

Pedido de Pao (28 Dic 2026): una tarea puede quedar perfectamente terminada con menos horas de las estimadas. ECO no debe sugerir que hay que completarlas.

* La tarjeta «Ahora» **no lleva barra ni «2 h de 6 h»**. Dice «Hasta 4 h hoy» y «Llevas 2 h».
* Las dos cifras se comparan solo **si ya se pasó**: «Lleva 7 h de 6 h», en ámbar.
* **«Entregar» y «Terminar» nunca dependen de las horas**, ni avisan que faltan.
* **Al entregar, las horas que no usó quedan libres** en su agenda, en «Mi semana», en Capacidad y en las sugerencias de carga. Antes la tarea en revisión seguía ocupando ese tiempo. Si le piden ajustes, vuelve a su agenda con lo que le quedaba.
* La estimación de la tarea no cambia: el líder sigue viendo estimado frente a usado en el detalle.

**Aceptación:** al entregar una tarea con el cronómetro andando, la siguiente aparece como «Sigue esta» y el tiempo queda pendiente de guardar. Al comentar el líder, la responsable lo ve en Mi Día y se quita al abrir la tarea. Al decir «Solo la miraba», no se registra nada y ese día no vuelve a preguntar por esa tarea.

Prototipo: `inReview` en `schedule/teamLoadAdvisor.ts`, `schedule/weekPlan.ts` y `CapacityView.tsx`; `tasks/taskComments.ts` y `time/focusPrompt.ts` (reglas y sus pruebas), `schedule/dayBlocks.ts`, `DayBlocksCard.tsx`, `EcoNotice.tsx`, `MiDiaView.tsx` y `TaskFlowPrototype.tsx`. En el prototipo los comentarios nuevos se pierden al recargar; se prueban cambiando de persona en el Simulador QA.

## 48. La semana se mueve: arrastrar tareas y la semana del equipo (28 Dic 2026)

**Qué se quiere:** que el líder organice la semana del equipo mirándola, no leyendo una lista de fechas, y que la vuelva a organizar durante el día. Lo que mueve se ve enseguida en Mi Día de cada persona.

### 48.1 Mover una tarea de día

* En «Mi semana» y en la semana del equipo, una tarea se **arrastra** a otro día. En celular y con teclado: **«Mover»** y luego **«Mover aquí»** en el día.
* **Mover de día no cambia la entrega.** Guarda el día elegido (`plannedDay`) y la agenda reparte las horas desde ahí.
* La tarea va de primera en ese día y puede ocupar hasta el 100 % de la jornada. Si no cabe, sigue los días siguientes, que se llenan al 80 %. Nunca pasa de la entrega.
* Si el día elegido ya pasó y la tarea no se terminó, vuelve a la regla normal de la agenda.
* Al cambiar las fechas o la persona desde la ficha, el día elegido se borra.

| Dónde la suelta | Qué pasa |
|---|---|
| Un día antes de la entrega, o el mismo día | Se mueve |
| Después de la entrega, quien puede reasignarla | Pregunta «¿Mueves también la entrega para el miércoles 30?»: «No, dejarla» · «Sí, mover entrega» |
| Después de la entrega, los demás | No se mueve: «Se entrega el martes 29. Para dejarla más tarde, pídele a tu líder que mueva la entrega.» |
| Un día que ya pasó, festivo o en que la persona no está | No se mueve y dice por qué |
| Antes de que termine la tarea que espera | No se mueve y dice cuál es |

* Al soltar, un aviso dice en qué quedó y trae **«Deshacer»**: si no cabe completa, qué día sigue; si otra tarea ya no alcanza, cuál. Los avisos enviados se retiran al deshacer.
* No se mueven las terminadas, las que están en revisión ni las de «Todo el mes» (§37.13), que ECO reparte solo.

### 48.2 La semana del equipo

Va en **Capacidad › Organización**, debajo de las tres tarjetas de números. En producción **reemplaza la tabla «Horas planeadas por día»**: dice lo mismo y además muestra las tareas y deja moverlas. «Horas sin asignar» y las tarjetas por persona se conservan.

* **Una fila por persona y una columna por día.** «Hoy» muestra solo el día; en «Mes» no sale.
* Junto al nombre, cómo va hoy: «Ahora en «X»» (con el cronómetro andando), «Hoy lleva 2 h», «Sin tiempo hoy» u «Hoy no está disponible».
* Cada día dice «6 h 24 min libres», «8 h, lleno» o «1 h de más», y sus tareas completas: ícono, horas, nombre, proyecto y lo que hay que cuidar («Vencida hace 18 días», «Ajuste, ronda 1», «No alcanza para…»).
* Arriba, una sola frase: cuántas personas necesitan ayuda (§50.8, reemplaza la línea de vencidas, ajustes y revisión).
* **«Sin responsable»** va de primero: se arrastra a la persona y al día, y queda asignada.
* Arrastrar a otra persona **la reasigna**. Si la tarea la hacen varios, solo cambia la persona de donde se tomó.
* Se filtra por área o por **«Mi equipo»**.
* En celular, una persona debajo de otra, solo los días con tareas y una línea «Con espacio: martes y jueves».
* **Privacidad:** el equipo ve «No disponible», nunca el motivo de un permiso. Solo las vacaciones se nombran.
* Son los mismos datos de «Mi semana» y de Mi Día: una sola agenda.

| Quién | Qué puede mover |
|---|---|
| Cada persona | Lo suyo, de día, sin pasar de la entrega |
| Quien puede editar el proyecto (§39.4) o es líder directo de quien la hace | De día, de persona y la entrega |
| Quien no ve «Organización» | No ve la semana del equipo |

### 48.3 Quién se entera

| Qué pasó | A quién le llega | Qué dice |
|---|---|---|
| Cambió la persona | A la nueva | Quién se la asignó, cliente, proyecto, prioridad, entrega y para qué día quedó |
| Cambió la persona | A la anterior | «X» pasó a Juan Camilo. Ya no está en tu agenda |
| Otro la movió de día | A quien la hace | Paola movió «X» para el miércoles 30, y si cambió la entrega |
| Le pidieron un ajuste | A quien la hace | Ajuste en «X», con lo que pidieron |

* Vale igual **desde la ficha de la tarea** y desde la semana del equipo. No se avisa a quien hace el cambio.
* Ese día, Mi Día lo dice en la tarea: «Nueva: te la asignó Paola», «Paola la puso para hoy» o «Paola pidió un ajuste: Cambiar el color de los botones».
* Backend: campana **y correo** a la persona nueva, enviados en vivo, sin recargar. Los demás, solo campana.
* Queda en el historial de la tarea quién la movió, de quién a quién y para cuándo.

### 48.4 Un ajuste entra solo a la agenda

* Al registrar un retrabajo o pedir ajustes, la tarea **vuelve a la agenda de quien la hace con las horas del ajuste**, no con las de toda la tarea.
* Si ya estaba entregada o terminada, se reabre. Si su entrega ya pasó, toma la primera fecha en que caben esas horas: un ajuste no nace vencido.
* Si piden ajustes sin decir horas y a la tarea ya no le quedaban, se reserva 1 h.
* Al entregar otra vez, el ajuste queda hecho. Las horas estimadas de la tarea no cambian, y el retrabajo se sigue midiendo aparte.

### 48.5 Lo que falta decidir

* ⚠ **Ana:** franjas por hora (de 8 a 10, almuerzo, citas) y unirlo con Google Calendar. Hoy el calendario va por duración, sin hora exacta.
* ⚠ **Ana y líderes:** tareas sin fecha que esperan una aprobación y toman fecha cuando se aprueba.
* ⚠ **Líderes:** rituales diarios (redes, optimización de medios) como bloques que se repiten.

**Aceptación:** al pasar una tarea de Laura Isabel a Juan Camilo, él la ve en Mi Día con «Nueva: te la asignó…», a los dos les llega su aviso y la semana de ambos cambia sin recargar. Al tocar «Deshacer», todo vuelve a como estaba. Un colaborador no puede pasar una tarea suya más allá de la entrega.

Prototipo: `schedule/moveTask.ts` (reglas y su prueba), `schedule/personalAgenda.ts` (día elegido), `MoveTask.tsx`, `TeamWeekBoard.tsx`, `WeekCalendar.tsx`, `CapacityView.tsx`, `DayBlocksCard.tsx` y `TaskFlowPrototype.tsx`. En el prototipo lo movido se pierde al recargar, y «Ahora en «X»» solo sale para quien tiene el cronómetro en ese navegador.

## 49. Revisión de Mi Día y Capacidad: las mismas horas en todas partes (29 Dic 2026)

Se compararon Mi Día, «Mi Capacidad» y «Organización» con las reglas vigentes (40 h, planear al 80 %, lo entregado libera horas). Esto se corrigió. Donde §34.27 diga otra cosa, vale esta sección.

### 49.1 Lo trabajado hoy ocupa el día

* Lo que se planea hoy = **80 % de la jornada − ausencias − horas ya registradas hoy**, sean de tareas propias o de apoyo.
* Ejemplo con jornada de 8 h: con 3 h registradas quedan 3 h 24 min para planear, no otras 6 h 24 min. Lo que no cabe pasa al siguiente día hábil.
* Vale igual para Mi Día, «Mi semana», «Organización», las horas libres de cada persona y los avisos al asignar.
* Si ya no cabe nada, Mi Día dice «Por hoy ya está: llevas 7 h. Lo que falta sigue el próximo día hábil». Con el cronómetro corriendo, esa tarea sigue en «Ahora».
* La jornada sale del perfil de cada persona: con 20 h a la semana se planean 3 h 12 min por día.

### 49.2 Las tarjetas suman lo mismo

| Dato | Cómo se calcula |
|---|---|
| Asignadas | Registradas en el periodo + por hacer en el periodo |
| Por hacer | Lo que la agenda pone desde hoy en tareas sin entregar |
| Disponibilidad neta | Suma de lo libre de cada día desde hoy, siempre hasta el 80 % |
| Concentración de horas | Las mismas «asignadas», por proyecto. Antes contaba tareas de otras fechas y entregadas |

* Un día lleno no le quita espacio a otro: si hoy se pasa, mañana conserva lo suyo.
* La barra del balance solo muestra «Registrado» y «Por hacer». Se quitó «Libre», que llegaba al 100 % de la jornada.
* Las tareas archivadas no ocupan tiempo.

### 49.3 Tareas de varias personas

* A cada una le toca su parte: las horas repartidas en la tarea o, si no hay reparto, partes iguales.
* A cada una se le descuenta **solo el tiempo que ella registró**. El apoyo de alguien externo a la tarea no descuenta (§43.2).

### 49.4 Textos

* Sin porcentajes en «Mi Capacidad»: solo horas. El 80 % se explica en el ícono «i» (§34.29).
* «Referencia» en vez de «meta»: el 80 % de registro no es un tope ni una obligación (§34.33).
* «No disponible» en vez de «Ausente», también en el calendario del mes y en el aviso al asignar (§48.2).

**Aceptación:** una persona con 20 h asignadas en la semana registra 3 h hoy: siguen siendo 20 h asignadas (3 h registradas y 17 h por hacer), Mi Día y la columna de hoy en «Mi semana» muestran 3 h 24 min por hacer, y la concentración por proyecto suma 20 h. En «Organización» se ven las mismas horas libres que ve la persona.

Prototipo: `schedule/personalAgenda.ts` (regla 9 y su prueba), `schedule/teamLoadAdvisor.ts` (`personWork`, `buildLoadContext`), `CapacityView.tsx`, `WeekCalendar.tsx` y `MiDiaView.tsx`.

## 50. Mi Día, Mi Capacidad y Organización más simples (29 Dic 2026)

Cambia cómo se ven las tres pantallas. Los cálculos de §49 siguen iguales. Donde §34.27, §46, §48.2 o §49.2 digan otra cosa sobre qué se muestra, vale esta sección.

### 50.1 Organización: primero quien necesita ayuda

El equipo se agrupa por lo que hay que hacer, no por orden alfabético:

| Orden | Grupo | Quién entra |
|---|---|---|
| 1 | Sin responsable | Todas las tareas sin persona, de cualquier fecha, con el rol que piden |
| 2 | Necesitan ayuda | Quien tiene tareas vencidas, tareas que no alcanzan a tiempo u horas de más |
| 3 | Van bien («Con trabajo» si nadie necesita ayuda) | Quien tiene tareas y todo le cabe |
| 4 | Sin tareas por hacer | Los demás, en tarjetas pequeñas con foto y horas libres. También reciben tareas |

* Cada persona ocupa una fila: foto, nombre, por qué necesita ayuda y horas libres. Debajo, sus días a todo el ancho.
* Las vencidas se cuentan por la fecha de entrega de las tareas abiertas, tengan o no horas pendientes.
* **Hoy, Semana y Mes** usan la misma vista. En «Mes» cada columna es una semana; al tocarla se abre.
* En una semana futura solo cuenta lo que se entrega esa semana. Las vencidas salen en la semana actual.
* Al tocar a una persona se abre su detalle: una frase con sus horas y sus tareas.
* Se conserva lo de §48: arrastrar o «Mover», «Deshacer», avisos, filtro por área y «No disponible» sin motivo.

### 50.2 Una frase en vez de tarjetas

* Se quitan las tarjetas de números, «Concentración de horas», «Horas sin asignar» y «Mapa General». Una frase dice lo mismo:
  * Equipo: «3 personas necesitan ayuda.», o «El equipo va bien.» si nadie la necesita (§50.8).
  * Persona: «Esta semana tienes 12 h: 2 h registradas y 10 h por hacer. Te quedan 9 h 12 min libres.»
* Las cifras de la persona salen de §49.2: tienes = registradas + por hacer.
* Para una persona, hoy es Mi Día: «Hoy» en «Mi Capacidad» lo abre (§50.7).
* El aviso de horas por registrar sale solo al cierre de la semana (§34.33), no todos los días.

### 50.3 Mi Día

* **«Empieza pronto»:** tareas que no son para hoy, pero cuyo tiempo hasta la entrega ya está justo. Va después de lo de hoy, y el orden por prioridad no cambia.
* **«Mover una tarea»:** sale cuando el día tiene más horas de las que caben y lleva a «Mi semana».
* **Atención para líderes:** si una persona tiene dos o más tareas que no alcanzan, sale una sola línea con su foto y «Ver su semana», que abre Organización.

### 50.4 Lectura y celular

* Texto de 12 px o más y contraste mínimo de 4,5 a 1.
* En celular, los botones miden al menos 44 px de alto y nada se sale del ancho.

### 50.5 Avisos que se van solos y un solo cronómetro

| Tipo | Ejemplo | Cómo se cierra |
|---|---|---|
| Aviso: cuenta lo que pasó | «X» pasó a hoy, «Tarea creada», «Paola comentó en «X»» | Solo a los 6 segundos (10 si trae un botón para hacer algo), o con la X |
| Pregunta: necesita respuesta | «¿Sigues en «X»?», «¿Mueves también la entrega?» | Con una de sus dos respuestas |

* El tiempo no corre con el cursor o el foco sobre el aviso, ni con ECO en segundo plano: al volver, la persona alcanza a leerlo.
* Un comentario que se cierra solo **no queda leído**: sigue en la campana y en Mi Día (§47.2).
* **Un solo cronómetro a la vista:** arriba en computador y abajo en celular, igual en todas las pantallas. Al tocarlo se abre la tarea. La mascota ya no lo muestra. La tarjeta de Mi Día no repite los números: dice «Trabajando en esto» o «En pausa», con «Entregar», «Pausar» y «Detener».

### 50.6 «Sigue…» en todas las pantallas

Antes ECO solo decía qué sigue al entregar desde Mi Día (§47.1). Ahora lo dice desde cualquier pantalla.

* Al entregar o terminar una tarea propia, la ventana de la tarea se cierra y sale un aviso con lo que sigue. Si el cronómetro estaba andando, primero se guarda el tiempo.

| Qué hay después | Qué dice | Botón |
|---|---|---|
| Otra tarea de hoy | Sigue «Y» | «Iniciar», o «Continuar» si ya la había empezado |
| Una revisión pendiente | Sigue «Y» | «Revisar» |
| El cronómetro ya va en otra tarea | Sigues en «Y» | Ninguno: ese tiempo no se toca |
| Nada más para hoy | Terminaste lo de hoy | Ninguno: no empuja lo de otros días |

* Debajo siempre dice qué pasó con la anterior: «Entregaste «X». La revisa Paola.»
* «Y» es **la misma que Mi Día muestra en «Ahora»**: una sola regla (vencidas, prioridad y entrega). Nunca una bloqueada, en espera o de otra persona.
* En Mi Día no sale el aviso, porque ahí lo dice la tarjeta. No inicia nada sin que la persona toque el botón.

### 50.7 Capacidad: Hoy, Semana y Mes en una sola línea

Antes la fecha salía cuatro veces, los controles estaban en una caja aparte y «Mes» no avanzaba: a fin de diciembre no se podía ver enero.

* **Arriba, de quién:** «Mi Capacidad | Organización» junto al título, con el filtro de áreas al lado. Un Colaborador no los ve.
* **Dentro de la tarjeta, de cuándo:** flechas, nombre del periodo con sus fechas («Esta semana, 28 dic al 1 ene») y «Hoy | Semana | Mes». Igual en las dos vistas.

| Al tocar | Qué pasa |
|---|---|
| Flechas | Avanzan de semana en semana o de mes en mes. No van hacia atrás del actual: lo pasado está en Tiempos |
| «Volver a esta semana» o «Volver a este mes» | Sale solo cuando se avanzó |
| Hoy | En «Mi Capacidad» abre Mi Día (reemplaza «Ir a Mi Día»). En «Organización», el equipo hoy |
| De Semana a Mes | Abre el mes en que empieza esa semana |
| De Mes a Semana | Abre la primera semana que empieza en ese mes. En el mes actual, esta semana |

* Las cifras y la frase son del periodo que se ve: «En enero tienes 12 h por hacer.» En un mes futuro no se cuentan horas registradas ni vencidas.
* En «Organización» › «Mes» no sale una semana que solo tiene festivos dentro de ese mes.

### 50.8 Organización: una sola idea arriba

* La frase del equipo dice solo **cuántas personas necesitan ayuda**: es el número de personas del grupo «Necesitan ayuda». No suma vencidas, sin responsable ni espacio, porque eso ya está en cada grupo y en cada persona.
* Se quita la línea «2 en revisión · 1 terminada hoy».
* «Arrastra una tarea a otro día o a otra persona.» baja al primer grupo de personas, donde se usa. En celular no sale.

**Aceptación:** con una tarea sin responsable y una persona con una tarea vencida, Organización muestra primero la tarea y después a esa persona. Al asignar la tarea a alguien de «Sin tareas por hacer», esa persona pasa a «Van bien», la frase cambia y «Deshacer» devuelve todo. La frase de una persona suma lo mismo que su calendario. Al entregar desde Tareas, el aviso propone la misma tarea que Mi Día muestra en «Ahora».

Prototipo: `PeriodBar.tsx` y `schedule/capacityPeriod.ts` (Hoy, Semana y Mes; prueba en `capacityPeriod.test.ts`), `schedule/nextUp.ts` (lo de hoy y lo que sigue; prueba en `nextUp.test.ts`), `schedule/teamNeeds.ts` y `schedule/periodPhrase.ts` (reglas; prueba en `teamNeeds.test.ts`), `schedule/dayBlocks.ts`, `TeamWeekBoard.tsx`, `CapacityView.tsx`, `DayBlocksCard.tsx`, `EcoNotice.tsx` y `MiDiaView.tsx`.

## 51. Mi Día: menos texto y menos negrita (29 Dic 2026)

Pedido de Pao: había mucho texto y mucha negrita. Más de la mitad de las palabras iban resaltadas, y así nada resalta. Solo cambia cómo se ve: el orden, los cálculos y los avisos son los mismos de §44 a §50. **Prevalece sobre los textos y tamaños de §42.6, §44 y §47.4.**

### 51.1 Qué dice la pantalla

| Antes | Ahora |
|---|---|
| Título «Mi Día», la fecha con una frase, la pregunta «¿Qué tengo que hacer hoy?» y el resumen | «Buenos días, Laura» y una línea: «Martes 29 de diciembre. Tienes 2 tareas, 6 h 24 min.» Si no cabe: «Hoy te caben 6 h 24 min. Mover una tarea» |
| Tarjeta «Ahora» con «Hasta 4 h hoy» y «Llevas 2 h» | Proyecto y entrega en una línea, y a la derecha «4 h», como en las demás tareas. Lo que lleva solo sale si ya se pasó |
| «¿Qué requiere mi atención?» con «6 asuntos» | «Requiere tu atención», sin contador |
| «¿Cómo voy?» con título y botón | Una franja: «Llevas 2 h de 6 h 24 min», la barra, «Cargar horas» y «Cerrar mi día» |
| «Tus primeros pasos» en tarjeta alta | Una franja: los pasos y «Seguir» |
| Radar del equipo en tarjeta, con nombres completos | Lista sin tarjeta, con el nombre corto (dos nombres si se repite) |

* El saludo cambia con la hora de la persona: «Buenos días» hasta las 12, «Buenas tardes» hasta las 7 p. m. y luego «Buenas noches».
* El menú sigue diciendo «Mi Día».
* El total de «Después» sale solo si hay más de una tarea.

### 51.2 Cómo se ve

| Elemento | Regla |
|---|---|
| Peso de la letra | Semibold (600) solo en el saludo, la tarea de «Ahora» y los títulos de grupo. Nombres de tareas y botones, 500. Lo demás, normal |
| Tamaños | 24 el saludo, 20 la tarea de «Ahora» (18 en celular), 16 los títulos de grupo y 14 el resto |
| Botón morado fuerte | Como máximo uno: el de «Ahora». Las demás acciones son texto morado, sin fondo |
| Color | Rojo para lo vencido o urgente, ámbar para lo que no alcanza. La entrega de «Ahora», en negro. El resto, gris `#475569` |
| Botones | 44 px de alto |
| Alineación | Títulos y tarjetas arrancan en el mismo borde, con el mismo margen interno |

Las filas y los títulos de grupo son los mismos en Capacidad: allá cambian igual. El título de todas las pantallas también baja a 600.

**Aceptación:** en Mi Día hay como máximo un botón morado fuerte y las negritas son solo el saludo, la tarea de «Ahora» y los títulos de grupo. A 1440 × 900, la tarjeta «Ahora» se ve completa sin bajar.

Prototipo: `MiDiaView.tsx`, `DayBlocksCard.tsx`, `TaskLook.tsx`, `onboarding/FirstStepsCard.tsx`, `onboarding/tourSteps.ts`, `PageHeader.tsx`.

## 52. Recalcular el cronograma mueve todo (29 Dic 2026)

**Error encontrado por Pao:** en un proyecto único, «Recalcular cronograma» cambiaba solo la fecha de entrega. Las tareas pendientes y los entregables quedaban con las fechas viejas, y el aviso volvía a pedir los mismos días. **Prevalece sobre §31.9** en lo que diga distinto.

### 52.1 Una sola regla para los tres caminos

| Desde dónde | Qué calcula |
|---|---|
| Aviso «Falta del cliente: …» (Resumen del proyecto), con un insumo que bloquea, sin recibir y con la fecha acordada vencida | Cuenta con que llega **hoy**: su entregable arranca el día hábil siguiente y todo lo que sigue se corre |
| «Marcar recibido» en un insumo que llegó tarde | Lo mismo, con la fecha real en que llegó |
| «Cambiar fechas» (antes «Reforecast controlado») | Corre lo pendiente los días hábiles que se escriban |

Al confirmar se mueven juntos, en una sola operación: **entregables, aprobaciones, tareas pendientes, entrega y cronograma del cliente.** Si algo falla, no se guarda nada.

| Qué | Regla |
|---|---|
| Terminado o en revisión | No cambia |
| Línea base | No cambia. Si el proyecto no tenía, se guarda la entrega que había antes del primer cambio |
| Tareas de los entregables que se mueven | Se acomodan en las nuevas fechas según el espacio de cada persona (80 % de la jornada) |
| Tareas de otros entregables | No cambian, salvo que ya estén vencidas |
| Tareas vencidas | Se acomodan desde hoy en los espacios libres de la persona. **Ninguna tarea pendiente queda con una entrega que ya pasó** |
| Tarea en curso | Conserva su inicio; cambia su entrega |
| Día elegido a mano en «Mi semana» (§48) | Deja de aplicar si la tarea se movió |
| La entrega, cuando falta un insumo | Nunca queda antes de la que había |

### 52.2 El aviso no suma dos veces

* Al confirmar se guarda la fecha con la que se contó: `project_dependencies.assumed_arrival_date`. El entregable no empieza antes del día hábil siguiente a esa fecha.
* El mismo día, el aviso dice «El cronograma ya lo cuenta: la entrega es el …» y no muestra botón.
* Si al otro día el insumo sigue sin llegar, el botón vuelve y suma **solo los días nuevos**.
* Si llega el día con el que se contó, «Marcar recibido» no pregunta nada.
* El atraso se cuenta siempre desde la fecha acordada con el cliente.

### 52.3 La ventana, antes de confirmar

* Arriba dice qué debía entregar el cliente y cuándo, y la **nueva entrega** con los días hábiles que se corre.
* Debajo, cada entregable que se mueve con sus tareas y la aprobación del cliente, en dos columnas: «Antes» y «Nueva».
* Se cierra con la X, Escape o «Cancelar» sin cambiar nada. En un insumo que llegó tarde, el segundo botón es «Mantener fechas».

**Cambiar una fecha a mano.** ECO propone las fechas y quien confirma las puede cambiar:

| Fecha que se cambia | Qué pasa |
|---|---|
| Un entregable | Queda ese día. Sus tareas se acomodan y lo que sigue se corre |
| La entrega del proyecto | Se corre solo el último entregable. Los demás quedan como los calculó ECO |
| Una fecha antes de lo que cabe | No se aplica: queda la más próxima posible y ECO la dice («Lo más pronto es el …») |
| Un día no hábil | Pasa al siguiente día hábil |

* «Volver a las fechas que calculó ECO» deshace los cambios antes de confirmar.
* Para entregar antes de lo que cabe, se acortan los días en «Cronograma cliente».
* En el historial, la nota dice «fechas ajustadas a mano».

### 52.4 «Cambiar fechas»

* Pide la nueva entrega (antes, cuántos días), el motivo y una nota opcional. Todo lo pendiente se corre los mismos días hábiles.
* La entrega no puede quedar antes de hoy ni de la última tarea pendiente. La ventana abre con la fecha más próxima posible.
* Lo que ya estaba planeado para después de la entrega no se corre otra vez.
* Los entregables guardan desde cuándo pueden empezar: `projects.phase_not_before` (id del entregable → fecha). También se usa para las fechas cambiadas a mano de 52.3. «Ajustar», que vuelve a planear desde el inicio, lo borra.

### 52.5 Quién y qué queda registrado

* Confirman líderes, Dirección y administración. A los demás el aviso les dice «Lo recalcula quien lidera el proyecto».
* Cada cambio de entrega queda en el historial con la fecha de antes, la nueva, los días hábiles, el motivo, el insumo, quién y cuándo. Un insumo que falta o llega tarde queda como «insumo del cliente» (`client_input_delay`), no como aprobación.
* «Aplicar al cronograma» en «Cronograma cliente» usa la misma regla: tampoco deja tareas en el pasado.

**Backend (Indunova):** `GET /api/projects/{id}/schedule-shift` (vista previa) y `POST` al mismo recurso (aplica), con `reason` = `input_missing` | `input_received` | `manual`, `dependency_id`, `ends` (id del entregable o `delivery` → fecha elegida), `cause` y `note`. El servidor vuelve a calcular al aplicar.

**Aceptación:** en «Tienda Online BattSaver», con un insumo que lleva 20 días hábiles de atraso, la entrega pasa del 18 Dic al 18 Ene; «Setup de Shopify y tema» pasa del 31 Dic al 5 Ene, y «Salida a producción y capacitación», del 18 Dic al 18 Ene. Al volver a entrar ese día no hay botón. Ninguna tarea pendiente tiene una entrega anterior a hoy.

Prototipo: `schedule/scheduleShift.ts` (reglas; prueba en `scheduleShift.test.ts`), `projects/ScheduleShiftModal.tsx`, `projects/ProjectOverviewTab.tsx` y `ProjectsView.tsx`.

### 52.6 Una tarea que se mueve: qué se corre con ella

Decidido por Pao el 29 Dic 2026. Reemplaza la ventana «Esta fecha corre el cronograma» (§31.6).

Al pasar la entrega de una tarea para más tarde, la tarea queda con su fecha nueva y ECO revisa qué arrastra. Si no arrastra nada, no pregunta.

| Caso | Qué propone ECO |
|---|---|
| Otra tarea depende de ella («Se habilita cuando termine…») y ya no alcanza a empezar después | La corre: empieza el día hábil siguiente y conserva sus días de trabajo. Lo mismo con las que dependen de esa |
| Depende de ella, pero todavía alcanza | No se mueve |
| No depende de ella | No se mueve |
| La tarea, o una que se corrió, sale de la producción de su entregable (proyecto único iniciado) | Alarga ese entregable y corre los siguientes con sus tareas, las aprobaciones y la entrega |

* **Una sola ventana**, la misma de «Recalcular cronograma»: «¿Corremos también lo que sigue?», con «Qué se mueve», «Antes» y «Nueva». Botones: «Mover todo» y «Solo mover la tarea». La X y Escape equivalen a mover solo la tarea.
* En un fee no hay entrega del proyecto que mover: solo salen las tareas.
* **No se mueve** lo terminado, lo entregado, lo que está sin fecha ni «Todo el mes». Lo que ya empezó conserva su inicio.
* Una tarea de los entregables siguientes que ya estaba planeada para las fechas nuevas no se corre otra vez.
* Adelantar una tarea o ponerle una fecha que ya pasó no mueve nada más. Que una tarea se venza tampoco mueve nada sola: se pregunta cuando alguien le cambia la fecha.
* **Dónde pregunta:** en cualquier lugar donde se cambie la entrega de una tarea. En el prototipo son dos: el detalle de la tarea («Cronograma» › «Cambiar») y Capacidad, al arrastrar y aceptar mover la entrega. Ahí «Deshacer» devuelve también lo que se corrió.
* **Quién confirma:** quien puede editar el proyecto (§39.4). Si la fecha la cambia alguien que no puede, se mueve solo su tarea y a los responsables del proyecto les llega un aviso en la campana: «Oscar cambió la fecha. Revisa otras 4 tareas y la entrega del proyecto».
* **Avisos:** al responsable de cada tarea que se corrió le llega «{Tarea} ahora se entrega el {fecha}. Se corrió porque {tarea} se movió». Queda en la actividad de la tarea.
* **Historial:** si cambia la entrega del proyecto, queda en el historial (52.5) con `cause` = `internal_execution_delay` y `task_id`. La línea base no se mueve.

**Backend (Indunova):** el mismo recurso `schedule-shift` de 52.5 (`GET` vista previa, `POST` aplica), con `reason` = `task_moved`, `task_id`, `scheduled_date` y `due_date`. Al aplicar se guarda todo en una sola transacción.

**Aceptación.** Con «Banners» (29 Dic) → «Landing» (30 Dic) → «Pauta» (31 Dic), al pasar Banners al 4 Ene: Landing queda el 5 y Pauta el 6. Una tarea suelta del 30 Dic se queda ese día.

**Pendiente en el prototipo:** «Recalcular cronograma» (52.1) acomoda las tareas dentro de su entregable sin revisar el orden entre las que dependen una de otra. En producción debe respetarlo.

Prototipo: `schedule/scheduleShift.ts` (`planTaskMove`), `schedule/taskMove.test.ts`, `projects/TaskMoveModal.tsx`.

## 53. Encabezado del proyecto: cada dato una sola vez (29 Dic 2026)

Pedido por Pao: «Presupuesto» no decía si eran horas vendidas ni mostraba las no facturables, y el estado salía tres veces.

| Antes | Ahora |
|---|---|
| Presupuesto · «Bolsa cotizada» | **Horas vendidas** (en un fee, «del mes») |
| No se veían | **«Aparte, N h no facturables»**, debajo de las vendidas y solo si el proyecto tiene |
| Ejecución | **Horas ejecutadas**, con su barra y «N % de lo vendido» |
| Tareas 5/13 (38 %) | **Tareas terminadas** «5 de 13» y las pendientes |
| Cronograma, con inicio, fin y estado | **Entrega**. Debajo, lo que toca saber: «Pasó hace N días hábiles», «Pactada … · N días hábiles más» o «Empezó el …». En un fee, «Fin del contrato» |
| Estado en tres lugares | Una vez, junto al nombre, con «Ajustar» |
| «Rondas de ajuste» en el encabezado | Solo en Resumen › «Cronograma y rondas de ajuste» |
| Cliente en la ruta y otra vez en la tarjeta | Solo en la ruta de arriba. Al tocarlo abre el cliente |

* **Las no facturables no suman** a las vendidas ni al porcentaje. Su tiempo cargado tampoco cuenta en «Horas ejecutadas»: si contara, el proyecto parecería gastado sin estarlo. Se guardan por rol (#243): `projects.non_billable_role_budgets`.
* Si falta trabajo por planear, dice «N h por agendar» (§40.1).
* La barra pasa a amarillo al 80 % y a rojo sobre el 100 %, como la alerta del 80 % (§41.10).
* **Interno, no facturable** (§41.3): «Horas estimadas» y «Horas cargadas». La línea de contexto dice «interno, no facturable».
* Los permisos no cambian.

**Pendiente en el prototipo:** las tareas no se pueden marcar como no facturables; el encabezado solo muestra las horas acordadas.

Prototipo: `ProjectsView.tsx` (encabezado) y `types.ts` (`nonBillableRoleBudgets`).

## 54. «Carga del equipo» que respeta la decisión y «Editar proyecto» como en producción (29 Dic 2026)

Pedido por Pao: el texto de la alerta debía ser un tooltip, la alerta seguía después de elegir a otra persona, y «Editar proyecto» del prototipo no se parecía al de producción.

### 54.1 «Carga del equipo»

**Por qué volvía a salir.** Una tarea de 12 h tenía un solo día hábil antes de su entrega. En un día caben 8 h, así que no le cabe a nadie: al cambiar de persona, ECO repetía la alerta con el nombre nuevo. El problema eran las fechas y ECO solo ofrecía cambiar de persona.

| Antes | Ahora |
|---|---|
| Párrafo de explicación siempre a la vista | Un ícono de información junto al título |
| «Oscar llega al 150 % de su jornada» | La razón: «Oscar tiene 1 día hábil para 12 h. Entrega: 4 Ene» |
| «Nadie más del rol tiene espacio: mueve la fecha» | Botón con la fecha: **«Entregar el 5 Ene»** |
| Elegir a otra persona repetía la alerta | Elegir es decidir: la alerta de esa tarea se cierra |

* **Qué propone, en orden:** 1) «Asignar a {persona}» si alguien del rol o de un rol afín tiene espacio; 2) si nadie, «Entregar el {fecha}»: la primera entrega en que le cabe a quien ya la tiene, sin atrasarle otra tarea. Busca hasta 60 días. En «Todo el mes» no se propone fecha.
* «Entregar el…» cambia la entrega y, si arrastra otras tareas, pregunta si se corren (§52.6).
* **Otra persona:** la lista dice «le cabe», «le caben N h» o «no disponible». Si se elige a alguien a quien no le cabe, sale un aviso con lo que sí le cabe y «Deshacer». No bloquea.
* **La alerta vuelve** solo si cambian la persona, las horas o la entrega. «Ignorar» usa la misma regla.
* Al reasignar, la persona anterior sale de la tarea por completo; antes quedaba guardada como participante.

**Backend:** `GET /api/projects/:id/load-suggestions` agrega `fits_by` (fecha o vacío) y `workdays`. La decisión se guarda por tarea con `user_id`, `hours` y `due_date`, y vale para todos los que ven el proyecto.

**Aceptación:** con una tarea de 12 h del 1 al 4 Ene (el 1 es festivo), la alerta propone «Entregar el 5 Ene». Al aceptar, no vuelve. Al elegir a otra persona, tampoco.

### 54.2 «Editar proyecto»: los campos de producción

Prevalece producción. El prototipo ahora tiene los mismos campos, en el mismo orden:

Nombre · Código · Responsables del proyecto · Tipo de proyecto y Horas vendidas · Valor sin IVA · Inicio y Fin planeado · Calendario de festivos · Horas no facturables por rol · Horas del mes que no se consumen (solo fee) · Fijar como plan original · Entidad fiscal inicial · «Guardar configuración».

* **Salen «Estado» y «Brief»**, que producción no muestra ahí. El proyecto se inicia, se cierra y se archiva desde su página.
* **Responsables:** lista con casillas, también en Nuevo proyecto. El primero marcado es el principal.
* **Interno, no facturable** (§41.3): «Horas estimadas», sin valor, sin horas no facturables y sin entidad fiscal.
* Cerrar con cambios sin guardar pregunta antes (§41.1). Si falta algo, lo dice junto al botón.
* Guardar solo cambia lo que se tocó: abrir y guardar no reemplaza las horas del alcance ni el valor de la cotización.

**Tres ajustes que producción debe revisar:**

1. **Fechas de un proyecto iniciado:** aquí quedan de solo lectura y se cambian con «Cambiar fechas» (§52) o, en un fee, con «Renovar fee», que también mueven las tareas. Si se cambian en este formulario, la entrega se mueve y las tareas no.
2. **Plan original:** si se fijó aquí, «Iniciar proyecto» no lo reemplaza.
3. **Textos:** sobra «El tipo de proyecto usa solo los tres valores del catálogo», que es una nota técnica. En un fee, el campo dice «Horas vendidas al mes» (§41.3).

**Sin verificar en producción:** solo se tuvo a la vista el formulario de un fee sin iniciar. Falta mirar el de un proyecto único y el de uno interno, y cuáles son los tres tipos del catálogo; el prototipo tiene «Proyecto único», «Fee mensual» y la casilla «Interno · no facturable».

### 54.3 Horas del mes en un fee en curso

* La bolsa nueva vale **desde el mes en curso**. Los meses cerrados conservan la suya; si no, cambiaría también el saldo que pasa al mes siguiente.
* Las renovaciones que aún no empiezan toman la bolsa nueva.
* Contrato terminado: el campo queda de solo lectura. Las horas nuevas se acuerdan con «Renovar fee».

**Pendiente en el prototipo:** el calendario de festivos se guarda, pero todavía no cambia las fechas que se planean (solo conoce los festivos de Colombia).

Prototipo: `projects/ProjectConfigModal.tsx`, `projects/projectConfig.ts` (reglas; prueba en `projectConfig.test.ts`), `projects/ProjectResponsiblesField.tsx`, `schedule/teamLoadAdvisor.ts` (prueba en `teamLoad.test.ts`), `schedule/feeCycles.ts` (`hourChanges`) y `ProjectsView.tsx`.

## 55. Detalle de la tarea: igual a producción, y retrabajo sin pedir nombres (29 Dic 2026)

Pao comparó el detalle de la tarea con producción. **Prevalece producción**, salvo en lo marcado como error.

### 55.1 «Estado»

* El campo se llama **«Estado»**, junto a «Prioridad»: Por hacer · En proceso · En revisión · Completada. «Terminada» pasa a **«Completada»**.
* Lo ven los responsables del proyecto y Dirección. Los demás avanzan con el botón de arriba (Iniciar, Entregar, Terminar).
* Pasa por los mismos pasos que los botones:

| Cambio a mano | Qué hace ECO |
|---|---|
| A «Completada», con revisión | Queda aprobada por quien la cambió |
| A «Completada» en una tarea propia que revisa otra persona | No la cambia: «La aprueba {persona}» |
| De «En revisión» a «En proceso», si es quien revisa | Pide qué hay que ajustar, como «Devolver» |

* «Sin revisión»: no aparece «En revisión».
* Si alguien la pasa a «En revisión» sin entrega, el aviso no dice «{Persona} la entregó».

⚠ **Por confirmar con Indunova:** quién ve «Estado» hoy en producción. Solo se vio con el usuario de Pao (Admin de sistema).

### 55.2 Retrabajo: lo registra quien está en sesión

Producción pide escribir quién lo solicitó o lo detectó. Es texto libre: acepta cualquier cosa y no dice quién lo registró.

| Qué pasa en producción | Qué debería pasar (como en el prototipo) |
|---|---|
| Pide «Solicitado por» o «Detectado por» | No pide nombres. Se ve «Registró {persona}», tomado de la sesión |
| Un error interno toma la «Ronda 1» y el primero del cliente queda como «Ronda 2» | Solo el feedback del cliente lleva ronda, numerada aparte: «Cliente · ronda 1». El interno dice «Error interno» |
| Después de registrarlo, la tarea sigue «En revisión» | Vuelve a «En proceso» y a la agenda de quien la hace, con las horas del ajuste (§48.4) |
| «1 h dedicadas» | Son horas reservadas para el ajuste: se ven sin «dedicadas». Lo trabajado sale de los registros de tiempo |

* Si importa quién lo pidió del lado del cliente, se escribe en «Qué pidió el cliente».
* **Formulario:** «Lo pidió el cliente» o «Error interno», qué pasó y horas para el ajuste. En los del cliente, la casilla **«No estaba en lo cotizado»** reemplaza la lista de causas. Una frase dice la consecuencia: «Será la ronda 2 del cliente en esta tarea», «ECO le avisa a Comercial para cotizarlo» o «No gasta rondas del cliente ni se cobra».
* **Cambio de alcance:** no es ronda y siempre avisa a Comercial (alerta `COTIZAR`).
* Queda **un solo mensaje** en la tarea, firmado por quien lo registró. A quien la hace le llega un aviso, no dos.

**Backend:** `POST /api/tasks/{id}/reworks` recibe `origin`, `root_cause`, `reason` y `estimated_hours`. `created_by_user_id` sale de la sesión y el servidor ignora cualquier nombre que llegue. `client_round` lo calcula el servidor y va vacío si `origin = internal` o `root_cause = scope_change`. Los registros anteriores conservan su texto; las rondas ya guardadas se vuelven a numerar contando solo las del cliente.

**Aceptación:** en una tarea «En revisión», registrar un error interno la devuelve a «En proceso» y no suma rondas. Si después el cliente pide un cambio, es la ronda 1. En ningún momento se escribe un nombre.

### 55.3 Lo demás, como en producción

* **Entregable:** en el encabezado, quien edita el proyecto puede pasar la tarea a otro.
* **Dependencias:** se agregan y se cambian desde la tarea. Solo aparecen tareas abiertas del mismo proyecto (y del mismo mes, en un fee) que no la estén esperando a ella.
* **Rol:** se cambia ahí mismo; antes era de solo lectura.
* **Botones:** «Devolver» y «Aprobar y completar».
* **Horas** en horas y minutos: «17 h 30 min».
* **Comentarios:** sin negrita, cursiva, listas, código ni citas. Quedan mencionar, referenciar tarea, adjuntar, enlace y emoji.

**Error de producción:** en una tarea con «Revisa: {persona}», el aviso de arriba dice «sin revisión». Los dos deben leer el mismo dato.

Prototipo: `TaskDetailModal.tsx`, `tasks/rework.ts` (reglas; prueba en `rework.test.ts`), `tasks/taskDependencies.ts` (`dependencyOptions`) y `TaskFlowPrototype.tsx` (`handleAddRework`).
