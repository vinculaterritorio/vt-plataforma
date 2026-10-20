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
  "regionCode": "16",
  "communeCut": "16101",
  "areaKind": "rural",
  "localityLabel": "sector centro",
  "geoLat": null,
  "geoLng": null,
  "sectorCode": "salud",
  "beneficiaryKind": "personas",
  "urgency": "media",
  "collectionProgram": "diagnostico_21_comunas",
  "contextNote": "Desde el invierno pasado",
  "counterpartOffer": "La comuna puede facilitar el salón",
  "contactEmail": "secpladeco@municipio.cl",
  "contactName": null,
  "contactRole": null,
  "consent": true,
  "estimatedBeneficiaries": 120,
  "desiredVisibility": "ecosystem"
}
```

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| `title` / `description` | texto | sí | `description` se preserva verbatim (`original_text`, FR-002); la estructuración posterior sigue siendo sugerencia que una persona acepta |
| `regionCode` | texto | sí | región del catálogo; en el piloto el formulario la trae en Ñuble (`16`). La comuna tiene que pertenecerle |
| `communeCut` | texto (CUT de 5 dígitos) | sí | clave de segmentación. Debe existir en `comuna`. El catálogo vigente no usa seis dígitos |
| `areaKind` | `urbana` \| `rural` \| `area_indigena` | no | ámbito del lugar, no de una persona (FR-015) |
| `localityLabel` | texto | no | localidad o barrio. Sin autocompletado en esta enmienda |
| `geoLat` / `geoLng` | número | no | los dos o ninguno. Punto del lugar. El formulario muestra el aviso de no registrar personas |
| `sectorCode` | texto | sí | debe existir en `need_sector`; si no, 400 |
| `beneficiaryKind` | `personas` \| `familias` \| `organizaciones` \| `territorio` | sí | FR-016 |
| `urgency` | `baja` \| `media` \| `alta` | sí | FR-016 |
| `collectionProgram` | `diagnostico_21_comunas` \| `levantamiento_propio` \| `otra` | no | instancia del estudio. No abre un canal de ingreso a la Seremi |
| `contextNote` / `counterpartOffer` | texto | no | historia y aporte posible de la comuna |
| `contactEmail` | correo de la organización | sí | identificador del registro. Jamás a logs ni a `audit_event.detail` |
| `contactName` / `contactRole` | texto | no | si vienen, van a `canal_contacto`, no al cuerpo de la necesidad (FR-019) |
| `consent` | verdadero | sí | sin la declaración FR-020 el servidor responde 400 y no crea el borrador |
| `estimatedBeneficiaries` | entero ≥ 0 | no | ausencia = `null`; nunca se materializa como 0 (FR-012) |
| `desiredVisibility` | `private` \| `ecosystem` \| `public` | no | deseo del gestor (FR-003). No gobierna. El borrador nace `private` (FR-021) |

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
