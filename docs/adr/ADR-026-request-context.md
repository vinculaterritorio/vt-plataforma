# ADR-026 — RequestContext como portador de identidad y ámbito

- **Estado:** Aceptado
- **Fecha:** 2026-08-17
- **Decisores:** Tech Lead · IAM Architect
- **Origen:** Architecture Baseline V1.0 §27 y §73 (ADR 026)
- **Requisitos:** VT-IAM-RF-011 · VT-UX-CTX-001 · VT-SEC-API-001

## Contexto

Una persona puede tener varias membresías simultáneas: académica en una universidad, integrante de una Secretaría Técnica, representante de otra organización. Cada petición debe resolverse **desde un contexto activo inequívoco**, porque de él dependen los permisos efectivos, el discriminador de tenant y lo que la IA puede recuperar.

El error clásico es confiar en un identificador de organización enviado por el cliente. Eso permite que un atacante lo manipule y opere sobre otro tenant.

## Alternativas consideradas

| Alternativa | A favor | En contra | Descartada porque |
|---|---|---|---|
| Organización en el cuerpo o query de cada petición | Trivial | Manipulable por el cliente | Es exactamente el ataque que `VT-TST-VS01-013` debe rechazar |
| Contexto embebido en el token de acceso | No requiere consulta | Cambiar de contexto exige reemitir el token; la revocación de membresía tarda en propagarse | Contradice `VT-SEC-AUTH-002` (revocación casi inmediata) |
| **Contexto en la sesión, revalidado en cada petición** | El servidor manda; la revocación surte efecto de inmediato | Una consulta adicional por petición, mitigable con caché corta | **Elegida** |

## Decisión

Cada petición construye un objeto **`RequestContext`** en el borde de la API, **antes** de cualquier lógica de negocio, con: `requestId`, `correlationId`, `identityId`, `membershipId`, `organizationId`, `ecosystemId` cuando exista, y el ámbito activo.

El `organizationId` **nunca** se toma del cliente: se deriva de la membresía seleccionada en la sesión y se **revalida contra la base de datos** en cada petición. Si la membresía está inactiva o revocada, la petición se rechaza.

Ninguna consulta de dominio puede ejecutarse sin `RequestContext`. El acceso a datos lo exige como parámetro obligatorio.

## Consecuencias

**Positivas.** Un `organizationId` manipulado es inoperante. La revocación de una membresía surte efecto en la petición siguiente. El `correlationId` permite seguir una operación por logs, trabajos asíncronos y auditoría.

**Negativas.** Una consulta por petición para revalidar. Se mitiga con caché de vida muy corta, que nunca debe exceder la latencia de revocación comprometida.

## Verificación

`VT-TST-VS01-003` y `004` (cambio de contexto válido e inválido) y `VT-TST-VS01-013` (la API rechaza un `organizationId` manipulado). Además, chequeo en CI de que ninguna función del repositorio de datos se declara sin recibir `RequestContext`.
