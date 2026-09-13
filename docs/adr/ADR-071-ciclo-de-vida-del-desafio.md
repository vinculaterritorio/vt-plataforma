# ADR-071 — El ciclo de vida del desafío vive en el motor

- **Estado:** Aceptado
- **Fecha:** 2026-09-06
- **Decisores:** Backend/Datos · Producto (P-05, decidido aquí y anotado como 4-bis en `gobernanza/DECISIONES_PENDIENTES_2026-09-05.md`)
- **Requisitos:** VT-M03-RF-004 · RF-005 · RF-006 · RF-007 · RF-009 · RF-010 (todos P1) · VT-M03-RF-008 (P0, se refuerza) · VT-SEC-VIS-001
- **Relacionados:** ADR-026 (la organización sale de la sesión) · ADR-043 (ni migrador ni runtime son superusuario) · ADR-001 (fronteras de módulo) · migraciones 0036 y 0037

## Contexto

`challenge` admitía cinco estados desde la migración 0002 y **nunca salía del
primero**. El único `UPDATE` de todo el API era el de `title`, `objective` y
`scope`. Los seis requisitos de arriba no estaban a medias: eran inalcanzables, y
el síntoma visible era código muerto —en la ficha, `locked = row.status !==
'draft'` no se activaba jamás—.

Hacían falta cuatro cosas que no existían: un camino legítimo entre estados, una
revisión con constancia de quién la hizo, una prioridad que no se confunda con la
admisibilidad, y un cierre que no se pueda retocar después.

La restricción que manda sobre todas es ADR-043: quien aplica las migraciones no
es superusuario y las tablas de tenant llevan `FORCE ROW LEVEL SECURITY`. Todo lo
que se decida abajo tiene que funcionar sin poder saltarse RLS, incluida la
propia migración.

## Alternativas consideradas

| Alternativa | A favor | En contra | Descartada porque |
|---|---|---|---|
| El ciclo lo valida el servicio (TypeScript) | Fácil de leer y de probar con mocks | Un `UPDATE` por cualquier otra vía —una migración, un script, un módulo nuevo— se lo salta | La regla que sólo vive en el servicio no es una regla: es una costumbre |
| El grafo de estados como `CHECK` | Declarativo, se ve en `\d challenge` | Un `CHECK` **sólo ve la fila nueva**; el estado ANTERIOR no está a su alcance | No puede expresar «de `draft` se va a `submitted` y a ningún otro sitio» |
| El grafo como disparador `BEFORE UPDATE` | Ve `OLD` y `NEW`, imposible de esquivar | Menos visible que un `CHECK`; hay que ir a leerlo | **Elegida** para el grafo; los invariantes de una sola fila siguen siendo `CHECK` |
| Quién revisa, por ROL | Coincide con el vocabulario del documento | Se esquiva cambiando de contexto: una misma identidad puede tener dos membresías con roles distintos en la misma organización (medido en `membership`: la identidad `…031`) | Un control que se esquiva sin tocar código no es un control |
| Quién revisa, por IDENTIDAD | No hay forma de darse la vuelta | Deja atascada a la organización con un solo gestor | **Elegida**, con el atasco documentado como decisión de producto |
| «Enviado a matching» como sello de fecha | Barato | Un sello es una etiqueta: nada impedía colgar candidatos de un borrador | **Descartada sola**; el sello se queda, pero acompañado de la clave foránea compuesta de 0037 |

## Decisión

**El ciclo de vida del desafío se impone en PostgreSQL, y el API es un cliente
más de esa regla.** En concreto:

1. **Un disparador `BEFORE UPDATE`** admite ocho aristas y ninguna más:
   `draft→submitted`, `submitted→draft`, `submitted→admissible`,
   `submitted→closed`, `admissible→published`, `admissible→closed`,
   `published→closed`, `draft→closed`.
2. **La revisión de admisibilidad no la hace quien creó el desafío**
   (`challenge_revision_no_es_autorrevision`), y la comparación es de
   **identidad**, no de rol. Un desafío `admissible` o `published` sin constancia
   de su revisión no existe (`challenge_admisible_lleva_revision`).
3. **Prioridad y admisibilidad son ortogonales**, impuesto como prohibición: el
   motor rechaza la sentencia que cambia `status` y `priority` a la vez. No se
   puede probar la ausencia de una regla; sí se puede probar esta prohibición, y
   por los dos lados.
4. **Publicar y abrir la visibilidad van juntas o no van**
   (`challenge_visibilidad_sigue_al_estado`). Eso convierte VT-SEC-VIS-001, que
   el servicio dejaba escrito como «acción explícita futura», en la acción que
   existe.
5. **Un `match_candidate` sólo cuelga de un desafío enviado a matching**
   (migración 0037): columna generada `challenge.matchable`, índice único y clave
   foránea compuesta. Es la técnica de 0014 (`invitable`) y 0021
   (`clusterable`), y una columna generada no se puede escribir a mano.
6. **El cierre congela la fila entera**, como la firma de un indicador en 0032, y
   exige motivo de al menos diez caracteres.
7. **Revisar tiene política propia** (`challenge.review`, P-05): la hacen
   `gestor_institucional` y `gestor_regional`; `representante_empresarial` no,
   porque sería admitir su propio desafío. Esto **dobla** el control del motor,
   no lo sustituye.

**Queda explícitamente fuera:** que la Secretaría Técnica pueda revisar los
desafíos de las organizaciones de su territorio. Hoy `challenge` tiene una sola
política de RLS, `organization_id = vt_current_org()`, así que no los ve ni para
leerlos; `gestor_regional` está en la lista de revisores para el día que exista
esa política. Y qué es «su territorio» depende de la decisión 1 del documento de
decisiones pendientes —no existe modelo de región—.

## Consecuencias

**Positivas.** La regla sobrevive a cualquier vía de escritura: un módulo nuevo,
un script de migración de datos o una consulta a mano chocan con lo mismo que la
aplicación. Y se puede sabotear: quitar el disparador pone 13 pruebas en rojo;
quitar el `CHECK` del cierre, 3; degradar la foránea compuesta a simple, las
suyas.

**Negativas, y cómo se mitigan.**

- *Una organización con un solo gestor no puede sacar ningún desafío de «enviado
  a revisión».* Es la regla de cuatro ojos funcionando sin un segundo par. No se
  mitiga en código: es la decisión 4-bis, y sus tres salidas están escritas allí
  con lo que cuesta cada una.
- *Las filas anteriores a 0036 pueden ser imposibles bajo las reglas nuevas.* Un
  desafío ya publicado no puede tener constancia de una revisión que no se
  registró. La migración **no las reconcilia sola** —inventar un revisor sería
  inventar el dato que RF-004 existe para exigir— y en su lugar lleva un
  preflight que dice cuáles son y qué decidir.
- *Un preflight dentro de una migración no puede leer las filas.* Lo aplica
  `vt_migrator` y con FORCE RLS un `SELECT` devuelve **cero filas sin error**.
  Por eso el preflight pregunta con una restricción que se pone y se quita: la
  validación de un `CHECK` la hace el motor sobre la tabla entera y RLS no la
  filtra.
- *Los fixtures que montaban un desafío en `draft` y le colgaban candidatos dejan
  de valer.* Eran tres —uno de vitest, uno de suite SQL y uno de navegador— y no
  eran atajos inocentes: eran el estado que el motor declara imposible.

**Qué obliga a revisar este ADR:** que aparezca una política de RLS que enseñe
los desafíos ajenos a la Secretaría Técnica; que se decida el modelo de región;
o que se acepte alguna forma de autorrevisión con constancia.

## Verificación

En la puerta de verificación, sobre una base construida desde cero:

- `apps/api/src/m03-ciclo-del-desafio-motor.test.ts` — 50 pruebas contra
  PostgreSQL real, como `vt_migrator` y con FORCE RLS activo, incluidas las tres
  de la clave foránea compuesta de 0037 y el oráculo con superusuario que
  comprueba que la foránea muerde cuando se llega a ella.
- `apps/api/src/m03-ciclo-del-desafio-http.test.ts` — 42 por HTTP, incluidas las
  dos caras del corte de rol de P-05: que el 403 sea el mismo para un desafío
  real y para uno inventado.
- `apps/web/e2e/m03-ciclo.spec.ts` — 6 pruebas de navegador que recorren el ciclo
  pulsando los botones y contrastan cada paso **contra la base**, no contra el
  API que acaba de responder.
- `scripts/verificacion-autoritativa.sh` cuenta 59 tablas: el número es exacto y
  no un mínimo, así que `challenge_taxonomy` tuvo que escribirse a mano en el
  mismo commit.
