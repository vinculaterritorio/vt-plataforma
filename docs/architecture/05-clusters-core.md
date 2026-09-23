# 05 — MER conceptual: núcleo (D01–D03)

Este documento es el **lienzo A** (modelo conceptual) de cada clúster núcleo. Los lienzos B (MR físico), C (aristas con nulabilidad, UNIQUE y ON DELETE) y D (fichas por tabla) se **generan** desde el catálogo en [`generated/ATLAS.md`](generated/ATLAS.md): no se mantienen a mano.

**Reglas del MER.** Nombres de negocio, sin columnas. Una relación N:M se dibuja como relación, sin tabla puente. La cardinalidad sale de la FK real: FK NOT NULL → exactamente uno del lado padre (`||`); FK nulable → cero o uno (`|o`); FK UNIQUE → a lo sumo uno del lado hijo. Si ninguna constraint la sostiene, no se dibuja.

**LEYENDA (erDiagram).** `||` exactamente uno · `|o` cero o uno · `o{` cero o muchos · `}o--o{` muchos a muchos.

---

## D01 — Identidad y tenencia

### PREGUNTA

¿Cómo se relacionan una persona, su identidad en la plataforma y las organizaciones a las que pertenece?

### CÓMO LEERLO

La persona tiene **una** identidad; la identidad entra con una o más credenciales externas y participa en organizaciones mediante membresías. Ser administrador de plataforma no es una membresía: es una relación aparte con la identidad.

### DIAGRAMA

```mermaid
erDiagram
  PERSONA ||--|| IDENTIDAD : "es"
  IDENTIDAD ||--o{ CREDENCIAL_EXTERNA : "entra con"
  IDENTIDAD ||--o{ MEMBRESIA : "tiene"
  ORGANIZACION ||--o{ MEMBRESIA : "agrupa"
  ORGANIZACION ||--o{ UNIDAD : "se estructura en"
  UNIDAD |o--o{ UNIDAD : "cuelga de"
  ORGANIZACION ||--o{ INVITACION : "emite"
  IDENTIDAD ||--o{ INVITACION : "invita"
  MEMBRESIA ||--o{ SUSTITUCION : "sale o entra en"
  IDENTIDAD ||--o| ADMIN_PLATAFORMA : "puede ser"
  IDENTIDAD ||--o{ ROL_OTORGADO : "recibe"
  IDENTIDAD |o--o{ INVITACION_PLATAFORMA : "recibe"
```

### TABLA DE HECHOS

| Entidad | Tabla | Ciclo (CHECK) | Regla que la sostiene | Evidencia |
|---|---|---|---|---|
| PERSONA | `person` | sin estados; `deactivated_at` | — | VERIFIED_DB |
| IDENTIDAD | `vt_identity` | — | `person_id` NOT NULL UNIQUE → 1:1 | VERIFIED_DB |
| CREDENCIAL_EXTERNA | `authentication_identity` | — | `UNIQUE (provider, subject)`: un sujeto externo no puede pertenecer a dos identidades | VERIFIED_DB |
| ORGANIZACION | `organization` | `kind`: universidad · empresa · estado · operador | — | VERIFIED_DB |
| MEMBRESIA | `membership` | `status`: active · suspended · revoked; `role`: gestor_institucional · gestor_regional · representante_empresarial | `UNIQUE (vt_identity_id, organization_id, role)`; vista `active_membership` | VERIFIED_DB |
| UNIDAD | `unit` | `status`: active · inactive | jerarquía por `(parent_id, organization_id)`; 4 triggers de jerarquía | VERIFIED_DB |
| INVITACION | `membership_pendiente` | — | la concede el login (`concederMembresiasPendientes`) | VERIFIED_CODE |
| SUSTITUCION | `membership_substitution` | — | dos FK compuestas a `membership` (saliente y sucesora); trigger `SECURITY DEFINER` al reactivar | VERIFIED_DB |
| ADMIN_PLATAFORMA | `platform_admin` | — | `vt_identity_id` UNIQUE → a lo sumo una fila por identidad | VERIFIED_DB |
| ROL_OTORGADO | `role_grant` | `status`: active · suspended · revoked | — | VERIFIED_DB |
| INVITACION_PLATAFORMA | `platform_admin_pendiente` | — | `concedida_a` nulable | VERIFIED_DB |

**Relación con otros clústeres:** `organization.comuna_cut` → `comuna` (D10, nulable).

**FUENTE:** lienzos B–D en [`generated/ATLAS.md` § D01](generated/ATLAS.md) · `db/migrations/0001`, `0005`, `0009`, `0038`, `0039`, `0052`, `0060`

---

## D02 — Sesión y acceso

### PREGUNTA

¿Qué guarda el sistema de una sesión y de un intento de entrar?

### CÓMO LEERLO

La sesión pertenece a una identidad y, **si y sólo si** hay contexto activo, apunta a una membresía y a su organización (CHECK `vt_session_contexto_coherente`). La transacción de login no se liga a nadie hasta el callback.

### DIAGRAMA

```mermaid
erDiagram
  IDENTIDAD ||--o{ SESION : "abre"
  MEMBRESIA |o--o{ SESION : "contexto activo"
  ORGANIZACION |o--o{ SESION : "contexto activo"
  IDENTIDAD ||--o{ SESION_RESIDUAL : "tuvo"
  IDENTIDAD |o--o{ EVENTO_DE_ACCESO : "genera"
  IDENTIDAD |o--o{ SOLICITUD_DE_VINCULO : "candidata en"
```

`TRANSACCION_DE_LOGIN` (`auth_transaction`) no tiene FK: vive sola hasta el callback.

### TABLA DE HECHOS

| Entidad | Tabla | Ciclo | Regla | Evidencia |
|---|---|---|---|---|
| SESION | `vt_session` | `revoked_reason`: logout · rotacion · membresia_revocada · expiracion · admin | guarda el **hash** del sid; contexto coherente por CHECK | VERIFIED_DB + `packages/auth/src/session.service.ts:187-193` |
| SESION_RESIDUAL | `session` | — | ningún escritor en el código (DD-008) | VERIFIED_CODE |
| TRANSACCION_DE_LOGIN | `auth_transaction` | — | se consume una vez en el callback | `auth.controller.ts:419` |
| EVENTO_DE_ACCESO | `auth_event` | — | append (grants INSERT, SELECT) | VERIFIED_DB |
| SOLICITUD_DE_VINCULO | `identity_link_request` | `status`: pendiente · aprobada · rechazada | ninguna ruta la escribe | VERIFIED_CODE |

**FUENTE:** [`generated/ATLAS.md` § D02](generated/ATLAS.md) · `db/migrations/0004`, `0008`

---

## D03 — Necesidad y desafío

### PREGUNTA

¿Qué relación hay entre una necesidad, el desafío que puede originar y quién hace cada cosa?

### CÓMO LEERLO

Una necesidad pertenece a una organización y la registra una identidad. Un desafío puede nacer de una necesidad o no (FK nulable). Quien crea y quien revisa un desafío son relaciones distintas con la identidad.

### DIAGRAMA

```mermaid
erDiagram
  ORGANIZACION ||--o{ NECESIDAD : "es dueña de"
  IDENTIDAD ||--o{ NECESIDAD : "registra"
  NECESIDAD |o--o{ DESAFIO : "origina"
  ORGANIZACION ||--o{ DESAFIO : "es dueña de"
  IDENTIDAD ||--o{ DESAFIO : "crea"
  IDENTIDAD |o--o{ DESAFIO : "revisa"
  DESAFIO }o--o{ CATEGORIA_DE_CAPACIDAD : "se clasifica en"
```

### TABLA DE HECHOS

| Entidad | Tabla | Ciclo (CHECK) | Regla | Evidencia |
|---|---|---|---|---|
| NECESIDAD | `need` | `status`: draft · structured · converted · archived; `visibility`: private · ecosystem · public | `original_text` se conserva; RLS FORCE | VERIFIED_DB |
| DESAFIO | `challenge` | `status`: draft · submitted · admissible · published · closed | revisión ≠ autor (`challenge_revision_no_es_autorrevision`); admisible exige revisión; trigger del ciclo | VERIFIED_DB |
| clasificación | `challenge_taxonomy` (puente hacia `capability_taxonomy`, D05) | — | trigger: el cierre congela la clasificación | VERIFIED_DB |

**FUENTE:** [`generated/ATLAS.md` § D03](generated/ATLAS.md) · `db/migrations/0002`, `0036`
