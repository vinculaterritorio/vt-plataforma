# Contrato: formulario del canal (alta en borrador)

**Feature**: Canal territorial de ingesta · sirve a US1 y a FR-001, FR-002, FR-003, FR-006 · spec: [../spec.md](../spec.md)

## POST /needs — variante canal

El endpoint ya existe para el flujo de plataforma (`apps/api/src/controllers/needs.controller.ts`, `@RequirePolicy("need.create")`). Este contrato documenta su variante canal; no crea una ruta paralela.

**Quién lo llama**: una sesión cuya organización activa es de tipo `territorial` (gestor con membresía `gestor_regional`). Otra organización recibe 403 con el mensaje de `need.create`.

**Autoridad**: la organización dueña la fija el contexto de sesión (`ctx.organizationId`). El cuerpo NO lleva organizationId, ni en esta variante ni en ninguna (constitución III; ADR-026). El servidor deriva `origin = 'canal_formulario'` de `ctx.organizationKind`; el cliente no puede declararlo.

**Request** (`NeedDraftInput` extendido para el canal):

```json
{
  "title": "Acceso al centro de salud de la comuna",
  "description": "El problema, en palabras de quien lo vive…",
  "communeCut": "16101",
  "sectorCode": "salud",
  "contactEmail": "contacto@municipalidad.cl",
  "estimatedBeneficiaries": 120,
  "desiredVisibility": "ecosystem"
}
```

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| `title` / `description` | texto | sí | `description` se preserva verbatim (`original_text`, FR-002); la estructuración posterior sigue siendo sugerencia que una persona acepta |
| `communeCut` | texto (CUT 5 dígitos) | sí | debe existir en el catálogo `comuna`; si no, 400 con el motivo |
| `sectorCode` | texto | sí | debe existir en `need_sector`; si no, 400 |
| `contactEmail` | correo | sí | formato válido; PII mínima — jamás a logs ni a `audit_event.detail` |
| `estimatedBeneficiaries` | entero ≥ 0 | no | ausencia = `null`; nunca se materializa como 0 (FR-012) |
| `desiredVisibility` | `private` \| `ecosystem` \| `public` | no | el deseo del gestor (FR-003); se guarda en `desired_visibility` y NO gobierna. Para sesiones no territoriales el campo se ignora |

**Idempotencia**: la cabecera `Idempotency-Key` (UUID generado por la página al abrir el formulario) evita la ráfaga de envíos repetidos: con la misma clave, el segundo POST devuelve el borrador ya creado (201 idéntico), sin crear otro. Sin cabecera, cada POST crea un borrador. Caso de borde de la spec: «un solo borrador, no una ráfaga».

**Response 201**: la necesidad creada, naciendo con `status = 'draft'`, `visibility = 'private'`, `origin = 'canal_formulario'`, `organization_id` = la de la sesión. El gestor no recibe acción de convertir ni de ampliar visibilidad (FR-005).

**Errores**:

| Código | Cuándo | Cuerpo |
|---|---|---|
| 400 | falta texto/comuna/correo, CUT o sector fuera de catálogo | `{ error: { code, message } }` diciendo qué falta, en lenguaje de persona |
| 401 | sin sesión | estándar del API |
| 403 | la organización activa no es `empresa` ni `territorial` (policy `need.create`) | mensaje de la policy, sin internals |

## GET /territorio/comunas?region= — catálogo del formulario

Ya existe (`territorio.controller.ts`); el formulario del canal lo consume igual que el de plataforma. No se modifica.

## GET /needs — lectura propia

Sin cambios: la organización territorial lee sus propios borradores por la lectura existente. Lo que una organización distinta pide de un borrador ajeno responde 404 indistinguible (FR-010), comportamiento ya vigente que este canal no altera.
