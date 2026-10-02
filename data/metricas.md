# D2 — Diccionario de métricas (registro + definición PROPUESTA)

**Módulo:** F1-D2 · **Rol:** BI — dueño: el dueño del proyecto (P-03, decidida el 28-09-2026, #244) · **Cierra:** BI-01 y BI-05 **solo al firmar Product** (P-03)
**Fuentes:** Estrategia §11.24–11.28 (`definicion/01_Estrategia/Estrategia_...1_0 10-8-26.docx`) · VT-M10-RF-001..008, VT-NFR-* (ANX-01) · B4 §128 · `data/modelo-logico.md` (D1)
**Regla del módulo (contrato F1 original):** cada métrica lleva fórmula, numerador, denominador, exclusiones, ventana, frescura y fuente. Como el corpus **no define ninguna fórmula** (hallazgo BI-01), toda definición de abajo es **PROPUESTA del agente pendiente de firma del dueño de analítica (P-03)** — no es baseline hasta esa firma. Lo que ni siquiera admite propuesta sin decisión de negocio queda `[VACÍO]`.
**Dependencia dura (F1 original):** una métrica no calculable desde D1 es hallazgo de D1 → referenciada a su brecha B-xx.

**Estados:** `CALCULABLE-VS01` (entidades D1 + eventos de audit ya previstos) · `TELEMETRÍA` (Cloud Monitoring/logs, no DB) · `REQUIERE-BRECHA` (B-xx de D1) · `VS-02+` (entidad de módulo posterior, B-08).

| # | Métrica | Mención (cita) | Fórmula PROPUESTA (numerador / denominador) | Exclusiones propuestas | Ventana | Frescura prop. (BI-05) | Fuente de datos | Estado |
|---|---|---|---|---|---|---|---|---|
| M-01 | Organizaciones activas | §11.25 "organizaciones" | Nº de `organization` con ≥1 `active_membership` / — (conteo) | Organizaciones de prueba (fixtures Org A/B) | Corte mensual | 24 h | `organization`+`active_membership` (D1 §1.4-1.5) | CALCULABLE-VS01 |
| M-02 | Usuarios activos (MAU) | §11.25 "usuarios activos" | Nº distinto de `actor_identity` con ≥1 `audit_event` de sesión en la ventana / — | Test users; `performed_by_ai=true` | 30 días móviles | 24 h | `audit_event` (`event_type` de autenticación, E1-WP14) | CALCULABLE-VS01 (requiere emitir el evento — B-09) |
| M-03 | Necesidades registradas | §11.25 (necesidades/desafíos) | Nº de `need` creadas en la ventana / — | `status='archived'` si la lectura es "activas" — decidir | Mes / acumulado | 24 h | `need` | CALCULABLE-VS01 |
| M-04 | Desafíos creados | §11.25 "desafíos" | Nº de `challenge` creados / — | — | Mes / acumulado | 24 h | `challenge` | CALCULABLE-VS01 |
| M-05 | Tasa de conversión Need→Challenge | §11.26 "conversión a proyecto" (tramo VS-01: a desafío) | **Cohorte** (P-03, 28-09-2026): `need` creadas en la ventana que tienen un `challenge` (`need_id`) creado **en la misma ventana** / `need` creadas en la ventana. Nunca supera el 100 % | Desafíos creados directos (`need_id` NULL) no cuentan; van solo al numerador de M-04 | Mes | 24 h | `challenge.need_id`, `need` | CALCULABLE-VS01 |
| M-06 | Tiempo de conversión Need→Challenge | §11.26 "tiempos" | Mediana de `challenge.created_at − need.created_at` para pares vinculados / — | Pares con conversión >90 días (outliers) — umbral a firmar | Mes | 24 h | `need`+`challenge` | CALCULABLE-VS01 |
| M-07 | Uso de asistencia IA | §11.25 "agentes utilizados" | Nº de `audit_event` con `event_type` de asistencia IA / Nº de `need` creadas (tasa de uso) | — | Mes | 24 h | `audit_event.performed_by_ai` / event_type IA | CALCULABLE-VS01 |
| M-08 | Disposición de sugerencias IA (aplicada/editada/descartada) | WF-10 (Paquete §III.5) · B4 §128 "Accepted/Modified/Rejected" | **Porcentaje** (P-03, 28-09-2026): Nº de sugerencias por disposición / total de sugerencias emitidas. Servido por el API desde #264 como cohorte por emisión: sugerencias emitidas en la ventana, cada una con su **última** disposición (cuenta sugerencias, no eventos: nunca supera 100 %). Sin emitidas → sin valor, no 0 % | Sesiones de prueba (sin aplicar). `ai_suggestion` guarda sólo el juego vigente de cada necesidad: un juego reemplazado al volver a pedir asistencia no cuenta | Mes | 24 h | `audit_event` (disposición, WF-06/10) + `ai_suggestion` (emitidas, desde 0055) | CALCULABLE-VS01 |
| M-09 | Disponibilidad core | §11.24 "disponibilidad" · VT-NFR-AVL-001 (SLO ≥99,5 % mensual) | Minutos con health OK / minutos del mes | Mantenciones programadas — política a firmar | Mes | Tiempo real (alerta), 24 h (tablero) | Cloud Monitoring (E1-WP15) | TELEMETRÍA |
| M-10 | Latencia p95 lecturas/escrituras | §11.24 "respuesta" · VT-NFR-PERF-001/002 (≤2 s / ≤2,5 s) | p95 de duración de requests por clase / — | Endpoints de health | 7 días | 24 h | Metrics HTTP (E1-WP15) | TELEMETRÍA |
| M-11 | Incidentes por severidad | §11.24 "incidentes" · B4 §84 (SEV-1..4) | Nº de incidentes por SEV abiertos/cerrados / — | — | Mes | Al registro | Registro de incidentes (VT-SEC-IR-001) | REQUIERE-BRECHA (registro aún sin herramienta — A4-OI-021) |
| M-12 | Tiempo de revisión de admisibilidad | §11.26 "tiempo de revisión" | Mediana de `submitted→admissible` / — (P-03, 28-09-2026: mide sólo la espera de revisión; **no** es `reviewed_at − created_at`, que suma la redacción). Servido por el API desde #264: desafíos admitidos en la ventana (`reviewed_at`, con `ChallengeAdmitted` en la bitácora), desde el **último** `ChallengeSubmitted` anterior a la revisión. Sin admitidos → sin valor | Admitidos sin `ChallengeSubmitted` en la bitácora (no forman par) | Mes | 24 h | `audit_event` `ChallengeSubmitted.occurred_at` → `challenge.reviewed_at` con decisión admisible | CALCULABLE-VS01 |
| M-13 | Costo IA por organización y agente | §11.28 · §8 "El costo deberá medirse por cliente, agente, módulo…" · VT-NFR-COST-001 · B3 §97 | Σ costo de ejecuciones IA por org+agente / — (y por interacción) | Ejecuciones de eval/test | Mes | 24 h | `AIInteraction` (ANX-08 M12) | VS-02+ (B-08) |
| M-14 | Empresas atendidas | §11.27 "empresas atendidas" | `[VACÍO: qué constituye "atendida" — ¿need registrada? ¿desafío admisible? ¿proyecto activo? | Product (P-03) | BI-01]` | — | — | — | Depende de la definición | [VACÍO] |
| M-15 | Resultado atribuible vs contribución vs correlación | §11.27 (distinción obligatoria) | `[VACÍO: metodología de atribución — no existe en el MRR ni en ANX-08 | Product + Data | BI-07]` | — | — | — | — | [VACÍO] |

## Reglas transversales propuestas
1. Ninguna métrica comparativa interinstitucional se publica sin el umbral small-N de `data/privacidad.md` §3 (B4 §89-90).
2. Toda métrica excluye tenants de prueba (fixtures Org A/Org B — `db/tests/seed-test-tenants.sql`).
3. Frescura por defecto 24 h (proyección batch, B3 §83); operacional de plataforma (M-09) en tiempo real. Esto materializa la propuesta de BI-05; el valor por métrica lo firma Product.
4. Las definiciones firmadas se convertirán en `IndicatorDefinition` (VT-DAT-013, VT-M10-RF-001) cuando exista M10.

## Anclado en evidencia
Menciones: Estrategia §11.24-28 citada por métrica. Umbrales NFR: VT-NFR-AVL-001, VT-NFR-PERF-001/002 (ANX-01). Disposición IA: B4 §128. Calculabilidad: contrastada fila a fila contra `data/modelo-logico.md`.

## Vacíos que requieren decisión humana
- **Firma de las fórmulas propuestas** — el dueño de analítica ya está decidido (P-03, 28-09-2026: el dueño del proyecto). Falta la firma fila a fila, que se hace desde el producto. Sin firma, BI-01 sigue abierto: este documento lo *encapsula*, no lo cierra.
- M-14 y M-15: definición de negocio previa a cualquier fórmula.
- Umbral de outliers (M-06), política de mantenciones (M-09), lectura activas/todas (M-03).

**Mini-gate D2:** APPROVE_WITH_FINDINGS. Dependencia dura verificada: 8/15 calculables desde D1; 2 telemetría; 2 VS-02+; 1 brecha; 2 VACÍO de negocio — ninguna fórmula propuesta requiere columnas inexistentes sin brecha declarada. Objeción CONTRA acogida: *"proponer fórmulas roza el invariante 3 (cero dato sintético)"* → resuelta marcando TODO como PROPUESTA sin efecto hasta firma P-03; el registro de menciones (lo exigido por BI-01 como primer paso) es completo.
