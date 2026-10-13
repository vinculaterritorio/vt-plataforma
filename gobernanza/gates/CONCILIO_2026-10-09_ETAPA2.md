# Concilio del 09-10-2026 — etapa 2: revisión cruzada anónima

La pregunta está en `gobernanza/gates/CONCILIO_2026-10-09_PREGUNTA.md`. Abajo
van las cinco respuestas de la etapa 1, **sin autor** y en orden barajado. Una
de ellas es la tuya; no importa cuál. Quien preside no ha opinado.

## Hechos nuevos, medidos después de la etapa 1

Sobre la copia del respaldo de producción del 08-10 (`vt_ensayo_0089`, sólo
lectura):

- La universidad de producción tiene **4 gestores institucionales activos**
  (4 personas distintas). El caso «un solo gestor» no es hoy el de producción.
- Las 4 capacidades de la universidad tienen **un mismo autor**: 1 `validada`
  (sellada por otra persona, compartida con el ecosistema), 1 `en_revision`,
  2 `declarada`.
- Las 2 capacidades de la empresa están `validada` **y selladas por su propia
  autora** (anteriores a la regla), con visibilidad `institucional`.
- No se ha ejecutado ninguna de las pruebas que las respuestas piden (B edita
  la de A y valida; la autora manda `declarada` sobre su `rechazada`; PATCH
  idéntico sobre una `validada`): hoy son lectura de código en la que
  coinciden varias respuestas.

## Respuesta A

P1: D — C, pero sólo cuando el contenido difiere de verdad. `capability.service.ts:640-651` reinicia el sello con cualquier campo presente, y `capabilities/[id]/editar/page.tsx:162-168` envía siempre los cinco. Así, «Guardar cambios» sin cambiar nada borra una validación; además `page.tsx:169` vuelve al listado sin decir que el estado cambió. Riesgo: comparar campo a campo deja pasar una edición que altera el sentido con el sello intacto.

P2: B — El motivo se muestra junto al botón deshabilitado (`capability.service.ts:136-137`, `CapabilitiesSearch.tsx:283-287`) y dice qué pasó y a quién acudir. Falta el cómo: no hay canal hacia la administración. Riesgo: fila bloqueada sin salida visible, aunque hoy son 0 de 6 en producción.

P3: a) sí; b) A — I-15 es coherente, pero la web no ofrece esa acción: `CapabilitiesSearch.tsx:263-282` sólo tiene «Validar» y «Quitar validación», y la insignia pinta «rechazada» y «en revisión» con el mismo tono que «declarada» (`:241`). Para P3b, L-196 ya deja a la plataforma como único tercero; C contradice el mensaje de segregación que la interfaz muestra y D escribe en fila ajena (I-8). Riesgo: con una sola universidad en producción, toda validación pasa por la plataforma y ésta se vuelve el cuello de botella.

P4: C — La regla del modal lo excluye (I-16) y no existe ficha de detalle: bajo `capabilities/` sólo hay `new` y `[id]/editar`, así que A exige construir otra pantalla. Lo construido enuncia quién ve el cambio (`page.tsx:190-194`) y lleva el foco al error. Observado, sin bloquear: `style` en línea (`:197`, `:286`), glifo «←» como icono (`:118`), dice «ecosistema» donde I-6 dice región, y avisa del reinicio como texto secundario. Riesgo: sin ficha, el título de la fila sigue sin ser enlace y «Editar» es el único destino.

P5: C — Nadie ha recorrido la pantalla desde la mezcla y hay defectos que sólo se ven ahí (P1, P3). Si el recorrido no cabe hoy, B: un «Editar» que siempre falla es lo que `CapabilitiesSearch.tsx:14-17` prohíbe. Riesgo: producción sigue horas ofreciendo una acción que no puede completarse.

P6: B — 28 rutas del 11-09 con un solo rol no cubren `/capabilities/[id]/editar` ni lo que cambia por rol y tipo de organización (I-4). Producción depende de una cuenta que es del dueño. Riesgo: se reabre una issue que cumplió su criterio escrito y la épica vuelve a quedar retenida.

Medir: en navegador local, a 1440 y 390 y con dos gestoras de la misma universidad, (1) guardar sin cambios una capacidad validada y mirar su estado, (2) qué mensaje da «Guardar cambios» contra un API sin `PATCH`, (3) si existe algún camino visible a «en revisión», (4) teclado y `axe` en la página de edición y la celda de acciones.

## Respuesta B

P1: C — Resiste el principio de I-13, no su ejecución. `capability.service.ts:640-651` borra el sello aunque nada cambie, y la página siempre envía todos los campos (`editar/page.tsx:162-168`), así que «Guardar» sin tocar nada destruye una validación. Además `en_revision` no se reinicia y `validarCapacidad` lee sin `FOR UPDATE` ni versión (`:463`), de modo que aún se puede sellar un texto no visto. Riesgo: se pierden validaciones legítimas por un clic, sin rastro (`CapabilityUpdated` no lleva detalle).

P2: B — Resiste. `created_by` no tiene `ON DELETE SET NULL` (`0013_capacidades.sql:106`) y producción tiene cero filas así. Pero «lo resuelve la plataforma» no tiene ruta: `PATCH :id/validation` exige `capability.update`, es decir gestor de universidad (`capabilities.controller.ts:138-139`). Riesgo: una importación futura sin autor queda bloqueada para siempre.

P3a: Sí, pero lo construido no resiste. La segregación sólo se comprueba al sellar (`capability.service.ts:465-481`). La autora puede mandar `declarada` sobre su capacidad `rechazada` y borrar el rechazo y su sello. Peor: sólo se mira `created_by`, así que otra gestora reescribe el contenido entero (`actualizarCapacidad` no guarda quién editó) y valida su propio texto. Riesgo: el maker-checker de #344 es nominal y se ratifica como real.

P3b: B — A no existe en el código (ninguna ruta de plataforma valida) y la plataforma sellaría sin conocer la materia. Tras L-196 la plataforma es quien da el segundo gestor, así que ése es el camino. El 403 actual (`:477-479`) dice qué pasó y no qué hacer, contra la regla de errores. Riesgo: la única universidad de producción no valida nunca nada.

P4: C — Resiste. No hay ficha de detalle (el título es un `span`, `CapabilitiesSearch.tsx:226`), y el modal contradice CLAUDE.md. Objeción menor: tras guardar vuelve al listado sin confirmar que el sello se perdió. Riesgo: ninguno grave; es reversible.

P5: C — Nadie ha visto la pantalla y el API a desplegar lleva los dos huecos de P3a. El desfase también afecta a validar: el API viejo no envía `puedeValidar`, `CapabilitiesSearch.tsx:222` deja el botón activo y admite la autovalidación (deducido del código, no medido). Riesgo: producción sigue horas con un «Editar» que falla al guardar.

P6: A — El criterio dice «producción, evidencia pendiente», o sea que declara su propio NO MEDIDO. CLAUDE.md (07-10) decía que #67 retiene la épica #307 por la cuenta de prueba, que sigue faltando. 28 rutas del 11-09 con un solo rol no ejercitan aislamiento ni las rutas nuevas. Riesgo: una issue abierta bloqueada por una credencial que sólo el dueño puede dar.

Medir: (1) gestora B edita la capacidad de A y la valida, ¿200?; (2) la autora envía `declarada` sobre su `rechazada`, ¿200?; (3) PATCH idéntico sobre `validada`, ¿pierde el sello?; (4) en producción, qué ve la persona al guardar «Editar» y si la autora valida lo suyo; (5) cuántos gestores institucionales tiene la universidad de producción.

## Respuesta C

P1: C — El sello es el numerador de cualquier «capacidad validada»: debe corresponder al texto vigente (I-13). Pero `capability.service.ts:668-672` registra `CapabilityUpdated` sin `detail`: la invalidación no queda distinguible ni fechada, y con `validated_at` en NULL el histórico de validaciones no es reconstruible. Riesgo: una corrección de disponibilidad baja el puntaje de 1.0 a 0.3 (`match.service.ts:200-205`) y mueve el ranking sin cambio de fondo.

P2: B — Sin `created_by` la segregación no es comprobable (`capability.service.ts:468-472`) y el sello no tendría linaje. Hoy el caso tiene cero filas. Riesgo: una importación futura sin autor deja capacidades fuera del numerador sin salida en la aplicación.

P3: a) Sí, con reserva; b) A — (a) `en_revision` puntúa 0.60 frente a 0.30 de `declarada` (`match.service.ts:202-203`): la autora duplica sola el componente de validación de su capacidad. Además `validarCapacidad` sólo segrega cuando `sella` (`:465-466`): la autora también puede bajar una `validada` ajena al sello a `declarada`. Pedir revisión sí; que puntúe, no. (b) Con 1 universidad en producción, B deja el numerador en cero por estructura; C rompe la definición; D escribe en fila ajena (I-8). A es coherente con L-196, registrada como validación de plataforma. Riesgo: la plataforma firma capacidades que no conoce y «validada» pasa a significar dos cosas bajo un mismo rótulo.

P4: C — I-16 y la regla del modal. Sólo importa que cualquier superficie pase por el mismo `PATCH` y evento. Riesgo: ninguno analítico.

P5: C — El primer uso de «Editar» en producción desella capacidades validadas y recalcula su puntaje; conviene ver ese efecto en local antes. Riesgo: días con un botón roto ante 3 organizaciones reales.

P6: D — Cumple su criterio escrito, así que no la reabriría; pero «28 rutas, 0 fallos» tiene denominador de hace un mes y un solo rol, y cero corridas en producción. Mantener el cierre con ese alcance rotulado, y no dejar que la épica #307 se lea como «humo acreditado en producción»: issue nueva por la corrida real. Riesgo: un cierre de épica se cita como cobertura que nadie midió.

Medir: cuántas de las 6 capacidades están hoy `validada` o `en_revision` y quién las selló; cuántos gestores institucionales activos tiene la universidad; si existe alguna fuente (`audit_event`) que permita reconstruir validaciones invalidadas por edición. Además: «capacidad validada» no tiene M-xx en `data/metricas.md` y los pesos 0.40/0.35/0.25 del puntaje no tienen firma de Product (P-03): ninguna cifra derivada debe pintarse hasta entonces.

## Respuesta D

P1: C — Es lo construido en `capability.service.ts:640-651` y respeta el CHECK `capability_validacion_coherente` (`0013_capacidades.sql:128`). Dos defectos: el `UPDATE` no compara valores, así que un PATCH idéntico también borra el sello; y `CapabilityUpdated` (`:668`) no deja constancia de que se anuló una validación. Riesgo: se pierden validaciones legítimas por ediciones triviales, sin rastro en auditoría.

P2: B — Sin autor la segregación no es comprobable (`:468`). Pero «lo resuelve la plataforma» no tiene camino en el código: la única ruta de validación exige contexto de inquilino y `capability.update` (`capabilities.controller.ts:138-139`), y la RLS sólo deja escribir a la organización dueña (`0013_capacidades.sql:151-153`). Riesgo: el mensaje promete una salida que no existe.

P3a: Sí — `en_revision` no sella (`:465`). El hueco está en otro sitio: la segregación mira sólo `created_by` (`:476`) y no existe `updated_by`, de modo que quien no es la autora puede reescribir todo el contenido y validar después su propio texto. Riesgo: el control de dos personas es nominal.

P3b: B — A exigiría una ruta de plataforma que escriba en una tabla de inquilino, es decir, una política RLS nueva; no se abre sin decisión del dueño. C anula el control y D es escritura entre organizaciones, contraria a I-8. Tras L-196 el segundo gestor lo da la plataforma, así que B tiene salida. Riesgo: la única universidad de producción no puede validar nada si tiene un solo gestor.

P4: C — `GET /capabilities/:id` figura sin pantalla que lo llame (`scripts/check-rutas-huerfanas.mjs:109`), así que A obliga a construir la ficha; B contradice I-16. Riesgo: una página más que mantener.

P5: C — No hay migración, pero el despliegue no es sólo añadir el PATCH: también cambia `policy.guard.ts` (+52), que activa en producción la restricción de rol y tipo (`:767-793`). Como validar y cambiar visibilidad usan la misma política, las 2 capacidades de la empresa quedan congeladas también para eso. Riesgo: «Editar» sigue fallando en producción mientras dura el recorrido.

P6: D — #67 cumple su criterio escrito y puede quedar cerrada. La épica #307 no: dos sesiones del mismo rol no miden autorización ni aislamiento entre organizaciones, y producción no se corrió. Reabrir #307 con una hija bloqueada por la cuenta de prueba. Riesgo: una épica abierta que depende sólo del dueño.

Medir: en una base desechable, que B edita la capacidad de A y luego la valida (espero 200: hueco); que un PATCH sin cambios reales borra el sello; cuántos gestores institucionales activos tiene la universidad de producción; y qué responde la web de producción al pulsar «Editar» contra el API viejo.

## Respuesta E

P1: D — La regla de I-13 es correcta, pero lo construido no la cumple tal como está escrita. `capability.service.ts:640-651` reinicia el estado con cualquier campo presente, y `editar/page.tsx:162-168` envía siempre los cinco campos, así que «Guardar cambios» sin modificar nada borra una validación. Propongo C sólo cuando algún valor difiere del previo (título, descripción, sujeto, unidad, categoría, disponibilidad). Riesgo: comparar valores añade una rama que puede dejar un sello sobre un texto que sí cambió.

P2: B — Sin autor no se puede comprobar la segregación, y hoy no afecta a ninguna fila. Pero el mensaje (`capability.service.ts:137`) remite a la administración de la plataforma, y `capabilities.controller.ts` sólo tiene rutas de inquilino: no encontré la vía que la pantalla promete. Riesgo: una fila sin autor quedaría sin validar para siempre, con un texto que deriva a nadie.

P3: a) sí; b) A — Pedir revisión no es dictaminar, pero I-15 no tiene pantalla: `CapabilitiesSearch.tsx:263-282` sólo alterna «Validar» y «Quitar validación», sin «en revisión» ni «rechazar». Con un solo gestor el botón queda deshabilitado con un motivo que dice qué pasó y no qué hacer; A es coherente con L-196, pero esa vía tampoco existe aún. Riesgo: ratificar A sin construirla deja toda capacidad sin poder validarse.

P4: C — No existe ficha de detalle (bajo `capabilities/[id]` sólo está `editar`; el título de la fila es un `span`), y el modal contradice CLAUDE.md. La página es un enlace real y navegable por teclado. Defecto aparte: `editar/page.tsx:192` y el listado dicen «ecosistema», mientras que I-6 fija el alcance en la región. Riesgo: si luego se construye la ficha, quedan dos lugares de edición.

P5: C — Hoy «Editar» en producción lleva a un formulario cuyo guardado falla contra un API sin `PATCH`, y el mensaje que vería la persona no está medido. El recorrido local es corto y nadie ha visto la pantalla desde la mezcla. Si el dueño no puede desplegar hoy, B mientras tanto. Riesgo: cada hora de espera mantiene un enlace roto ante usuarios reales.

P6: B — 28 rutas del 11-09 con un solo rol no cubren `/capabilities/[id]/editar` ni la segregación, que necesita dos identidades y la vista de empresa (I-9). El criterio escrito se cumple, pero no acredita lo que la épica afirma. Riesgo: reabrir una issue que cumple su letra retiene la épica por un criterio que nadie escribió.

Medir: en navegador local y con dos gestoras de la misma universidad, (1) guardar sin cambios una capacidad validada y ver si pierde el sello; (2) qué texto ve la autora única y si le indica un paso siguiente; (3) qué muestra «Guardar cambios» contra un API sin `PATCH`; (4) si existe alguna ruta de plataforma que valide capacidades.

---

## Lo que haces en la etapa 2

1. **Evalúa cada respuesta** (A a E) en dos o tres frases: qué acierta y qué
   se le escapa. Señala si alguna afirma algo que el código no sostiene
   (puedes leer el código para comprobarlo; sólo lectura).
2. **Con los hechos nuevos y lo leído, tu voto final** por pregunta, en una
   línea cada una: `P1: … · P2: … · P3a: … · P3b: … · P4: … · P5: … · P6: …`.
   Puedes cambiar respecto de la etapa 1.
3. **Tres dudas más de quien preside**, que aún no trató nadie. Una línea por
   cada una, con tu opción y por qué:
   - **P7 · Ramas con cambios propios desde el 02-10** (`integracion/2026-10-02-tarde`,
     23 commits sin equivalente en `main`; `fix/e2e-2026-10-02`, 4; cuatro
     ramas de agente, 2 a 7; `agents/plataforma-mejora-y-auditoria`, 38, del
     08-09) **y las dos entradas «On main» del stash** (variantes del 01-10 sin
     confirmar). A. Clasificar su contenido contra `main` rama por rama antes
     de tocar nada. B. Dejarlas como están, sin gastar en ellas. C. Etiquetar
     como rescate y borrar las ramas. D. Otra.
   - **P8 · Orden de trabajo.** A. Cerrar primero los huecos de capacidades que
     salgan de este concilio, después #343 (web a medias), después #337.
     B. #343 primero. C. En paralelo, repartido entre trabajadores. D. Otra.
   - **P9 · `vt_dev`** acumula datos de corridas (166 capacidades; la lista
     corta a 100 y tres pruebas HTTP fallan sobre ella). A. Reconstruirla desde
     migraciones y semilla. B. Limpiar sólo lo sobrante. C. Que las pruebas no
     dependan del tamaño de la base, y además A. D. Otra.
4. Al final, **exactamente** así (de mejor a peor, por acierto y por lo que
   aporta al consejo):

```
FINAL RANKING:
1. Respuesta X
2. Respuesta X
3. Respuesta X
4. Respuesta X
5. Respuesta X
```

Máximo 500 palabras. Sin preámbulo.
