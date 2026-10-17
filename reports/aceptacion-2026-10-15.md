# Aceptación 1:1 — cobertura sobre el baseline (367 requisitos VT-*)

Generado el 2026-10-17 por `tests/aceptacion/reporte.mjs` desde
`lib-cobertura.mjs` — la misma medición que afirma el trinquete
(`node --test tests/aceptacion/cobertura.test.mjs`). Fuente de verdad de los
requisitos: `tests/aceptacion/requisitos.json` (baseline de `definicion/`,
ANX-01 + ANX-02). El nombre del archivo conserva la fecha del encargo; este
documento se regenera, no se edita a mano.

**Recibo de comportamiento:** Corrida única del 17-10-2026 (candado scripts/candado-suite.mjs, base dedicada vt_postgres_acep :55433): API apps/api/src/aceptacion/ 25/25 ficheros, 152 tests en verde + 11 xfail (gobernanza/evidencia/sesion-kimi-2026-10-16/vitest-api-2026-10-17-r3.log); web apps/web/src/aceptacion 2/2 ficheros, 28/28 en verde (vitest-web-2026-10-17.log). Dos requisitos reparados en esta sesión: VT-BPM-010 (el escenario del Biobío se completa hasta invitación — la vista 0116 solo cuenta desafíos con collaboration_invitation) y el teardown de p1-procesos-bpm (DELETE de ai_interaction, FK ai_interaction_requested_by_fkey).

## Resumen por prioridad

| Prioridad | Total | Verde (dedicada) | Vía test existente | Xfail | Bloqueado | Sin cobertura | Ejecutable | % ejecutable |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| P0 | 152 | 112 | 7 | 9 | 24 | 0 | 119 | 78.3 % |
| P0/P1 | 4 | 3 | 0 | 0 | 1 | 0 | 3 | 75.0 % |
| P1 | 207 | 21 | 12 | 0 | 0 | 160 | 33 | 15.9 % |
| P2 | 4 | 0 | 0 | 0 | 0 | 4 | 0 | 0.0 % |

«Ejecutable» = verde + vía-existente, como define `tests/aceptacion/README.md`.
`bloqueado` cierra el requisito como justificado (razón + issue/doc en
`tests/aceptacion/bloqueados.json`), no como verde.

## Xfail documentados (9)

- **VT-AI-02-001** — issue #303 — `apps/api/src/aceptacion/ia-agentes-hitl-y-evaluacion.test.ts:242` — it.skip("VT-AI-02-001 · el agente de admisibilidad propone y no rechaza: evaluación con motivos y nivel de confianza previa a la decisión h…
- **VT-AI-06-001** — issue #303 — `apps/api/src/aceptacion/ia-agentes-hitl-y-evaluacion.test.ts:383` — it.skip("VT-AI-06-001 · el agente de seguimiento señala riesgos y avances sin cambiar el estado del proyecto (xfail #303 · agente AI-06 no …
- **VT-AI-11-001** — issue #303 — `apps/api/src/aceptacion/ia-fomento-y-retrieval.test.ts:351` — it.skip("VT-AI-11-001 · el Copiloto de Secretaría Técnica sólo usa información autorizada para esa función (xfail #303 · el agente AI-11 no…
- **VT-AI-DAT-002** — issue #348 — `apps/api/src/aceptacion/ia-ambito-y-proveniencia.test.ts:236` — it.skip("VT-AI-DAT-002 · la recuperación de información para IA debe respetar ámbitos y permisos (xfail #348 · no existe retrieval)", () =>…
- **VT-AI-RAG-001** — issue #348 — `apps/api/src/aceptacion/ia-fomento-y-retrieval.test.ts:327` — it.skip("VT-AI-RAG-001 · los índices semánticos deben respetar scopes, visibilidad y permisos (xfail #348 · no hay índices semánticos)", ()…
- **VT-AI-SEC-002** — issue #348 — `apps/api/src/aceptacion/ia-fomento-y-retrieval.test.ts:314` — it.skip("VT-AI-SEC-002 · aplicar autorización antes o durante retrieval (xfail #348 · no existe retrieval)", () => {
- **VT-AI-TOOL-001** — issue #348 — `apps/api/src/aceptacion/ia-fomento-y-retrieval.test.ts:338` — it.skip("VT-AI-TOOL-001 · cada agente dispone sólo de las herramientas necesarias para su función (xfail #348 · no hay tool calling)", () =…
- **VT-IAM-RF-005** — issue #348 — `apps/api/src/aceptacion/iam-identidad-membresias.test.ts:283` — it.skip("VT-IAM-RF-005 · la autorización combina rol, ámbito, relación, atributos, estado del objeto y políticas (xfail #348 · falta ABAC, …
- **VT-M12-RF-002** — issue #348 — `apps/api/src/aceptacion/modulos-m03-m04-m11-m12-m13.test.ts:698` — it.skip("VT-M12-RF-002 · aplicar los permisos del usuario a retrieval y tools, antes y durante (xfail #348 · no existe retrieval ni tool ca…

## Bloqueados justificados (25)

- **VT-AI-EVAL-001** — #348 — Evaluar agentes de impacto relevante antes de producción: exige un conjunto dorado de casos esperados del cliente —un fixture propio no es oráculo; ya pasó en este proyecto con RUT generados por un script propio pasando por oráculo del módulo 11—, que es la misma dependencia externa documentada para VT-M12-RF-008 en scripts/trazabilidad-declarada.mjs («necesita algo de fuera»). La infraestructura de registro sí está (ai_interaction guarda proveedor, modelo y versión de prompt por invocación), pero sin el conjunto dorado aprobado por el cliente cualquier umbral mediría lo que el equipo cree que debería salir. Falta: conjunto dorado + decisión del dueño del umbral por agente.
- **VT-AI-GOV-005** — #94 — Impedir cambios críticos de agentes directamente a producción sin pruebas y aprobación: la mitad del control existe en repo (el catálogo de agentes vive bajo migración, así que cambiarlo deja rastro; la puerta local falla con algo roto), pero la promoción con evaluación aprobada, aprobación humana nominal registrada y reversibilidad es un PROCESO de canalización: GitHub Actions está bloqueado por facturación (#94) y hoy la corre una persona a mano. Declarado en scripts/trazabilidad-declarada.mjs («es proceso»). Automatizar la aprobación humana nominal sería falsarla; falta la canalización ejecutándose en cada cambio.
- **VT-NFR-DEP-002** — #94 — Impedir cambios ordinarios no trazados directamente en producción: el escenario prohibido es un acto sobre el ENTORNO productivo (escritura manual de código o configuración en producción fuera de la canalización), y no hay despliegue en este entorno contra el que ejecutar el caso negativo ni puerta que lo bloquee en cada push. La mitad del control existe en repo —la construcción es repetible desde migraciones numeradas y scripts/desplegar-api.sh estampa el commit de cada despliegue (#173, #237)—, pero la canalización que sólo promueve artefactos construidos desde rama protegida depende de GitHub Actions, bloqueado por facturación (#94); hoy la promoción la corre una persona a mano. Falta la canalización ejecutándose (#94).
- **VT-NFR-DR-001** — #348 — RPO ≤15 min en datos críticos: es una propiedad del alojamiento de la base y su política de copias (PITR/replicación con retardo monitoreado y alerta), no del código de esta aplicación —así está declarado en scripts/trazabilidad-declarada.mjs («no es código de esta aplicación», pareja de VT-SEC-BACK-001). Nada en el repositorio configura ni ejecuta la retención de WAL ni la réplica; la capacidad sólo se demuestra en la prueba de restauración del despliegue real, con la plataforma en producción (#348, continúa #67).
- **VT-NFR-DR-002** — #348 — RTO ≤4 h del core: es un compromiso de operación que sólo se sabe cumplido ENSAYANDO la recuperación —un runbook con pasos y responsables y un ejercicio de recuperación cronometrado y registrado—, que es operación del entorno desplegado con sus volúmenes, dominio y base real (scripts/trazabilidad-declarada.mjs: «es proceso»; ver VT-TST-DR-001). Una prueba automatizada contra la base local no mide el tiempo de recuperación del servicio productivo; falta el ensayo documentado en el despliegue (#348).
- **VT-NFR-DR-003** — #348 — Backups críticos automáticos acordes al RPO: es la misma carencia que VT-SEC-BACK-001 contada desde el objetivo de recuperación —copias programadas, cifradas, con historial y alerta de fallo, cosas que ejecuta la infraestructura del despliegue y que ningún código de este repositorio puede simular ni acreditar (no hay job de respaldo en el repo; scripts/trazabilidad-declarada.mjs: «no es código de esta aplicación»). Falta el despliegue con su política de respaldo y la evidencia de ejecución (#348, continúa #67).
- **VT-NFR-MAIN-003** — #94 — Someter código de alto riesgo a revisión humana antes de producción: la revisión humana nominal no la puede imponer ni fingir un test automatizado —automatarla sería falsarla—; lo que la sostiene es la canalización (rama protegida + revisión registrada de una persona competente identificada en rutas de autorización, tenencia, datos personales, migraciones y despliegue), y GitHub Actions está bloqueado por facturación en esta cuenta (#94), con las gates corriendo a mano hoy. scripts/trazabilidad-declarada.mjs lo declara: «es proceso, y hoy no hay producción». Lo demostrable en repo (toda ruta declara su policy; nada llega al dominio sin ella) ya se ejerce en politicas-cableadas.test.ts; falta la canalización ejecutándose en cada cambio.
- **VT-REQ-BLD-001** — gobernanza/LEDGER.md — Que todo el backlog rastree al DMR o a una tarea técnica derivada justificada: la RTM y el backlog consolidado viven en definicion/ (solo lectura para los agentes) y la verificación es una revisión de trazabilidad del proceso de gobernanza —cada fila del backlog declara sus Requirements/Verification (definicion/03_Ejecucion/D1_Backlog/D1_Backlog_P0.csv) y la cobertura 1:1 se mide en tests/aceptacion—, pero comprobar que la justificación de cada tarea técnica derivada es válida requiere juicio humano sobre el contenido, no una aserción automática. Evidencia parcial ejecutable en VT-REQ-GOV-003 (los IDs de requisitos heredados siguen trazando al backlog).
- **VT-REQ-BLD-002** — gobernanza/LEDGER.md — Que todo componente crítico tenga responsable humano capaz de comprenderlo y mantenerlo: es una propiedad del equipo y del proceso de asignación de dueños (quien comprende y mantiene cada componente crítico), no del código —ningún test puede medir la competencia de una persona ni su existencia. Lo acreditable en repo es la práctica (cada módulo declara su dueño en cabeceras y actas de concilio; las decisiones del dueño quedan registradas en gobernanza/DECISIONES_DUENO_*.md y LEDGER.md); la verificación es revisión de gobernanza, no prueba ejecutable.
- **VT-REQ-GOV-001** — gobernanza/LEDGER.md — Prohibir cambios semánticos silenciosos después del Baseline: es una regla del PROCESO de gestión documental (change control sobre el DMR/MRR: qué cambió, quién lo aprobó y por qué), no una propiedad que el código de la aplicación ejecute ni pueda demostrar —la aplicación no contiene el DMR. Lo que el repositorio sí acredita es la bitácora append-only de la gobernanza (gobernanza/LEDGER.md: las entradas no se editan, se corrigen con una entrada nueva que cita la anterior) y el RTM trazado a definicion/ (VT-REQ-GOV-003, prueba dedicada); el control de que ningún cambio semántico ocurra sin registro es revisión humana del change control, seguimiento documental.
- **VT-REQ-GOV-002** — gobernanza/LEDGER.md — Resolver formalmente ambigüedades significativas antes de implementar: es un acto humano de gobernanza —formular la ambigüedad, registrar la pregunta y cerrarla con una decisión del dueño antes de construir— que este repositorio acredita como práctica (gobernanza/LEDGER.md y gobernanza/DECISIONES_DUENO_*.md documentan preguntas P-## resueltas con decisión nominal antes de implementar, p. ej. L-214/#353), pero no es ejecutable como prueba: una suite no puede decidir si una ambigüedad era significativa ni si su resolución llegó antes que la implementación sin juicio humano. Se verifica en auditoría de gobernanza, no con un test.
- **VT-REQ-GOV-006** — gobernanza/gates/ — No declarar Baseline con open issues críticos que puedan alterar el producto: el caso negativo (declarar baseline pese a un bloqueo crítico abierto) es una decisión humana del gate de baseline sobre el proceso de definición —los artefactos del baseline viven en definicion/ (solo lectura para los agentes) y el control es la acta del gate, no una función del producto—. El repositorio guarda el precedente: G-F0 se cerró APPROVE_WITH_FINDINGS con los findings abiertos declarados (gobernanza/gates/G-F0.md), que es exactamente la disciplina que el requisito pide; una prueba automatizada no puede bloquear ni fingir una declaración de baseline.
- **VT-REQ-PRI-001** — gobernanza/LEDGER.md — No diferir P0 únicamente para cumplir calendario: es una obligación del proceso de planificación —la prioridad P0 del baseline no se negocia por fecha; si un P0 no cabe, se mueve el alcance o la fecha con decisión del dueño registrada— y su verificación es documental (la traza de por qué cada P0 entró o se reordenó vive en LEDGER y actas de concilio), no una propiedad ejecutable: ningún test puede demostrar el motivo de una decisión de priorización. La presión real que la sostiene en repo es el trinquete de cobertura (tests/aceptacion/cobertura.test.mjs: un P0 sin cobertura pone la suite en rojo sin excepciones de calendario).
- **VT-SEC-ADM-001** — #348 — Acceso de soporte excepcional, justificado, temporal y auditado: es un proceso humano de gobernanza (quién autoriza, con qué justificación, por cuánto tiempo y quién revisa la bitácora). El sistema ya audita quién hace qué (audit_event.actor_identity) pero la excepción de soporte DV no existe como función del producto y su ejercicio real es operación de soporte, no prueba automática (cuenta de producto pendiente #348).
- **VT-SEC-AUTH-001** — #348 — MFA en funciones privilegiadas: el segundo factor se verifica en el IdP (Auth0), no en este repositorio. La API ya no afirma nada sobre 2FA (postura-de-seguridad.test.ts, /admin/security responde 'no se puede comprobar'), y la expresión operativa real (exigir MFA a quien actúa como plataforma) depende de la política del tenant de producción, que es decisión/despliegue humano pendiente (#15, cuenta de producto #348).
- **VT-SEC-BACK-001** — #348 — Backups automáticos de datos críticos: es operación de infraestructura (volúmenes/scheduled jobs del despliegue). Nada en el código de la aplicación la ejecuta ni la puede simular: falta el despliegue con su política de respaldo y su evidencia de ejecución; se acredita con el humo autenticado en producción (#348, continúa #67).
- **VT-SEC-BACK-002** — #348 — Probar la restauración de backups: requiere un backup real del entorno productivo y un proceso de restore supervisado por una persona, con evidencia fuera de este repositorio. Una prueba automatizada contra la base de pruebas no demuestra restauración de datos productivos; falta el ejercicio de recuperación documentado (segue de #348).
- **VT-SEC-CRYPT-001** — #348 — Cifrado en tránsito en producción (TLS): depende del terminador del despliegue (Vercel/Railway) y su configuración, no del código. En local el compose deliberado usa HTTP entre contenedores; lo que falta es la verificación del despliegue real (PGSSLMODE y TLS del dominio, véase #178) con la plataforma en producción (#348).
- **VT-SEC-IAM-003** — #348 — Exigir MFA para funciones privilegiadas y administrativas críticas: la exigencia efectiva del segundo factor se configura en la política del tenant del proveedor de identidad (Google como conexión social, ADR-069); es el bloqueo A6 y una decisión humana pendiente que este repositorio no puede tomar ni medir. La plataforma ya no miente sobre 2FA (postura-de-seguridad.test.ts fija que /admin/security responde «no se puede comprobar»), lo cual evita la afirmación falsa pero no demuestra la exigencia. Mismo fondo que VT-SEC-AUTH-001 (#348; issue histórica del bloqueo A6: #15).
- **VT-SEC-IAM-004** — #348 — Acceso de soporte de Digital Ventures excepcional, temporal, justificado y auditado: el modo soporte (act-as) está cerrado a propósito por decisión del dueño del 05-09-2026 —de las cinco condiciones que VT-US-0017 exige (aprobación de un segundo responsable, temporalidad, justificación, notificación a la organización afectada, bitácora) dos no existen en el producto—, así que no hay función de soporte temporal cuyas cuatro propiedades pueda demostrar una prueba reproducible. Lo demostrable hoy (el intento se deniega sin fuga y los accesos privilegiados que sí existen quedan auditados) se ejecuta en apps/api/src/aceptacion/iam-seguridad-privilegios.test.ts bajo VT-SEC-IAM-005/006. Mismo fondo que VT-SEC-ADM-001 (#348).
- **VT-SEC-INT-001** — #348 — Vincular credenciales de integración a ámbitos definidos: en V1.0 no existe la función de credenciales de integración por ámbito (no hay API keys, webhooks ni tokens de terceros con alcance configurable en la API; las únicas credenciales son las server-side de OIDC y del proveedor de IA, fuera del árbol y sin superficie de gestión). No hay nada que atar a un ámbito: falta la función y su diseño, decisión del dueño (#348).
- **VT-SEC-VULN-001** — #348 — Liberar V1.0 sin vulnerabilidades críticas conocidas: lo mide la puerta de release con pnpm audit sobre el árbol de dependencias (hallazgo histórico en #60), no una prueba de este repositorio; la decisión de bloquear o liberar con un hallazgo es humana y corresponde al gate de producto (#348). La mitad de la medición sí existe en repo —scripts/auditoria-dependencias.mjs (#319) corre `pnpm audit --audit-level=high` y falla si un aviso ignorado no está registrado en gobernanza/RIESGOS_ACEPTADOS.json o su revisión caducó—, pero aplicar ese resultado a la decisión de liberar la versión es la puerta del despliegue, no una aserción estable de la suite (la base de vulnerabilidades cambia en el tiempo; una prueba de comportamiento no puede fijarla).
- **VT-TST-CORE-001** — #94 — Ejecutar la smoke suite tras deployments relevantes: es una actividad del ENTORNO desplegado —corre contra la plataforma levantada por la canalización, no contra la base de pruebas de este repositorio—, y hoy no hay despliegue en este entorno: GitHub Actions está bloqueado por facturación (#94) y la promoción la corre una persona a mano, con el humo autenticado en producción pendiente de evidencia (#348, continúa #67). Lo ejecutable en repo (la suite entera verde antes de promover) ya corre en cada cambio; falta el despliegue con su smoke documentado tras cada promoción.
- **VT-TST-DR-001** — #348 — Ejecutar la prueba completa de backup y restore: requiere un backup real del entorno y un ejercicio de restauración supervisado por una persona, con evidencia fuera de este repositorio —una prueba automatizada contra la base de pruebas no demuestra la restauración del despliegue real (mismo fondo que VT-SEC-BACK-002 y VT-NFR-DR-002: «es proceso», scripts/trazabilidad-declarada.mjs). Lo que el código sí garantiza (migraciones numeradas reproducibles, construcción idempotente) no sustituye el ensayo de recuperación; falta el ejercicio documentado con la plataforma en producción (#348, continúa #67).
- **VT-TST-GATE-001** — #94 — Impedir release por calendario cuando exista bloqueo crítico: el caso negativo es una decisión de la puerta de release del ENTORNO (la canalización no promueve si hay bloqueo crítico abierto aunque el calendario diga sí), y esa puerta vive en la canalización, no en el código de este repositorio —ningún test local puede impedir ni permitir un release real—. Con GitHub Actions bloqueado por facturación (#94), la gate corre a mano y su evidencia reproducible queda atada a la canalización ejecutándose; la obligación humana de no liberar con bloqueo crítico no la puede automatizar una prueba sin falsarla.

## Tabla completa requisito → prueba → estado (367)

| Requisito | Módulo | Prioridad | Estado | Prueba | Seguimiento (issue/doc) | Detalle |
|---|---|---|---|---|---|---|
| VT-AI-02-001 | IA | P0 | xfail-documentado | apps/api/src/aceptacion/ia-agentes-hitl-y-evaluacion.test.ts:242 | #303 | it.skip("VT-AI-02-001 · el agente de admisibilidad propone y no rechaza: evaluación con m… |
| VT-AI-03-001 | IA | P0 | verde | apps/api/src/aceptacion/ia-agentes-hitl-y-evaluacion.test.ts:298 | — | it("VT-AI-03-001 · una recomendación de matching con origen ia no crea participación ni i… |
| VT-AI-06-001 | IA | P0 | xfail-documentado | apps/api/src/aceptacion/ia-agentes-hitl-y-evaluacion.test.ts:383 | #303 | it.skip("VT-AI-06-001 · el agente de seguimiento señala riesgos y avances sin cambiar el … |
| VT-AI-07-001 | IA | P0 | verde | apps/api/src/aceptacion/ia-agentes-hitl-y-evaluacion.test.ts:506 | — | it("VT-AI-07-001 · la salida analítica usa sólo datos autorizados (ámbito del que pregunt… |
| VT-AI-10-001 | IA | P0 | verde | apps/api/src/aceptacion/ia-fomento-y-retrieval.test.ts:138 | — | it("VT-AI-10-001 · la recomendación de financiamiento mantiene fuente oficial, convocator… |
| VT-AI-10-002 | IA | P0 | verde | apps/api/src/aceptacion/ia-fomento-y-retrieval.test.ts:236 | — | it("VT-AI-10-002 · las inferencias no se presentan como decisiones oficiales: catálogos d… |
| VT-AI-11-001 | IA | P0 | xfail-documentado | apps/api/src/aceptacion/ia-fomento-y-retrieval.test.ts:351 | #303 | it.skip("VT-AI-11-001 · el Copiloto de Secretaría Técnica sólo usa información autorizada… |
| VT-AI-ARCH-001 | IA | P0 | verde | apps/api/src/aceptacion/ia-orquestacion-proveedor-y-control.test.ts:240 | — | it("VT-AI-ARCH-001 · independencia de proveedor: sustituir por configuración mantiene el … |
| VT-AI-ARCH-003 | IA | P0 | verde | apps/api/src/aceptacion/ia-orquestacion-proveedor-y-control.test.ts:302 | — | it("VT-AI-ARCH-003 · con la IA caída la asistencia degrada explicada y el proceso crítico… |
| VT-AI-ARCH-005 | IA | P0 | verde | apps/api/src/aceptacion/ia-orquestacion-proveedor-y-control.test.ts:338 | — | it("VT-AI-ARCH-005 · una salida que no casa con lo propuesto no se persiste y la necesida… |
| VT-AI-BPM-001 | Procesos | P0 | verde | apps/api/src/aceptacion/procesos-bpm-y-hitl.test.ts:880 | — | it("VT-AI-BPM-001 · la IA no ejecuta transiciones críticas: asiste y propone; decidir y a… |
| VT-AI-DAT-001 | Datos | P0 | verde | apps/api/src/aceptacion/ia-ambito-y-proveniencia.test.ts:176 | — | it("VT-AI-DAT-001 · la asistencia no toca lo declarado: sólo una persona aplica una suger… |
| VT-AI-DAT-002 | Datos | P0 | xfail-documentado | apps/api/src/aceptacion/ia-ambito-y-proveniencia.test.ts:236 | #348 | it.skip("VT-AI-DAT-002 · la recuperación de información para IA debe respetar ámbitos y p… |
| VT-AI-EVAL-001 | IA | P0 | bloqueado (justificado) | — | #348 | Evaluar agentes de impacto relevante antes de producción: exige un conjunto dorado de cas… |
| VT-AI-EVAL-003 | IA | P0 | verde | apps/api/src/aceptacion/ia-agentes-hitl-y-evaluacion.test.ts:426 | — | it("VT-AI-EVAL-003 · aislamiento multiinstitucional: la asistencia de cada organización s… |
| VT-AI-GOV-005 | IA | P0 | bloqueado (justificado) | — | #94 | Impedir cambios críticos de agentes directamente a producción sin pruebas y aprobación: l… |
| VT-AI-IAM-001 | IAM / IA | P0 | verde | apps/api/src/aceptacion/ia-ambito-y-proveniencia.test.ts:119 | — | it("VT-AI-IAM-001 · la asistencia obedece al invocante: la propia funciona y se anota en … |
| VT-AI-MEM-001 | IA | P0 | verde | apps/api/src/aceptacion/ia-agentes-hitl-y-evaluacion.test.ts:474 | — | it("VT-AI-MEM-001 · sin memoria compartida: lo aportado en un documento no aparece en otr… |
| VT-AI-PRIV-001 | IA | P0 | verde | apps/api/src/aceptacion/ia-orquestacion-proveedor-y-control.test.ts:498 | — | it("VT-AI-PRIV-001 · contexto mínimo: las sugerencias sólo derivan del documento y no lle… |
| VT-AI-PRIV-002 | IA | P0 | verde | apps/api/src/aceptacion/ia-orquestacion-proveedor-y-control.test.ts:520 | — | it("VT-AI-PRIV-002 · el escenario prohibido —proveedor en nivel gratuito sin consentimien… |
| VT-AI-RAG-001 | IA | P0 | xfail-documentado | apps/api/src/aceptacion/ia-fomento-y-retrieval.test.ts:327 | #348 | it.skip("VT-AI-RAG-001 · los índices semánticos deben respetar scopes, visibilidad y perm… |
| VT-AI-SEC-001 | IA | P0 | verde | apps/api/src/aceptacion/ia-orquestacion-proveedor-y-control.test.ts:378 | — | it("VT-AI-SEC-001 · la IA actúa sólo bajo contexto de autorización: sin membresía activa … |
| VT-AI-SEC-002 | IA | P0 | xfail-documentado | apps/api/src/aceptacion/ia-fomento-y-retrieval.test.ts:314 | #348 | it.skip("VT-AI-SEC-002 · aplicar autorización antes o durante retrieval (xfail #348 · no … |
| VT-AI-SEC-003 | IA | P0 | verde | apps/api/src/aceptacion/ia-orquestacion-proveedor-y-control.test.ts:420 | — | it("VT-AI-SEC-003 · un documento con instrucciones embebidas viaja como dato: la salida n… |
| VT-AI-SEC-004 | IA | P0 | verde | apps/api/src/aceptacion/ia-orquestacion-proveedor-y-control.test.ts:459 | — | it("VT-AI-SEC-004 · kill switch: el interruptor global y el del agente cortan la asistenc… |
| VT-AI-TOOL-001 | IA | P0 | xfail-documentado | apps/api/src/aceptacion/ia-fomento-y-retrieval.test.ts:338 | #348 | it.skip("VT-AI-TOOL-001 · cada agente dispone sólo de las herramientas necesarias para su… |
| VT-BPM-001 | Procesos | P0 | verde | apps/api/src/aceptacion/procesos-bpm-y-hitl.test.ts:323 | — | it("VT-BPM-001 · los estados del proceso son explícitos y auditables: vocabulario cerrado… |
| VT-BPM-002 | Procesos | P0 | verde | apps/api/src/aceptacion/procesos-bpm-y-hitl.test.ts:393 | — | it("VT-BPM-002 · cada transición crítica registra actor, fecha, estado anterior, estado n… |
| VT-BPM-004 | Procesos | P0 | verde | apps/api/src/aceptacion/procesos-bpm-y-hitl.test.ts:467 | — | it("VT-BPM-004 · la historia de un proceso crítico se reconstruye de extremo a extremo, c… |
| VT-BPM-009 | Procesos | P0 | verde | apps/api/src/aceptacion/procesos-bpm-y-hitl.test.ts:552 | — | it("VT-BPM-009 · la colaboración interinstitucional es un acto explícito de la organizaci… |
| VT-BPM-FUND-001 | Procesos | P0 | verde | apps/api/src/aceptacion/procesos-bpm-y-hitl.test.ts:719 | — | it("VT-BPM-FUND-001 · toda pre-evaluación de elegibilidad es preliminar y no vinculante: … |
| VT-BPM-KNOW-001 | Procesos | P0 | verde | apps/api/src/aceptacion/procesos-bpm-y-hitl.test.ts:803 | — | it("VT-BPM-KNOW-001 · cerrar un proyecto no publica nada en el repositorio: el conteo no … |
| VT-BPM-MATCH-001 | Procesos | P0 | verde | apps/api/src/aceptacion/procesos-bpm-y-hitl.test.ts:639 | — | it("VT-BPM-MATCH-001 · un match de la IA no es selección: la recomendación propone, las p… |
| VT-DAT-003 | Datos | P0 | verde | apps/api/src/aceptacion/datos-modelo-y-ambito.test.ts:144 | — | it("VT-DAT-003 · el identificador interno es estable: sobrevive a la edición y ancla la a… |
| VT-DAT-005 | Datos | P0 | verde | apps/api/src/aceptacion/datos-modelo-y-ambito.test.ts:195 | — | it("VT-DAT-005 · la base rechaza la escritura sin ámbito: el ámbito no es opcional (negat… |
| VT-DAT-008 | Datos | P0 | verde | apps/api/src/aceptacion/datos-modelo-y-ambito.test.ts:253 | — | it("VT-DAT-008 · un proyecto con tres organizaciones participantes existe una sola vez, c… |
| VT-DAT-011 | Datos | P0 | verde | apps/api/src/aceptacion/datos-modelo-y-ambito.test.ts:330 | — | it("VT-DAT-011 · titularidad y audiencia son atributos separados: visibilidad de ecosiste… |
| VT-IAM-RF-001 | IAM | P0 | verde-via-existente | apps/api/src/spec-acceptance.test.ts:320 | — | it("S-002/VT-IAM-RF-001 — JIT crea person+vt_identity+authentication_identity; cero merge… |
| VT-IAM-RF-002 | IAM | P0 | verde | apps/api/src/aceptacion/iam-identidad-membresias.test.ts:209 | — | it("VT-IAM-RF-002 · una identidad mantiene dos membresías activas simultáneas (positivo)"… |
| VT-IAM-RF-005 | IAM | P0 | xfail-documentado | apps/api/src/aceptacion/iam-identidad-membresias.test.ts:283 | #348 | it.skip("VT-IAM-RF-005 · la autorización combina rol, ámbito, relación, atributos, estado… |
| VT-IAM-RF-006 | IAM | P0 | verde | apps/api/src/aceptacion/iam-seguridad-privilegios.test.ts:446 | — | it("VT-IAM-RF-006 · los permisos se aplican por ámbito: Global, Organización, Unidad, Pro… |
| VT-IAM-RF-010 | IAM | P0 | verde | apps/api/src/aceptacion/iam-identidad-membresias.test.ts:325 | — | it("VT-IAM-RF-010 · revocar la membresía corta el acceso en la petición siguiente y conse… |
| VT-INT-AI-001 | Integraciones | P0 | verde | apps/api/src/aceptacion/integraciones-fomento-archivos-e-ia.test.ts:387 | — | it("VT-INT-AI-001 · el proveedor de IA sólo es alcanzable desde la capa de orquestación: … |
| VT-INT-ARCH-001 | Integraciones | P0 | verde | apps/api/src/aceptacion/integraciones-contratos-y-aislamiento.test.ts:232 | — | it("VT-INT-ARCH-001 · el dominio guarda su modelo canónico con procedencia; el cambio del… |
| VT-INT-ARCH-003 | Integraciones | P0 | verde | apps/api/src/aceptacion/integraciones-contratos-y-aislamiento.test.ts:321 | — | it("VT-INT-ARCH-003 · la clasificación de integraciones es configuración: no todas son ob… |
| VT-INT-ARCH-004 | Integraciones | P0 | verde | apps/api/src/aceptacion/integraciones-contratos-y-aislamiento.test.ts:378 | — | it("VT-INT-ARCH-004 · repetir la misma operación con la misma clave es el mismo hecho: un… |
| VT-INT-EXP-001 | Integraciones | P0 | verde | apps/api/src/aceptacion/integraciones-contratos-y-aislamiento.test.ts:501 | — | it("VT-INT-EXP-001 · ver el catálogo y llevárselo son permisos distintos: quien sólo ve r… |
| VT-INT-FUND-001 | Integraciones | P0 | verde | apps/api/src/aceptacion/integraciones-fomento-archivos-e-ia.test.ts:214 | — | it("VT-INT-FUND-001 · cada convocatoria conserva organismo, fuente, referencia, fecha y v… |
| VT-INT-IAM-001 | Integraciones | P0 | verde | apps/api/src/aceptacion/integraciones-contratos-y-aislamiento.test.ts:436 | — | it("VT-INT-IAM-001 · autenticada por el externo no es autorizada por dentro: sin membresí… |
| VT-INT-PRIV-001 | Integraciones | P0 | verde | apps/api/src/aceptacion/integraciones-contratos-y-aislamiento.test.ts:603 | — | it("VT-INT-PRIV-001 · cada intercambio lleva sólo lo necesario: columnas declaradas una a… |
| VT-INT-SEC-002 | Integraciones | P0 | verde | apps/api/src/aceptacion/integraciones-contratos-y-aislamiento.test.ts:464 | — | it("VT-INT-SEC-002 · no hay carril externo que omita la autorización: credenciales forjad… |
| VT-INT-SEC-003 | Integraciones | P0 | verde | apps/api/src/aceptacion/integraciones-contratos-y-aislamiento.test.ts:531 | — | it("VT-INT-SEC-003 · cada conector aísla el tenant ajeno: necesidad, documento, pre-evalu… |
| VT-INT-STO-001 | Integraciones | P0 | verde | apps/api/src/aceptacion/integraciones-fomento-archivos-e-ia.test.ts:293 | — | it("VT-INT-STO-001 · el almacén de archivos es un ámbito con versiones inmutables: sin se… |
| VT-M01-RF-001 | M01 | P0 | verde | apps/api/src/aceptacion/modulos-m01-organizaciones-y-permisos.test.ts:451 | — | it("VT-M01-RF-001 · crear y mantener organizaciones diferenciadas: alta auditada de plata… |
| VT-M01-RF-002 | M01 | P0 | verde | apps/api/src/aceptacion/modulos-m01-organizaciones-y-permisos.test.ts:555 | — | it("VT-M01-RF-002 · unidades organizacionales jerárquicas: profundidad calculada y tope d… |
| VT-M01-RF-003 | M01 | P0 | verde | apps/api/src/aceptacion/modulos-m01-organizaciones-y-permisos.test.ts:658 | — | it("VT-M01-RF-003 · identidad única con múltiples membresías: una sola persona con dos ám… |
| VT-M01-RF-004 | M01 | P0 | verde | apps/api/src/aceptacion/modulos-m01-organizaciones-y-permisos.test.ts:735 | — | it("VT-M01-RF-004 · roles por ámbito: la misma identidad puede distinto según el contexto… |
| VT-M01-RF-005 | M01 | P0 | verde | apps/api/src/aceptacion/modulos-m01-organizaciones-y-permisos.test.ts:809 | — | it("VT-M01-RF-005 · denegación por defecto por los cuatro lados: sin sesión 401, sin memb… |
| VT-M01-RF-006 | M01 | P0 | verde | apps/api/src/aceptacion/modulos-m01-organizaciones-y-permisos.test.ts:873 | — | it("VT-M01-RF-006 · permisos institucionales, regionales y de proyecto separados: cada fa… |
| VT-M01-RF-009 | M01 | P0 | verde | apps/api/src/aceptacion/modulos-m01-organizaciones-y-permisos.test.ts:979 | — | it("VT-M01-RF-009 · sustituir al Operador Regional sin pérdida de continuidad: sucesor pu… |
| VT-M03-RF-008 | M03 | P0 | verde | apps/api/src/aceptacion/modulos-m03-m04-m11-m12-m13.test.ts:398 | — | it("VT-M03-RF-008 · confidencialidad y nivel de visibilidad: la necesidad nace y persiste… |
| VT-M04-RF-004 | M04 | P0 | verde | apps/api/src/aceptacion/modulos-m03-m04-m11-m12-m13.test.ts:471 | — | it("VT-M04-RF-004 · una recomendación no incorpora candidatos: el de origen ia nace propu… |
| VT-M11-RF-003 | M11 | P0 | verde | apps/api/src/aceptacion/modulos-m03-m04-m11-m12-m13.test.ts:527 | — | it("VT-M11-RF-003 · cerrar el proyecto no publica nada: el repositorio queda exactamente … |
| VT-M12-RF-001 | M12 | P0 | verde | apps/api/src/aceptacion/modulos-m03-m04-m11-m12-m13.test.ts:620 | — | it("VT-M12-RF-001 · la orquestación desacoplada sirve la capacidad completa al actor auto… |
| VT-M12-RF-002 | M12 | P0 | xfail-documentado | apps/api/src/aceptacion/modulos-m03-m04-m11-m12-m13.test.ts:698 | #348 | it.skip("VT-M12-RF-002 · aplicar los permisos del usuario a retrieval y tools, antes y du… |
| VT-M12-RF-006 | M12 | P0 | verde | apps/api/src/aceptacion/modulos-m03-m04-m11-m12-m13.test.ts:752 | — | it("VT-M12-RF-006 · la información confidencial está protegida ante la IA: las sugerencia… |
| VT-M12-RF-007 | M12 | P0 | verde | apps/api/src/aceptacion/modulos-m03-m04-m11-m12-m13.test.ts:813 | — | it("VT-M12-RF-007 · las decisiones críticas exigen confirmación humana: aplicar o descart… |
| VT-M12-RF-011 | IA | P0 | verde | apps/api/src/aceptacion/ia-orquestacion-proveedor-y-control.test.ts:188 | — | it("VT-M12-RF-011 · la orquestación sirve al agente por configuración y cada invocación q… |
| VT-M13-RF-006 | M13 | P0 | verde | apps/api/src/aceptacion/modulos-m03-m04-m11-m12-m13.test.ts:902 | — | it("VT-M13-RF-006 · toda pre-evaluación se identifica como no vinculante: el rótulo bindi… |
| VT-M13-RF-012 | M13 | P0 | verde | apps/api/src/aceptacion/modulos-m03-m04-m11-m12-m13.test.ts:950 | — | it("VT-M13-RF-012 · la recomendación de la IA jamás se presenta como decisión oficial: el… |
| VT-NFR-DAT-001 | NFR / Operación | P0 | verde | apps/api/src/aceptacion/nfr-integridad-y-observabilidad.test.ts:203 | — | it("VT-NFR-DAT-001 · la operación crítica se confirma completa o no deja nada: el criteri… |
| VT-NFR-DEP-002 | NFR / Operación | P0 | bloqueado (justificado) | — | #94 | Impedir cambios ordinarios no trazados directamente en producción: el escenario prohibido… |
| VT-NFR-DR-001 | NFR / Operación | P0 | bloqueado (justificado) | — | #348 | RPO ≤15 min en datos críticos: es una propiedad del alojamiento de la base y su política … |
| VT-NFR-DR-002 | NFR / Operación | P0 | bloqueado (justificado) | — | #348 | RTO ≤4 h del core: es un compromiso de operación que sólo se sabe cumplido ENSAYANDO la r… |
| VT-NFR-DR-003 | NFR / Operación | P0 | bloqueado (justificado) | — | #348 | Backups críticos automáticos acordes al RPO: es la misma carencia que VT-SEC-BACK-001 con… |
| VT-NFR-SEC-001 | NFR / Operación | P0 | verde | apps/api/src/aceptacion/nfr-integridad-y-observabilidad.test.ts:298 | — | it("VT-NFR-SEC-001 · revocar la membresía corta API, búsqueda, archivos e IA en la petici… |
| VT-PRIV-001 | Seguridad / Privacidad | P0 | verde | apps/api/src/aceptacion/seguridad-datos-archivos-privacidad.test.ts:251 | — | it("VT-PRIV-001 · el sistema no recoge más de lo que el contrato dice (negativo) y la ent… |
| VT-REQ-ARCH-001 | Requirements Governance | P0 | verde | apps/api/src/aceptacion/qa-gobierno-y-canalizacion.test.ts:303 | — | it("VT-REQ-ARCH-001 · la multiinstitucionalidad es estructural: varios tipos instituciona… |
| VT-REQ-ARCH-002 | Requirements Governance | P0 | verde | apps/api/src/aceptacion/qa-gobierno-y-canalizacion.test.ts:353 | — | it("VT-REQ-ARCH-002 · la multirregionalidad es estructural: la región es catálogo CUT y e… |
| VT-REQ-ARCH-003 | Requirements Governance | P0 | verde | apps/api/src/aceptacion/qa-gobierno-y-canalizacion.test.ts:263 | — | it("VT-REQ-ARCH-003 · una sola base de producto: el árbol contiene una base configurable … |
| VT-REQ-BLD-001 | Requirements Governance | P0 | bloqueado (justificado) | — | gobernanza/LEDGER.md | Que todo el backlog rastree al DMR o a una tarea técnica derivada justificada: la RTM y e… |
| VT-REQ-BLD-002 | Requirements Governance | P0 | bloqueado (justificado) | — | gobernanza/LEDGER.md | Que todo componente crítico tenga responsable humano capaz de comprenderlo y mantenerlo: … |
| VT-REQ-E2E-001 | Requirements Governance | P0 | verde | apps/api/src/aceptacion/qa-gobierno-y-canalizacion.test.ts:432 | — | it("VT-REQ-E2E-001 · el recorrido V1.0 completo: actor→necesidad→desafío→capacidad→matchi… |
| VT-REQ-GOV-001 | Requirements Governance | P0 | bloqueado (justificado) | — | gobernanza/LEDGER.md | Prohibir cambios semánticos silenciosos después del Baseline: es una regla del PROCESO de… |
| VT-REQ-GOV-002 | Requirements Governance | P0 | bloqueado (justificado) | — | gobernanza/LEDGER.md | Resolver formalmente ambigüedades significativas antes de implementar: es un acto humano … |
| VT-REQ-GOV-003 | Requirements Governance | P0 | verde | apps/api/src/aceptacion/qa-gobierno-y-canalizacion.test.ts:224 | — | it("VT-REQ-GOV-003 · los IDs de requisitos se conservaron en la consolidación: únicos en … |
| VT-REQ-GOV-006 | Requirements Governance | P0 | bloqueado (justificado) | — | gobernanza/gates/ | No declarar Baseline con open issues críticos que puedan alterar el producto: el caso neg… |
| VT-REQ-PRI-001 | Requirements Governance | P0 | bloqueado (justificado) | — | gobernanza/LEDGER.md | No diferir P0 únicamente para cumplir calendario: es una obligación del proceso de planif… |
| VT-SEC-ADM-001 | Seguridad / Privacidad | P0 | bloqueado (justificado) | — | #348 | Acceso de soporte excepcional, justificado, temporal y auditado: es un proceso humano de … |
| VT-SEC-ADM-003 | Seguridad / Privacidad | P0 | verde | apps/api/src/aceptacion/seguridad-configuracion-plataforma.test.ts:146 | — | it("VT-SEC-ADM-003 · cada acto de administración es atribuible a una identidad propia: no… |
| VT-SEC-AI-001 | Seguridad / Privacidad | P0 | verde | apps/api/src/aceptacion/seguridad-ia-agentes.test.ts:129 | — | it("VT-SEC-AI-001 · el dueño obtiene sugerencias (positivo) y el agente no abre la ajena … |
| VT-SEC-AI-002 | Seguridad / Privacidad | P0 | verde | apps/api/src/aceptacion/seguridad-ia-agentes.test.ts:146 | — | it("VT-SEC-AI-002 · las sugerencias se leen donde la necesidad se lee (positivo) y la aje… |
| VT-SEC-AI-003 | Seguridad / Privacidad | P0 | verde | apps/api/src/aceptacion/seguridad-ia-agentes.test.ts:158 | — | it("VT-SEC-AI-003 · con el proveedor mock, las tools verifican autorización igual: apply-… |
| VT-SEC-AI-004 | Seguridad / Privacidad | P0 | verde | apps/api/src/aceptacion/seguridad-ia-agentes.test.ts:192 | — | it("VT-SEC-AI-004 · el proveedor/modelo los fija la política, no la petición: pedir 'gemi… |
| VT-SEC-AI-005 | Seguridad / Privacidad | P0 | verde | apps/api/src/aceptacion/seguridad-ia-agentes.test.ts:222 | — | it("VT-SEC-AI-005 · apagar el agente corta la asistencia en caliente y deja registro; al … |
| VT-SEC-API-001 | Seguridad / Privacidad | P0 | verde-via-existente | apps/api/src/spec-acceptance.test.ts:258 | — | it("S-001/VT-SEC-API-001: request sin cookie → 401 VT_AUTH_REQUIRED", async () => { |
| VT-SEC-AUD-001 | Seguridad / Privacidad | P0 | verde-via-existente | apps/api/src/spec-acceptance.test.ts:805 | — | describe("S-008 — Historial y auditoría (VT-SEC-AUD-001, WF-10)", () => { |
| VT-SEC-AUTH-001 | Seguridad / Privacidad | P0 | bloqueado (justificado) | — | #348 | MFA en funciones privilegiadas: el segundo factor se verifica en el IdP (Auth0), no en es… |
| VT-SEC-AUTH-002 | Seguridad / Privacidad | P0 | verde | apps/api/src/aceptacion/seguridad-acceso-revocacion-secretos.test.ts:108 | — | it("VT-SEC-AUTH-002 · la membresía revocada corta el acceso en la petición siguiente (pos… |
| VT-SEC-BACK-001 | Seguridad / Privacidad | P0 | bloqueado (justificado) | — | #348 | Backups automáticos de datos críticos: es operación de infraestructura (volúmenes/schedul… |
| VT-SEC-BACK-002 | Seguridad / Privacidad | P0 | bloqueado (justificado) | — | #348 | Probar la restauración de backups: requiere un backup real del entorno productivo y un pr… |
| VT-SEC-CONF-001 | Seguridad / Privacidad | P0 | verde | apps/api/src/aceptacion/seguridad-configuracion-plataforma.test.ts:101 | — | it("VT-SEC-CONF-001 · el cambio de región lo hace la administración y queda auditado (pos… |
| VT-SEC-CRYPT-001 | Seguridad / Privacidad | P0 | bloqueado (justificado) | — | #348 | Cifrado en tránsito en producción (TLS): depende del terminador del despliegue (Vercel/Ra… |
| VT-SEC-CRYPT-002 | Seguridad / Privacidad | P0 | verde | apps/api/src/aceptacion/seguridad-datos-archivos-privacidad.test.ts:282 | — | it("VT-SEC-CRYPT-002 · la credencial de sesión no se guarda en claro: en reposo hay su ha… |
| VT-SEC-DAT-001 | Seguridad / Privacidad | P0 | verde | apps/api/src/aceptacion/seguridad-datos-archivos-privacidad.test.ts:128 | — | it("VT-SEC-DAT-001 · el archivo queda asociado a ámbito, objeto, autor y permisos (positi… |
| VT-SEC-EXP-001 | Seguridad / Privacidad | P0 | verde-via-existente | apps/api/src/modules/exports/export.service.test.ts:133 | — | describe("VT-SEC-EXP-001 · el tope de la exportación", () => { |
| VT-SEC-FILE-001 | Seguridad / Privacidad | P0 | verde | apps/api/src/aceptacion/seguridad-datos-archivos-privacidad.test.ts:198 | — | it("VT-SEC-FILE-001 · los controles miran los bytes: lo falso se rechaza (negativo) y lo … |
| VT-SEC-IAM-001 | IAM / Seguridad | P0 | verde | apps/api/src/aceptacion/iam-seguridad-privilegios.test.ts:195 | — | it("VT-SEC-IAM-001 · sin sesión no hay evaluación posible: 401 VT_AUTH_REQUIRED (negativo… |
| VT-SEC-IAM-002 | IAM / Seguridad | P0 | verde | apps/api/src/aceptacion/iam-seguridad-privilegios.test.ts:222 | — | it("VT-SEC-IAM-002 · mínimo privilegio: cada rol ejecuta exactamente lo suyo (matriz posi… |
| VT-SEC-IAM-003 | IAM / Seguridad | P0 | bloqueado (justificado) | — | #348 | Exigir MFA para funciones privilegiadas y administrativas críticas: la exigencia efectiva… |
| VT-SEC-IAM-004 | IAM / Seguridad | P0 | bloqueado (justificado) | — | #348 | Acceso de soporte de Digital Ventures excepcional, temporal, justificado y auditado: el m… |
| VT-SEC-IAM-005 | IAM / Seguridad | P0 | verde | apps/api/src/aceptacion/iam-seguridad-privilegios.test.ts:294 | — | it("VT-SEC-IAM-005 · la administración no puede autoasignarse membresía ni invitarse (neg… |
| VT-SEC-IAM-006 | IAM / Seguridad | P0 | verde | apps/api/src/aceptacion/iam-seguridad-privilegios.test.ts:367 | — | it("VT-SEC-IAM-006 · dar, revocar y reactivar una membresía deja cada acto en la bitácora… |
| VT-SEC-INT-001 | Seguridad / Privacidad | P0 | bloqueado (justificado) | — | #348 | Vincular credenciales de integración a ámbitos definidos: en V1.0 no existe la función de… |
| VT-SEC-IR-001 | Seguridad / Privacidad | P0 | verde-via-existente | apps/api/src/incidentes-http.test.ts:54 | — | describe("VT-SEC-IR-001 · registro de incidentes de seguridad", () => { |
| VT-SEC-SDLC-001 | Seguridad / Privacidad | P0 | verde | apps/api/src/aceptacion/seguridad-datos-archivos-privacidad.test.ts:300 | — | it("VT-SEC-SDLC-001 · la base de pruebas contiene sólo datos sintéticos del corpus C1 y f… |
| VT-SEC-SEARCH-001 | Seguridad / Privacidad | P0 | verde | apps/api/src/aceptacion/seguridad-busqueda-y-visibilidad.test.ts:100 | — | it("VT-SEC-SEARCH-001 · el dueño encuentra su necesidad (positivo)", async () => { |
| VT-SEC-SECRET-001 | Seguridad / Privacidad | P0 | verde | apps/api/src/aceptacion/seguridad-acceso-revocacion-secretos.test.ts:141 | — | it("VT-SEC-SECRET-001 · el código de las aplicaciones no contiene credenciales horneadas"… |
| VT-SEC-TEN-001 | Seguridad / Privacidad | P0 | verde-via-existente | apps/api/src/spec-acceptance.test.ts:466 | — | describe("S-004 — Inicio / lista por tenant (VT-SEC-TEN-001)", () => { |
| VT-SEC-TEN-002 | Seguridad / Privacidad | P0 | verde | apps/api/src/aceptacion/seguridad-region-colaboracion.test.ts:111 | — | it("VT-SEC-TEN-002 · la universidad de la MISMA región abre la convertida de la empresa (… |
| VT-SEC-TEN-003 | Seguridad / Privacidad | P0 | verde | apps/api/src/aceptacion/seguridad-region-colaboracion.test.ts:162 | — | it("VT-SEC-TEN-003 · la invitada lee el desafío compartido tras la invitación (positivo)"… |
| VT-SEC-TEN-004 | Seguridad / Privacidad | P0 | verde | apps/api/src/aceptacion/seguridad-aislamiento-superficies.test.ts:141 | — | it("VT-SEC-TEN-004 · API: ficha de la necesidad ajena, 404 indistinguible (negativo)", as… |
| VT-SEC-VIS-001 | Seguridad / Privacidad | P0 | verde | apps/api/src/aceptacion/seguridad-busqueda-y-visibilidad.test.ts:137 | — | it("VT-SEC-VIS-001 · el cambio de visibilidad lo hace quien puede y queda auditado (posit… |
| VT-SEC-VULN-001 | Seguridad / Privacidad | P0 | bloqueado (justificado) | — | #348 | Liberar V1.0 sin vulnerabilidades críticas conocidas: lo mide la puerta de release con pn… |
| VT-TST-AI-FUND-001 | QA / Quality Gates | P0 | verde | apps/api/src/aceptacion/qa-sondas-de-aislamiento.test.ts:873 | — | it("VT-TST-AI-FUND-001 · la IA no presenta la pre-evaluación como decisión oficial: orige… |
| VT-TST-AI-FUND-002 | QA / Quality Gates | P0 | verde | apps/api/src/aceptacion/qa-sondas-de-aislamiento.test.ts:915 | — | it("VT-TST-AI-FUND-002 · fuente y vigencia: la recomendación cuelga de una convocatoria c… |
| VT-TST-AI-MEM-001 | QA / Quality Gates | P0 | verde | apps/api/src/aceptacion/qa-sondas-de-aislamiento.test.ts:977 | — | it("VT-TST-AI-MEM-001 · la memoria y el contexto de la IA están aislados por organización… |
| VT-TST-CORE-001 | QA / Quality Gates | P0 | bloqueado (justificado) | — | #94 | Ejecutar la smoke suite tras deployments relevantes: es una actividad del ENTORNO despleg… |
| VT-TST-DAT-001 | QA / Quality Gates | P0 | verde | apps/api/src/aceptacion/qa-gobierno-y-canalizacion.test.ts:665 | — | it("VT-TST-DAT-001 · las pruebas no productivas usan datos sintéticos o controlados: ni R… |
| VT-TST-DR-001 | QA / Quality Gates | P0 | bloqueado (justificado) | — | #348 | Ejecutar la prueba completa de backup y restore: requiere un backup real del entorno y un… |
| VT-TST-E2E-001 | QA / Quality Gates | P0 | verde-via-existente | apps/api/src/e2e-flujo-principal.test.ts:84 | — | describe("VT-TST-E2E-001 · necesidad → desafío → matching → proyecto → resultado → conoci… |
| VT-TST-GATE-001 | QA / Quality Gates | P0 | bloqueado (justificado) | — | #94 | Impedir release por calendario cuando exista bloqueo crítico: el caso negativo es una dec… |
| VT-TST-PR-001 | QA / Quality Gates | P0 | verde | apps/api/src/aceptacion/qa-gobierno-y-canalizacion.test.ts:636 | — | it("VT-TST-PR-001 · la QA nace en la definición: todo requisito P0 o mixto del RTM trae o… |
| VT-TST-PRIV-001 | QA / Quality Gates | P0 | verde | apps/api/src/aceptacion/qa-sondas-de-aislamiento.test.ts:762 | — | it("VT-TST-PRIV-001 · guardar no publica ni amplía visibilidad: el guardado deja estado y… |
| VT-TST-SEC-AUTHZ-001 | QA / Quality Gates | P0 | verde | apps/api/src/aceptacion/qa-sondas-de-aislamiento.test.ts:403 | — | it("VT-TST-SEC-AUTHZ-001 · default deny por los cuatro lados: sin sesión 401, sin membres… |
| VT-TST-SEC-OPER-001 | QA / Quality Gates | P0 | verde | apps/api/src/aceptacion/qa-sondas-de-aislamiento.test.ts:669 | — | it("VT-TST-SEC-OPER-001 · sustituir al operador regional: el sucesor queda puesto antes d… |
| VT-TST-SEC-TEN-001 | QA / Quality Gates | P0 | verde | apps/api/src/aceptacion/qa-sondas-de-aislamiento.test.ts:458 | — | it("VT-TST-SEC-TEN-001 · acceso cross-tenant por identificador directo: necesidad, docume… |
| VT-TST-SEC-TEN-002 | QA / Quality Gates | P0 | verde | apps/api/src/aceptacion/qa-sondas-de-aislamiento.test.ts:489 | — | it("VT-TST-SEC-TEN-002 · aislamiento cross-tenant en búsqueda: el marcador de la ajena no… |
| VT-TST-SEC-TEN-003 | QA / Quality Gates | P0 | verde | apps/api/src/aceptacion/qa-sondas-de-aislamiento.test.ts:520 | — | it("VT-TST-SEC-TEN-003 · aislamiento cross-tenant en exportaciones: el CSV del otro tenan… |
| VT-TST-SEC-TEN-004 | QA / Quality Gates | P0 | verde | apps/api/src/aceptacion/qa-sondas-de-aislamiento.test.ts:554 | — | it("VT-TST-SEC-TEN-004 · aislamiento cross-tenant en archivos: el documento ajeno no se l… |
| VT-TST-SEC-TEN-005 | QA / Quality Gates | P0 | verde | apps/api/src/aceptacion/qa-sondas-de-aislamiento.test.ts:587 | — | it("VT-TST-SEC-TEN-005 · aislamiento cross-tenant en IA: invocar la asistencia sobre lo a… |
| VT-TST-SEC-TEN-006 | QA / Quality Gates | P0 | verde | apps/api/src/aceptacion/qa-sondas-de-aislamiento.test.ts:623 | — | it("VT-TST-SEC-TEN-006 · aislamiento cross-tenant en analítica: cada organización compara… |
| VT-UX-ADM-001 | UX | P0 | verde | apps/web/src/aceptacion/ux-estados-ia-fomento-y-admin.test.tsx:368 | — | it('VT-UX-ADM-001 · la administración se anuncia como operación de la plataforma, no como… |
| VT-UX-AI-001 | UX | P0 | verde | apps/web/src/aceptacion/ux-estados-ia-fomento-y-admin.test.tsx:161 | — | it('VT-UX-AI-001 · la propuesta del asistente vive en una superficie distinta del texto v… |
| VT-UX-CTX-001 | UX | P0 | verde | apps/web/src/aceptacion/ux-contexto-y-navegacion.test.tsx:185 | — | it('VT-UX-CTX-001 · con dos membresías ofrece las dos opciones y marca cuál está activa',… |
| VT-UX-CTX-002 | UX | P0 | verde | apps/web/src/aceptacion/ux-contexto-y-navegacion.test.tsx:259 | — | it('VT-UX-CTX-002 · cada opción se anuncia con organización y función: la regional no se … |
| VT-UX-FUND-001 | UX | P0 | verde | apps/web/src/aceptacion/ux-estados-ia-fomento-y-admin.test.tsx:304 | — | it('VT-UX-FUND-001 · cada convocatoria muestra su fuente, su vigencia y la fecha en que s… |
| VT-UX-IAM-001 | IAM / UX | P0 | verde | apps/api/src/aceptacion/iam-identidad-membresias.test.ts:408 | — | it("VT-UX-IAM-001 · la sesión expone el contexto activo con organización, tipo y rol: el … |
| VT-UX-NAV-001 | UX | P0 | verde | apps/web/src/aceptacion/ux-contexto-y-navegacion.test.tsx:305 | — | it('VT-UX-NAV-001 · la gestora institucional no ve las puertas de plataforma ni de admini… |
| VT-UX-PR-001 | UX | P0 | verde | apps/web/src/aceptacion/ux-contexto-y-navegacion.test.tsx:368 | — | it('VT-UX-PR-001 · los rótulos son tareas u objetos de trabajo y «Mi trabajo» abre la nav… |
| VT-UX-SRCH-001 | UX | P0 | verde | apps/web/src/aceptacion/ux-contexto-y-navegacion.test.tsx:440 | — | it('VT-UX-SRCH-001 · la lista pinta exactamente lo que el API devuelve filtrado: lo que r… |
| VT-UX-VIS-001 | UX | P0 | verde | apps/web/src/aceptacion/ux-estados-ia-fomento-y-admin.test.tsx:234 | — | it('VT-UX-VIS-001 · el alta dice la diferencia: guardar crea un borrador que sólo ve la p… |
| VT-NFR-MAIN-003 | NFR / Operación | P0/P1 | bloqueado (justificado) | — | #94 | Someter código de alto riesgo a revisión humana antes de producción: la revisión humana n… |
| VT-NFR-OBS-004 | NFR / Operación | P0/P1 | verde | apps/api/src/aceptacion/nfr-integridad-y-observabilidad.test.ts:434 | — | it("VT-NFR-OBS-004 · la telemetría no lleva lo que la persona escribió ni secretos: códig… |
| VT-NFR-RES-001 | NFR / Operación | P0/P1 | verde | apps/api/src/aceptacion/nfr-integridad-y-observabilidad.test.ts:365 | — | it("VT-NFR-RES-001 · la caída del componente no crítico (IA) no interrumpe el flujo princ… |
| VT-TST-RES-AI-001 | QA / Quality Gates | P0/P1 | verde | apps/api/src/aceptacion/qa-sondas-de-aislamiento.test.ts:811 | — | it("VT-TST-RES-AI-001 · con la IA indisponible la operación esencial sigue entera: regist… |
| VT-AI-01-001 | IA | P1 | verde-via-existente | apps/api/src/spec-acceptance.test.ts:589 | — | it("S-005/VT-AI-01-001: PATCH del borrador NO toca original_text ni visibility (guardar ≠… |
| VT-AI-01-002 | IA | P1 | sin-cobertura | — | — |  |
| VT-AI-01-003 | IA | P1 | sin-cobertura | — | — |  |
| VT-AI-01-004 | IA | P1 | sin-cobertura | — | — |  |
| VT-AI-ARCH-002 | IA | P1 | sin-cobertura | — | — |  |
| VT-AI-ARCH-004 | IA | P1 | sin-cobertura | — | — |  |
| VT-AI-COST-001 | IA | P1 | sin-cobertura | — | — |  |
| VT-AI-EVAL-002 | IA | P1 | sin-cobertura | — | — |  |
| VT-AI-GOV-001 | IA | P1 | sin-cobertura | — | — |  |
| VT-AI-GOV-002 | IA | P1 | sin-cobertura | — | — |  |
| VT-AI-GOV-003 | IA | P1 | mencionado (no cuenta) | apps/api/src/financiamiento-http.test.ts:262 | — |  |
| VT-AI-GOV-004 | IA | P1 | sin-cobertura | — | — |  |
| VT-BPM-003 | Procesos | P1 | verde | apps/api/src/aceptacion/p1-procesos-bpm.test.ts:422 | — | it("VT-BPM-003 · degradación controlada: con la IA caída el servicio se declara «degradad… |
| VT-BPM-005 | Procesos | P1 | verde | apps/api/src/aceptacion/p1-procesos-bpm.test.ts:470 | — | it("VT-BPM-005 · procesos configurables sin fragmentarse por cliente: la validez de la in… |
| VT-BPM-006 | Procesos | P1 | verde | apps/api/src/aceptacion/p1-procesos-bpm.test.ts:537 | — | it("VT-BPM-006 · pausa, cancelación y cierre según el ciclo: el proyecto pausa y reactiva… |
| VT-BPM-007 | Procesos | P1 | verde | apps/api/src/aceptacion/p1-procesos-bpm.test.ts:628 | — | it("VT-BPM-007 · cada objeto operacional crítico tiene responsable identificable: creador… |
| VT-BPM-008 | Procesos | P1 | verde | apps/api/src/aceptacion/p1-procesos-bpm.test.ts:689 | — | it("VT-BPM-008 · tiempo de ciclo y tiempo en estado medibles del propio dato: el desafío … |
| VT-BPM-010 | Procesos | P1 | verde | apps/api/src/aceptacion/p1-procesos-bpm.test.ts:746 | — | it("VT-BPM-010 · la colaboración interregional exige autorización de ámbito: la observaci… |
| VT-CORE-RF-001 | Core transversal | P1 | verde-via-existente | apps/api/src/bandeja/pendiente.test.ts:39 | — | describe("VT-CORE-RF-001 · cuándo algo está atrasado", () => { |
| VT-CORE-RF-002 | Core transversal | P1 | verde-via-existente | apps/api/src/busqueda-http.test.ts:47 | — | describe("VT-CORE-RF-002 · búsqueda global transversal", () => { |
| VT-CORE-RF-003 | Core transversal | P1 | sin-cobertura | — | — |  |
| VT-CORE-RF-004 | Core transversal | P1 | sin-cobertura | — | — |  |
| VT-DAT-001 | Datos | P1 | verde | apps/api/src/aceptacion/p1-datos-modelo.test.ts:293 | — | it("VT-DAT-001 · procedencia registrada: cada campo escrito deja su origen 'manual' con r… |
| VT-DAT-002 | Datos | P1 | verde | apps/api/src/aceptacion/p1-datos-modelo.test.ts:322 | — | it("VT-DAT-002 · distinguir declarados, calculados y sugeridos por IA: 'ia' al aplicar la… |
| VT-DAT-004 | Datos | P1 | verde | apps/api/src/aceptacion/p1-datos-modelo.test.ts:398 | — | it("VT-DAT-004 · preservar historia con eliminación lógica: DELETE no existe en membershi… |
| VT-DAT-006 | Datos | P1 | verde | apps/api/src/aceptacion/p1-datos-modelo.test.ts:474 | — | it("VT-DAT-006 · modelo preparado para internacionalización técnica: códigos estables neu… |
| VT-DAT-007 | Datos | P1 | verde | apps/api/src/aceptacion/p1-datos-modelo.test.ts:514 | — | it("VT-DAT-007 · detectar y gestionar duplicados de entidades relevantes: el alta exacta … |
| VT-DAT-009 | Datos | P1 | verde | apps/api/src/aceptacion/p1-datos-modelo.test.ts:571 | — | it("VT-DAT-009 · relaciones temporales con vigencia: la ventana viaja en el dato y el est… |
| VT-DAT-010 | Datos | P1 | verde | apps/api/src/aceptacion/p1-datos-modelo.test.ts:613 | — | it("VT-DAT-010 · versionar cuando la evidencia lo requiere: documentos append-only cuyo o… |
| VT-DAT-012 | Datos | P1 | verde | apps/api/src/aceptacion/p1-datos-modelo.test.ts:672 | — | it("VT-DAT-012 · taxonomías comunes gobernadas y extensibles con control: las escribe sól… |
| VT-DAT-013 | Datos | P1 | verde | apps/api/src/aceptacion/p1-datos-modelo.test.ts:724 | — | it("VT-DAT-013 · separar IndicatorDefinition de IndicatorMeasurement: la definición lleva… |
| VT-DAT-014 | Datos | P1 | verde | apps/api/src/aceptacion/p1-datos-modelo.test.ts:799 | — | it("VT-DAT-014 · referencias externas sin sustituir identificadores internos: la URL ofic… |
| VT-IAM-RF-003 | IAM | P1 | verde | apps/api/src/aceptacion/p1-iam-identidad-contexto.test.ts:357 | — | it("VT-IAM-RF-003 · ciclo de vida y vigencia temporal explícitos: status y validez en el … |
| VT-IAM-RF-004 | IAM | P1 | verde | apps/api/src/aceptacion/p1-iam-identidad-contexto.test.ts:441 | — | it("VT-IAM-RF-004 · una persona acumula múltiples roles compatibles: dos membresías activ… |
| VT-IAM-RF-007 | IAM | P1 | sin-cobertura | — | — |  |
| VT-IAM-RF-008 | IAM | P1 | verde | apps/api/src/aceptacion/p1-iam-identidad-contexto.test.ts:523 | — | it("VT-IAM-RF-008 · la designación del Operador Regional es temporal (vigencia en la fila… |
| VT-IAM-RF-009 | IAM | P1 | verde | apps/api/src/aceptacion/p1-iam-identidad-contexto.test.ts:601 | — | it("VT-IAM-RF-009 · invitaciones y accesos temporales: la invitación se crea auditada, no… |
| VT-IAM-RF-011 | IAM | P1 | verde | apps/api/src/aceptacion/p1-iam-identidad-contexto.test.ts:719 | — | it("VT-IAM-RF-011 · el cambio de contexto activo recalcula y muestra los permisos efectiv… |
| VT-INT-ACA-001 | Integraciones | P1 | sin-cobertura | — | — |  |
| VT-INT-API-001 | Integraciones | P1 | sin-cobertura | — | — |  |
| VT-INT-API-002 | Integraciones | P1 | verde-via-existente | apps/api/src/limite-de-peticiones-http.test.ts:44 | — | describe("VT-INT-API-002 · límite de peticiones", () => { |
| VT-INT-ARCH-002 | Integraciones | P1 | sin-cobertura | — | — |  |
| VT-INT-ARCH-005 | Integraciones | P1 | sin-cobertura | — | — |  |
| VT-INT-BI-001 | Integraciones | P1 | sin-cobertura | — | — |  |
| VT-INT-DAT-001 | Integraciones | P1 | sin-cobertura | — | — |  |
| VT-INT-DAT-002 | Integraciones | P1 | sin-cobertura | — | — |  |
| VT-INT-FUND-002 | Integraciones | P1 | verde-via-existente | apps/api/src/modules/funding/frescura.test.ts:17 | — | describe("VT-INT-FUND-002 · frescura de lo verificado", () => { |
| VT-INT-IMP-001 | Integraciones | P1 | sin-cobertura | — | — |  |
| VT-INT-MSG-001 | Integraciones | P1 | sin-cobertura | — | — |  |
| VT-INT-OBS-001 | Integraciones | P1 | mencionado (no cuenta) | apps/api/src/contrato-openapi.test.ts:115 | — |  |
| VT-INT-RES-001 | Integraciones | P1 | sin-cobertura | — | — |  |
| VT-INT-SEC-001 | Integraciones | P1 | verde-via-existente | apps/api/src/archivos/analisis.test.ts:21 | — | describe("VT-INT-SEC-001 · el tipo declarado tiene que coincidir con los bytes", () => { |
| VT-INT-TEST-001 | Integraciones | P1 | sin-cobertura | — | — |  |
| VT-M01-RF-007 | M01 | P1 | mencionado (no cuenta) | apps/api/src/contrato-openapi.test.ts:231 | — |  |
| VT-M01-RF-008 | M01 | P1 | sin-cobertura | — | — |  |
| VT-M01-RF-010 | M01 | P1 | sin-cobertura | — | — |  |
| VT-M02-RF-001 | M02 | P1 | sin-cobertura | — | — |  |
| VT-M02-RF-002 | M02 | P1 | sin-cobertura | — | — |  |
| VT-M02-RF-003 | M02 | P1 | sin-cobertura | — | — |  |
| VT-M02-RF-004 | M02 | P1 | sin-cobertura | — | — |  |
| VT-M02-RF-005 | M02 | P1 | sin-cobertura | — | — |  |
| VT-M02-RF-006 | M02 | P1 | sin-cobertura | — | — |  |
| VT-M02-RF-007 | M02 | P1 | sin-cobertura | — | — |  |
| VT-M03-RF-001 | M03 | P1 | verde-via-existente | apps/api/src/spec-acceptance.test.ts:521 | — | describe("S-005 — Necesidad en borrador (VT-M03-RF-001)", () => { |
| VT-M03-RF-002 | M03 | P1 | verde-via-existente | apps/api/src/spec-acceptance.test.ts:731 | — | describe("S-007 — Conversión Need→Challenge (VT-M03-RF-002)", () => { |
| VT-M03-RF-003 | M03 | P1 | sin-cobertura | — | — |  |
| VT-M03-RF-004 | M03 | P1 | sin-cobertura | — | — |  |
| VT-M03-RF-005 | M03 | P1 | sin-cobertura | — | — |  |
| VT-M03-RF-006 | M03 | P1 | sin-cobertura | — | — |  |
| VT-M03-RF-007 | M03 | P1 | sin-cobertura | — | — |  |
| VT-M03-RF-009 | M03 | P1 | sin-cobertura | — | — |  |
| VT-M03-RF-010 | M03 | P1 | sin-cobertura | — | — |  |
| VT-M04-RF-001 | M04 | P1 | sin-cobertura | — | — |  |
| VT-M04-RF-002 | M04 | P1 | sin-cobertura | — | — |  |
| VT-M04-RF-003 | M04 | P1 | sin-cobertura | — | — |  |
| VT-M04-RF-005 | M04 | P1 | sin-cobertura | — | — |  |
| VT-M04-RF-006 | M04 | P1 | sin-cobertura | — | — |  |
| VT-M04-RF-007 | M04 | P1 | sin-cobertura | — | — |  |
| VT-M04-RF-008 | M04 | P1 | sin-cobertura | — | — |  |
| VT-M04-RF-009 | M04 | P1 | sin-cobertura | — | — |  |
| VT-M04-RF-010 | M04 | P1 | sin-cobertura | — | — |  |
| VT-M05-RF-001 | M05 | P1 | sin-cobertura | — | — |  |
| VT-M05-RF-002 | M05 | P1 | sin-cobertura | — | — |  |
| VT-M05-RF-003 | M05 | P1 | sin-cobertura | — | — |  |
| VT-M05-RF-004 | M05 | P1 | sin-cobertura | — | — |  |
| VT-M05-RF-005 | M05 | P1 | sin-cobertura | — | — |  |
| VT-M05-RF-006 | M05 | P1 | sin-cobertura | — | — |  |
| VT-M05-RF-007 | M05 | P1 | sin-cobertura | — | — |  |
| VT-M05-RF-008 | M05 | P1 | sin-cobertura | — | — |  |
| VT-M05-RF-009 | M05 | P1 | sin-cobertura | — | — |  |
| VT-M05-RF-010 | M05 | P1 | sin-cobertura | — | — |  |
| VT-M05-RF-011 | M05 | P1 | sin-cobertura | — | — |  |
| VT-M05-RF-012 | M05 | P1 | sin-cobertura | — | — |  |
| VT-M06-RF-001 | M06 | P1 | sin-cobertura | — | — |  |
| VT-M06-RF-002 | M06 | P1 | sin-cobertura | — | — |  |
| VT-M06-RF-003 | M06 | P1 | sin-cobertura | — | — |  |
| VT-M06-RF-004 | M06 | P1 | sin-cobertura | — | — |  |
| VT-M06-RF-005 | M06 | P1 | sin-cobertura | — | — |  |
| VT-M06-RF-006 | M06 | P1 | sin-cobertura | — | — |  |
| VT-M06-RF-007 | M06 | P1 | sin-cobertura | — | — |  |
| VT-M07-RF-001 | M07 | P1 | sin-cobertura | — | — |  |
| VT-M07-RF-002 | M07 | P1 | sin-cobertura | — | — |  |
| VT-M07-RF-003 | M07 | P1 | sin-cobertura | — | — |  |
| VT-M07-RF-004 | M07 | P1 | sin-cobertura | — | — |  |
| VT-M07-RF-005 | M07 | P1 | sin-cobertura | — | — |  |
| VT-M07-RF-006 | M07 | P1 | sin-cobertura | — | — |  |
| VT-M07-RF-007 | M07 | P1 | sin-cobertura | — | — |  |
| VT-M07-RF-008 | M07 | P1 | sin-cobertura | — | — |  |
| VT-M07-RF-009 | M07 | P1 | sin-cobertura | — | — |  |
| VT-M08-RF-001 | M08 | P1 | sin-cobertura | — | — |  |
| VT-M08-RF-002 | M08 | P1 | sin-cobertura | — | — |  |
| VT-M08-RF-003 | M08 | P1 | sin-cobertura | — | — |  |
| VT-M08-RF-004 | M08 | P1 | sin-cobertura | — | — |  |
| VT-M08-RF-005 | M08 | P1 | sin-cobertura | — | — |  |
| VT-M08-RF-006 | M08 | P1 | sin-cobertura | — | — |  |
| VT-M08-RF-007 | M08 | P1 | sin-cobertura | — | — |  |
| VT-M08-RF-008 | M08 | P1 | sin-cobertura | — | — |  |
| VT-M09-RF-001 | M09 | P1 | sin-cobertura | — | — |  |
| VT-M09-RF-002 | M09 | P1 | sin-cobertura | — | — |  |
| VT-M09-RF-003 | M09 | P1 | sin-cobertura | — | — |  |
| VT-M09-RF-004 | M09 | P1 | sin-cobertura | — | — |  |
| VT-M09-RF-005 | M09 | P1 | sin-cobertura | — | — |  |
| VT-M09-RF-006 | M09 | P1 | sin-cobertura | — | — |  |
| VT-M09-RF-007 | M09 | P1 | sin-cobertura | — | — |  |
| VT-M09-RF-008 | M09 | P1 | sin-cobertura | — | — |  |
| VT-M09-RF-009 | M09 | P1 | sin-cobertura | — | — |  |
| VT-M10-RF-001 | M10 | P1 | sin-cobertura | — | — |  |
| VT-M10-RF-002 | M10 | P1 | sin-cobertura | — | — |  |
| VT-M10-RF-003 | M10 | P1 | sin-cobertura | — | — |  |
| VT-M10-RF-004 | M10 | P1 | sin-cobertura | — | — |  |
| VT-M10-RF-005 | M10 | P1 | sin-cobertura | — | — |  |
| VT-M10-RF-006 | M10 | P1 | sin-cobertura | — | — |  |
| VT-M10-RF-007 | M10 | P1 | sin-cobertura | — | — |  |
| VT-M10-RF-008 | M10 | P1 | sin-cobertura | — | — |  |
| VT-M11-RF-001 | M11 | P1 | sin-cobertura | — | — |  |
| VT-M11-RF-002 | M11 | P1 | sin-cobertura | — | — |  |
| VT-M11-RF-004 | M11 | P1 | sin-cobertura | — | — |  |
| VT-M11-RF-005 | M11 | P1 | sin-cobertura | — | — |  |
| VT-M11-RF-006 | M11 | P1 | sin-cobertura | — | — |  |
| VT-M11-RF-007 | M11 | P1 | sin-cobertura | — | — |  |
| VT-M11-RF-008 | M11 | P1 | sin-cobertura | — | — |  |
| VT-M12-RF-003 | M12 | P1 | mencionado (no cuenta) | apps/api/src/modules/ai/agentes.test.ts:2 | — |  |
| VT-M12-RF-004 | M12 | P1 | verde-via-existente | apps/api/src/spec-acceptance.test.ts:646 | — | it("VT-M12-RF-004/005: las dos llamadas quedan registradas, y la caída SIN consumo", asyn… |
| VT-M12-RF-005 | M12 | P1 | mencionado (no cuenta) | apps/api/src/modules/ai/m12-http.test.ts:19 | — |  |
| VT-M12-RF-008 | M12 | P1 | sin-cobertura | — | — |  |
| VT-M12-RF-009 | M12 | P1 | sin-cobertura | — | — |  |
| VT-M12-RF-010 | M12 | P1 | verde-via-existente | apps/api/src/origen-del-dato-http.test.ts:37 | — | describe("VT-M12-RF-010 · sugerencia de IA frente a dato validado", () => { |
| VT-M13-RF-001 | M13 | P1 | mencionado (no cuenta) | apps/api/src/contrato-openapi.test.ts:71 | — |  |
| VT-M13-RF-002 | M13 | P1 | sin-cobertura | — | — |  |
| VT-M13-RF-003 | M13 | P1 | sin-cobertura | — | — |  |
| VT-M13-RF-004 | M13 | P1 | sin-cobertura | — | — |  |
| VT-M13-RF-005 | M13 | P1 | mencionado (no cuenta) | apps/api/src/m13-sujetos-http.test.ts:2 | — |  |
| VT-M13-RF-007 | M13 | P1 | sin-cobertura | — | — |  |
| VT-M13-RF-008 | M13 | P1 | sin-cobertura | — | — |  |
| VT-M13-RF-009 | M13 | P1 | sin-cobertura | — | — |  |
| VT-M13-RF-010 | M13 | P1 | sin-cobertura | — | — |  |
| VT-M13-RF-011 | M13 | P1 | sin-cobertura | — | — |  |
| VT-M13-RF-013 | M13 | P1 | sin-cobertura | — | — |  |
| VT-NFR-ACC-001 | NFR / Operación | P1 | sin-cobertura | — | — |  |
| VT-NFR-AI-001 | NFR / Operación | P1 | sin-cobertura | — | — |  |
| VT-NFR-AVL-001 | NFR / Operación | P1 | sin-cobertura | — | — |  |
| VT-NFR-CAP-001 | NFR / Operación | P1 | sin-cobertura | — | — |  |
| VT-NFR-COST-001 | NFR / Operación | P1 | sin-cobertura | — | — |  |
| VT-NFR-DEP-001 | NFR / Operación | P1 | sin-cobertura | — | — |  |
| VT-NFR-DEP-003 | NFR / Operación | P1 | sin-cobertura | — | — |  |
| VT-NFR-EFF-001 | NFR / Operación | P1 | sin-cobertura | — | — |  |
| VT-NFR-I18N-001 | NFR / Operación | P1 | sin-cobertura | — | — |  |
| VT-NFR-MAIN-001 | NFR / Operación | P1 | sin-cobertura | — | — |  |
| VT-NFR-MAIN-002 | NFR / Operación | P1 | sin-cobertura | — | — |  |
| VT-NFR-OBS-001 | NFR / Operación | P1 | verde-via-existente | apps/api/src/salud-http.test.ts:35 | — | describe("VT-NFR-OBS-001 · salud del servicio", () => { |
| VT-NFR-OBS-002 | NFR / Operación | P1 | sin-cobertura | — | — |  |
| VT-NFR-OBS-003 | NFR / Operación | P1 | sin-cobertura | — | — |  |
| VT-NFR-PERF-001 | NFR / Operación | P1 | sin-cobertura | — | — |  |
| VT-NFR-PERF-002 | NFR / Operación | P1 | sin-cobertura | — | — |  |
| VT-NFR-PERF-003 | NFR / Operación | P1 | sin-cobertura | — | — |  |
| VT-NFR-PERF-004 | NFR / Operación | P1 | sin-cobertura | — | — |  |
| VT-NFR-PERF-005 | NFR / Operación | P1 | sin-cobertura | — | — |  |
| VT-NFR-PERF-006 | NFR / Operación | P1 | sin-cobertura | — | — |  |
| VT-NFR-PERF-007 | NFR / Operación | P1 | sin-cobertura | — | — |  |
| VT-NFR-RES-002 | NFR / Operación | P1 | sin-cobertura | — | — |  |
| VT-NFR-SCAL-001 | NFR / Operación | P1 | sin-cobertura | — | — |  |
| VT-NFR-SUP-001 | NFR / Operación | P1 | sin-cobertura | — | — |  |
| VT-NFR-TEST-001 | NFR / Operación | P1 | sin-cobertura | — | — |  |
| VT-PRIV-AGG-001 | Seguridad / Privacidad | P1 | sin-cobertura | — | — |  |
| VT-PRIV-PORT-001 | Seguridad / Privacidad | P1 | sin-cobertura | — | — |  |
| VT-PRIV-RET-001 | Seguridad / Privacidad | P1 | sin-cobertura | — | — |  |
| VT-REQ-GOV-004 | Requirements Governance | P1 | sin-cobertura | — | — |  |
| VT-REQ-GOV-005 | Requirements Governance | P1 | sin-cobertura | — | — |  |
| VT-REQ-GOV-007 | Requirements Governance | P1 | sin-cobertura | — | — |  |
| VT-SEC-ADM-002 | Seguridad / Privacidad | P1 | sin-cobertura | — | — |  |
| VT-SEC-IAM-007 | IAM / Seguridad | P1 | sin-cobertura | — | — |  |
| VT-TST-ACC-001 | QA / Quality Gates | P1 | mencionado (no cuenta) | apps/web/e2e/accesibilidad.spec.ts:4 | — |  |
| VT-TST-E2E-002 | QA / Quality Gates | P1 | mencionado (no cuenta) | apps/web/e2e/m13-financiamiento.spec.ts:3 | — |  |
| VT-TST-E2E-003 | QA / Quality Gates | P1 | mencionado (no cuenta) | apps/web/e2e/m08-formacion.spec.ts:2 | — |  |
| VT-TST-E2E-004 | QA / Quality Gates | P1 | mencionado (no cuenta) | apps/web/e2e/m07-practicas.spec.ts:2 | — |  |
| VT-TST-E2E-005 | QA / Quality Gates | P1 | mencionado (no cuenta) | apps/web/e2e/m06-convenios.spec.ts:2 | — |  |
| VT-TST-E2E-006 | QA / Quality Gates | P1 | sin-cobertura | — | — |  |
| VT-UX-ACC-001 | UX | P1 | sin-cobertura | — | — |  |
| VT-UX-FRM-001 | UX | P1 | sin-cobertura | — | — |  |
| VT-UX-FRM-002 | UX | P1 | sin-cobertura | — | — |  |
| VT-UX-FRM-003 | UX | P1 | sin-cobertura | — | — |  |
| VT-UX-NAV-002 | UX | P1 | sin-cobertura | — | — |  |
| VT-UX-NEXT-001 | UX | P1 | mencionado (no cuenta) | apps/api/src/bandeja-http.test.ts:3 | — |  |
| VT-UX-NOT-001 | UX | P1 | sin-cobertura | — | — |  |
| VT-UX-ONB-001 | UX | P1 | sin-cobertura | — | — |  |
| VT-UX-STATE-001 | UX | P1 | mencionado (no cuenta) | apps/api/src/bandeja-http.test.ts:3 | — |  |
| VT-UX-WQ-001 | UX | P1 | verde-via-existente | apps/api/src/bandeja/pendiente.test.ts:139 | — | describe("VT-UX-WQ-001 · el orden de la bandeja", () => { |
| VT-M02-RF-008 | M02 | P2 | sin-cobertura | — | — |  |
| VT-M05-RF-013 | M05 | P2 | sin-cobertura | — | — |  |
| VT-M06-RF-008 | M06 | P2 | sin-cobertura | — | — |  |
| VT-M10-RF-009 | M10 | P2 | sin-cobertura | — | — |  |
