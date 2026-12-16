# M07 «Prácticas y tesis» — Diseño de la Oleada B (pedido original del dueño)

**Estado:** FIRMADO por el dueño (Cristóbal Herrera) el 15-12-2026 (America/Santiago).
D14–D26 tal como se recomiendan en este documento (D14 = opción A: la universidad
postula a nombre de su estudiante inscrita con consentimiento).
**Registro:** `gobernanza/DECISIONES_DUENO_2026-12-15.md` · acta
`gobernanza/gates/CONCILIO_2026-12-15_ACTA_M07_OLEADA_B.md` · LEDGER L-257 ·
supuestos [S] medidos en `gobernanza/evidencia/m07-oleada-b/b0/SUPUESTOS_MEDIDOS.md`.
**Autor del diseño (sólo lectura):** G. **Base al firmar:** `main` `470e6e15`
(Oleada A ya integrada); 114 migraciones, última `0127`.

Leyenda: **[V]** verificado en el repo · **[S]** supuesto (medidos en B0).

---

## 0. Resumen en una página

El pedido original tiene cinco piezas. La Oleada A (en `main`, L-256) sólo expone
lo que ya estaba modelado: asignación, seguimiento, cierre y anclaje a desafío o
proyecto. **No avanza** carreras, disponibilidad, plantillas, rúbricas, IA ni
quién postula. La Oleada B las construye en cinco fases, cada una en su propio PR:

| Fase | Qué entrega | Migraciones | Tamaño |
|---|---|---|---|
| **B0** | Firmas (D14–D26), acta y LEDGER | 0 | S |
| **B1** | Oferta universitaria: carreras, cupos, áreas, oportunidades dirigidas | 0128–0129 | M |
| **B2** | Quién postula (opción A): inscripción con consentimiento; reabre I-30 | 0130–0131 | L |
| **B3** | Plantillas y rúbricas versionadas; informes firmados | 0132–0133 | L |
| **B4** | IA borrador de informe (editable, firmado por persona) | 0134 (si D23 lo exige) | M |
| **B5** | Puente empresa↔universidad (desafíos, matching, proyectos) | 0 o mínima | S–M |

**Recomendación central (D14, FIRMADA):** postula **la universidad a nombre de
su estudiante** (opción A), con inscripción y consentimiento. El rol `estudiante`
(opción B) queda descartado mientras la RLS sea por organización.

Con B1+B2 el ciclo funciona **sin semillas SQL** para postular: oferta →
oportunidad → postulación → selección → asignación → seguimiento → cierre.

---

## 1. Brecha (resumen)

1. Áreas de empresa / disciplinares → B1 (`host_area`, `unit_id`, taxonomía).
2. Disponibilidad de estudiantes y carreras → B1 (`academic_program`, `internship_supply`).
3. Postulación cerrada 403 (I-30/D1) → B2 (opción A).
4. Plantillas, rúbricas, informes, IA → B3/B4.
5. Colaboración empresa↔universidad → B5 (amplía D13).

---

## 2. Principios

1. Regla en el motor: ENABLE + FORCE RLS; sin DELETE salvo justificación; sin
   SECURITY DEFINER / BYPASSRLS / `USING (true)`.
2. Tenant dentro de la FK: `(id, organization_id)` compuesto.
3. Cada parte su transición (patrón 0111); sello = `vt_current_identity()`.
4. Tipo de organización manda (`0085`); tablas de oferta/plantillas exigen
   `universidad` vía `vt_organizacion_es_universidad()` (patrón 0120, INVOKER [V]).
5. Nombres de migración en castellano; cabecera QUÉ HABÍA / CÓMO SE CIERRA / …
6. Cero menús nuevos: pestañas en `/internships`.
7. Producción sólo con orden del dueño (runbook [V]).

---

## 3. Modelo de datos

### 3.1 Vista general

```
organization (universidad)
 ├─ academic_program (B1)
 │   └─ internship_supply (B1)
 ├─ student_enrollment (B2)
 └─ internship_report_template (B3) …

organization (empresa)
 └─ internship_opportunity + host_area, unit_id (B1)
     ├─ internship_opportunity_program (B1)
     ├─ internship_opportunity_area (B1)
     └─ internship_application (existente; inmutable 0111)
         ← exige student_enrollment vía función redefinida (B2)
```

**Importante:** `internship_application` **no recibe columnas nuevas** (cable
trampa 0111). El vínculo va por `student_enrollment` y por redefinir
`vt_internship_application_cada_parte()` en 0131.

### 3.2 Migración 0128 — carreras

Tabla `academic_program`: `organization_id`, `unit_id` opcional (FK compuesta a
`unit`), `name`, `level` ∈ {tecnico,profesional,postgrado}, `campus`,
`taxonomy_id` → `capability_taxonomy`, `status` ∈ {activa,archivada}.
Único por `(organization_id, lower(name), campus)`.
Disparador `vt_organizacion_es_universidad()`. RLS FORCE: propia + SELECT de
activas del ecosistema. GRANT SELECT, INSERT, UPDATE a `vt_app_runtime`. Sin DELETE.

### 3.3 Migración 0129 — cupos, áreas, dirigidas

- `internship_supply`: cupos en rango (`students_min`/`students_max`), `period`
  `^[0-9]{4}(-[12])?$`, `kinds[]`, `visibility`, `status` borrador|publicada|cerrada
  con sello de publicación. RLS: propia + SELECT publicadas ecosistema.
- `internship_opportunity`: columnas `host_area`, `unit_id`; UNIQUE `(id, organization_id)`.
  **No choca con 0111** ([S2] medido: 0111 no fija columnas de opportunity).
- `internship_opportunity_program` y `internship_opportunity_area` (N:M). DELETE
  permitido (clasificación). Cambiar lista de oportunidad **publicada** → 409 en
  servicio ([S] resuelto en B0: servicio, no disparador).

### 3.4 Migraciones 0130–0131 — inscripción y postulación (B2)

- `student_enrollment`: persona + carrera + período; consentimiento con sello;
  `consent_evidence_file_id uuid` **sin FK** (ajuste mínimo: file_asset no admite
  subject `student_enrollment` sin tocar 0107); `is_minor` CHECK false; sin DELETE.
  RLS: propia universidad; SELECT de contraparte sólo si hay postulación a su
  oportunidad (API proyecta carrera/período, no nombre hasta seleccionar).
- `0131`: `CREATE OR REPLACE` de `vt_internship_application_cada_parte()` — mismo
  disparador — exige en INSERT inscripción `disponible` con consentimiento de la
  universidad postulante. **Actualiza el md5 del cable** (hash vivo al firmar:
  `c54374474dd4822ba0365e3ccfdc9474`).
- API: cuerpo `{ enrollmentId, motivation }`; se retira `PostulacionCerrada` **sólo**
  si `organization.kind = 'universidad'`; resto 403. `applicantPersonId` → 400 (#364).

DDL íntegro de referencia: el texto firmado del encargo (secciones 3.2–3.4 del
diseño original). Las migraciones en el árbol deben seguir ese DDL, con los
ajustes mínimos de `SUPUESTOS_MEDIDOS.md`.

### 3.5–3.7 B3/B4 (firmadas, no construidas en esta tanda)

Plantillas versionadas (0132), informes firmados y nota oficial de la universidad
(0133), IA borrador bajo AI-06 interino (0134 / D23-a). Ver decisiones D-20…D-23.

---

## 4. Quién postula (D14 FIRMADA = A)

| | A (firmada) | B (descartada) | C (siguiente) |
|---|---|---|---|
| Qué | Universidad postula con `enrollmentId` | Rol estudiante con membresía | A + identidad acotada sin membresía |
| Seguridad | Superficie mínima | Riesgo alto (RLS por org) | Bajo si no es membresía |

---

## 5. API y UI

### Endpoints B1

- `GET/POST /internships/programs`, `PATCH …/{id}`, `POST …/actions/archive`
- `GET/POST /internships/supply`, `PATCH …/{id}`, `POST …/actions/publish|close`
- `PUT /internships/opportunities/{id}/programs` y `…/areas` (409 si publicada)
- `GET /internships/opportunities?programId=`

### Endpoints B2

- `GET/POST /internships/students`, `POST …/actions/record-consent|withdraw`
- `POST /internships/opportunities/{id}/applications` reabierta (`enrollmentId`)
- `POST /internships/applications/{id}/actions/withdraw`

Policies nuevas: `internship.supply.manage`, `internship.students.manage`
(y en B3: templates/reports). Documentar en OpenAPI y `@vt/contracts`.

### Pantallas

Pestañas en `/internships` (cero menús nuevos): Oportunidades | Oferta
universitaria | Estudiantes (sólo univ.) | Prácticas en curso | Plantillas (B3).

---

## 6–7. IA y puente colaborativo

Firmados (D23, D24). Fuera del alcance de construcción de B0–B2.
`collaboration_invitation` **no** admite origen práctica sin migración ([S6]);
B5 usará D24-c o ampliará 0014.

---

## 8. Decisiones D14–D26

Ver tabla completa en `gobernanza/DECISIONES_DUENO_2026-12-15.md` (D-14 … D-26).
Se mantienen D7, D10, D11.

---

## 9. Riesgos (vigentes para B1/B2)

R1 cable 0111 · R2 datos personales · R3 cupos chicos → rango · R6 proyección API
· R7 merge vs migración (merge sólo con orden) · R9 sin cuenta de estudiante.

---

## 10. Criterios de aceptación B0–B2

### B0
D14–D26 firmadas; propuesta en `gobernanza/propuestas/`; acta; LEDGER; supuestos medidos.

### B1
1. Universidad crea/edita/archiva carreras; empresa 403/23514.
2. Cupos en rango; ajenos ven rango publicado; 0 filas borrador/privadas.
3. Empresa dirige a carreras/áreas; universidad filtra «dirigidas a mis carreras».
4. Cambiar carreras de publicada → 409.
5. FK cruzada supply/program ajeno → 23503.
RLS SQL + HTTP ANTES/DESPUÉS + e2e (crear carreras/cupos; dirigir oferta; área).

### B2
1. Inscribe con consentimiento y postula → 201.
2. Sin consentimiento / retirada → 409 o 42501.
3. Inscripción ajena → 404.
4. Empresa postula → 403.
5. `applicantPersonId` → 400.
6. Nombre oculto hasta seleccionar (I-30 lectura).
7. Ciclo e2e completo **sin SQL** de postulación.
RLS + HTTP ANTES/DESPUÉS + e2e.

Evidencia: `gobernanza/evidencia/m07-oleada-b/<fase>/`.

---

## 11. Estimación

B0 S · B1 M · B2 L. Esta tanda: B0+B1+B2.

---

## 12. Supuestos

Medidos en `gobernanza/evidencia/m07-oleada-b/b0/SUPUESTOS_MEDIDOS.md`.

---

## Anexo — Evidencia leída al diseñar (15-12-2026)

`0019`, `0111`, `0001`, `0004`/`0063`, `0085`, `0038`, `0013`, `0036`, `0012`,
`0075`, `0089`, `0022`/`0024`, `0127`, `internships.controller.ts`,
`internship.service.ts`, `SideNav.tsx`, LEDGER L-219…L-256, Oleada A en main.
