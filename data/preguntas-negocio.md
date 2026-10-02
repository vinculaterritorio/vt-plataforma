# D3 — Preguntas de negocio por perfil

**Módulo:** F1-D3 · **Rol:** BI + UX · **Cierra:** BI-02 (al firmar Product, P-03)
**Fuentes:** Estrategia §12.2 (posicionamiento por interlocutor), §2, §6.13, §11.26–11.30 · Paquete §III.3 (perfiles VS-01) · `data/metricas.md` (D2)
**Regla:** cada pregunta ancla a una cita del corpus; la traza a métricas usa los IDs M-xx de D2. Estado `PROPUESTA` hasta firma del dueño de analítica.

## GORE / territorio
Ancla: Estrategia §12.2 — *"Transforme necesidades territoriales en proyectos, capacidades y resultados medibles"*; §2 — *"Gobiernos y organismos territoriales necesitan información, proyectos, capacidades, indicadores y seguimiento"*.

| # | Pregunta | Métricas | Respondible |
|---|---|---|---|
| Q-G1 | ¿Cuántas necesidades del territorio se registraron y cuántas avanzaron a desafío, por comuna y por rubro? | M-03, M-04, M-05 + dimensión territorio (D4) | Parcial VS-01. Por comuna: sí para las necesidades con `commune_cut` (#296: `porTerritorio` agrupa por la comuna del catálogo y dice su CUT; las que conservan texto sin código salen aparte, marcadas — B-02 residual, ver `dimensiones.md` §3.3). Por rubro: no |
| Q-G2 | ¿Cuánto tarda el sistema en mover una necesidad hasta desafío (y luego a proyecto)? | M-06 (VS-01); M-12 (VS-02) | VS-01 parcial |
| Q-G3 | ¿Qué capacidades están disponibles y cuáles faltan frente a la demanda registrada? | `[VACÍO: requiere M02 Capability — VS-02 | Product | BI-02]` | VS-02+ |
| Q-G4 | ¿Qué resultados medibles produjo la inversión regional (empresas atendidas, personas, proyectos)? | M-14 [VACÍO], M-15 [VACÍO] | Requiere definición |

## Rector / universidad
Ancla: §12.2 — *"La infraestructura para organizar, demostrar y mejorar la vinculación con el medio"*; §5 — *"apoyar procesos de evidencia institucional sin prometer resultados regulatorios"*.

| # | Pregunta | Métricas | Respondible |
|---|---|---|---|
| Q-R1 | ¿Cuánta actividad de vinculación tiene mi institución (necesidades, desafíos, colaboraciones) y con qué actores? | M-03, M-04 filtradas por tenant | VS-01 |
| Q-R2 | ¿Qué evidencia trazable puedo presentar de cada vinculación (quién, cuándo, qué resultó)? | `audit_event` (WF-10) + M-08 | VS-01 |
| Q-R3 | ¿Dónde se detienen los procesos que involucran a mi institución? | M-06; M-12 (VS-02) | Parcial |
| Q-R4 | ¿Cómo se compara mi actividad con el ecosistema, sin exponer a terceros? | M-01..M-05 agregadas + small-N (`privacidad.md` §3) | Bloqueada por umbral small-N (P-16) |

## Secretaría Técnica
Ancla: §6.13 — *"administrar desafíos, priorizar, monitorear, convocar, revisar atrasos, preparar sesiones, observar cartera"*; §11.26.

| # | Pregunta | Métricas | Respondible |
|---|---|---|---|
| Q-S1 | ¿Qué hay en la cartera regional ahora y en qué estado está cada elemento? | `need`/`challenge` por status (tenant ST — alcance de visibilidad pendiente P-05/UI-09) | Parcial VS-01 |
| Q-S2 | ¿Qué está atrasado o requiere mi intervención? | M-06 sobre umbral; "intervención ST" (§11.26) | VS-02 (bandeja admisibilidad) |
| Q-S3 | ¿Cuánto tardamos en revisar admisibilidad y dónde se acumula? | M-12 | VS-02 |
| Q-S4 | ¿Está ayudando la IA (uso y disposición de sugerencias)? | M-07, M-08 | VS-01 |

## Empresa
Ancla: §12.2 — *"Conecte sus desafíos con conocimiento, talento, formación y financiamiento"*.

| # | Pregunta | Métricas | Respondible |
|---|---|---|---|
| Q-E1 | ¿En qué estado está mi necesidad/desafío y cuál es el siguiente paso? | `status` + VT-UX-NEXT-001 | VS-01 |
| Q-E2 | ¿Quién puede ayudarme con este desafío? | Matching M04 | VS-02+ |
| Q-E3 | ¿Qué instrumentos de financiamiento aplican a mi caso? | M13 (AI-10, no vinculante) | VS-03+ |

## Anclado en evidencia
Cada bloque cita Estrategia §12.2/§2/§5/§6.13/§11.26; trazas a D2 por ID.

## Vacíos que requieren decisión humana
Firma de Product (P-03) para el set completo; Q-G3/Q-G4 dependen de definiciones [VACÍO] de D2; Q-R4 bloqueada por umbral small-N (D5/P-16); alcance de visibilidad de ST (P-05, UI-09).

**Mini-gate D3:** APPROVE_WITH_FINDINGS — 8 de 15 preguntas respondibles (total o parcialmente) con VS-01; ninguna pregunta sin ancla. Objeción CONTRA acogida: *"Q-S1 asume qué ve la ST, que es exactamente el vacío UI-09"* → marcada dependiente de P-05/UI-09.
