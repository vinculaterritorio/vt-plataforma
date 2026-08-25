# A8 — Contratos IP/confidencialidad de terceros · Requisitos y registro de firmantes

**Condición del checklist:** A8, Gate de Gobernanza — `GOBERNANZA_GO-TO-CODE_Checklist.md`
**Decisión que la activa:** DA-09 (2026-08-24) — participarán terceros en VS-01
**Figura confirmada:** **freelancer individual** (persona natural contratada directamente por Digital Ventures; sin agencia interpuesta ni subcontratación)
**Ley aplicable:** **Chile** — Ley N° 17.336 de Propiedad Intelectual
**Owner:** Sponsor/Legal · **Estado:** 🔴 Pendiente de firma
**Naturaleza de este documento:** material de trabajo (DA-03). No es un contrato ni asesoría legal, y no sustituye la redacción ni el criterio de Legal: enumera lo que el gate exige acreditar y deja el registro donde se anota la evidencia. **Las referencias normativas de §2 bis son orientativas y deben verificarse contra el texto vigente** antes de usarse.

---

## 1. Por qué la figura elegida simplifica una cosa y complica otra

**Simplifica la cadena de titularidad.** Con un freelancer individual la cesión es directa —autor → Digital Ventures— y no hay que verificar que un empleador intermedio tenga a su vez los derechos de sus empleados. Un firmante, un contrato, un registro.

**Complica el supuesto de partida.** Un freelancer **no es un empleado**: la obra que produce no pertenece a quien la encarga por el solo hecho de pagarla. La titularidad tiene que constituirse expresamente en el contrato. Ésta es precisamente la razón de que A8 exista como condición de gate y no como trámite administrativo posterior.

**Ley aplicable: Chile** (confirmada 2026-08-24, DA-09). El marco de referencia es la **Ley N° 17.336 de Propiedad Intelectual**. Los tres efectos que condicionan la redacción se detallan en §2 bis.

---

## 2. Qué debe cubrir el contrato para que A8 pueda cerrarse

Requisitos de cobertura, no redacción. Legal decide cómo se articulan.

| # | Materia | Qué exige el gate |
|---|---|---|
| R1 | **Cesión de IP** | Transferencia a Digital Ventures de todos los derechos patrimoniales sobre lo producido, exclusiva, sin límite de plazo ni territorio, y sin depender de un pago posterior para perfeccionarse |
| R2 | **Alcance de la obra** | Explícitamente: código fuente, infraestructura como código, diseño y componentes UI, documentación y ADR, **prompts, configuraciones y evals de los agentes IA** del catálogo ANX-09. El proyecto produce artefactos que no son código, y una cláusula que sólo diga "software" los deja fuera |
| R3 | **Derechos morales** | Renuncia al ejercicio en la medida en que la ley aplicable lo permita; donde sean irrenunciables, compromiso de no ejercerlos de forma que impida a DV modificar, integrar o explotar la obra |
| R4 | **Obra preexistente y terceros** | Declaración de qué material propio previo incorpora, con licencia perpetua a favor de DV sobre ese material; y compromiso de no introducir código de terceros con licencias incompatibles sin autorización escrita |
| R5 | **Confidencialidad** | Sobre baseline, arquitectura, datos y credenciales. Vigencia que **sobreviva al término del contrato** — el plazo lo fija Legal, pero no puede expirar con la relación |
| R6 | **Datos personales** | La plataforma trata datos de organizaciones y personas del territorio: prohibición de extraer datos de los ambientes a equipos propios, y obligación de tratarlos sólo por instrucción de DV |
| R7 | **Credenciales y activos** | Nada se crea en cuentas personales del freelancer (regla dura E1-WP01, riesgo RA-01). Todo repositorio, proyecto cloud y tenant vive bajo las cuentas DV de A4–A7 |
| R8 | **Devolución y cese de acceso** | Al término: devolución o destrucción de copias locales y revocación de todos los accesos, con constancia |

---

## 2 bis. Efectos del derecho chileno sobre la redacción

Factores a contrastar por Legal contra el texto vigente de la ley. No son conclusiones jurídicas.

### a) El software encargado se presume cedido; lo demás no

La Ley 17.336 da a los **programas computacionales** un tratamiento especial: los producidos por encargo de un tercero se reputan cedidos a quien los encargó, salvo pacto escrito en contrario. Para el código, entonces, la posición de partida de DV es favorable incluso sin cláusula.

**El problema es todo lo que no es programa computacional.** Diseño y componentes UI, documentación, ADR, y de forma destacada los **prompts, configuraciones y evals de los agentes IA** (ANX-09) no encajan cómodamente en esa categoría, y para ellos rige la regla general: el autor conserva los derechos mientras no los ceda por escrito.

→ La enumeración exhaustiva de R2 deja de ser una precaución de estilo y pasa a ser el núcleo operativo de la cesión. Sin ella, DV podría terminar con el código y sin los artefactos que lo hacen funcionar.

### b) Los derechos morales no se pueden renunciar

En el derecho chileno el derecho moral es inalienable y es nulo el pacto en contrario. Una cláusula de renuncia —habitual en contratos de plantilla anglosajona— sería inválida.

→ R3 debe articularse como **compromiso de no ejercicio** en lo que impida a DV modificar, integrar o explotar la obra, no como renuncia. Conviene además pactar expresamente la facultad de modificar y de no acreditar autoría en la interfaz.

### c) La transferencia tiene formalidades propias

La ley sujeta la transferencia de derechos a formalidades de instrumento (escritura pública o instrumento privado ante notario) y contempla su inscripción en el Registro de Propiedad Intelectual dentro de plazo.

→ Firmar por correo electrónico o con firma simple puede no bastar para acreditar A8. Legal debe determinar la formalidad exacta y, si corresponde inscripción, el plazo entra en la secuencia §3 como paso posterior a la firma.

### d) Datos personales — cambio normativo en curso

Al tratamiento de datos de la plataforma le aplica la **Ley 19.628**, con la **Ley 21.719** —que crea la Agencia de Protección de Datos Personales y eleva sustancialmente las obligaciones— entrando en vigencia a fines de 2026, es decir dentro del horizonte de VS-01.

→ R6 conviene redactarlo contra el estándar nuevo, no el vigente al momento de firmar: un contrato que sólo satisfaga la 19.628 quedará corto durante la vida del proyecto. Legal debe confirmar la fecha exacta de entrada en vigencia.

### e) Fuera de A8, pero conviene saberlo

Un freelancer que trabaja con horario, supervisión y herramientas de DV puede quedar expuesto a recalificación como relación laboral bajo el Código del Trabajo. No es materia del gate y no lo incorporo a los requisitos, pero afecta cómo se estructura la relación y es mejor considerarlo al redactar que después.

---

## 3. Secuencia obligada

El orden no es preferencia administrativa: invertirlo hace que la condición no se pueda acreditar después.

1. **A4** — GitHub Organization creada bajo Digital Ventures.
2. **Legal** — contrato redactado cubriendo R1–R8, con la jurisdicción ya resuelta.
3. **Firma** — por el freelancer y por DV, fechada.
4. **Registro** — se completa la tabla §4 de este documento.
5. **Alta de acceso** — recién aquí se invita la cuenta a la Org, con el rol mínimo necesario y sujeta a CODEOWNERS y branch protection (E1 §WP02: sin push directo a `main`).
6. **A8 → 🟢** — con la evidencia referenciada en el checklist.

Si el acceso ocurre antes del paso 3, A8 no se recupera firmando después: quedaría código ya escrito bajo titularidad discutible, que es exactamente el riesgo RA-01 del Registro Día 0.

---

## 4. Registro de firmantes (evidencia del gate)

Se completa al firmar. Mientras tenga filas vacías, A8 permanece 🔴.

| # | Nombre completo | Identificación | Rol en VS-01 | Contrato (cesión IP + confidencialidad) | Fecha de firma | Fecha de alta en GitHub Org | Fecha de revocación |
|---|---|---|---|---|---|---|---|
| T-01 | _(pendiente)_ | _(pendiente)_ | _(pendiente)_ | _(pendiente)_ | _(pendiente)_ | _(pendiente)_ | — |

**Regla de mantenimiento:** una fila por tercero. Si más adelante se incorpora otro freelancer, se añade fila y se repite la secuencia §3 completa para esa persona; A8 vuelve a 🔴 hasta que su fila esté completa.

---

## 5. Pendientes de Sponsor/Legal

| # | Pendiente | Bloquea |
|---|---|---|
| L-01 | ~~Fijar ley aplicable~~ — **RESUELTO 2026-08-24: Chile.** Queda por fijar domicilio contractual y foro | Cerrado en lo esencial |
| L-05 | Determinar la formalidad de transferencia exigible (notarial / inscripción en el Registro de Propiedad Intelectual y su plazo) | Validez de la cesión; paso 4 de §3 |
| L-06 | Confirmar fecha de entrada en vigencia de la Ley 21.719 y redactar R6 contra ese estándar | R6 |
| L-02 | Identificar al freelancer y su rol concreto en VS-01 | Fila T-01 y dimensionamiento del acceso |
| L-03 | Definir vigencia de la confidencialidad post-contrato | R5 |
| L-04 | Redactar y emitir el contrato | Firma y, con ella, todo el paso 5 |
