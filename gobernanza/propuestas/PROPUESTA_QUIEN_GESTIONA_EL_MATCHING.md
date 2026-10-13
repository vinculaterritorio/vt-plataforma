# Brief para el dueño — ¿quién inicia y gestiona el matching de un desafío?

**Fecha:** 13-10-2026 · **Estado:** **DECIDIDO por el dueño el 13-10-2026** (ver §11). Registrado
como L-206 y P-33; issues #351, #352 y #353 abiertas. Sin construir y **sin commit**.
**Clase (CLAUDE.md, «Operación del backlog»):** Decisión. El agente prepara el brief y se detiene.
**Relacionadas:** P-32 (#325, pregunta 7), #343, #331, I-10 (`DECISIONES_INTERINAS_2026-10-07.md`),
`data/roles.md` §8.4 celda 7.

---

## 1. La decisión, en una frase

Un desafío ya **admisible** y **enviado a matching por su empresa** necesita que alguien busque
capacidades, arme la lista corta e invite a universidades. **¿Lo hace la Secretaría Técnica
(`gestor_regional` de la organización `operador`) o lo hace la organización dueña del desafío
(la empresa), como hoy?**

La matriz de roles lo tiene como **«TBD · sin pregunta: ¿quién inicia y gestiona un match?»**
(`data/roles.md` §8.4, celda 7). Nadie lo ha decidido; el código lo resolvió por omisión.

## 2. Qué se midió (todo en el árbol, 13-10-2026)

| Hecho | Dónde |
|---|---|
| El desafío sólo llega a matching pasando por admisibilidad: `submitted → published` está prohibido; `admissible → published` es «enviar a matching» | `0036_ciclo_del_desafio.sql:35-52, 293-299` |
| Enviar a matching lo hace **la organización dueña** (`challenge.create`) y sube la visibilidad a `ecosystem`. Es su consentimiento (RF-008, P0) | `challenges.controller.ts` (`send-to-matching`); `challenge.service.ts:579` |
| Candidatos e invitaciones sólo los ve y escribe **la organización que busca** = dueña del desafío. Aislamiento «deliberado» | `0014_matching.sql:174-183` (`organization_id = vt_current_org()`) |
| `match.manage` y `match.view` **no tienen conjunto de roles**: cualquier rol con contexto | `policy.guard.ts:124-125` |
| La pantalla de matching cuelga de la ficha del desafío | `apps/web/src/app/(protected)/challenges/[id]/page.tsx:374` |
| El flujo principal de la puerta lo recorre la **empresa**: ella propone y pasa a lista corta (esa prueba no ejercita la invitación; salta de la lista corta al proyecto) | `e2e-flujo-principal.test.ts:308, 324` |
| La universidad invitada **no ve** el candidato ni la invitación; no hay ruta por la que responda | `0014_matching.sql:174-178` y `data/roles.md` celda 20 |
| La Secretaría Técnica **no ve** matches ajenos | misma RLS |

## 3. Qué dice `definicion/`

`data/roles.md:220` dejaba esto como **NO MEDIDO**, porque sólo se habían leído los `.md`/`.csv`.
Se leyeron los `.docx` y `.xlsx` vigentes (sin `99_Historico/`). Resultado:

**A favor de la Secretaría Técnica**
- Universidades §«Secretaría Técnica»: *«recibirá desafíos, solicitará antecedentes, aplicará
  criterios de admisibilidad, propondrá priorizaciones, **identificará capacidades, coordinará
  instituciones**, apoyará la formulación, monitoreará hitos…»*.
- Estrategia §5.6 (ST: «coordinar actores») y §6.19 (consola de ST: «administrar desafíos,
  priorizar, monitorear, **convocar**…»).
- RTM (ANX-02), requisitos M04-RF-001, -006 y -008: actores **«Secretaría Técnica; gestores;
  especialistas; organizaciones invitadas»**. La empresa no figura.
- DMR §31: hay un agente «Copiloto de Secretaría Técnica»; Estrategia §11.26 mide tiempo de
  matching e «intervención de Secretaría Técnica».
- La regla del dueño del 05-10 deja «Procesos» en «—» para Empresa y Universidad, y sólo el
  gobierno regional los «ve». Es un indicio, no una prueba: I-1 lee «—» como «esta regla no lo
  regula».

**A favor de la empresa (o al menos no en contra)**
- ANX-08 (catálogo de módulos) lista como actores de M04 **«Gestores; Secretaría Técnica;
  académicos; empresas»**. El baseline no es unánime entre sus propios anexos.
- Estrategia §5.20: «la selección final permanecerá en manos humanas», sin decir de quién.
- Universidades §18, etapa 5 («Identificación de capacidades: se buscan instituciones…») usa voz
  pasiva: no nombra quién.

**Lo que `definicion/` fija en ambos casos**
- Ningún candidato entra por recomendación: sello humano antes de invitar (VT-M04-RF-004, P0).
- La universidad es **invitada** y puede aceptar, rechazar o expirar. No «recibe» la necesidad.
- La titularidad no se mueve: visibilidad ≠ titularidad ≠ permiso (DMR §19). El resultado es un
  **equipo multiinstitucional** y un proyecto (M05), no «la universidad que resuelve».

## 4. Opción A — La Secretaría Técnica inicia y gestiona el matching

**Cómo queda el flujo**
`empresa envía a matching (consentimiento)` → `ST busca, propone, arma lista corta, invita` →
`universidad invitada ve el desafío y la invitación y responde` → `equipo / proyecto`.

**Qué cambia**
- **Base:** políticas nuevas en `match_candidate` y `collaboration_invitation` para que la
  organización `operador` actúe sobre filas de la dueña, con el patrón de la 0081
  (`vt.alcance` declarado + comprobación en la base; sin alcance, cero filas). Es una migración
  con RLS: sube un nivel de esfuerzo por la regla del repo.
- **API:** `match.manage` pasa a un conjunto de roles (`gestor_regional`). El
  `representante_empresarial` deja de poder proponer, invitar y descartar.
- **Web:** `ChallengeMatching` deja de mostrarse como herramienta a la empresa (pasa a lectura o
  se oculta); la Secretaría Técnica necesita acceso a la ficha de un desafío ajeno publicado.
- **Pruebas:** 10 ficheros ejercitan hoy el matching y hay que revisarlos, entre ellos
  `e2e-flujo-principal.test.ts` (la puerta cambia de actor) y
  `db/tests/rf004-no-hay-invitacion-sin-persona.sql`. Cuántos hay que reescribir de verdad es
  NO MEDIDO: no los abrí uno a uno.
- **Común con B:** que la universidad invitada lea el desafío y la invitación y responda (#343).

**A favor**
- Es lo que dicen la mayoría de los requisitos y la narrativa de `definicion/`.
- Curaduría y neutralidad: una pyme no elige sola entre universidades; la ST ve todo el
  territorio.
- Permite medir «intervención de Secretaría Técnica» y «tiempo de matching» (M10).
- La empresa conserva el consentimiento: nada se abre sin su `send-to-matching`.

**En contra / riesgos**
- **Cuello de botella:** en el corpus sembrado hay una sola organización `operador` y una sola
  persona. Si no está, ningún desafío avanza. NO MEDIDO cuántas tiene hoy en producción.
- **Conflicto de interés:** la primera alternativa para Operador Regional en Ñuble es una
  universidad (Estrategia §5.9). Si el operador es también oferente, elige entre sí misma y las
  demás. `definicion/` no lo resuelve; habría que escribir una regla (declarar, o no poder
  poner en lista corta capacidades propias).
- Más superficie de RLS nueva sobre tablas que hoy están aisladas a propósito.
- Cambia un comportamiento que la puerta ya prueba: hay que reescribir esa prueba a propósito
  y dejar anotado el cambio, no «arreglarla» hasta que pase.

## 5. Opción B — La organización dueña del desafío gestiona su matching (como hoy)

**Cómo queda el flujo**
`empresa envía a matching` → `empresa busca, propone, arma lista corta, invita` →
`universidad invitada ve y responde` → `equipo / proyecto`. La ST admitió antes; después sólo
observa si se le abre lectura.

**Qué cambia**
- **Base/API/web:** sólo #343: la universidad invitada lee el desafío y la invitación y responde
  (I-10). Nada de A.
- **Pruebas:** se añaden; ninguna existente se reescribe.
- **Documentación:** conciliación formal contra `definicion/` (ST «identificará capacidades»).
  `definicion/` es baseline congelado: no se edita; la discrepancia va a `CONCILIACIONES.md`.

**A favor**
- Es lo que ya hay y lo que la puerta ya prueba: cero migraciones de matching, máximo
  reversible.
- No depende de una persona de la ST.
- La dueña de la información decide a quién se la muestra, de principio a fin (RF-008).
- ANX-08 le da apoyo textual.

**En contra / riesgos**
- **La ST queda sin herramienta** después de admitir: no ve los matches (RLS) y no puede
  coordinar. Contradice §6.19 y el Copiloto de ST, y deja el seguimiento sin sujeto.
- La empresa recorre sola el catálogo de capacidades de las universidades. Hoy
  `capability_ecosistema_lectura` (`0013_capacidades.sql:158`) deja leer toda capacidad
  `ecosistema`, **sin acotar por región** (I-6 y #330 lo corrigen después).
- Una pyme sin conocimiento técnico elige candidatos con la IA como único apoyo; la calidad del
  matching depende de ella.
- Cada empresa negocia por separado con cada universidad: se pierde la visión agregada del
  territorio que la plataforma promete.

## 6. Comparación

| Criterio | A · Secretaría Técnica | B · Empresa (hoy) |
|---|---|---|
| Alineación con `definicion/` | Alta (RTM, Estrategia, Universidades) | Parcial (sólo ANX-08) |
| Esfuerzo (regla del repo) | **XL**: varias capas, RLS/permisos, navegador/e2e y una puerta cambia de actor. Partible en #343 + #351, #352 y #353 | **L**: #343 sola |
| Reversibilidad | Media: migración con RLS | Alta: nada cambia |
| Riesgo operativo | Cuello de botella, conflicto de interés del operador | Seguimiento sin sujeto, elección sin curaduría |
| Consentimiento de la empresa | Conservado (`send-to-matching`) | Conservado y ampliado |
| Visión agregada del territorio | Sí | No |
| Estimación **NO medida** | Sin medir cuánto tarda una ST real en armar una lista corta | Sin medir si una empresa lo logra sola |

## 7. Sub-decisiones que valen para ambas

1. **¿Qué ve la universidad invitada del desafío antes de aceptar?** Hoy no lee ni el enviado
   (0083). Hay que fijar un mínimo (título y resumen) y qué se abre al aceptar.
2. **¿Quién de la universidad responde?** Por I-4, `gestor_institucional` de una organización
   `universidad`.
3. **¿Qué ve la empresa del proceso en A?** Todos los candidatos, sólo lista corta e
   invitación, o sólo el estado. Es la pregunta 7 de P-32.
4. **¿Qué ve el GORE?** I-10 lo dejó en «sólo procesos que llegaron a invitación».
5. **Regla de conflicto del operador** si además es oferente. Aplica desde el primer día en A;
   en B sólo si más adelante se le abre lectura a la Secretaría Técnica.
6. **Alcance territorial** de la búsqueda: región (I-6), no «ecosistema».

## 8. Recomendación del agente (marcada como tal)

- **Objetivo: A.** La mayoría de los requisitos vigentes y la narrativa de Universidades
  asignan la búsqueda y la coordinación a la Secretaría Técnica, y B deja a la ST sin
  herramienta después de admitir. Con dos salvaguardas: el consentimiento sigue siendo de la
  empresa y se escribe la regla de conflicto del operador antes de construir.
- **#343 no espera esta decisión.** Que la universidad invitada lea y responda es necesario en A
  y en B. Se puede construir ya.
- **Hasta que decidas:** corre B por omisión. No es una decisión: es lo que hay.

## 9. Fuera de alcance

- Las «rutas simplificadas» de Estrategia §5.17 (p. ej. asistencia técnica rápida,
  necesidad → especialista → solución) no pasan por matching. No verifiqué si el código las
  distingue.
- Si el operador puede asignar directamente a una universidad sin invitación: `definicion/` no
  lo dice, y la P0 de sello humano apunta a que no.

## 10. Para decidir

Responde **A**, **B**, o **A con estas salvaguardas: …**. Con eso se registra como P-xx, se
parte en piezas con su peso y se asignan constructor y QA. Ningún agente construye A antes de
tu respuesta.

## 11. Decisión del dueño — 13-10-2026

Respondida en sesión, textual de las tres preguntas:

| Pregunta | Respuesta |
|---|---|
| ¿Quién inicia y gestiona el matching? | **A · Secretaría Técnica** |
| Regla si el operador es también oferente (conflicto de interés) | **Sin regla por ahora** |
| Qué ve la empresa del proceso de su desafío | **Lista corta e invitaciones** (no ve a los descartados) |

**Qué queda fijado**
- La Secretaría Técnica (`gestor_regional` de la organización `operador`) busca, propone, arma la
  lista corta e invita. La empresa conserva el acto de abrir su desafío (`send-to-matching`).
- La empresa lee la lista corta y el estado de cada invitación de **su** desafío. No ve los
  candidatos descartados.
- La universidad invitada ve el desafío y la invitación y responde (#343, I-10). Necesario en A.

**Qué NO queda decidido**
- **Conflicto del operador.** Se decidió no escribir regla todavía. Consecuencia: si la
  organización designada como operador es una universidad con capacidades (la primera
  alternativa en Ñuble es una, Estrategia §5.9), nada impide que se proponga a sí misma.
  Conviene revisarlo **antes** de designar a ese operador, no después.
- **Candidatos «propuestos» que aún no están en lista corta.** La respuesta habla de lista
  corta e invitaciones. Se asume que la empresa **no** los ve hasta que pasan a lista corta
  (lectura estricta). Si el dueño quiere otra cosa, es una línea.
- Lo que ve el GORE queda como en I-10 (sólo procesos que llegaron a invitación).

**Piezas derivadas — issues abiertas el 13-10-2026**

| Issue | Pieza | Peso | Depende de |
|---|---|---|---|
| #343 | La universidad invitada ve el desafío y responde. **Ya existía** (rama `claude/343`, PR #349); no cambia de criterio | L | — |
| #351 | Acceso aditivo: el operador actúa sobre candidatos e invitaciones de desafíos publicados de su región (patrón 0081, `vt.alcance = 'matching'`) | L | — |
| #352 | Web: herramienta para la Secretaría Técnica, lectura para la empresa, respuesta para la universidad | M | #351; coordina con #343 |
| #353 | El corte: `match.manage` a `gestor_regional`, la empresa pierde la escritura y lee sólo lista corta e invitaciones; se reescribe el flujo principal de la puerta | L | #351 y #352 |

Las piezas 2 y 3 de la primera versión de este brief (RLS y API) se partieron distinto: el acceso
aditivo va aparte, y el corte de la API y la reescritura de la prueba del flujo principal van
**juntos** en #353, porque una sin la otra deja la puerta en rojo.

Suma: **XL** partido en tres issues L/M más #343. Orden: #343 → #351 → #352 → #353. Detalle del
registro: `gobernanza/DECISIONES_DUENO_2026-10-13.md` (L-206, P-33).

**Siguiente paso, que espera orden del dueño:** empujar `main` (despliega la web; el registro y
este brief están sin commit) y tomar las issues. Ninguna está tomada.
