# M07 UX e integración — reporte de entrega

**Fecha:** 16-12-2026  
**Rama:** `cursor/m07-ux-integracion-8dac`  
**Criterios que mandan:** Cristóbal 11:31 (orden/flujo) + 11:37 (un solo estándar; coherencia).  
**Estándar escrito:** `specs/001-vs01-ui/design/ESTANDAR_PRESENTACION.md`  
**Hoja compartida:** `apps/web/src/components/NeedsList.module.css` (Necesidades · Proyectos · Desafíos · Convenios · Procesos · **Prácticas**)  
**Cifras compartidas:** `apps/web/src/components/ResumenCifras.tsx`

---

## Estándar (resumen)

| Elemento | Componente / token | En /internships |
|---|---|---|
| Encabezado | `PageHeader` | Igual |
| Acción principal | `BloqueAlta` / `Button` `@vt/ui` bajo la lista | Igual (alta no encima) |
| Pestañas / sección | `SegmentedFilter` + `.filtros` | Igual |
| Tabla | `.table` de `NeedsList.module.css` + `CabeceraOrdenable` | Igual |
| Badges | `components/Badge` (mismo que Needs) | Igual |
| Formularios | `Input`/`Select`/`Textarea`/`Checkbox` `@vt/ui` | Igual |
| Cifras | `ResumenCifras` (tokens semánticos) | Igual patrón compacto |
| Vacío | `EmptyState` `@vt/ui` | Igual |
| Móvil | reglas stacked de `NeedsList.module.css` | Igual |
| Informe / plantilla | panel con borde/surface del sistema; propuesta IA con `--vt-sem-ai-*` | Específico de dominio, misma cáscara |

Orden de lectura: PageHeader → ResumenCifras → SegmentedFilter → lista/tabla → detalle → BloqueAlta.

### Pestañas por rol

- **Universidad:** Oferta → Estudiantes → Oportunidades → Asignaciones → Plantillas  
- **Empresa:** Oportunidades → Asignaciones → Oferta (lectura)  
- Deep link `?oportunidad=` fuerza Oportunidades.

---

## Tabla de comparación visual (/internships vs referencia)

| Elemento | Referencia | /internships | ¿Iguales? |
|---|---|---|---|
| PageHeader (org + título + bajada) | Necesidades | Prácticas y tesis | **Sí** |
| SegmentedFilter | Necesidades (estado/territorio) | Secciones M07 | **Sí** (mismo `@vt/ui`) |
| Tabla (surface, thead, hover, stacked 390) | NeedsList.module.css | Misma hoja `.table` | **Sí** |
| Cabeceras ordenables | Needs / Proyectos | Oportunidades | **Sí** |
| Badge de estado | Needs (Borrador/…) | Publicada / Plazo cerrado / Borrador | **Sí** (mismo componente) |
| Botón primario | Needs / alta | Postular / Guardar / Declarar | **Sí** (`@vt/ui` Button) |
| EmptyState | Needs / Proyectos | Oferta / Asignaciones / Plantillas | **Sí** |
| Cifras / dashboard | Indicadores (tabla); strip nuevo `ResumenCifras` | Dashboard M07 vía ResumenCifras | **Sí** en tokens; Indicadores sigue en tabla (deuda abajo) |
| Formularios de alta | BloqueAlta / needs/new | BloqueAlta debajo | **Sí** |
| Fechas DD-MM-AAAA | Needs / Proyectos | Plazo / seguimiento | **Sí** (`fechaDeCalendario`) |
| Móvil 390 | Needs stacked | Oportunidades + Oferta | **Sí** |

Capturas lado a lado: `gobernanza/evidencia/m07-ux-integracion/comparacion/needs-vs-oportunidades-*.png`, `needs-vs-oferta-escritorio.png`, `projects-vs-asignaciones-escritorio.png`, `challenges-vs-plantillas-escritorio.png`.

### Antes / después de módulos de referencia

El cambio compartido en `NeedsList.module.css` fue **solo documentación en cabecera** (sin reglas visuales nuevas). `ResumenCifras` es componente nuevo consumido hoy por M07. Por tanto Necesidades, Proyectos, Desafíos, Mi trabajo, Indicadores y Cifras del territorio **no cambian de apariencia** en esta PR.

- Antes = después (referencia): `antes-estandar/` ≡ `despues-estandar/` para esas pantallas (capturadas juntas el 16-12).
- Después M07: `despues-estandar/internships-*.png`.

---

## Deuda de uniformidad (sin rediseñar aquí)

| Módulo | Hallazgo | Evidencia |
|---|---|---|
| Indicadores / Cifras | Tabla de indicadores; no usan aún `ResumenCifras` | `despues-estandar/indicators-escritorio.png`, `territorio-cifras-escritorio.png` |
| Mi trabajo | Sin enlace a prácticas en curso | `despues-estandar/mi-trabajo-escritorio.png` |
| Badge `@vt/ui` vs `components/Badge` | Dos implementaciones en el monorepo; las listas de tenant usan la local | Anotado en ESTANDAR_PRESENTACION.md |
| `/admin/practicas` | UI de plataforma (#477), fuera de alcance | — |
| Listas de oferta/estudiantes M07 | Usan lista vertical propia (no tabla); mismo tipografía/meta que filas de trabajo | Aceptable como densidad de sección; candidatas a tabla si crecen |

---

## Mediciones

| Prueba | Resultado | Nota |
|---|---|---|
| `CI=1 pnpm e2e` m07-recorrido + oleada-b + ciclo-dos-partes + practicas (chromium) | **11/11 passed** (×2) | SegmentedFilter + estándar compartido |
| `InternshipsList` unit | **17/17** | |
| `contrato-openapi` | **3/3** | `DISTANCIA_MAXIMA=8` |
| `practicas-politicas-http` | **2/2** | GET/PATCH validados; `VALIDADAS=240` |
| `pnpm gate` | *re-corrida tras OpenAPI M07 + 0141* | Distancia=8; VALIDADAS=244; PostulacionCerrada; SQL canal C |
| `practicas-frameworks-http` | **2/2** | Marcos + register-taken-student |
| `practicas-http` + contrato + cobertura + aceptación | **pasan** (medido 16-12) | Arnés B4 con marca `b4-ia …` |
| Migración **0137** | Dependencia de main | UI tenant no edita políticas; `leerPoliticas` / apply univ **sí** requieren la fila |
| Migraciones **0138–0141** | Absorbidas de `origin/main` | Marco, horas, trayectoria, canales C/A; SQL 314-B7/C19 = LEGÍTIMO canal C |

---

## OpenAPI

Declarados `GET`/`PATCH` `/admin/practicas/politicas` + schema `InternshipPolicy`. Distancia **8** (no aflojar).

---

## Evidencia (rutas)

- Estándar: `specs/001-vs01-ui/design/ESTANDAR_PRESENTACION.md`
- Después (referencia + M07): `gobernanza/evidencia/m07-ux-integracion/despues-estandar/`
- Comparación: `gobernanza/evidencia/m07-ux-integracion/comparacion/`
- Recorrido e2e previo: `despues/` (ciclo funcional)
- Antes auditoría: `antes/`

---

## Alcance respetado

Sin migraciones propias (sí absorbidas 0138–0141 de main) · sin force-push · sin merge a main ni despliegue · autor VinculaTerritorio · fuera: #477 UI admin, PR #471, `definicion/`.
