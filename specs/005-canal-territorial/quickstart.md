# Quickstart: validar el canal territorial

**Feature**: Canal territorial de ingesta · guía de validación punta a punta de `/speckit-plan`. No incluye cuerpos de implementación; los detalles viven en `data-model.md` y `contracts/`.

**Precondición de toda corrida**: `pnpm preflight` en LISTO (Docker: `vt_postgres`, `vt_api` en 3001, `vt_web` en 3000). Una sola suite pesada a la vez. Todo lo de abajo es local; nada toca producción.

**Preparación del escenario** (una vez, antes de US1):

1. Sembrar el entorno de desarrollo con la Universidad Adventista de Chile y su membresía (`db/seed-dev.sql` ya la trae).
2. Crear por la vía de plataforma (administración, no por el canal) una organización territorial de prueba sobre una comuna real del catálogo CUT, con su membresía `gestor_regional` para el gestor de prueba.
3. Sembrar el mandato del piloto: fila en `canal_validador` para la Universidad Adventista de Chile.

Roles de la validación:

| Rol | Quién es en el escenario |
|---|---|
| Gestor | sesión con membresía en la organización territorial de prueba |
| Validador | sesión con membresía `gestor_institucional` en la Universidad Adventista de Chile |
| Observador | sesión de un organismo `estado` |

## US1 — El gestor deja una necesidad en borrador

1. Entrar como gestor y abrir el formulario del canal (`/canal-territorial/nueva`).
2. Completar comuna (del catálogo), sector, texto del problema y correo de la organización; marcar un deseo de visibilidad; enviar. Medir: menos de tres minutos con los datos a mano (SC-001).
3. Verificar: responde 201 con `status: draft`, `visibility: private` y la organización de la sesión como dueña — comprobar con `GET /needs` en la misma sesión que el texto guardado es el enviado (SC-002) y que el deseo quedó en `desiredVisibility`, no en `visibility` (FR-003).
4. Repetir el envío dos veces seguidas con la misma cabecera `Idempotency-Key`: un solo borrador (caso de borde de la ráfaga).
5. Enviar sin texto o con una comuna fuera del catálogo: 400 diciendo qué falta; no se crea nada (FR-001).
6. Pedir el borrador desde la sesión de otra organización: 404 indistinguible (FR-010).

**Comandos de apoyo**: las pruebas HTTP del API lo cubren sin navegador; el recorrido en navegador (Chrome instalado, sin `--enable-automation`) es el que acredita SC-001.

## US2 — Quien valida admite y fija la visibilidad

1. Como validador, abrir la cola (`/canal-territorial/validacion`): aparece el borrador de US1 con su deseo como nota.
2. Archivarlo sin admitir: sale de la cola y `GET /needs/:id` responde 404 para el gestor (quedó `archived`, indistinguible para él).
3. Crear otro borrador (US1) y admitirlo sin fijar visibilidad: queda `structured` con `visibility: ecosystem` (defecto, Q2=A).
4. Crear un tercer borrador, admitirlo fijando `public`: queda `public`. Público sólo por decisión del validador.
5. Intentar validar como gestor o como universidad sin mandato: 404 en todos los casos (FR-010).
6. Como gestor, intentar convertir o cambiar la visibilidad de sus borradores: el sistema se niega (FR-005); como validador, la conversión del admitido sigue el camino existente hasta desafío.
7. Verificar la constancia de «pedir antecedentes»: el borrador sigue en `draft` y hay evento de auditoría propio sin PII.

## US3 — El diagnóstico en planilla entra como borradores

1. Preparar un CSV de tres filas con las columnas del contrato (`contracts/carga.md`): una válida, una sin comuna, una con comuna y sector iguales a un borrador ya existente.
2. Como validador, cargar en modo ensayo (`POST /canal-territorial/imports`): el informe da 1 crearía, 1 rechazada con motivo, 1 candidata; nada escrito.
3. Cargar con `?aplicar=1`: un borrador nuevo con el texto original de la fila; la fila incompleta rechazada con motivo; la repetida candidata sin crear segundo borrador. El informe cuadra: 1+1+1=3 (SC-004).
4. Resolver la candidata: `fusionar` la vincula al borrador existente (nada se copia); `descartar` la cierra. Ambas con 409 si otra persona ya la resolvió.
5. Cargar un archivo de miles de filas: informa totales; no corta en silencio (caso de borde).

## US4 — La Seremi observa, no ingresa

1. Como observador (`estado`), abrir el territorio: ve lo que su regla ya permitía (ficha mínima, sin filtro por comuna) y nada del `contactEmail` ni del texto cerrado (FR-011; SC-005).
2. Intentar el formulario, la carga o la validación desde esa sesión: el sistema se niega en todo.
3. Verificar que un borrador `draft` del canal no aparece para el observador hasta que quien valida lo admita con visibilidad `ecosystem` o `public`, y que el conteo de afectados nunca muestra 0 por ausencia (FR-012).

## Cierre

- `pnpm verify:quick` tras cada historia y la puerta (`pnpm gate`) al final de la feature, más `pnpm vigilar` sólo cuando una orden del dueño lleve esto a producción (fuera de este plan).
- Evidencia de aceptación por historia en la issue correspondiente, con el comportamiento antes y después cuando toque.
