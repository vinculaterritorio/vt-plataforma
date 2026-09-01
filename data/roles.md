# Roles de membresía VS-01 (destilado, no inventado)

**Módulo:** T-00 · **Capa:** A2 `data/` · **No es código.** El runtime HTTP sigue emitiendo `admin`/`member` hasta T-01/T-07.
**Fuentes, en orden:** prototipo C1 (`definicion/03_Ejecucion/C1_Diseno/C1_Prototipo_VS-01/prototipo.html` L547–557) → arnés Ñuble (`vinculaterritorio-repo/apps/api/src/demo/mem-db.ts` L48–62) → comentario DDL (`0001_identity_core.sql:51`) → Paquete/C1 Brief perfiles → DMR §14–16 (cadena IAM, ST ≠ OR).
**Regla:** cada id cita origen. Lo que ANX-08/M13 nombra y VS-01 no usa queda en §6 (citado, no implementado). Cero roles nuevos.

Tres capas que no se mezclan:

| Capa | Qué es | Dónde vive |
|---|---|---|
| **A. Membresía** | `membership.role` (snake_case) | DDL `0001:51`; UNIQUE `(vt_identity_id, organization_id, role)` |
| **B. Tipo de org** | `organization.kind` | `'universidad' \| 'empresa' \| 'estado' \| 'operador'` (`0001:41-42`) |
| **C. Función territorial** | Secretaría Técnica | DMR §16: función operacional, **no** es un `membership.role` |

---

## 1. Catálogo canónico VS-01 (`membership.role`)

| id | Etiqueta UI | `organization.kind` esperable | Qué hace en VS-01 | Fuente |
|---|---|---|---|---|
| `gestor_institucional` | Gestor institucional | `universidad` (también aparece en org `empresa` del fixture revocado C1) | **Estructura** la necesidad desde su institución (WF-06/07). No es el origen del ingreso territorial | C1 Brief L36; `prototipo.html:548,556`; `mem-db.ts:58,62`; DDL `0001:51` |
| `gestor_regional` | Gestor regional | `operador` (org que ejerce ST) | Contexto y home inicial; **no** bandeja de admisibilidad (siguiente incremento); **no** ingresa la necesidad | C1 Brief L37; `prototipo.html:549`; `mem-db.ts:59` |
| `representante_empresarial` | Representante empresarial | `empresa` | **Registra/ingresa** la necesidad por su empresa | C1 Brief L35; `prototipo.html:553`; `mem-db.ts:61`. El Paquete dice «Usuario empresarial» — C-11 |

**No es un rol** (persona de prueba, no valor de `membership.role`):

| Nombre en C1 | Qué es | Fuente |
|---|---|---|
| Usuario con múltiples membresías | Caso WF-02: María Fuentes = `gestor_institucional` UnACh **y** `gestor_regional` ST Ñuble | Paquete §III.3; C1 Brief L38; `mem-db.ts:54,58-60` |
| Membresía revocada | `status='revoked'`, no un rol. Activarla → 403 `VT_CONTEXT_INVALID` | C1 `prototipo.html:550` (`inactiva:true`); `mem-db.ts:60`; vista `active_membership` |

**Secretaría Técnica** no entra en esta tabla: es la **función** que ejerce la org `kind=operador`. El string de rol de quien opera en esa org es `gestor_regional`. Flag UI `admin:true` del prototipo (C1 L549) **no es columna DDL**. Ver C-12. Visibilidad «Compartible con ST» = **P-05** (abierta).

Los tres perfiles de C1 Brief L35–37 ya destilan el acto: industria **registra**; universidad **estructura**; ST **contexto**. No es destil nuevo. La necesidad de ejemplo UnACh en `mem-db.ts:64-65` es placeholder de prototipo, no origen de producto. `data/preguntas-negocio.md` perfil Empresa: la necesidad es de la empresa (Q-E1).

---

## 2. Autorización real hoy (no vender ADR-027)

VS-01 exige políticas `need.create` / `need.view` por contexto (VT-ES-0015). PolicyGuard está registrado (G-T-07) y **no lee** `ctx.role` para diferenciar ingreso vs estructura (P-05 intacta). RLS aísla por `organization_id`, no por rol.

Enunciado honesto hasta que la policy lea `ctx.role` (P-05 / matriz): *cualquier membresía `active` del contexto puede crear/ver Need de su org*. Eso es **deuda de runtime** (§2), no una contradicción del destil C1 Brief L35. No vender `need.create` solo-industria como si el guard ya lo hiciera.

---

## 3. Corpus territorial (únicos fixtures permitidos)

Origen: C1 `CONTEXTOS` + `NOMBRES` (`prototipo.html:547-559`) y `mem-db.ts:48-56`. Producto Ñuble/Biobío. **Cero dato sintético colombiano.**

| org (legal_name) | kind | ecosistema (display) | Personas / roles |
|---|---|---|---|
| Universidad Adventista de Chile | universidad | Ñuble | María Fuentes · `gestor_institucional` |
| Secretaría Técnica Ñuble | operador | Ñuble | María Fuentes · `gestor_regional` |
| Consultora Andes SpA | empresa | — | María Fuentes · `gestor_institucional` **revoked** (fixture VT-IAM-RF-010; no es «Universidad de los Andes») |
| Agrícola Las Vegas Ltda. | empresa | Ñuble | Rodrigo Pérez · `representante_empresarial` |
| Universidad del Biobío | universidad | Biobío | Carla Muñoz · `gestor_institucional` |

**Prohibidos** en mocks, seeds y tests (GAPS §1 S-004; `context.controller.ts` actual): Zipaquirá, Cundinamarca, Universidad de los Andes, Ministerio de Salud, `org-andes`, `org-health`, roles `admin` / `member`.

---

## 4. Contrato de no-regresión (T-01 en adelante)

T-00 **no cambia runtime**. Quien implemente T-01 / T-02:

1. **No introduce** `role: "admin"` ni `role: "member"` ni `role: "gestor"` (truncado).
2. Sesión nueva: `role` = uno de los tres ids de §1 **o** ausente/vacío explícito hasta que exista membresía (S-002/T-10). Nunca un default genérico de tutorial SaaS.
3. GET `/contexts` y el chip S-003 muestran la **etiqueta UI** de §1, no el snake_case crudo si hay mapa; el valor persistido es el id.
4. CHECK SQL y retiro de mocks `admin/member` = **T-07** (migración 0004). No se hace en T-00 ni en T-01.

---

## 5. Lo que no es rol de producto

| Nombre | Capa | Fuente |
|---|---|---|
| `vt_migrator`, `vt_app_runtime` | Roles PostgreSQL de conexión | ADR-043; `0003_roles_rls.sql` |
| Auth0 Admin / tenant DV | Autenticación externa | B4; A6. Auth0 autentica; VT autoriza |
| backend / bi / frontend / ui-ux | Concilio de agentes | `AGENTS.md` |
| Sponsor, Tech Lead, IAM Architect | Gobierno de programa | DMR §81–82 |
| `admin` / `member` (HTTP mock) | **Deuda** — no canónico | `context.controller.ts`; GAPS T-07 |

---

## 6. Fuera de slice VS-01 (citado, no implementar)

| Familia | Nombres | Fuente | Cuándo |
|---|---|---|---|
| Financiamiento M13 | beneficiario, asesor, operador, financiador | ANX-01/ANX-08 | Fuera de VS-01 |
| Agentes IA | AI-01..AI-11 (AI-01 sí en S-006 como *agente*, no como `membership.role`) | ANX-09 | AI-01 = S-006/T-08; el resto no |
| Ámbitos IAM | Global · Ecosystem · Organization · Organizational Unit · Project · Object | DMR §15; VT-IAM-RF-006 | P-07 (`unit`) bloquea |
| Actores M01 genéricos | «admins DV», «admins institucionales», «académicos», «especialistas» | ANX-08 | No son enum de `membership.role` |
| Instrumentos públicos Ñuble | GORE, CORFO, SERCOTEC (y pares) | inquietud dueño 2026-09-01; C-13; P-26 | Son **organizaciones** (kind a destilar), no `membership.role`. No seed ni ids `gore`/`corfo`/`sercotec` hasta P-26 |

---

## 7. Contradicciones (no se edita `definicion/`)

- **C-11** — Paquete/C1 Brief: «Usuario empresarial» vs prototipo/`mem-db`: `representante_empresarial`. Destilado usa el segundo (dos fuentes de ejecución coinciden).
- **C-12** — DMR §16 ST = función, OR = org; prototipo etiqueta la org «Secretaría Técnica Ñuble» con rol `gestor_regional` y `admin:true`. Destilado separa las tres.
- **C-13** — Trazabilidad de fondos / gasto ineficiente (dueño) vs Need/Challenge (VS-01) vs financiador M13 (fuera de slice). No se inventan roles de instrumento.
- **C-14** — *Corregida L-065.* No era destil nuevo. El ingreso por industria ya está en C1 Brief L35 / este archivo T-00. Runtime grosero (cualquier membresía crea) = §2, no producto.

P-05 y P-26 no se contestan aquí.
