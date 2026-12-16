# M07 UX e integración — reporte (ampliación Cristóbal 16-12)

**Fecha:** 16-12-2026  
**Rama:** `cursor/m07-ux-integracion-8dac`  
**Hash publicado:** `4b0be1c1`  
**Alcance:** a11y SegmentedFilter · prosa IA · marca e2e · fallos e2e compartidos · estándar en módulos · cobertura funciones. Sin merge / sin despliegue / sin migraciones (0138 intacta).

---

## 1. Accesibilidad — anillo de foco SegmentedFilter

`.grupo .segmento.segmento { box-shadow: none }` pisaba `.vt-focus-inset:focus-visible`. Se restauró el anillo inset en `:focus-visible` (y con `aria-pressed`).

## 2. Prosa IA (mock local)

- No atribuye a la estudiante hechos de terceros (`[persona:N]`, visita de tutora).
- Aprendizajes reformula (sin eco literal ni `::`).
- Evaluación sin «cumplidor y sostenido» inventado ni volcado de seguimientos.
- Cestas exclusivas entre secciones.
- Pruebas nuevas para los cuatro defectos medidos.

## 3. `marca()` única

Sufijo `Date.now().toString(36)` + secuencia por proceso (evita colisión en el mismo segundo).

## 4. E2e — diagnósticos y correcciones

| Fallo | Causa | Acción |
|---|---|---|
| contexto-y-fichas, tardías, gestor-institucional, auto-activate | Specs con nombre viejo sin `· tipo` (#469) | Actualizados a `getRoleWithKindLabel` |
| pantallas:231 | Carla tiene 2 membresías | Usa Rodrigo (1) |
| red 403 / 0 regiones | Universidad sin `regional.analytics.view` | Ignora 403 esperado; mapa con `mariaRegional` |
| alerta Descartar | Postulaciones lazy tras expandir | Abre «Ver detalle» antes |
| alerta Proponer | Mock devolvía `[]` a `/audit/.../times`; `tiempos.tramos.length` tumbaba la ficha (#421) | Mock con `{ cicloHoras, tramos: [] }` + guarda en ChallengeLifecycle |
| Playwright msedge | Sin Edge en Linux | Canal configurable / Chromium en CI |

## 5. Estándar — pantallas tocadas

| Pantalla | Cambio |
|---|---|
| Proyectos | `SegmentedFilter` Estado + buscar |
| Desafíos | `PageHeader` + acción en encabezado |
| Convenios | Alta plegada (`+ Nuevo convenio`) |
| Capacidades | `SegmentedFilter` (sujeto, validación, alcance); taxonomía Select |
| Formación | Alta de brecha/grupo/oferta plegada (`BloqueAlta`) |
| Financiamiento | Título «Financiamiento»; tabla NeedsList; org; «Viendo sólo…» enlace |
| Cifras de operación | `PageHeader`; sin códigos `M-03` en UI |
| Membresías | `PageHeader`; panel neutro; `Badge` local |
| Conocimiento | Buscar sin botón; alta plegada |
| Organizaciones | Buscar en vivo (sin botón) |
| Estructura | `PageHeader`; alta plegada; `EmptyState` |
| Red | `ResumenCifras`; título «El territorio» ahora no se parte a 390 |
| Canal validación | Cola en tabla NeedsList; fechas con `fechaDeCalendario` + `.date` |
| Candidatas | `EmptyState` con ícono |
| Cuenta | `PageHeader` |
| Admin prácticas | `PageHeader`; `Checkbox` `@vt/ui` (sin estilos inline) |
| Mi trabajo | Enlace a prácticas en curso |
| Prácticas (tabs) | `.filtrosUnaFila`: una fila con scroll a 390 |
| Badge transversal | MembershipsTable, CifrasDelTerritorio, admin → Badge local |
| SegmentedFilter a11y | Anillo focus restaurado |

| Admin (hub, dashboard, users, memberships, orgs, seguridad, indicadores) | `PageHeader` |
| Fichas proyecto / desafío / organización | `PageHeader` |

## 6. Cobertura e2e

- Nuevo `plataforma-funciones.spec.ts`: `/procesos`, `/territorio/cifras`, canal, admin.
- Specs fuera de suite justificados en `playwright.config.ts` (OAuth real, supersedidos, design-system).
- M08 e2e abre el alta plegada antes de rellenar.

## 7. Guiones

`check-migraciones-rls` / 0138: no tocado (falla también en main).

## 8. Resultados de corrida

Ver `/opt/cursor/artifacts/e2e-completo-CI.log`. Cifras finales al cerrar la entrega.
