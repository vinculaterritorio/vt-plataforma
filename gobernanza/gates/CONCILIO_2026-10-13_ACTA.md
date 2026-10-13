# Acta del concilio — 13-10-2026 (tarde) · cierre e integración de #327, #337 y #343

Tres etapas (LEARN-067): opiniones independientes → revisión cruzada anónima con
orden → síntesis de quien preside, que no opina. Miembros: `backend`, `frontend`,
`bi`, `ui-ux` y `qa` en modo CONTRA. Preside: la sesión principal (Claude,
Opus 5.5). **Todo lo que aquí se afirma de las ramas es lectura de código y de
los informes de sus constructores; ningún miembro ejecutó nada.**

## Orden del dueño que se atiende (queda como D-13.6)

> «SÍ debes resolver defectos, corregir código, verificar, integrar a
> origin/main y cerrar las tareas que cumplan sus criterios. Quedan revocadas
> las restricciones de "no toca main", "no empuja" y "no comenta ni cierra
> GitHub". […] El despliegue del API y las migraciones en producción mantienen
> su autorización específica; no son condición automática para integrar ni
> motivo para abandonar el resto.»

Sustituye, en lo que toca a integrar y cerrar, a D-13.5.

## Decisiones (voto final, etapa 2)

| # | Pregunta | Etapa 1 | Voto final | Decisión |
|---|---|---|---|---|
| P1 | Cierre de #327 | A×5 | **A, 5 de 5** | Se cierra la parte técnica (la universidad lista y abre las convertidas de su región) y el gobierno regional pasa a una **issue nueva de decisión**. Excluido instalar la política para toda organización `estado` con `gestor_regional`: incluye a CORFO, SERCOTEC y la Secretaría Técnica. Condiciones: el cierre dice que los criterios 3 y 4 no se cumplen como están escritos (los sustituye I-5); suite completa del API y `pnpm gate` sobre el HEAD integrado; la migración de P2 integrada; el ensayo de la 0092 sobre copia de producción hecho, o declarado NO MEDIDO |
| P2 | Ficha con región no declarada | A×4, B×1 | **A, 5 de 5** | La 0083 abre la ficha con `originalText` y documentos si alguna región es nula: contradice «cerrado por defecto» (D-13.4). Migración **nueva 0093**, sin editar la 0083, con prueba que falle sin ella, ensayo sobre copia y el conteo de regiones nulas de producción |
| P3 | Integrar #327 sin #329 | A×5 (una condicionada) | **A2, 5 de 5** | Se integra, con un **control mecánico**: lista versionada de migraciones retenidas que `migrar.mjs` no aplica en producción. La 0092 entra retenida hasta que #329 esté integrada. Una condición sólo escrita no es un control: `migrar.mjs` aplica todo lo pendiente |
| P4 | #337, «recargar es llegar» | A×5 | **A, 5 de 5** | Se acepta y queda escrito. Condiciones: la pantalla dice en texto qué contexto quedó abierto, con e2e ejecutado. Que la bitácora distinga la activación automática de la elegida: NO MEDIDO |
| P5 | #337, orden de salida | A×3, B×2 | **A, 4 de 5** (CONTRA mantiene B) | Se integra aunque el API tarde: pedir elegir contexto es lo seguro y un respaldo para API viejo reintroduce la heurística que #337 retira. Condiciones: pedir el despliegue del API para acortar la ventana; que la pantalla de elección no se lea como avería |
| P6 | Qué exige cerrar #337 y #343 | A×5 | **A, 5 de 5** | Los e2e corridos de verdad, con conteo, además de la suite completa. `ui-ux` añade `axe` y teclado a 1440 y 390 |
| P7 | #343, criterio 5 | A×5 | **A, 5 de 5** | Cerrar exige el caso e2e con la dueña invitando por pantalla y viendo la respuesta. Integrar puede ir antes |
| P8 | #343, lo no decidido | A×3, A/B×2 | **A para integrar, B para cerrar, 5 de 5** | La fila de la invitación no guarda quién respondió y eso no se reconstruye después. Cerrar exige esa atribución (columna nueva) o la decisión del dueño. CONTRA: producción tiene 0 invitaciones, así que la columna entra en la 0089 **antes** de aplicarla |
| P9 | Orden de integración | 2 y 3 | **#337 → #343 → #327, 4 de 5** (`backend`: #327 antes) | #337 no lleva migración; la 0089 precede en número a la 0092; #327 suma la 0093 y el control de retenidas |

Orden agregado de las respuestas (etapa 2): en P2, cuatro miembros pusieron
primera la que pedía migración nueva con prueba y ensayo, y los cinco pusieron
última la que la dejaba para una issue aparte. En P5 no hubo acuerdo: tres
pusieron primera «regresión de comodidad, no de seguridad» y CONTRA puso primera
«un plazo que nadie controla; el precedente son veinte horas».

## Objeción de CONTRA (textual)

> D-13.5, en el `main` local, dice «sin autorización para empujar `main`,
> desplegar, migrar ni cerrar issues»; el documento del concilio afirma una
> orden del mismo día de integrar a `origin/main` y cerrar. Sin esa orden
> escrita, con sus palabras, no se empuja ni se cierra. Además, ninguna de las
> tres ramas tiene un e2e ejecutado, la 0089 se re-selló después de su ensayo y
> la 0092 nunca se ensayó sobre copia de producción: integrar es defendible;
> cerrar hoy sería dar por medido lo que sólo se leyó.

Tras la etapa 2: **retira la primera parte** cuando D-13.6 quede escrita antes
de empujar, y **mantiene íntegra la segunda**. Los otros cuatro miembros la
suscriben en lo que toca a cerrar.

Cómo se atiende: D-13.6 se escribe (arriba y en
`gobernanza/DECISIONES_DUENO_2026-10-13.md`) antes del primer empuje. Ninguna
de las tres issues se cierra sin sus e2e ejecutados con conteo, la suite
completa y la puerta sobre el HEAD integrado, y sin el ensayo de sus
migraciones sobre copia de producción hecho o declarado NO MEDIDO.

## Especialistas, en una línea cada uno

- **backend:** la 0089 se aplicaría después de la 0091 ya aplicada: comprobar que `migrar.mjs` admite ese orden; la 0093 debe ser independiente de la 0092 para poder aplicarse con ésta retenida.
- **bi:** ninguna cifra de necesidades ajenas visibles se pinta sin ID M-xx ni umbral k = 5; con API viejo y web nueva las activaciones manuales suben por artefacto: anotar la fecha.
- **frontend:** #337 y #343 parten de `757633c`: deben volver a medirse sobre el HEAD real; lo medido en rama no acredita la mezcla.
- **ui-ux:** ninguna de las tres ramas tiene recorrido en navegador a 1440 y 390 ni `axe` medidos: el gate de UI da a lo sumo OBSERVADO.

## Lo que se hace a partir de esta acta

1. **#337:** tercera vuelta de arreglos → mezcla con `main` → suite completa, e2e con conteo → integrar → cerrar si (a) a (e) quedan acreditados.
2. **#343:** arreglos de base y API → columna de quién respondió dentro de la 0089 (re-sello) y atribución en pantalla → web (recarga tras el 409, e2e con la dueña invitando) → ensayo de la 0089 sobre copia → integrar → cerrar con el criterio 5 ejecutado.
3. **#327:** migración 0093 y control de retenidas → suite completa y puerta → ensayo de 0092 y 0093 sobre copia → integrar → issue nueva del gobierno regional → cerrar la parte técnica.
4. Issues nuevas de decisión: cómo se identifica al gobierno regional en los datos; qué puede hacer quien invita con la respuesta de la invitada (registrarla, reinvitar tras un rechazo, retirar una aceptada, la nota); el candidato cruzado en `match_candidate` (N-2).
5. Nada de esto migra producción ni despliega el API: mantienen su autorización específica.

## NO MEDIDO al firmar

Suite completa, `pnpm verify`, `pnpm gate` y `pnpm e2e` sobre cualquiera de las
tres ramas; navegador; ensayo de 0089 (sello vigente), 0092 y 0093 sobre copia
de producción; cuántas organizaciones de producción tienen región sin declarar;
si la bitácora distingue la activación automática de la elegida.
