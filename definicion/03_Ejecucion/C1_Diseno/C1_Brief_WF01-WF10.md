# C1-A — Brief de materialización en Figma · WF-01 a WF-10 (VS-01)

**Rol conductor:** Lead Product Designer / UX Architect · **Apoyo:** Service Designer, PM, IAM Architect, Accessibility, Security, Tech Lead, QA
**Fuente rectora:** PAQUETE COORDINADO DE ARRANQUE.docx §III (especificación completa de cada wireframe). Este brief organiza la ejecución; ante cualquier diferencia, manda el Paquete y el DMR.
**Alcance estricto:** sólo el recorrido VS-01. Áreas futuras pueden aparecer como "próximamente", nunca como funcionalidad falsamente operativa. Nada fuera del DMR (condición de Gate B5).

## Estructura de archivo Figma sugerida

```
VinculaTerritorio — VS-01
├── 00 Fundaciones (tokens: color, tipografía, espaciado, grid)
├── 01 Design System (20 componentes × 8 estados)
├── 02 Flujos WF-01..WF-10 (desktop 1280 + móvil 375)
├── 03 Prototipo navegable (recorrido completo)
└── 04 Especificación para handoff (anotaciones de estados, permisos, errores)
```

## Wireframes y criterios de cierre

| WF | Pantalla | Claves de diseño (resumen; detalle en Paquete §III.5) | Trazabilidad |
|----|----------|------------------------------------------------------|--------------|
| WF-01 | Login | No exponer complejidad Auth0; estados de error y sesión expirada; navegación por teclado | VT-VER-UX-IAM-001 |
| WF-02 | Selección de contexto | Membresías activas solamente; último contexto usado; autoselección si hay una sola (contexto siempre visible); seleccionar contexto activa permisos ya autorizados, no otorga nuevos | VT-UX-CTX-001 · VT-UX-CTX-002 · VT-IAM-RF-011 |
| WF-03 | Inicio / Mi trabajo | Contexto activo siempre visible; accesos rápidos "Registrar necesidad" y "Continuar borrador"; no mostrar áreas sin permiso | VT-UX-IAM-001 · VT-VER-M01 |
| WF-04 | Lista de necesidades y desafíos | Filtros Necesidades/Desafíos; búsqueda; empty state con CTA "Registrar primera necesidad" | VT-M03-RF-001 |
| WF-05 | Nueva necesidad | Formulario progresivo; organización derivada del contexto; visibilidad privada por defecto; guardar ≠ publicar; no re-pedir datos existentes | VT-M03-RF-001 · VT-UX-FRM-002 |
| WF-06 | Asistencia IA | Panel contextual, no chat genérico; diferenciar Información original / Sugerencia IA; acciones aplicar–editar–descartar; nada se incorpora silenciosamente; usable sin IA; indisponibilidad de IA no impide guardar | VT-AI-01-001 · VT-AI-01-003 · VT-AI-IAM-001 |
| WF-07 | Detalle de necesidad | Estado Borrador; descripción original vs estructura resultante; acciones editar / IA / convertir a desafío / archivar (si autorizado) | VT-M03-RF-001 |
| WF-08 | Convertir Need → Challenge | Stepper de 7 pasos (Problema, Objetivo, Alcance, Actores, Territorio, Confidencialidad, Revisión); reutiliza lo ingresado; la Need original no se elimina; relación Need→Challenge trazable | VT-M03-RF-002 |
| WF-09 | Detalle del desafío (borrador) | Need de origen visible; indicación clara de "no publicado"; envío a revisión como funcionalidad próxima | VT-M03-RF-002 · VT-M03-RF-003 |
| WF-10 | Historial y trazabilidad | Vista de negocio (no logs técnicos): creación, IA usada, sugerencias aplicadas/descartadas, conversión, cambios, actor, fecha | VT-SEC-AUD-001 · VT-VER-SEC-IAM-006 |

## Perfiles a cubrir en el prototipo

1. **Usuario empresarial** — registra necesidad por su empresa.
2. **Gestor institucional** — registra/estructura desde una universidad u otra institución.
3. **Secretaría Técnica** — contexto y home inicial (la bandeja de admisibilidad es del siguiente incremento).
4. **Usuario con múltiples membresías** — caso crítico del selector de contexto (ej.: académico UnACh + Secretaría Técnica Ñuble).

## Design System inicial — 20 componentes obligatorios

Button · Input · Textarea · Select · Combobox · Checkbox · Status Badge · Context Selector · Stepper · Card · Table/List · Empty State · Alert · Toast · Modal · Drawer · AI Suggestion Panel · Timeline · Loading/Skeleton · Error State · Permission State

Cada componente con 8 estados: normal, hover, focus, disabled, loading, error, responsive, accesibilidad.

## Responsive

- **Móvil (375):** login, selección de contexto, Mi trabajo, registrar necesidad, usar IA, guardar borrador, consultar desafío.
- **Escritorio (1280):** panel lateral, formulario + IA en paralelo, timeline, navegación completa.

## Accesibilidad

Referencia AA (A4-OI-022 en validación normativa). Mínimos VS-01: operación completa por teclado, foco visible, contraste AA, etiquetas de formularios, mensajes de error comprensibles, sin información transmitida sólo por color.

## Checklist de Gate C1-A — Core UX Ready

- [ ] WF-01..WF-10 definidos en Figma (desktop + móvil)
- [ ] Prototipo navegable de recorrido completo
- [ ] Design System con los 20 componentes y sus estados
- [ ] Selector de contexto revisado con IAM Architect
- [ ] Sin funcionalidades fuera del DMR (revisión Product)
- [ ] Revisión UX/Security/Accessibility sin bloqueos (acta)

## Calendario (del Paquete §II)

Día 1 roles/navegación/contexto · Día 2 WF-01..03 · Día 3 WF-04..05 · Día 4 WF-06 + UX de IA · Día 5 WF-07..08 · Día 6 WF-09..10 · Día 7 responsive+accesibilidad · Día 8 prototipo navegable · Día 9 revisión UX/Product/Security · Día 10 Gate C1-A.

**Dependencia externa:** workspace y licencias Figma bajo cuenta controlada por Digital Ventures (pregunta bloqueante P-04/P-02 del registro de gobernanza).
