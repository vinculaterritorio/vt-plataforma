# Acta — Concilio M07 Oleada A (Prácticas y tesis)

Fecha: 2026-12-15  
Presidencia: agente constructor (sin opinar sobre decisiones ya firmadas)  
Núcleo: SPEC · CODE · REVIEW · CONTRA  
Especialistas: backend · frontend · bi · ui-ux · qa (CONTRA)

## Mandato

Implementar Oleada A: UI de asignación / seguimiento / cierre, puente
desafío-proyecto, endurecimientos de servicio. Decisiones del dueño ya firmadas:
D7, D13, D11, D1/I-30. Sin migraciones, sin RLS, sin abrir apply, sin producción.

## Veredicto

**APROBAR CON HALLAZGOS** (CONTRA objetó; objeciones adoptadas o documentadas).

## Opiniones (etapa 1, independientes)

| Rol | Dictamen |
|---|---|
| backend | Aprobar: validación de ancla y tutor en servicio; checkpoint 409 si no `en_curso`; listado con filtro. |
| frontend | Aprobar: pestañas Oportunidades/Asignaciones; lazy de postulaciones; D7 cierra sólo si org publicadora; ancla prefill. |
| bi | Aprobar sin métricas nuevas; small-N no aplica a este módulo en la oleada. |
| ui-ux | Aprobar con tokens existentes; sin literales de color; checklist DoD en componentes reusados. |
| qa (CONTRA) | Ver objeciones. |

## Objeciones del CONTRA (obligatorias)

1. **O1 — Verde falso del ciclo:** con `apply` en 403, un e2e que «postula» por API miente.  
   **Adopción:** el e2e y las pruebas HTTP siembran postulaciones por SQL y lo dicen en el propio spec / DESPUES.txt.

2. **O2 — D7 en API:** si la universidad puede cerrar por API, la UI sola no basta.  
   **Respuesta (dueño D7):** restringir sólo UI; no cambiar API. Queda medido B-3 = 200. Documentado.

3. **O3 — D13 «proyecto donde participa»:** bajo RLS de `project` (dueña), la org participante no ve el proyecto ajeno; el EXISTS del servicio no se ejercita.  
   **Adopción:** prueba I-9 mide propio vs ajeno; se declara NO MEDIDO el branch de participación hasta una migración (fuera de alcance).

4. **O4 — Bandeja:** no meter prácticas «por completar».  
   **Adopción:** comentario D11 en `bandeja.controller.ts`; cero queries nuevas a prácticas.

5. **O5 — Trinquete:** un test debe ponerse rojo si se rompe la regla.  
   **Adopción:** baseline B-1/B-2/B-4 + puente I-2/I-9 afirman 400/409; si el servicio vuelve a aceptar, fallan.

## Decisiones aplicadas (no se reabren)

| Id | Aplicación |
|---|---|
| D7 | UI: botón cerrar sólo si `organizationId` de la oportunidad = org activa. API sin cambio (B-3=200). |
| D13 | Servicio valida desafío propio o proyecto visible (propio bajo RLS); UI lista anclas elegibles. |
| D11 | Bandeja sin prácticas. |
| D1/I-30 | `apply` sigue 403; sin rol estudiante. |

## Evidencia

`gobernanza/evidencia/m07-oleada-a/` (ANTES.txt, DESPUES.txt, logs, huella RLS).  
Conciliación C-22 en `gobernanza/CONCILIACIONES.md`.

## Qué queda fuera

- Abrir postulación (D1).  
- Rama RLS de participación en proyecto (migración).  
- `pnpm gate` / e2e completo en este entorno (NO MEDIDO; ver DESPUES.txt).  
- Despliegue / producción (prohibidos).
