# Brief M07 — Conexión Academia–Industria–Gobierno (1 página)

**Fecha:** 2026-12-16 · **Prod medido:** `470e6e15` (`/api/v1/health`) · **main:** `ce7f08fb` (Oleada B integrada, sin desplegar)
**Pilar:** trío institucional (universidad · empresa · GORE). El estudiante **no** es actor de login/postulación en esta fase.

## Qué ya da valor en producción (`470e6e15`)

| Capacidad | Estado en prod |
|---|---|
| Publicar práctica/tesis (descripción, cupos, fechas) | Vivo |
| Anclar oportunidad a desafío/proyecto (puente VS-01 / D13 UI) | Vivo (lectura restringida por RLS) |
| UI de asignaciones / seguimiento / cierre | Viva; vacía sin postulaciones reales |
| Cerrar asignación (UI sólo publicador — D7) | Vivo en UI; API aún no endurecida |

## Qué sigue muerto sin canal de conexión institucional

| Capacidad | Por qué muere |
|---|---|
| Selección real de postulantes | I-30: `apply` → 403 para todos en prod |
| Asignación → seguimiento → cierre con datos reales | Sin filas en `internship_application` humanas |
| Evaluación / informes con prácticas vivas | Depende del ciclo anterior |

A-2..A-4 en prod son código listo **sin flujo humano** mientras no haya quién postule (o registre al elegido).

## Decisión pendiente (tarjeta D1)

Ver `gobernanza/propuestas/TARJETA_D1_MODO_CONEXION_2026-12-16.md`.
Modos en juego: **B / C / D / E**. **A (estudiante postula) queda fuera de fase.**
Recomendación: **B** (universidad registra postulación).

Dependencias de B: **D3** (#364, pertenencia/consentimiento) y **D7** (ratificar cierre sólo publicador también en API, post-Issue 1).

## Criterio de cierre de este brief (Issue 0)

El dueño elige **una letra** (B, C, D o E). Sin letra no hay código nuevo de producto bajo este plan.
Con letra: Issue 1 = un solo incremento desplegable; éxito = SHA en `/health` + humo autenticado en prod.
