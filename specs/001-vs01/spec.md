# Spec VS-01 — Identidad, contexto, necesidad y desafío

**Fase:** F2 · **Rector:** PROMPT_ARRANQUE §F2 · **Slice:** VS-01 (Paquete §I)
**Formato por spec:** Estado · Origen (VT-* + ruta) · Necesidad · Comportamiento · Criterio de aceptación (prueba del reemplazo) · Fuera de alcance · Depende de · Verificado por.
**Diseño visual:** `specs/001-vs01-ui/design/` (sincronizado a Claude Design, proyecto "VinculaTerritorio VS-01").

---

## S-001 — Autenticación y sesión
**Estado:** Definida · **Origen:** VT-INT-IAM-001, VT-SEC-API-001 (ANX-01); VT-US-0001 (`definicion/03_Ejecucion/D1_Backlog/D1_Backlog_VS-01.csv`); WF-01 (Paquete §III.5).
**Necesidad:** acceder con identidad segura sin exponer la complejidad de Auth0.
**Comportamiento:** login OIDC Authorization Code+PKCE vía BFF (B4 §36); sesión server-side con cookie Secure/HttpOnly/SameSite (B4 §37-38); logout; expiración dirige a WF-01 con mensaje de sesión expirada.
**Criterio (reemplazo):** un desarrollador nuevo verifica: (1) tras login existe cookie de sesión HttpOnly y **ningún** token en localStorage/JS (VT-US-0001); (2) login fallido no crea filas en `person`/`vt_identity`; (3) request a `/api/v1/needs` sin sesión → 401 `VT_AUTH_REQUIRED`.
**Fuera de alcance:** SSO institucional (INT-B), MFA de usuarios ordinarios (VT-SEC-IAM-003 aplica a privilegiados).
**Depende de:** Auth0 tenant (bloqueo A6). **Verificado por:** VT-TST-VS01-001/002.

## S-002 — Identidad canónica y vinculación
**Estado:** Definida · **Origen:** VT-IAM-RF-001 (P0), VT-IAM-RF-002 (P0), VT-DAT-003 (P0), VT-M01-RF-003; VT-US-0002; ADR-045; DDL `0001:19-37`.
**Comportamiento:** primer login con `(provider,subject)` desconocido crea `person`+`vt_identity`+`authentication_identity` en una transacción; logins posteriores resuelven por UNIQUE `(provider,subject)`; email coincidente **no** fusiona identidades (B4 §43) — el linking queda en cola de proceso controlado.
**Criterio:** dos logins del mismo subject → una sola `vt_identity` (COUNT=1); dos providers con mismo email → dos identidades + registro de linking pendiente; nunca merge silencioso.
**Fuera de alcance:** UI de reconciliación de identidades. **Depende de:** S-001. **Verificado por:** VT-TST-VS01-001; test de integración sobre UNIQUE.

## S-003 — Contexto activo
**Estado:** Definida · **Origen:** VT-UX-CTX-001/002 (P0), VT-IAM-RF-011; VT-US-0003; WF-02; ADR-026; vista `active_membership` (`0001:60-64`).
**Comportamiento:** GET contexts lista solo `active_membership` del usuario; activar contexto revalida server-side la membresía, reconstruye `RequestContext` y audita `ContextSwitched`; el `organizationId` de cliente se ignora siempre. El chip muestra **org + rol**; el valor de `membership.role` es uno de los ids de [`data/roles.md`](../../data/roles.md) (`gestor_institucional` · `gestor_regional` · `representante_empresarial`) con la etiqueta UI de esa tabla — no `admin`/`member`.
**Criterio:** activar una membresía revocada → 403 `VT_CONTEXT_INVALID` y el contexto anterior persiste; tras activar, `/needs` solo devuelve filas de esa organización (RLS); el chip de contexto muestra org+rol (etiqueta de `data/roles.md`) en toda pantalla autenticada.
**Fuera de alcance:** ecosistema como entidad (brecha B-01 — el campo viaja como opcional). **Verificado por:** VT-TST-VS01-003/004.

## S-004 — Inicio / Mi trabajo
**Estado:** Definida · **Origen:** VT-UX-IAM-001 (P0), VT-SEC-TEN-001 (P0); VT-US-0004; WF-03.
**Comportamiento:** home con contexto visible, acciones rápidas (Registrar necesidad / Continuar borrador), borradores recientes del contexto, empty state con CTA.
**Criterio:** con dos organizaciones sembradas (fixtures), la home del usuario de Org A no contiene ningún dato de Org B (verificable por respuesta de API, no por filtrado de UI — B4 §18); teclado: toda fila de lista es alcanzable con Tab y accionable con Enter (corrección UI-04, patrón `05-tabla-lista.html`).
**[VACÍO: contenido de "tareas pendientes" y "actividad reciente" de WF-03 — el Paquete los exige, el prototipo no los tiene (UI-03) | Product | propuesta: diferir a VS-02 con registro]**
**Verificado por:** VT-TST-VS01-011.

## S-005 — Necesidad en borrador
**Estado:** Definida · **Origen:** VT-M03-RF-001, VT-UX-FRM-002, VT-SEC-DAT-001 (P0), VT-UX-VIS-001 (P0); VT-US-0005/0006; WF-04/05; DDL `0002:9-26`.
**Comportamiento:** creación con organización derivada del contexto (nunca editable), guardado progresivo sin exigir campos completos, visibilidad `private` por defecto, `original_text` inmutable desde que existe.
**Criterio:** POST need sin título completo → 201 con `status=draft`; guardar jamás cambia `visibility`; el intento de fijar `organizationId` en el body se ignora y la fila queda en la org del contexto (VT-TST-VS01-013); reabrir un borrador de otro usuario no autorizado → 404/403 según política B3 §33.
**Decisiones registradas:** territorio = combobox de lista controlada por ecosistema (UI-05/B-02; hasta que exista la tabla, la API valida contra lista de configuración); **X-01:** la opción "Compartible con Secretaría Técnica" **se retira de VS-01** como propuesta por defecto — `[VACÍO: confirmar retiro o adelantar policy | Product+Tech Lead | P-05]`; campos "área/categoría" y "contacto/responsable" del Paquete §III.5 → `[VACÍO: incluir o diferir | Product | UI-03]`.
**Verificado por:** VT-TST-VS01-005/006, VT-TST-P0-039.

## S-006 — Asistencia IA de estructuración (AI-01)
**Estado:** Definida · **Origen:** VT-AI-01-001/003, VT-AI-IAM-001 (P0), VT-SEC-AI-001 (P0), VT-AI-PRIV-001 (P0), VT-UX-AI-001 (P0); VT-US-0007; WF-06; ANX-09 AI-01; VT-ES-0021 (provider mock/adapter).
**Comportamiento:** panel contextual; sugerencias diferenciadas del original; aplicar/editar/descartar con registro en auditoría como acto de la persona (`performed_by_ai=false`; sólo la generación de sugerencias va con `true`: `AiAssistanceRequested` y, desde #283 (07-10-2026), `SuggestionEmitted`, el registro de cuántas se emitieron — conciliación C-19, 01-10-2026); **aplicar tras editar envía el texto editado** (corrección UI-06); IA indisponible no impide guardar (ruta manual VT-AI-ARCH-003).
**Criterio:** aplicar una sugerencia editada persiste el texto del textarea y el evento "aplicada con edición"; `original_text` byte-idéntico antes/después de cualquier acción IA (VT-TST-VS01-007); con provider caído el guardado funciona y la UI muestra el estado degradado (VT-TST-VS01-008); la IA solo recibe contexto del tenant activo (VT-TST-SEC-TEN-005).
**Fuera de alcance:** matching, proveedor real (adapter mock en VS-01 — la decisión de proveedor/modelo es ADR-063).
**Verificado por:** VT-TST-VS01-007/008.

## S-007 — Conversión Need→Challenge
**Estado:** Definida · **Origen:** VT-M03-RF-002/003, VT-SEC-VIS-001 (P0); VT-US-0008/0009; WF-08/09; DDL `0002:28-44`; VT-ES-0019.
**Comportamiento:** stepper de 7 pasos reutilizando lo ingresado; acción explícita `POST /needs/{id}/actions/convert` (B3 §28-29) crea `challenge` con `need_id` en transacción y actualiza `need.status=converted`; la Need no se elimina; modal de confirmación enuncia efectos.
**Criterio:** tras convertir existen ambas filas vinculadas y dos eventos de auditoría; el desafío nace `draft`+`private` con indicación "no publicado"; volver a convertir la misma need → 409 `VT_NEED_ALREADY_CONVERTED`.
**Verificado por:** VT-TST-VS01-009/015.

## S-008 — Historial y auditoría
**Estado:** Definida · **Origen:** VT-SEC-AUD-001 (P0), VT-SEC-IAM-006 (P0); VT-US-0010; WF-10; DDL `0002:46-58`, grants `0003:22-23`.
**Comportamiento:** vista de negocio (no logs técnicos) por objeto: evento, actor, fecha, marca IA; append-only.
**Criterio:** `vt_app_runtime` no puede UPDATE/DELETE en `audit_event` (falla por privilegios); `detail` jsonb no contiene texto libre de usuario (regla D5 §2.2 — test de contrato); el historial de un objeto de Org B es inaccesible desde Org A.
**Verificado por:** VT-TST-VS01-010/014.

## S-009 — Aislamiento multi-tenant (transversal)
**Estado:** Definida · **Origen:** VT-SEC-TEN-001/004 (P0), VT-TST-SEC-TEN-001 (P0); RLS `0003`; suite `db/tests/cross-tenant.sql`.
**Criterio:** la suite cross-tenant (8 controles + control negativo) corre en CI en cada PR y su verde es condición de merge (**exigibilidad depende de P-11**, plan GitHub); en staging corre contra Cloud SQL PG18 (bloqueo A5).
**Verificado por:** VT-TST-VS01-011..015.

## S-010 — Mantenedor de organizaciones (plataforma)
**Estado:** Definida · **Origen:** C-16 (Dueño 2026-09-01, capacidad `platform_admin`), VT-M01-RF-001 (crear y mantener organizaciones diferenciadas), ADR-026 (organizationId servidor).
**Necesidad:** quien administra la plataforma crea y mantiene organizaciones SaaS (tenants) sin mezclar con membresía territorial (S-002/S-003).
**Comportamiento:** pantalla `/admin/organizations` lista organizaciones, ofrece alta (legal_name, kind, comunaCut opcional), importación CSV en lote (ensayo/aplicar), búsqueda local o por API. Ficha `/admin/organizations/[id]` permite editar (abbreviation, email, website, description, comunaCut) bajo `platform_admin`. Menú SideNav grupo Plataforma lleva a `/admin/organizations` solo si `session.platformAdmin=true`. El directorio `/organizations` (ecosistema) y ficha pública `/organizations/[id]` permanecen sin cambio (RLS, `organization.view` para cualquiera con contexto).

**Criterio de aceptación:**
- **Menú visible/ausente:** plataforma_admin → enlace «Organizaciones» en grupo Plataforma; !platformAdmin → enlace ausente.
- **Lista:** GET /admin/organizations 200 con cookie; 401 anónimo; 403 si gestoria sin platform_admin.
- **Alta:** campos legal_name (2-200 chars, required), kind (select: universidad|empresa|estado|operador), comunaCut (combobox 346 valores, optional). POST /admin/organizations crea fila; respuesta { organizationId, organizationName, kind }; audita en tenant afectado (origin: platform.create-organization).
- **Validación:** correo formato /^[^@\s]+@[^@\s]+$/; comunaCut contra catálogo (0057); kind en el enum; duplos legal_name permitidos (no UNIQUE).
- **Importación:** POST /admin/organizations/import?aplicar=1, CSV con cabeceras (nombre_legal, tipo, cut). Ensayo (no write) por defecto. Informe: veredictos lista con estado (nueva|duplicada|error).
- **Ficha edición:** PATCH /admin/organizations/[id] solo platform_admin. Campos: legalName (si viene), kind (si viene), abbreviation, email, website, description, comunaCut (todos opcionales en PATCH; ausente = no tocar; null = borrar).
- **Navegación:** fila tabla → Link real en celda nombre → /admin/organizations/[id] (nunca onclick <tr>).
- **Errores UI:** qué pasó + qué hacer (no stack, no codes internos, no identificadores).
- **Ecosistema:** GET /organizations y /organizations/[id] funcionan sin cambio (policy organization.view; sin RLS).
- **Asignación personas:** solo en `/admin/users` (reutilizar POST /admin/persons/:id/actions/assign-organization).

**Paridad explícita vs Personas (/admin/users):**
| Acción | Personas | Organizaciones | Notas |
|---|---|---|---|
| Listar | ✓ | ✓ | tabla; búsqueda; estado |
| Alta | ✗ | ✓ | org nacen manual o import, personas de login |
| Crear membresía | ✓ (asignar-org) | ✗ | es operación de Personas, no Org |
| Editar entidad | ✗ (solo assign) | ✓ | platform_admin en /admin/organizations/[id] |
| Deshabilitar entidad | ✓ (deactivate) | ✗ | no en VS-01 (D3) |
| Importar lote | ✗ | ✓ | CSV con validación |

**No-objetivos:** deactivate/reactivate organización (D3); act-as (bloqueado P0 VT-US-0017, dos condiciones faltan); P-26 (GORE/CORFO/SERCOTEC); P-05 (visibilidad ST); duplicar assign-organization en /admin/organizations.

**CONTRA: doble listado (admin + ecosistema).** Mitigación: D1 elige ruta canónica. `/admin/organizations` (CRUD platform_admin), `/organizations` (lectura ecosistema). Sincronía garantizada por que ambos leen de la misma tabla `organization`, no hay replicación.

**Decisiones del dueño (cerradas):**
- **D1 (ruta):** `/admin/organizations` = mantenedor; `/admin/organizations/[id]` = ficha platform_admin; `/organizations` ecosistema intacta.
- **D2 (menú):** SideNav grupo Plataforma, entrada «Organizaciones», solo platformAdmin.
- **D3 (scope):** sin deactivate org en VS-01.
- **D4 (UI):** alta manual + ImportarOrganizaciones en misma pantalla del mantenedor.
- **D5 (integración):** PR dedicado S-010; no mezclar SideNav/TopBar ni ONDA 1 salvo orden nueva.

**Fuera de alcance:** RLS sobre organization (plano global, ADR-045); matching M13 (fuera VS-01); territories y ecosistema B-01 (resuelto en S-003).
**Depende de:** S-001 (sesión); endpoints API ya existentes GET/POST/PATCH /admin/organizations + POST import.
**Verificado por:** test organizations/page.test.tsx (espejo users) + SideNav platformAdmin; `pnpm verify` sin nuevas migraciones; local Docker: menú → lista → alta → ficha → editar.

---

## Deudas del audit — disposición en esta spec
| Deuda | Disposición |
|---|---|
| UI-09 (home ST) | `[VACÍO: alcance de la home de Secretaría Técnica en VS-01 — propuesta mínima: igual a gestor + pestaña Administración con permission state | Product + UX | P-05]` |
| X-01 | S-005: retiro propuesto, decisión P-05 |
| UI-03 | S-004/S-005: incluir/diferir por campo, decisión Product |
| UI-01/02/04/05/06 | Resueltas en diseño (`001-vs01-ui/design/`) y vinculantes para `apps/web` |
| UI-10 | ADR-062 (propuesto) |
| BE-05 | ADR-063 (propuesto, valores pendientes) |
| BE-06 | P-07 (refinamiento) |

## ADR obligatorios antes de código (estado)
ADR-061 dimensiones ✅ propuesto · ADR-062 accesibilidad/browsers ✅ propuesto · ADR-063 embeddings ✅ propuesto (valores [VACÍO]) · ADR-064 design system ✅ propuesto (decisión P-15) · ADR-065 plan GitHub → BLOQUEADO_POR_DECISION (P-11) · ADR-066 retención/21.719 → BLOQUEADO_POR_DECISION (P-04) · ADR-067 ubicación repositorio → BLOQUEADO_POR_DECISION (P-06/P-14).
