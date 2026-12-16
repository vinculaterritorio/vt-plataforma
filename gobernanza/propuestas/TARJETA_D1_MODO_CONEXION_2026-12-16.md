# Tarjeta D1 — Modo de conexión institucional (M07)

**Pregunta al dueño:** ¿cómo se conecta Academia–Industria–Gobierno **sin** postulación directa del estudiante?

**Fuera de fase:** **A — Estudiante postula** con cuenta propia. Descartado por el pilar (16-12-2026).

| Modo | Quién actúa | Encaje con el pilar | Impacto en código | Reversa |
|---|---|---|---|---|
| **B — Universidad registra** *(recomendado)* | `gestor_institucional` postula a nombre de una persona de su org (`enrollmentId` + consentimiento) | Academia intermedia el vínculo | Abrir `apply` sólo a `universidad`; reutiliza `internship_application`; D3 (#364) | Restaurar guarda I-30 (403 a todos) |
| **C — Empresa registra al elegido** | `representante_empresarial` da de alta a la persona ya seleccionada fuera de plataforma | Industria lidera; academia acompaña después | Alta directa a `seleccionada`/`assignment`; sin marketplace de postulaciones | Retirar endpoint de alta directa |
| **D — Interés institucional sin PII** | Universidad o GORE manifiesta interés agregado | Encaja con GORE / privacidad Ñuble | Nueva entidad «interés» sin `person`; no alimenta assignment hasta B o C | Drop de la entidad |
| **E — Oferta académica → demanda** (Oleada B oferta) | Universidad publica carreras/cupos; empresa publica oportunidad dirigida | Academia+industria sin login estudiante | Migraciones `academic_program` / `internship_supply`; `apply` sigue 403 | Retirar pestaña oferta / no usar tablas |

## Recomendación

**Modo B**, porque:

1. Respeta el pilar (academia intermedia).
2. Reutiliza tablas ya en prod.
3. Desbloquea selección → asignación → cierre reales sin rol `estudiante` (D2 aparcado).
4. El puente a desafíos/proyectos ya existe en `470e6e15`.

**Modo E** como paralelo o siguiente si B se atrasa: valor visible sin tocar I-30.

## Dependencias explícitas de B

| Decisión | Contenido | Estado al abrir Issue 0 |
|---|---|---|
| **D3** (#364) | Consentimiento / pertenencia; cuerpo `enrollmentId` (nunca `applicantPersonId` suelto) | Requerido para B; ya modelado en Oleada B (`student_enrollment`) en `main` |
| **D7** | Cerrar asignación sólo publicador | UI sí en prod; **API pendiente** → Issue 2+ si B se firma |

## Firma

Elige **una** letra: **B** · **C** · **D** · **E**

Firma del dueño (fecha / letra): _______________________
