# Revisión independiente de #333 y #311 — Supervisor Agy (08-10-2026)

**Rol:** Supervisor independiente (`CLAUDE.md`, «Hay un supervisor independiente»).  
**Árbol de trabajo:** `F:/Code/VT-agy`, rama `agy/333` (base `ae7a364`).  
**Modalidad:** Sólo lectura, sin ejecutar suites pesadas, sin alterar código de producto ni cerrar issues en GitHub.  
**Objeto:** Dictamen técnico y contraste independiente de los cierres de:
- **#333** (`origin/main` = `ae7a364`, commit `b43d301`, migración `0085`).
- **#311** (`main` local = `a242268` / `00d48d9`, rescate de trabajo de Agy y medición navegador).

---

## 1. Veredictos

| Issue | Veredicto | Resumen |
|---|---|---|
| **#333** | **APPROVE_WITH_FINDINGS** | La integridad del dato en base (migración 0085: 3 disparadores), el guard del API (`policy.guard.ts`) y los selectores web cumplen la regla técnica (empresa → `representante_empresarial`, universidad → `gestor_institucional`, operador/estado → `gestor_regional`). Se constata que la migración se aplicó con 4 membresías y 8 necesidades fuera de regla en producción (Decisión interina I-4 frente a la literalidad original de la issue), y que la acreditación del despliegue web en el vigía depende de la API de estados de GitHub leída con credencial de usuario, no de una sonda directa del front servido. |
| **#311** | **APPROVE_WITH_FINDINGS** | Los estados de carga y error cumplen con `role="status"` y `role="alert"`, axe sin violaciones y retención de desbordes en las 29 pantallas originales. Las pantallas omitidas (`/mi-trabajo`, `SessionGuard` y `/contexto`) fueron medidas empíricamente por Agy en Chrome local (1440 y 390 px): `SessionGuard` y `/mi-trabajo` cumplen íntegramente (axe 0, roles ARIA y sin desborde), pero la medición descubrió un **defecto nuevo de producto en `/contexto` (H-311-05)**: cuando la llamada a contextos falla (500), la pantalla queda congelada indefinidamente en `role="status"` («Cargando tus contextos.») sin emitir `role="alert"` debido a un retorno temprano en `contexto/page.tsx:86`. Los objetivos táctiles sub-44 px detectados en vistas ya cargadas corresponden legítimamente a issues de interfaz y no a los estados de carga. |

---

## 2. Ataque a los seis puntos del encargo

### 1. #333 — Disparador de `membership`: ¿hay combinación de columnas que dé autoridad nueva sin pasar por la comprobación?

**Dictamen:** **NO hay ninguna combinación de columnas que otorgue autoridad nueva saltándose la comprobación.**

**Análisis técnico:**
El disparador `vt_membership_rol_corresponde_al_tipo` (`db/migrations/0085_rol_y_tipo_de_organizacion_van_atados.sql`, líneas 143–165) ejecuta:
```sql
IF TG_OP = 'UPDATE'
   AND NEW.role IS NOT DISTINCT FROM OLD.role
   AND NEW.organization_id IS NOT DISTINCT FROM OLD.organization_id
   AND NEW.vt_identity_id IS NOT DISTINCT FROM OLD.vt_identity_id
   AND NOT (
         NEW.status = 'active'
         AND (
               OLD.status IS DISTINCT FROM 'active'
            OR NEW.valid_from < OLD.valid_from
            OR (OLD.valid_until IS NOT NULL
                AND (NEW.valid_until IS NULL OR NEW.valid_until > OLD.valid_until))
             )
       )
THEN
  RETURN NEW;
END IF;
```

Para que una mutación en `membership` otorgue autoridad en VinculaTerritorio (`active_membership`), se requiere:
1. `NEW.organization_id`: La pertenencia a la organización. Si cambia, `NEW.organization_id IS NOT DISTINCT FROM OLD.organization_id` es falso y se evalúa la regla completa.
2. `NEW.role`: El rol operativo. Si cambia, la condición no se cumple y se evalúa la regla completa.
3. `NEW.vt_identity_id`: La persona beneficiaria. Si cambia, la condición no se cumple y se evalúa la regla completa.
4. `NEW.status = 'active'`: Si la membresía estaba revocada o suspendida (`OLD.status != 'active'`), la cláusula `OLD.status IS DISTINCT FROM 'active'` se activa y fuerza la validación completa.
5. Vigencia temporal (`valid_from` y `valid_until`):
   - Si la membresía iniciaba en el futuro (`valid_from > now()`), adelantar su vigencia (`NEW.valid_from < OLD.valid_from`) activa la comprobación obligatoria.
   - Si la membresía estaba expirada (`OLD.valid_until < now()`), prolongar su vigencia (`NEW.valid_until > OLD.valid_until`) o volverla indefinida (`NEW.valid_until IS NULL`) activa la comprobación obligatoria.

Las únicas columnas que pueden modificarse sin activar la validación son:
- `last_organization_id` y `last_used_at`: Registran la memoria de interfaz del último contexto seleccionado (migración 0048). No confieren permisos porque `ContextController.activateContext` valida independientemente contra `active_membership`.
- `valid_until` cuando se acorta (`NEW.valid_until < OLD.valid_until`): Reduce vigencia, no da autoridad nueva.
- `valid_from` cuando se pospone (`NEW.valid_from > OLD.valid_from`): Retrasa vigencia.
- `status` cuando pasa a `'suspended'` o `'revoked'`: Retira autoridad.

El caso de dos pasos (suspender, alargar `valid_until` y luego reactivar) queda cerrado en el segundo paso, ya que al pasar de `'suspended'` a `'active'` la cláusula `OLD.status IS DISTINCT FROM 'active'` fuerza la validación contra la regla de tipo de organización.

---

### 2. #333 — Filas fuera de regla en producción: ¿siguen dando un permiso que la regla nueva prohíbe?

**Dictamen:** **NO para la regla nueva (`need.create`); SÍ conservan capacidades estándar de miembro institucional que no fueron revocadas.**

**Análisis de `apps/api/src/guards/policy.guard.ts`:**
En producción existen 4 membresías fuera de regla (3 activas: `estado`/`gestor_institucional`, `estado`/`representante_empresarial`, `universidad`/`representante_empresarial`; 1 revocada: `universidad`/`gestor_regional`) y 8 necesidades en organizaciones que no son empresas.

Para la membresía activa `representante_empresarial` en una universidad:
1. **`need.create` (lo que la regla nueva vino a prohibir):**
   - En `policy.guard.ts` (líneas 584–598):
     `if (requiredPolicy === "need.create" && ctx.organizationKind !== NEED_CREATE_ORGANIZATION_KIND)`
     Comprueba explícitamente `organizationKind !== 'empresa'`. Arroja `403 ForbiddenException`: *"Las necesidades las registra una empresa, y la organización con la que estás trabajando no lo es..."*.
   - En la base de datos (segunda barrera independiente): el disparador `need_la_registra_una_empresa` de la migración 0085 aborta cualquier `INSERT INTO need` si `organization.kind != 'empresa'`.
   - **Resultado:** El permiso prohibido por la regla nueva está totalmente bloqueado tanto en el API como en PostgreSQL.
2. **Lo que SÍ puede hacer hoy esa membresía:**
   - `need.update`, `need.convert` y `challenge.create`: `NEED_UPDATE_ROLES` permite `representante_empresarial` y `gestor_institucional`. Por tanto, sobre las necesidades preexistentes de esa universidad, puede editarlas y convertirlas en desafíos (facultad que un `gestor_institucional` legítimo de esa universidad también posee).
   - Políticas de dominio generales: `need.view`, `challenge.view`, `project.*`, `training.*`, `knowledge.*`, `internship.*`, `funding.*`, `agreement.*`, `meeting.*`, `indicator.*`, `capability.*`, `organization.view`, `unit.view`.
3. **Lo que NO puede hacer:**
   - `membership.manage`, `unit.manage`, `organization.manage`: Exigen `MEMBERSHIP_ADMIN_ROLES = ["gestor_institucional", "gestor_regional"]`. Al tener rol `representante_empresarial`, queda denegado. Paradójicamente, en esa universidad tiene *menos* privilegios administrativos que un `gestor_institucional`.
   - `organization.export` y `need.export`: Denegados por no estar en `ORGANIZATION_EXPORT_ROLES` ni `EXPORT_ROLES`.

---

### 3. #333 — El vigía: qué parte de «el HEAD de main está desplegado» queda acreditada

**Dictamen:**
- **API:** **ACREDITADO plenamente.** `https://plataforma.vinculaterritorio.cl/api/v1/health` publica el commit exacto `ae7a364` mediante sonda HTTPS real sobre el dominio de producción, y `git ls-remote origin main` ratifica que el remoto está en `ae7a364`.
- **WEB:** **ACREDITADO DE MANERA INDIRECTA / CONDICIONADA (no por sonda al frontend servido).**

**Detalle del hallazgo:**
1. `scripts/vigilar-produccion.mjs` (líneas 243–283) evalúa el frontend leyendo `gh api repos/vinculaterritorio/vt-plataforma/commits/<sha>/status`, filtrando por el contexto `Vercel`.
2. El script de despliegue en worktree dio `exit 0` únicamente porque en el worktree no existía `.env`, lo que provocó que `entornoGh()` (`scripts/gh-credencial.mjs`) no inyectara un `GH_TOKEN` inválido y delegara en el keyring local del desarrollador (`cherrera0001`), saltándose la regla LEARN-049 (`GITHUB_TOKEN_CLASIC` del `.env`).
3. En el árbol principal, donde `.env` contiene el token vencido (401), la misma consulta retorna `exit 2 (NO MEDIDO)`.
4. Aun con credencial válida, consultar la API de GitHub únicamente acredita que Vercel reportó `state: success` para ese commit; **no acredita** qué bundle o commit está sirviendo en este instante el CDN de Vercel en `plataforma.vinculaterritorio.cl` (un rollback manual en el panel de Vercel o un retraso de propagación no es detectable por el vigía, tal como documenta la línea 248 del propio script).

---

### 4. #311 — El método: qué pantallas con estado de carga quedaron fuera

**Dictamen:**
Se auditaron 29 archivos `page.tsx` correspondientes a rutas bajo `(protected)`. De los 52 archivos de código que importan o usan `<Cargando>` (29 páginas + 23 componentes), quedaron fuera:

1. **Pantallas completas alcanzables no incluidas en las 29:**
   - **`/mi-trabajo`** (`apps/web/src/app/(protected)/mi-trabajo/page.tsx`): Es la página de inicio tras iniciar sesión. No fue incluida en la lista de las 29 páginas medidas. Incrusta dos componentes de carga asíncrona: `<NeedsList />` y `<WorkQueue />`.
   - **`/contexto`** (`apps/web/src/app/contexto/page.tsx`): Pantalla de selección de organización tras autenticarse. No importa `<Cargando>` pero contiene estado de carga accesible nativo (`<p role="status">Cargando tus contextos.</p>`). No estuvo en la muestra de las 29.
2. **Carga inicial de sesión (`SessionGuard`):**
   - El método de medición forzó dejar pasar las respuestas de `/api/v1/session` y `/api/v1/contexts` para permitir que el `Shell` montara. En consecuencia, el estado de carga de sesión en `SessionGuard` («Cargando tu sesión…») no se midió en la pasada inicial de las 29 páginas.
3. **Componentes con carga diferida o condicional dentro de pantallas:**
   - De los 23 componentes restantes que usan `<Cargando>`, varios representan sub-pantallas o paneles que se activan bajo interacción o pestañas específicas (`AiUsagePanel.tsx`, `ChallengeMatching.tsx`, `ProjectFunding.tsx`, `ProjectMeetings.tsx`, `TrainingGaps.tsx`, `TrainingOffers.tsx`, `SubjectFundingPrescreens.tsx`, `FichaDeMiOrganizacion.tsx`, `CoberturaTerritorial.tsx`, `ContextSwitcher.tsx`).

#### Medición empírica independiente ejecutada por Agy (08-10-2026)

Para despejar las omisiones de la pasada general, el supervisor ejecutó una medición en Chrome local (versión 154, sin `--enable-automation`, contra `http://localhost:3000` con `axe-core 4.13.0`):

| Escenario | Ancho | `<h1>` accesible | Anuncio de estado / alerta | axe (WCAG 2.x AA) | Desborda | Controles < 44 px |
|---|---|---|---|---|---|---|
| `SessionGuard` (Carga) | 1440 | «VinculaTerritorio» | `role="status"`: «Cargando tu sesión…» | 0 violaciones | No | 0 |
| `SessionGuard` (Carga) | 390 | «VinculaTerritorio» | `role="status"`: «Cargando tu sesión…» | 0 violaciones | No | 0 |
| `SessionGuard` (Fallo 500) | 1440 / 390 | «Entrar» (redirige `/login`) | `role="status"`: «Tu sesión caducó...» | 0 violaciones | No | 0 |
| `/mi-trabajo` (Carga) | 1440 | «Mi trabajo» | 2 × `role="status"`: «Cargando tus pendientes…» y «Cargando necesidades…» | 0 violaciones | No | 0 |
| `/mi-trabajo` (Carga) | 390 | «Mi trabajo» | 2 × `role="status"`: «Cargando tus pendientes…» y «Cargando necesidades…» | 0 violaciones | No | 0 |
| `/mi-trabajo` (Fallo 500) | 1440 | «Mi trabajo» | 2 × `role="alert"`: «No se pudieron cargar los pendientes…» y «El servidor no pudo atender…» | 0 violaciones | No | 0 |
| `/mi-trabajo` (Fallo 500) | 390 | «Mi trabajo» | 2 × `role="alert"`: «No se pudieron cargar los pendientes…» y «El servidor no pudo atender…» | 0 violaciones | No | 0 |
| `/contexto` (Carga) | 1440 / 390 | (no tiene) | `role="status"`: «Cargando tus contextos.» | 0 violaciones | No | 0 |
| `/contexto` (Fallo 500) | 1440 / 390 | (no tiene) | **NINGUNO (`role="alert"` ausente)** · permanece en «Cargando tus contextos.» (**DEFECTO H-311-05**) | 0 violaciones | No | 0 |

**Resultado:**
- `SessionGuard` y `/mi-trabajo` cumplen todos los criterios de #311 (anuncio accesible, axe 0, sin desborde móvil y sin objetivos táctiles degradados en carga).
- Se detectó un defecto real no visto antes en `/contexto`: ante error 500 en `/api/v1/contexts`, la aplicación permanece en estado de carga infinito y nunca informa el error al usuario ni por pantalla ni por tecnología asistiva (`H-311-05`).

---

### 5. #311 — La prueba nueva (`postura-cargando.test.tsx`): ¿puede pasar con el defecto presente?

**Dictamen:** **NO puede pasar con el defecto original.**

**Análisis de la prueba:**
La prueba (`apps/web/src/app/(protected)/admin/seguridad/postura-cargando.test.tsx`) utiliza `vi.hoisted` para reemplazar todas las funciones exportadas de `@/services/security` y `@/services/platform` por funciones que retornan `new Promise(() => {})` (promesas que jamás resuelven ni rechazan).

1. Con el defecto original (`<p className={styles.cargando}>Consultando la postura de seguridad…</p>`):
   - Caso 1 (`mientras la consulta no responde hay un role="status" que lo dice`): Busca todos los elementos con `role="status"`. Como el `<p>` carecía de rol y ningún otro elemento en la página lo provee, `anuncios.some(...)` retorna `false`. La prueba **falla**.
   - Caso 2 (`el texto de carga no queda además en un párrafo mudo`): Busca el texto de carga y verifica `el.closest('[role="status"]') !== null`. Al ser un `<p>` sin rol ancestro con `role="status"`, retorna `null`. La prueba **falla**.
   - Por tanto, la prueba es efectiva para discriminar el defecto puntual de omisión de rol.
2. **Límites de la prueba (lo que NO mide):**
   - La prueba **no ejecuta `axe`**: no valida si el contenedor de carga presenta problemas de contraste, jerarquía de encabezados o landmarks en ese estado.
   - La prueba asume que la consulta siempre queda retenida; no valida el estado de error (`error ? <p role="alert">`) en caso de que la promesa rechace con fallo de red o 500.

---

### 6. #311 — Los tres objetivos táctiles sub-44 px: ¿es correcto dejarlos fuera?

**Dictamen:** **SÍ es correcto dejarlos fuera del alcance de #311; pertenecen a issues de UI/componentes de vistas cargadas.**

**Análisis:**
El encargo de #311 estuvo delimitado a:
> *«Estados de carga: ninguno es accesible, y cada entrada pinta tres «Cargando…» en cascada»*

Los tres elementos medidos a 390 px con altura < 44 px:
1. `/capabilities`: Casilla «Sólo las de mi organización» (`@vt/ui` Checkbox: control 24×24, texto 24 px, contenedor 44 px que no captura el evento de toque).
   - **Pertenece a:** Componente `Checkbox` de `@vt/ui` (DoD de 7 puntos en packages/ui, issue histórica #46 / Épica #308 de accesibilidad de formularios).
2. `/admin/organizations`: Botón «Elige el archivo…» de importación masiva (134×40 px).
   - **Pertenece a:** Accesibilidad de controles de subida de archivos en pantallas de administración. Aunque #311 abordó el selector de archivo de `NeedForm.tsx:360`, el de importación de organizaciones en `/admin/organizations` quedó fuera del spec de #311.
3. `/admin/dashboard`: Enlace «Inicio» de la miga de pan (Breadcrumbs: 33×22 px).
   - **Pertenece a:** Componente de navegación / migas de pan. En WCAG 2.2 (Criterio 2.5.8 Target Size Minimum), los enlaces de texto inline o migas tienen excepciones de espaciado o rediseño de barra de navegación móvil.

Ninguno de los tres elementos forma parte del estado `<Cargando>` ni de `<FalloDeCarga>`. Incluirlos en #311 habría violado el principio de alcance único y mezcla de responsabilidades.

---

## 3. Tabla de hallazgos

| ID | Issue | Fichero y línea | Por qué | Qué habría que hacer |
|---|---|---|---|---|---|
| **H-333-01** | #333 | `db/migrations/0085_rol_y_tipo_de_organizacion_van_atados.sql:41` | Discrepancia con el criterio original de GitHub: la issue pedía «la migración no se aplica si hay alguna sin resolver». Se aplicó con 4 membresías y 8 necesidades fuera de regla en producción en virtud de la Decisión interina I-4 y la orden del dueño del 08-10. | Ratificar formalmente en gobernanza la Decisión D-6 sobre el destino final de las 4 membresías y 8 necesidades registradas en `docs/operaciones/consulta-membresias-fuera-de-regla.sql`. |
| **H-333-02** | #333 | `scripts/vigilar-produccion.mjs:267-271` | El vigía en el script de despliegue pasó con exit 0 porque el worktree carecía de `.env` y usó el keyring personal del usuario (`cherrera0001`), eludiendo LEARN-049. En el árbol principal da `exit 2 (NO MEDIDO)` por `GITHUB_TOKEN_CLASIC` vencido (401). Además, no sondea el bundle web servido en vivo. | Actualizar `GITHUB_TOKEN_CLASIC` en el `.env` raíz y añadir al vigía una verificación del SHA o artefacto web servido directamente en producción si Vercel lo expone. |
| **H-333-03** | #333 | `apps/web/src/app/(protected)/admin/memberships/page.tsx:88` | Textos residuales de rol administrativo: `/memberships` y `/admin/memberships` aún mencionan a «Gestor institucional o Gestor regional» como quienes administran en pantalla sin distinguir el tipo de empresa. | Queda absorbido y en curso bajo la issue #342 (paso B en interfaz). |
| **H-311-01** | #311 | `apps/web/src/app/(protected)/mi-trabajo/page.tsx:21` | `/mi-trabajo` (pantalla de inicio del usuario autenticado) y `/contexto` no formaron parte de las 29 páginas medidas en navegador. **Medido por Agy el 08-10-2026:** `/mi-trabajo` cumple íntegramente en carga y fallo (axe 0, sin desborde). La medición de `/contexto` destapó el defecto H-311-05. | Resuelto para `/mi-trabajo`. Atender H-311-05 en `/contexto`. |
| **H-311-02** | #311 | `apps/web/src/components/SessionGuard.tsx:55` | El estado inicial de carga de sesión («Cargando tu sesión…») fue omitido en la pasada general de 29 pantallas. **Medido por Agy el 08-10-2026:** en Chrome local cumple con `<h1>VinculaTerritorio</h1>`, `role="status"`, axe 0 violaciones y sin desborde a 1440 y 390 px. | Resuelto por medición empírica independiente. |
| **H-311-03** | #311 | `apps/web/src/app/(protected)/admin/seguridad/postura-cargando.test.tsx:32` | La prueba unitaria de la postura de seguridad solo comprueba la presencia de `role="status"` y la ausencia de párrafo mudo; no corre `axe` ni valida el estado de fallo (`500`). | Añadir assertions con `jest-axe` a `postura-cargando.test.tsx` similares a `SessionGuard.test.tsx`. |
| **H-311-04** | #311 | `packages/ui/src/components/Checkbox/` | La casilla de verificación de `@vt/ui` en `/capabilities` y el enlace de inicio en migas de `/admin/dashboard` miden menos de 44 px de área táctil efectiva a 390 px. | Abrir o asignar a la deuda de accesibilidad de formularios (Épica #308 / #345) para asegurar área de toque efectiva de 44×44 px en móviles. |
| **H-311-05** | #311 | `apps/web/src/app/contexto/page.tsx:86-96` | **Defecto en fallo de carga:** Si `/api/v1/contexts` responde 500 o falla la red, la variable de estado `contextos` permanece en `null`. La cláusula `if (contextos === null)` hace un retorno temprano devolviendo `<p role="status">Cargando tus contextos.</p>`, ocultando el bloque `{error && <p role="alert">...}` de la línea 125. El usuario queda atrapado en carga perpetua sin saber qué ocurrió ni qué hacer. | Modificar `contexto/page.tsx` para que si `contextos === null` pero existe `error`, pinte `<p className={styles.error} role="alert">{error}</p>`. |

---

## 4. NO MEDIDO

1. **Pruebas en navegador con lector de pantalla asistivo real (NVDA / VoiceOver):** Se constató la presencia técnica de los atributos `role="status"` y `role="alert"` en el DOM, pero no la experiencia de pronunciación y timing de live regions con lectores de pantalla físicos.
2. **Despliegue web en caliente:** No se midió el SHA del código JavaScript servido por Vercel en `plataforma.vinculaterritorio.cl` por falta de endpoint o metadato de commit expuesto en el frontend.
3. **Ejecución de suites pesadas locales:** En cumplimiento estricto del encargo de supervisión, no se ejecutaron `pnpm verify`, `pnpm gate` ni `pnpm e2e`.
*(Nota: la carga inicial de sesión en `SessionGuard`, `/mi-trabajo` y `/contexto` fueron despejadas y medidas empíricamente por Agy en Chrome local el 08-10-2026).*
