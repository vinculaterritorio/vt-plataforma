# Plan de trabajo — octubre 2026

Fuente de verdad del avance: el Project nº 1 de `vinculaterritorio` y los hitos del repositorio. Este fichero es el resumen con el que se armó (01-10-2026, L-172).

## Premisa descartada

Una orden externa pedía cerrar una brecha de «68 endpoints servidos frente a 211 contratados». Medido el 01-10-2026 leyendo el contrato y los controladores: **212 operaciones contratadas y 212 servidas**. El único desfase real es `GET /auth/login/google` (#287). No se abrieron issues por esa brecha.

## Sprints (hitos de GitHub)

| Sprint | Cierre | Foco | Issues |
|---|---|---|---|
| 1 | 08-10-2026 | Asistente real en el flujo de necesidades | #291 #292 #293 #294 #295 #299 |
| 2 | 15-10-2026 | Modelo y datos territoriales confiables | #298 #296 #297 #283 #281 #282 #300 #287 |
| 3 | 22-10-2026 | Entorno, despliegue y verificación que no mienten | #290 #301 #302 #242 #67 #243 #238 |
| 4 | 29-10-2026 | Experiencia y accesibilidad de formularios | #270 #272 #273 #274 #276 #277 #279 #280 #289 #303 |

## Épicas e historias de usuario

Cada épica es una issue con sus historias («como… quiero… para…»), cada historia enlazada a su issue, y un criterio de terminado medible.

| Épica | Qué resuelve |
|---|---|
| #304 EP-1 · Asistente de IA dentro del flujo de necesidades | Que ayude a quien escribe y a quien revisa, con proveedor real y con rastro |
| #305 EP-2 · Cuentas, roles y acceso reales | Que una persona real tenga sus contextos por un procedimiento repetible |
| #306 EP-3 · Modelo y datos territoriales confiables | Veredicto del modelo real y territorio con código de comuna |
| #307 EP-4 · Entorno, despliegue y verificación que no mienten | Que «listo», «verde» y «desplegado» signifiquen lo que dicen |
| #308 EP-5 · Experiencia y accesibilidad de formularios | Reparos de formularios y del sistema visual |

## Cómo se ordenó

Primero lo que expone datos o muestra algo falso (#291, #292), después lo que el dueño pidió ver funcionando (#293, #294, #295), luego lo que impide confiar en las cifras (sprint 2), el entorno (sprint 3) y el pulido (sprint 4). Las decisiones del dueño no se planifican como trabajo: bloquean lo que depende de ellas y siguen en su hito de decisiones.

## Reglas del plan

- Sin datos simulados ni fijos fuera de las pruebas (orden del dueño, 01-10-2026; #292, #297).
- Una sola sesión corriendo suites a la vez; `pnpm e2e` se acuerda con el dueño porque detiene la aplicación local.
- Una issue se cierra con `## Evidencia`: medición antes y después, y lo que quedó sin medir.
