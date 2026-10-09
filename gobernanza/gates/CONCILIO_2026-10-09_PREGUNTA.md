# Concilio del 09-10-2026 — pregunta al consejo

Método: tres etapas (opiniones independientes → revisión cruzada anónima →
síntesis de quien preside). Quien preside **no opina** en esta hoja. Las
opciones van en orden alfabético de su texto, no de preferencia.

## Por qué se convoca

El 09-10 el orquestador tomó solo varias decisiones que eran del concilio. Ya
están construidas y en `origin/main` (`1e6f460`), pero **ninguna está
ratificada**: el consejo puede confirmarlas, cambiarlas o pedir que se deshagan.
No des por buena una opción porque ya esté en el código.

## Hechos medidos (no opinables)

- #330: sólo `gestor_institucional` en una organización `universidad` crea y
  edita capacidades (interina I-4). #344 punto 2: se edita una capacidad desde
  su fila, y quien la registró no la valida.
- Código: `apps/api/src/modules/capabilities/capability.service.ts`,
  `apps/api/src/guards/policy.guard.ts`,
  `apps/web/src/app/(protected)/capabilities/[id]/editar/page.tsx`,
  `apps/web/src/components/CapabilitiesSearch.tsx`. Contrato:
  `specs/001-vs01/contracts/openapi.yaml` (`updateCapability`).
- Decisiones escritas: `gobernanza/DECISIONES_INTERINAS_2026-10-07.md` (I-4,
  I-9, I-13 a I-16) y `gobernanza/DECISIONES_DUENO_2026-10-07.md` (L-196: ningún
  rol de organización administra membresías; sólo la plataforma).
- Producción: 6 capacidades, ninguna sin autor; 2 son de una empresa y quedan
  congeladas por I-9. 3 organizaciones (1 universidad, 1 empresa, 1 estado).
- Producción hoy: la web corre `1e6f460` y ofrece «Editar» una capacidad; el
  API corre `37b8883` y **no tiene** `PATCH /capabilities/:id`. Desplegar el API
  son 4 ficheros de capacidades, sin migración. Nadie ha recorrido capacidades
  en navegador desde la mezcla.
- Suite completa del API sobre `main`: 163 de 163 ficheros, 2480 en verde. Web:
  1604 de 1604. `pnpm verify` completo, `pnpm gate` y `pnpm e2e`: NO MEDIDO.
- #67 (humo autenticado) se cerró hoy por su criterio del 28-09 («guion listo y
  probado en local; producción, evidencia pendiente»). Medido en local: 28
  rutas capturadas el 11-09, 0 fallos, con dos sesiones del **mismo rol**
  (gestora institucional). En producción no se ha corrido: falta la cuenta de
  prueba. Con ella cerró la épica #307.
- Reglas del proyecto que aplican: `CLAUDE.md` («el modal es sólo para confirmar
  lo irreversible»; «guardar ≠ publicar»; errores que dicen qué pasó y qué
  hacer; multi-tenancy y RLS).

## Las seis preguntas

**P1 · Se edita el contenido de una capacidad que ya estaba validada o rechazada. ¿Qué pasa con su validación?**
- A. Se conserva: editar no toca el estado.
- B. Sólo vuelve a «declarada» si cambian ciertos campos (di cuáles).
- C. Vuelve siempre a «declarada» y se limpia el sello *(lo construido, I-13)*.
- D. Otra (descríbela).

**P2 · Una capacidad sin autor registrado (`created_by IS NULL`). ¿Quién la valida?**
- A. Cualquiera con permiso de validar, como si tuviera autor distinto.
- B. Nadie desde la aplicación; lo resuelve la administración de la plataforma *(lo construido, I-14)*.
- C. Otra.

**P3 · La autora y su propia capacidad, y la universidad con un solo gestor institucional (que desde L-196 no puede darse otro).**
- P3a. ¿Puede la autora pasarla a «en revisión»? *(lo construido, I-15: sí; no puede validarla ni rechazarla)*
- P3b. Con un solo gestor, ¿quién valida? A. La administración de la plataforma. B. Nadie: queda sin validar hasta que haya un segundo gestor. C. Se permite la autovalidación, marcada como tal. D. Un gestor de otra universidad de la región. E. Otra.

**P4 · ¿Dónde se edita una capacidad?**
- A. En la ficha de detalle de la capacidad.
- B. En un modal sobre el listado.
- C. En una página propia, `/capabilities/[id]/editar` *(lo construido, I-16)*.

**P5 · Recomendación al dueño sobre el desfase de producción (la decisión de desplegar es suya).**
- A. Desplegar el API ya, sin esperar al navegador.
- B. Quitar «Editar» de la web (o revertir) hasta que el API esté desplegado.
- C. Recorrer capacidades en navegador en local primero y desplegar el API después.
- D. Otra.

**P6 · El cierre de #67 y de la épica #307.**
- A. Reabrir #67 hasta correrla en producción.
- B. Reabrir #67 hasta ampliar en local el set y los roles (hoy: 28 rutas de hace un mes, un rol).
- C. Vale como está: cumple su criterio escrito.
- D. Otra.

## Cómo responde cada miembro (etapa 1)

Desde tu oficio, leyendo el código y las decisiones citadas. Sólo lectura: no
edites, no corras suites, no abras navegador. No verás lo que responden los
demás. Por cada pregunta, exactamente:

```
P<n>: <letra>
Razón: <una a tres frases; cita fichero:línea o decisión cuando te apoyes en ella>
Riesgo si me equivoco: <una frase>
```

Al final, una línea: `Lo que el consejo debería medir antes de ratificar: …`.
Máximo 450 palabras en total. Si una pregunta no es de tu oficio, responde
igual y dilo en la razón.
