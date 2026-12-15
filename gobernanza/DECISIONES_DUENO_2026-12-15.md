# Decisiones del dueño — 15-12-2026

Lo que el dueño (Cristóbal Herrera) firmó hoy **en sesión**, respondiendo al
diseño de la Oleada B de M07 «Prácticas y tesis». La propuesta vive en
`gobernanza/propuestas/PROPUESTA_M07_OLEADA_B_2026-12-15.md`. Asiento: LEDGER
L-257. Acta: `gobernanza/gates/CONCILIO_2026-12-15_ACTA_M07_OLEADA_B.md`.

**Alcance de esta firma:** D14 a D26, tal como vienen recomendadas en el
diseño. D14 = **opción A** (la universidad postula a nombre de su estudiante
inscrita con consentimiento). No se construye B3–B5 en esta tanda; B0–B2 sí.

Cada decisión queda con el identificador `D-14` … `D-26` (formato de
`DECISIONES_DUENO_2026-10-13.md`) para el trinquete del LEDGER. En el diseño
aparecen como D14–D26 sin guion.

## La decisión

| # | Pregunta | Qué eligió el dueño | Efecto |
|---|---|---|---|
| D-14 | ¿Quién postula? | **A**: la universidad, a nombre de su estudiante inscrita y con consentimiento. **C** como paso siguiente declarado; **B** (rol estudiante con membresía) descartada mientras la RLS sea por organización | Cierra D1, D3 e I-30. Reabre `POST …/applications` sólo para `kind = 'universidad'` |
| D-15 | ¿Se agrega el rol `estudiante`? | **No** en esta oleada. Se evalúa junto con la identidad acotada de C | Pospone D2 |
| D-16 | Catálogo de carreras: ¿propio o común? | **Propio de cada universidad**, con área disciplinar común opcional (`capability_taxonomy`) | Parte de D4 |
| D-17 | ¿Cupos exactos o en rango? ¿Período? ¿Bloquean? | **Rango mín–máx**, período semestral o anual, **informativos** (no bloquean la postulación). Fuera de la universidad, sólo el rango | Resto de D4 y P-16 |
| D-18 | ¿Qué es un «área»? | **Dos cosas**: el área de la empresa donde se hace la práctica (texto + `unit` opcional) y el área disciplinar (taxonomía M02) | Nueva |
| D-19 | Consentimiento y datos personales | Lo **registra la universidad** con sello y hora, con evidencia adjunta opcional en M09. Sin RUT, sin fecha de nacimiento. **Sin menores** en la Oleada B | Responde D8 (provisional) y Ley 21.719 |
| D-20 | ¿Quién pone la nota oficial? | **La universidad**, con su rúbrica y en escala 1,0–7,0. La empresa evalúa con la rúbrica de audiencia `empresa`, como insumo | Cierra D6 (B3) |
| D-21 | ¿Las plantillas se editan? | **Versionadas**: una versión vigente es inmutable y para cambiarla se publica otra | Nueva (B3) |
| D-22 | ¿Asistencia formal? | **Sección del informe** (horas declaradas por quien firma), sin tabla de asistencia | Cierra D5 (B3) |
| D-23 | Alcance de la IA | Sólo **borrador por sección**; nunca notas, nunca firma; revisión humana obligatoria; contexto sin identidades; agente **AI-06 interino** (D23-a) | Nueva (B4) |
| D-24 | Puente colaborativo | **(a)** la universidad invitada ancla tesis o memorias al desafío (amplía D13); **(b)** «proponer proyecto colaborativo» con invitación y aceptación; **(c)** tabla propia sólo si (b) no cabe | Amplía D13 (B5) |
| D-25 | Matriz de roles M07 | Universidad (`gestor_institucional`): carreras, cupos, estudiantes, plantillas, postular, evaluación oficial. Empresa (`representante_empresarial`): publicar, dirigir, seleccionar, asignar, evaluar como insumo, cerrar (D7). Operador o estado (`gestor_regional`): sólo lectura agregada | Cierra D9 |
| D-26 | Forma de entrega | Un PR por fase hacia `main`, sin ramas inútiles ni force-push. Merge **sólo con orden del dueño**. Migraciones en producción sólo con orden expresa y por el runbook | Reglas vigentes |

Se mantienen sin cambios: **D7** (sólo la organización publicadora cierra; en la UI), **D10** (oportunidad visible para todo el ecosistema) y **D11** (la bandeja no incluye prácticas).

## Piezas derivadas (Oleada B)

| Fase | Qué entrega | Migraciones | PR |
|---|---|---|---|
| B0 | Esta firma, la propuesta copiada y el asiento L-257 | 0 | este |
| B1 | Oferta universitaria: carreras, cupos, áreas, oportunidades dirigidas | 0128–0129 | aparte |
| B2 | Quién postula (opción A): inscripción con consentimiento y reapertura de la ruta | 0130–0131 | aparte, apilada sobre B1 |
| B3–B5 | Plantillas, IA, puente colaborativo | 0132+ | fuera de esta tanda |

## Cómo se obtuvo

El dueño firmó el 15-12-2026 el documento de diseño íntegro, con D14 = opción A
tal como venía recomendada. No se construyó nada en el acto de la firma. La
construcción de B0–B2 arranca tras este registro.

## Qué NO se hizo en B0

- No se construyó código de producto, no se migró nada, no se empujó `main` de
  producto, no se tocó producción ni `definicion/`.
- Mezclar a `main` despliega la web: es un acto aparte y necesita su orden
  (D-26).
