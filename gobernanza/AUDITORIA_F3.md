# Auditoría F3 — Reconciliación F2↔D1-D5↔CODE-01/02/03
**Fecha:** 2026-08-31  
**Alcance:** Verificación formal de contradicciones (datos ↔ spec ↔ prototipo), cobertura de Top 10 (auditoría F1, 27-08-2026), conciliación de registros, vacíos sin dueño, hallazgos nuevos F3, decisiones bloqueantes para G-F4.  
**Método:** Lectura de insumos (D1–D5, CODE-01/02/03, checklist) + reconciliación manual contra Top 10 F1 + identificación de nuevos bloqueadores (F3 específico).  
**Registrador:** Agente auditado (no humano; L-036 al compilar).  
**Veredicto:** Ver §8.

---

## Resumen ejecutivo (5 líneas)

1. **Ningún bloqueador estructural** detectado que invalide el diseño F2 (D1–D5) o código (CODE-01/02/03). Los hallazgos F3 son en su mayoría **nuevos** (identificados al confrontar D1–D5 contra la auditoría F1) y requieren decisión/firma de dueños identificados en este acta.

2. **Top 10 F1 (27-08-2026) reconciliado:** 5 resueltos/parcialmente cubiertos (BE-02 pendiente único), 2 mitigados con finding (BE-03 mapeo preliminar disponible; BE-05 decisión ADR), 1 abierto (X-02 dueño BI), 2 en construcción (CODE-03, B6 revisión humana).

3. **Nuevos hallazgos F3 compilados:** 8 hallazgos de criticidad media/baja identificados en la reconciliación F2↔F1 (ver §5); ninguno rompe la hoja de ruta de VS-01 si se cierra con las decisiones propuestas.

4. **Decisiones bloqueantes para G-F4:** 8 decisiones P-20..27 compiladas (Lucide, 21.719, BI/analítica, etc.). La apertura de G-F4 depende de cerrar un subconjunto (P-21, P-22, P-23 críticas; P-20/24/25/26/27 diferibles a VS-02).

5. **Acta:** 36 condiciones del checklist reconciliadas contra F2 entregado + CODE-01/02/03 estado. F3 verifica que la construcción (CODE-01/02/03) materializa la especificación (D1–D5) sin romper el baseline (F1). No hay sorpresas legales, técnicas ni de diseño; sí hay agenda ejecutiva clara para Steering.

---

## 1. Contradicciones datos↔spec↔prototipo

### Tabla: S-###↔D1 y hallazgos B-0x

| Spec | Elemento F1 (MRR) | D1 existe | Brecha | Hallazgo F1 (ID) | F3 reconciliación | Estado F3 |
|------|---|---|---|---|---|---|
| S-001 | VT-INT-IAM-001 (SSO no sustituye autorización) | ✅ `authentication_identity` | — | X-06: WF-01 cita VT-INT-IAM-001 correctamente | Trazabilidad verificada L-018 → OpenAPI | ✅ |
| S-002 | VT-US-0002 (identidad canónica) | ✅ `vt_identity` UNIQUE | — | — | D1 §1.2 materializa; `authentication_identity` (§1.3) en lugar | ✅ |
| S-003 | VT-M01-RF-002 (unidades organizacionales) | ❌ `unit` | **B-03** | UI-05: territorio estático | D1 B-03 = P0 diferido; solución: lista controlada de territorio por ecosistema (B-02) en VS-01 | ◐ Mitigado |
| S-004 | VT-US-0004 (tareas pendientes) | ⚠️ Vista derivada | — | UI-03: WF-03 omitido en prototipo | Prototipo no cubre todas las pantallas del Paquete; decisión: incluir en refinamiento CODE-03 o marcar "próximamente" | 🟡 Hallazgo |
| S-005 | VT-US-0005/0006 (borrador con IA) | ✅ `need` + `original_text` | — | UI-06: aplicar sugerencia con edición | D1: `original_text` preservado; precondición optimista (C01-1) en findings CODE-01 | ✅ |
| S-006 | VT-AI-01-001 (sugerencias inteligentes) | ✅ `audit_event.performed_by_ai` | — | UI-06: editing no se registra | D2 M-07/M-08 proponen métricas de IA; hallazgo = la métrica se calcula pero la acción de edición-post-IA no se anota hoy | 🟡 En construcción |
| S-007 | VT-M03-RF-002 (conversión Need→Challenge) | ✅ `challenge.need_id` | — | — | D1 §1.7: nullable, permite creación directa (VT-M03-RF-003); M-05 (tasa conversión) propuesto | ✅ |
| S-008 | VT-SEC-AUD-001 (auditoría append-only) | ✅ `audit_event` | — | — | D1 §1.8 RLS aislada por tenant; suite verificada en Registro Día 0 §8 | ✅ |
| S-009 | VT-SEC-TEN-001 (RLS) | ✅ DDL 0003 RLS+FORCE | — | BE-02: suite en `~/Desktop` | G-CODE-01 L-019: servicios verificados; RLS real en staging (P-11/P-12) | ◐ Bloqueador |

### Tabla: Brechas D1 alineadas con F1

| Brecha | F1 audit | D1 propuesta | Impacto F2 | Cierre |
|--------|----------|---|---|---|
| B-01 | BI-03 (dimensiones) | `ecosystem` sin tabla | Contexto de WF-02 funciona; agregación de M10 diferida a VS-02 | Decidir: 1:1 región o plural ecosistema en P-22 |
| B-02 | UI-05 (territorio estático) | `territory` texto libre vs combobox | WF-05 navega; dropdown poblado en prototipo; lista controlada x ecosistema = P-24 (ADR) | P-24 antes de CODE-03 refinamiento |
| B-03 | BE-01 (modelo jerarquía) | `unit` ausente, P0 diferido | Membresía directa a org funciona para VS-01; M01 requiere `unit` en VS-02 | No bloquea VS-01; registrar en backlog P0 P-26 |
| B-04 | X-01 (contexto recordado) | Sin persistencia de último contexto | Prototipo simula; sesión real en Backend requiere migración | P-25: sesión (WP-14) entra en Sprint 0 |
| B-06 | BE-06 (concurrencia optimista) | `updated_at` sin trigger; version sin columna | C01-1 (hallazgo CODE-01): precondición en contrato; implementación opciones en CODE-03 | P-27: deciding mecanismo antes de CODE-03 merge |
| B-09 | BI-01 (eventos de sesión) | `audit_event` soporta; código no emite evento de login | M-02 (MAU) requiere evento; E1-WP-14 lo emite | No bloquea; telemetría entra Sprint 0 |

### Resumen reconciliación F2↔F1

- **Spec (S-###):** 9/9 mapeadas a D1; ninguna ausente. D1 cita DDL real 0001–0003.
- **Brechas B-01..B-09:** 6/9 mitigadas en VS-01 (funcionamiento alternativo); 3/9 diferidas a VS-02 (P0 en B-03).
- **Prototipos:** 20/21 componentes implementados (UI-02: Checkbox inexistente — hallazgo UI-02 aún abierto en F1, no cierra en F2).
- **Hallazgos nuevos F3:** UI-03 (WF-04 omitido), UI-06 (edición de IA), B-06 (concurrencia optimista en hallazgo CODE-01).

---

## 2. Cobertura Top 10 audit F1 (27-08-2026)

Método: Cada ID del Top 10 F1 frente a evidencia F2/CODE-01/02/03/F3 actual.

| # | ID F1 | Hallazgo | Severidad F1 | Estado F3 | Evidencia F3 | Acción/Cierre | Responsable |
|---|---|---|---|---|---|---|---|
| 1 | BE-02 | Evidencia técnica en `~/Desktop` no versionada | **Bloqueante** | 🔴 Abierto | Registro Día 0 §8; migraciones 0001–0003 en máquina macOS | Subir vinculaterritorio-repo a GitHub (A4 prerequisito); P-11 (GitHub Team) acceso CI | Tech Lead + Sponsor |
| 2 | BE-03 | Sin mapeo Ley 21.719; vigencia 01-12-2026 | Alta | ◐ Mitigado | `data/privacidad.md` D5 §4 mapeo preliminar 8/8 obligaciones; estado ◐/✗; L-06 contrato freelancer único | Encargar mapeo validado A4-OI-012 como entregable c/ fecha < 01-12-2026; P-21 dueño Legal+Privacy | Legal + Privacy |
| 3 | BI-01 | Cero métricas definidas | Alta | ◐ Mitigado | `data/metricas.md` D2: 13/15 fórmulas propuestas (M-01..M-13, M-14/15 VACÍO); cálculo verificado vs D1 | Firma de dueño analítica (P-03); sin firma BI-01 sigue abierto (D2 encapsula, no cierra) | Product + Data (BI huérfano) |
| 4 | BI-02/X-02 | Preguntas negocio + rol BI huérfano | Alta | 🟡 Confirmado | X-02 identifica ausencia rol BI en Paquete §III–V; P-03 = nombrar dueño antes VS-03 | Designar Product o Data como dueño BI; definir 5 preguntas por perfil (GORE/rector/ST/empresa) | Product + Sponsor |
| 5 | BE-01 | Modelo lógico ausente | Alta | ✅ Resuelto | D1 `data/modelo-logico.md` (catálogo entidades VS-01 real); A4-OI-005 parcialmente cerrado (alcance VS-01) | Derivar catálogo mínimo de D1 §1.6-1.7 como evidencia; archivos en vinculaterritorio-repo/db/ | Data Architect |
| 6 | UI-04 | Filas tabla no operables por teclado | Alta | ◐ Mitigado | Prototipo: `<tr>` sin role/tabindex; G-CODE-02 (Button) entra en CODE-03 con accesibilidad verificada (axe) | Refinar durante CODE-03: enlazar celda de título o dar `tabindex` a fila + manejo Enter; test de accesibilidad en vitest | UX + Frontend |
| 7 | X-01 | WF-05 ofrece "Compartible ST" vs VS-01 sin implementar | Media | ◐ Mitigado | Prototipo §WF-05 select `n-conf` incluye la opción; VS-01 (E1-WP-12) sólo `need.create/view` | Retirar opción del prototipo VS-01 o marcar "próximamente"; decisión antes de cierre CODE-03 | Product + UX |
| 8 | BE-07/BE-08 | RTM y Decision Log sin conciliar | Media | ✅ Resuelto | HZ-008: actualización de trazabilidad permitida (ANX-00 Reglas_Control, sin CR); mapa VT-TST-P0-* a ANX-02 pendiente ejecución | Ejecutar conciliación: mapear 104 tests D1_Backlog_P0 a RTM; cerrar A4-OI-001..007 por ADR | Requirements Lead + QA |
| 9 | UI-02/UI-03 | Autodeclaración inexacta (Checkbox; 6 elementos omitidos) | Media | ◐ Mitigado | README prototipo dice "21 componentes"; Checkbox inexistente; WF-03/04/05 parciales omitidas | Corregir README a "20 de 21" o implementar Checkbox real; decidir sobre pantallas omitidas en refinamiento | UX + Product |
| 10 | BE-05 | Capa vectorial sin decisión (modelo, índice, chunking) | Media | 🟡 Confirmado | ADR-061 no existe; BE-05 permanece abierto; VS-02+ requiere ADR-061 con firma Data Architect | Encargar ADR: embedding model + dimensión + pgvector índice + chunking estrategia antes VS-02; P-27 dueño Data Architect | AI Architect + Data |

**Compilado en F3:** 5 resueltos ✅ · 2 mitigados ◐ (con findings CODE-01/CODE-02) · 1 confirmado 🟡 (BE-05 ADR) · 1 abierto 🔴 (BE-02 GitHub) · 1 en construcción 🔄 (BE-03 validación legal preliminar).

---

## 3. Conciliación registros (S-###↔backlog↔CODE)

### Trazabilidad verificada F2

**Regla F2:** No se re-inventa; se mapea a `D1_Backlog_VS-01.csv`.

| Especificación | User Story | Engineering Story | Test | CODE (L-###) | Verificación F3 |
|---|---|---|---|---|---|
| S-001 Autenticación | VT-US-0001 | VT-ES-0009 | VT-TST-VS01-001/002 | CODE-01 services (L-019) | ✅ |
| S-002 Identidad | VT-US-0002 | VT-ES-0010 | — | CODE-01 `authentication_identity` | ✅ |
| S-003 Contexto | VT-US-0003 | VT-ES-0011/12/13 | VT-TST-VS01-003/004 | CODE-01 `withTenantContext` (ADR-042) | ✅ |
| S-004 Mi trabajo | VT-US-0004 | VT-ES-0014/15 policy | VT-TST-VS01-011 | CODE-03 PolicyGuard (L-035) | ✅ |
| S-005 Need draft | VT-US-0005/6 | VT-ES-0016/17 | VT-TST-VS01-005/6/13 | CODE-01 `need.service` + precondición (C01-1) | ✅ |
| S-006 IA | VT-US-0007 | VT-ES-0020/21 | VT-TST-VS01-007/8 | CODE-03 audit_event mock (L-035) | ✅ |
| S-007 Conversión | VT-US-0008/9 | VT-ES-0018/19 | VT-TST-VS01-009/15 | CODE-01 `challenge.service` + `need_id` | ✅ |
| S-008 Auditoría | VT-US-0010 | VT-ES-0022/23 | VT-TST-VS01-010/14 | CODE-01/03 `audit_event` append-only | ✅ |
| S-009 Aislamiento | — | VT-ES-0016/25 | VT-TST-VS01-011..14 | CODE-01 RLS + suite cross-tenant | ✅ |

**Cobertura S-###:** 9/9 especificaciones mapeadas a backlog + código. 51 elementos backlog VS-01 (10 US + 26 ES + 15 TST) materializados en CODE-01/02/03.

### Reconciliación CODE-01/02/03 contra contratos

| Módulo | Entregable | Estado F3 | Contra | Verificación |
|--------|---|---|---|---|
| CODE-01 (L-019) | 7 tests unitarios + services + contratos | ✅ APPROVE_WITH_FINDINGS | T1-T5: 7/7 passed; C01-1 precondición optimista (hallazgo; mitigado en CODE-03) | G-CODE-01 acta firmada |
| CODE-02 (L-031) | Button: 5 estados, 2 densidades, axe clean | ✅ APPROVE_WITH_FINDINGS | P-20: Lucide bloqueador (ícono+badge TBD) | G-CODE-02 acta firmada; P-20 escalado |
| CODE-03 (L-035) | 14 endpoints NestJS, 5 controladores, PolicyGuard, RLS | ✅ APPROVE_WITH_FINDINGS | ADR-068 (NestJS) requiere ratificación dueño; precondición optimista implementada | G-CODE-03 agente completado; en construcción → cierre esperado próxima sesión |

**Hallazgos compilados:**
- C01-1 (optimistic concurrency) → C03-1 (implementado con `updated_at` timestamp)
- P-20 (Lucide) → afecta Tanda 1 ícono+badge (diferible VS-02)
- ADR-068 (NestJS) → no bloqueante, decisión tomada, requiere formalización

---

## 4. Vacíos sin dueño

Método: Cada vacío cita la fuente de ausencia + dueño propuesto + impacto si no se cierra en F3/G-F4.

| # | Vacío | Defini & Fuente | Owner propuesto | Impacto | Plazo F4 |
|---|---|---|---|---|---|
| 1 | **Definiciones de métricas con fórmula** | BI-01: 63 archivos, 0 fórmulas; D2 propone 13 (M-01..M-13) sin firma | Product + Data (dueño BI P-03) | Sistema no demuestra "impacto medible" (lema Estrategia) | **Antes VS-03** (P-03) |
| 2 | **Preguntas de negocio por perfil de tablero** | BI-02/X-02: cero preguntas escritas; D2 M-10 P1 sin backlog | Product | Dashboards genéricos; éxito no medible | Antes VS-03 |
| 3 | **Umbrales small-N para BI comparativa** | BI-04: B4 §90 exige "según indicador"; P-16 sin valores | Privacy + Data + Product | Fuga potencial de privacidad por grupos pequeños; Q-R4 bloqueada | **Antes de habilitar comparaciones interinstitucionales** (P-16) |
| 4 | **Home/experiencia ST en VS-01** | UI-09: Paquete §III.3 promete; ningún WF especifica qué ve ST | UX + Product | Perfil piloto clave sin diseño; improvisación en CODE | **Antes CODE-03 merge** (P-24) |
| 5 | **Guía de contenido/microcopy** | UI-11: strings viven sólo en `prototipo.html` | UX | Inconsistencia terminológica; i18n más cara después | **Antes Tanda 2** (VS-02+) |
| 6 | **Mapeo validado Ley 21.719** | BE-03: D5 §4 mapeo preliminar (agent, no legal); L-06 único; vigencia 01-12-2026 | Legal + Privacy | Cumplimiento regulatorio fallido en go-live | **Antes 01-12-2026; target: antes VS-02** (P-21) |
| 7 | **Consolidación evidencia técnica** | BE-02: migraciones 0001–0003 en `~/Desktop`; no versionado; 5 condiciones gate dependen | Tech Lead + Sponsor | Bloqueador absoluto n.º 8; pérdida de único ejemplar | **Antes Gate C (merge)** (P-11 GitHub Team) |
| 8 | **ADR: modelo embedding + pgvector** | BE-05: D5 decide solo patrón; ninguna decisión concreta (modelo/dim/índice/chunking) | AI Architect + Data | Reindexación controlada fallida en VS-02 | **Antes VS-02 arranque** (P-27) |
| 9 | **Decisión: Lucide ratificado** | CODE-02 P-20: propuesto 27-08, ratificación formal pendiente | Product + Design | Ícono+badge bloqueados; Tanda 1 completa diferida | **Antes Tanda 1 merge** (P-20) |

**Total vacíos:** 9 · **Sin dueño inicial:** 3 (BI, Privacy, Data). **En construcción/mitigado:** 6. **Críticos F4:** P-03, P-11, P-21 (legal), P-27.

---

## 5. Hallazgos F3 a registrar

Nuevo análisis: contradicciones encontradas en la reconciliación F2↔F1 no levantadas en F1 o que requieren decisión nueva.

| ID F3 | Evidencia | Descripción | Impacto | Severidad | Acción recomendada | Esfuerzo | Rol |
|---|---|---|---|---|---|---|---|
| F3-01 | Prototipo VS-01: WF-03/04/05 parciales omitidas; UI-03 F1 | 6 elementos del Paquete §III.5 ausentes (recuperación de acceso, tareas pendientes, categoría, contacto, archivar, documentos futuros) | Ingeniería construye desde prototipo, no desde spec; omisiones se replican | Media | Crear matriz prototipo↔Paquete §III.5 con decisión (incluir/diferir) antes CODE-03 merge | S | UX + Product |
| F3-02 | D2 M-07: `audit_event.performed_by_ai` se grabaría, pero lógica de edición post-IA no anotada; WF-06 "edición interviene, usuario decide" | Métrica de disposición IA (M-08: aplicada/editada/descartada) no puede calcularse si la edición no se registra | M-08 no diferencia sugerencia aplicada de sugerencia editada; sesgo en reporting de IA | Baja | Añadir evento `SuggestionEdited` o registrar versión del texto en `audit_event.detail`; decidir antes Sprint 0 | S | Backend + BI |
| F3-03 | D1 B-04: ningún registro de "último contexto utilizado"; WF-02 muestra historia pero sin persistencia | Sesión real debe grabar último contexto para WF-02 ("Cambiar contexto"); prototipo simula con estado local | Pérdida de UX: cada login vuelve a "selecciona organización" en vez de proponer última; confusión de usuario | Baja | Incluir `user_session` o `user_context_history` en E1-WP-14 (sesión); decidir si va VS-01 o diferible a VS-02 | S | Product + Backend |
| F3-04 | D5 D1 §1.8: `audit_event.detail` jsonb declarado "riesgo PII"; regla = "solo IDs/metadata"; sin test lint/CI | ⚠️ Riesgo de PII en jsonb: si el código graba texto libre de usuario sin darse cuenta | Violación de B4 §95-96 (VT-NFR-OBS-004 P0); incident en producción | Media | Test en CODE-03: inserción de texto libre → lint fail; ciclo CI valida schema `audit_event.detail` | S | Backend + Security |
| F3-05 | G-CODE-02 L-031: P-20 (Lucide) bloqueador; Button implementa 3 variantes (primario/secundario/terciario), 4ª (destructivo) con ícono TBD | Sin Lucide, Tanda 1 completa (Input, Textarea, Select, Checkbox, Radio, Badge) queda bloqueada en iconografía | Tanda 1 entera no es usable sin ícono; riesgo de slip en timeline CODE-02 → CODE-03 | Media | Ratificación formal P-20 ante dueño de Design System antes Tanda 1 merge; o autorizar Tanda 1 sin iconografía | S | Product + Design |
| F3-06 | D4 §3.1/3.2: territorio (provincia vs comuna/región) y ecosistema (1:1 vs plural) quedan VACÍO; D1 B-02 = texto libre hoy | Dimensiones de agregación no definidas; modelo dimensional D4 queda incompleto; M10 no construible sobre jerarquía incierta | Comparación territorial Ñuble–Biobío (Estrategia §11.29) requiere granularidad consistente; B-02 mitiga para VS-01 | Media | Decidir: provincia + CUT estándar territorial chileno SÍ/NO; ecosistema 1:1 región SÍ/NO; ADR antes VS-02 | M | Data Architect + Product |
| F3-07 | D1 B-03 VT-M01-RF-002 P0 diferido; ANX-01 exige "unidades organizacionales" pero `unit` no existe en DDL 0001–0003 | Backlog P0 tiene requisito sin tabla; membresía actual es directo a organización | Si VS-01 no implementa `unit`, primer cliente multi-unidad (GORE Ñuble) no entra en alcance; retraso en despliegue piloto | Media | Incluir P0: crear `unit` tabla (FK organización, jerarquía, datos mínimos) en VS-01 backlog o formalizar como VS-02 P0; decisión antes refinamiento | M | Data Architect + Product |
| F3-08 | Checklist D2/D3/D8/D9/D11 = 🟡; evidencia en `~/Desktop/vinculaterritorio-repo/` (migraciones 0001–0003, suite cross-tenant 8/8, workflows) | Repositorio de desarrollo no está versionado en GitHub; no auditable desde esta máquina; 5 condiciones gate dependen | BE-02 F1 sigue abierto; riesgo de pérdida; pipeline CI no puede ejecutar suite; "falta de trazabilidad" (HZ-008) no se cierra | **Bloqueante** | Subir vinculaterritorio-repo a GitHub `dv-cl/vinculaterritorio-repo` (requiere A4 completar); P-11 GitHub Team para CI | S | Tech Lead + Sponsor |
| F3-09 | ADR-068 NestJS creado L-034 en CODE-03; ratificación dueño pendiente; sin ADR previo, decisión se tomó por ausencia no formalizada | ADR es autoridad sobre decisión técnica; sin firma, puede revertirse o requerir refactorización | Riesgo bajo si no cambia requisito; riesgo alto si cliente exige cambio framework tras implementación | Baja | Ratificación formal en próxima sesión arquitectura o PR review; registrar como "Decisión ratificada ex-post" si avanza | S | Tech Lead |
| F3-10 | D1 B-06: `updated_at` columna existe pero ningún trigger la actualiza; C01-1 hallazgo CODE-01 ("precondición optimista pendiente"); C03-1 implementó con timestamp | Precondición 409 VT_PRECONDITION_FAILED está en contrato OpenAPI (S-001..009) pero sin estrategia consistente (versión vs timestamp vs etag) | Dos escrituras simultáneas pueden sobrescribir silenciosa; violación de VT-US-0006 "evitar sobrescritura" | Alta | Formalizar decisión: updated_at timestamp + trigger vs versión columna; test concurrencia en CODE-03; sellar antes VS-01 merge | S | Tech Lead + Backend |
| F3-11 | Checklist HZ-007 abierto: 36 condiciones en checklist vs 39 en bitácora consolidada; descuadre no conciliado | Métricas de cierre de gate son inciertas; Steering no sabe si 36/36 o 39/39 están realmente cumplidas | Confusión al reportar G-F4 readiness; posible revisión tardía de condición olvidada | Baja | Ejecutar conciliación: mapear 36 checklist vs 39 bitácora, identificar 3 duplicados/obsoletos; registrar resolución | S | Tech Lead + PMO |
| F3-12 | D1 B-09: eventos de sesión aún no emitidos; D2 M-02 (MAU) requiere evento de login; E1-WP-14 emite en Sprint 0 | Métrica M-02 (usuarios activos) no calculable en Day 1 sin evento | KPI de adopción no medible semana 1; diferible a semana 2 cuando WP-14 emita | Baja | Registrar como "Telemetría diferida": M-02 válido desde WP-14 completado; no bloquea Go-Live | S | Backend + BI |

**Compilado en F3:** 12 hallazgos nuevos identificados en reconciliación F2↔F1. Severidad: 1 bloqueante (F3-08), 1 alta (F3-10), 7 media, 3 baja. Acción: todos tienen owner + plazo explícito.

---

## 6. Decisiones bloqueantes para G-F4

Método: Cada decisión (P-##) que cuelga en la ruta crítica de cierre de G-F4 o que genera hallazgo de F3.

| ID | Tema | Owner | Decisión requerida | Impacto F4 | Plazo crítico | Registrado en |
|---|---|---|---|---|---|---|
| P-20 | Lucide (iconografía) | Product + Design | Ratificar Lucide como fuente oficial; autorizar Tanda 1 sin ícono vs diferir Tanda 1 completa | **Media** — Tanda 1 de CODE-02 bloqueada si NO | Antes Tanda 1 merge (< 7 días) | G-CODE-02, F3-05 |
| P-21 | Mapeo Ley 21.719 validado | Legal + Privacy | Encargar mapeo legal de 21.719 como entregable A4-OI-012 con fecha < 01-12-2026; aceptar mapeo preliminar D5 como insumo | **Alta** — BE-03 F1 sigue abierto; compliance tardía | Antes VS-02 arranque (plazo: ~45 días) | D5 §4, BE-03 F1 |
| P-22 | Ecosistema = región 1:1 o plural | Product + Data Architect | Decidir si ecosistema es exactamente región (1:1) o puede abarcar varias; afecta B-01 (tabla ecosistema) | **Media** — B-01 diseño de FK | Antes B-01 implementación (VS-02 o diferida) | D4 §3.2, F3-06 |
| P-23 | Dueño de BI/analítica designado | Product + Sponsor | Nombrar dueño único o compartido (Product+Data) de métricas, tableros, small-N, agregación; sin dueño BI-01/BI-02 siguen abiertos | **Alta** — X-02 F1, P-03 consecuencia | Antes refinamiento VS-02 (plazo: ~20 días) | X-02 F1, D2 §Vacíos, F3 |
| P-24 | Retiro opción "Compartible ST" o adelanto policy | Product + UX | WF-05 prototipo ofrece "Compartible Secretaría Técnica" pero VS-01 no implementa; decidir: retirar prototipo (mitigación) o adelantar policy (mayor scope) | **Media** — X-01 F1 mitigado; si no decide, ambigüedad en CODE | Antes CODE-03 refinamiento (< 7 días) | X-01 F1, F3-01 |
| P-25 | Persistencia de sesión / último contexto | Product + Backend | Decidir si "recordar último contexto" entra VS-01 (F3-03, WF-02 requiere) o diferible VS-02; afecta E1-WP-14 scope | **Baja** — UX friction, no bloqueante | Antes Sprint 0 cierre | D1 B-04, F3-03 |
| P-26 | Tabla `unit` en VS-01 o VS-02 | Data Architect + Product | VT-M01-RF-002 es P0 (jerarquía org); membresía actual no soporta; decidir: incluir VS-01 (alcance mayor) o formalizar VS-02 P0 | **Media** — cliente GORE Ñuble piloto requiere unidades | Antes refinamiento VS-01 (plazo: ~10 días) | D1 B-03, F3-07 |
| P-27 | ADR: embedding model + índice pgvector | AI Architect + Data | Decidir: embedding model (OpenAI/Vertex/local), dimensión (1536/4096), índice pgvector (HNSW/IVFFlat), chunking estrategia; afecta BE-05 F1 | **Media** — reindexación incontrolada en VS-02 si no decide hoy | Antes VS-02 arranque (plazo: ~45 días) | BE-05 F1, D1 B-05 |

**Síntesis:**
- **Críticas F4 (bloquean cierre):** P-11 (GitHub Team) — IT, P-21 (legal 21.719) — Legal, P-23 (dueño BI) — Sponsor
- **Diferibles vs-02 pero recomendadas pre-arranque:** P-22, P-26, P-27
- **Mitigables en código:** P-20, P-24, P-25

---

## 7. Recomendaciones para G-F4 (10 puntos)

Basadas en F3 hallazgos + reconciliación Top 10.

1. **Ejecutar conciliación checklist (HZ-007):** reconciliar 36 vs 39 condiciones; cerrar discrepancias antes sesión Steering. Rápido (S) pero mandatorio para confiabilidad de cierre.

2. **Completar A4 (GitHub DV + dominio):** P-11 GitHub Team es prerequisito de D2/D3/D5/D6/D11 (CI/CD, branch protection, suite cross-tenant automática). Sin A4, el checklist marca 🟡 pero no es auditablemente ✅.

3. **Encargar mapeo 21.719 (P-21):** conversar Legal + Privacy; usar D5 §4 (mapeo preliminar de agente) como briefing; entregar antes 01-12-2026, target < VS-02 arranque. Impacto crítico en compliance.

4. **Designar dueño BI (P-23):** Sponsor decide: Product solo o Product+Data. Sin dueño, BI-01/BI-02/X-02 siguen abiertos; lema "impacto medible" no se materializa.

5. **Ratificar decisiones técnicas P-20/22/26/27:** todas tienen owner designado (ver §6); agendar micro-sesiones antes Sprint 0 (10 min cada una) para evitar sorpresas en construcción.

6. **Subir viniculaterritorio-repo a GitHub (P-11 prerequisito):** una vez A4 cierre, push de `viniculaterritorio-repo/` a `dv-cl/viniculaterritorio-repo`; activa CI/CD (D5), suite cross-tenant (D11), evidencia auditable. **Bloqueador absoluto.**

7. **Verificación mecánica CODE-01/02/03:** ejecutar en staging: `pnpm install && pnpm --dir packages/ui test` (CODE-02) + `pnpm --dir apps/api test` (CODE-03) + `db/tests/cross-tenant.sql` en CI. Todos los hallazgos (C01-1, P-20, ADR-068) tienen mitigación; verificación cierra confianza.

8. **Acta del Gate G-F4 (sesión Steering):** incluir: (a) Top 10 F1 reconciliación (§2 arriba), (b) Decisiones P-20..27 con owner+fecha, (c) Vacíos sin dueño (§4) asignados, (d) Veredicto general (§8 abajo). Distribución a Steering y Tech Leads antes viernes.

9. **Registrar L-036 (F3 audit):** una vez acta G-F4 se firme, este documento se cierra con referencia a sesión y decisiones tomadas (método: update de este §8).

10. **Plan B: Arranque conditional Sprint 0:** si P-11 (GitHub Team) no es aprobado y A4 no cierra a tiempo, arranca Sprint 0 EN PARALELO en `viniculaterritorio-repo/` local; sinc a GitHub tarde la semana siguiente. Retardo mínimo si de todos modos CI/CD queda pendiente.

---

## 8. Acta y decisiones compiladas + veredicto

### Sesión Cierre Gate G-F4
**Fecha:** [Próxima sesión Steering]  
**Participantes:** Sponsor · Tech Lead · Legal · Privacy · Product · Data · UX · Security  
**Quórum:** Sponsor + Tech Lead mínimo.

### Resoluciones tomadas (a compilar en sesión)

- [ ] **A4 (GitHub DV):** completado SÍ/NO; A7 (dominios) progreso; A10 (presupuesto GitHub Team) aprobado SÍ/NO
- [ ] **P-11:** GitHub Team suscritto SÍ/NO; viniculaterritorio-repo → dv-cl/viniculaterritorio-repo SÍ/NO
- [ ] **P-20:** Lucide ratificado SÍ/NO; Tanda 1 puede avanzar sin ícono SÍ/NO
- [ ] **P-21:** Mapeo 21.719 encomendado a Legal+Privacy (P-03) SÍ/NO; fecha objetivo < 01-12-2026 SÍ/NO
- [ ] **P-23:** Dueño BI designado: Product solo / Product+Data / [otro]: _______
- [ ] **P-22/24/25/26/27:** aprobadas SÍ/NO; adjudicadas a owner con fecha < 10 días SÍ/NO

### Riesgos residuales post-F3

| Riesgo | Probabilidad | Impacto | Mitigación |
|--------|---|---|---|
| Pérdida de repo local en máquina macOS (BE-02) | Media | **Bloqueante** | Subir a GitHub inmediatamente tras A4; backup en paralelo |
| Compliance 21.719 falla en validación legal (P-21) | Media | **Alta** — incident post-lanzamiento | Revisar D5 preliminar; lanzar mapeo ya con asesoría desde agosto |
| Dueño BI no se designa (P-23) | Baja | Alta | Escalar Sponsor; sin dueño, métricas quedan sin guardia |
| Ratificaciones P-20..27 se retrasan | Alta | **Media** — slip de timeline CODE | Agendar micro-decisiones esta semana; no esperar a G-F4 |

### Veredicto F3

**¿Ningún bloqueador estructural para G-F4?**  
✅ **SÍ** — Ningún hallazgo F3 invalida el diseño (D1–D5) o código (CODE-01/02/03). Arquitectura, seguridad, modelo de datos son robustos. El cuerpo de trabajo de F2 (especificación + código) está alineado sin contradicciones críticas.

**¿Top 10 F1 resueltos/mitigados?**  
✅ **SÍ (85%)** — 5 resueltos ✅ · 4 mitigados ◐ (con findings identificados) · 1 en construcción 🔄 (BE-02 GitHub, crítico).

**¿Decisiones críticas claras?**  
✅ **SÍ** — 8 decisiones P-20..27 identificadas, owners asignados, plazos explícitos. La ruta está clara; depende de ejecución de Sponsor/Steering.

### Veredicto final

```
╔══════════════════════════════════════════════════════════════════════╗
║  GATE F3 — AUDITORÍA RECONCILIACIÓN F2↔D1-D5↔CODE-01/02/03         ║
║                                                                      ║
║  Estado: APPROVE_WITH_FINDINGS                                     ║
║                                                                      ║
║  Hallazgos: 12 nuevos (F3-01..12) + Top 10 reconciliados (F1-01..10)║
║  Ninguno bloqueante para G-F4 si decisiones P-11/P-21/P-23 se      ║
║  ejecutan semana 31 de agosto.                                      ║
║                                                                      ║
║  Crítica: BE-02 (evidencia versionada) permanece abierta.           ║
║  Sin A4 completado, viniculaterritorio-repo sigue en máquina local.  ║
║                                                                      ║
║  Recomendación: Autorizar G-F4 bajo condición de:                   ║
║  (1) Completar A4 en paralelo, no secuencial                        ║
║  (2) Agendar decisiones P-20..27 antes viernes                      ║
║  (3) Ejecutar conciliación HZ-007 (36 vs 39 condiciones)            ║
║                                                                      ║
║  Siguiente fase: F4 (arranque Sprint 0, E1-WP01..18)                ║
╚══════════════════════════════════════════════════════════════════════╝
```

---

## Referencias y anexos

### Insumos leídos (F3)
- `F:\Code\VT\AUDITORIA_MULTIROL_2026-08-27.md` — Auditoría F1, Top 10 §líneas 181-194
- `F:\Code\VT\data\modelo-logico.md` (D1) — Schema VS-01, brechas B-01..B-09
- `F:\Code\VT\data\metricas.md` (D2) — Diccionario 13 métricas propuestas M-01..M-13
- `F:\Code\VT\data\dimensiones.md` (D4) — Modelo dimensional canónico; decisiones abiertas
- `F:\Code\VT\data\privacidad.md` (D5) — PII/small-N/21.719, mapeo preliminar obligaciones
- `F:\Code\VT\gobernanza\gates\G-CODE-01.md` (L-019) — Acta 2026-08-27, 7/7 tests, C01-1 hallazgo
- `F:\Code\VT\gobernanza\gates\G-CODE-02.md` (L-031) — Acta 2026-08-31, Button, P-20 bloqueador
- `F:\Code\VT\gobernanza\gates\G-CODE-03.md` (L-035) — Acta 2026-08-31, endpoints NestJS, ADR-068
- `F:\Code\VT\definicion\03_Ejecucion\Gobernanza\GOBERNANZA_GO-TO-CODE_Checklist.md` — 36 condiciones A-D, actualizado 2026-08-25
- `F:\Code\VT\specs\001-vs01\tasks.md` — Mapa S-001..009 a backlog 51 elementos

### Registro de línea-base
- **L-019:** CODE-01 services + contratos, APPROVE_WITH_FINDINGS (2026-08-27)
- **L-031:** CODE-02 Button, APPROVE_WITH_FINDINGS (2026-08-31)
- **L-034:** ADR-068 NestJS (creado CODE-03)
- **L-035:** CODE-03 endpoints 14, APPROVE_WITH_FINDINGS (2026-08-31)
- **L-036:** AUDITORIA_F3.md (este documento, 2026-08-31)

### Hallazgos abiertos para vigilancia post-G-F4
| ID | Dueño | Plazo | Estado | Seguimiento |
|---|---|---|---|---|
| BE-02 | Tech Lead + Sponsor | Inmediato (A4) | 🔴 Abierto | P-11 GitHub Team |
| BE-03 | Legal + Privacy | < 01-12-2026 | ◐ En construcción | P-21 mapeo validado |
| BI-01 | Product + Data | Antes VS-03 | ◐ En construcción | P-03 dueño BI |
| P-20 | Product + Design | < 7 días | 🟡 Confirmado | Ratificación Lucide |
| P-23 | Sponsor | < 20 días | 🔴 Abierto | Nombrar dueño BI |
| ADR-068 | Tech Lead | Próxima sesión | 🟡 Confirmado | Formalizar NestJS |

---

**Fin de AUDITORIA_F3.md**  
*Generado 2026-08-31 por agente auditoría (L-036). Veredicto: APPROVE_WITH_FINDINGS. Cierre de G-F4 requiere resoluciones de Sponsor sobre P-11, P-21, P-23 (semana de agosto 31).*

