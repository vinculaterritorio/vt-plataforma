# Contrato: validación del canal

**Feature**: Canal territorial de ingesta · sirve a US2 y a FR-003, FR-005, FR-007, FR-010 · spec: [../spec.md](../spec.md)

**Quién valida**: la organización con mandato vigente en `canal_validador` (piloto: UNACH-VCM, Q2=A). La Secretaría Técnica no valida en este piloto. El permiso nuevo es `need.validate`; sin mandato, la ruta se comporta como si el borrador no existiera (404 indistinguible, FR-010).

## GET /canal-territorial/borradores?estado=draft

La cola de quien valida.

- `estado=draft` (defecto): borradores del canal pendientes, de cualquier organización territorial — la lectura cruza inquilinos sólo para el mandato.
- `estado=archivados`: los archivados por quien valida.
- Ficha mínima del listado: título, sector, comuna, fecha y el `desiredVisibility` como **nota**; el `contactEmail` aparece sólo en la ficha individual de quien valida, nunca en listados del observador ni agregados.

**Response 200**: `{ items: [...], total }`. Para quien no tiene mandato: 200 con la cola vacía (no se filtra por parámetros lo que la identidad no puede ver; la ruta de decisión es la que 404).

## POST /needs/:id/validacion

El acto de validar (FR-007). Una necesidad del canal sólo admite este endpoint en `draft` (o `structured` para la conversión, vía el camino existente); cualquier otra necesidad responde 404.

**Request**:

```json
{ "accion": "admitir", "visibility": "ecosystem", "nota": "Se pidió acta de la reunión de vecinos" }
```

| `accion` | Efecto |
|---|---|
| `admitir` | `draft → structured`. `visibility` queda en el valor decidido: defecto `ecosystem`; `public` sólo si se fija explícitamente (Q2=A). El `desiredVisibility` del gestor queda como nota, no gobierna |
| `pedir_antecedentes` | sin transición: constancia en `audit_event` (evento propio, sin PII en `detail`) y el borrador sigue `draft` |
| `archivar` | `draft → archived`; sale de la cola; no se borra nada |

| Campo | Regla |
|---|---|
| `visibility` | obligatorio con `admitir`; `ecosystem` o `public` (o `private`, si el validador lo decide); ignorado en las otras acciones |
| `nota` | opcional; texto libre; jamás a logs ni a `audit_event.detail` si contiene datos personales |

**Errores**: 401 sin sesión · 404 para quien no tiene mandato o para una necesidad que no es del canal (indistinguible) · 409 si el acto ya no aplica (otra persona decidió entre la lectura y el envío) · 400 con `accion` desconocida.

## Seguir el camino existente: structured → converted

Tras admitir, la conversión usa el endpoint que ya existe (`convertirEnDesafio`). Para necesidades del canal, la política lo permite también a la organización con mandato; al gestor territorial se lo niega siempre (FR-005). El desafío resultante es de quien convierte, con la visibilidad decidida en la admisión.

## Lo que este contrato NO ofrece

- Ninguna acción del gestor sobre el estado o la visibilidad (FR-005).
- Ningún listado con filtro por comuna para el organismo `estado` (FR-011; la condición sigue en `condicionesDeListado`).
- Ninguna lectura del `contactEmail` por quien observa.
