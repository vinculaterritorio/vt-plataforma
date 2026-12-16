# M07 UX e integración — reporte (revisión sobre `55eaed84`)

**Fecha:** 16-12-2026  
**Rama:** `cursor/m07-ux-integracion-8dac`  
**Alcance:** 7 puntos de la revisión de Cristóbal. Sin merge / sin despliegue / sin migraciones nuevas ni edición de selladas.

---

## 1. Propuesta de IA

- Mock (`borrador-informe-mock.ts`): prosa distinta por sección, mayúscula inicial, Asistencia habla de **horas** y no repite el Resumen. Deja marcadores `[persona]`/`[organización]`.
- Servicio: tras la respuesta del modelo, `rematerializarMarcadores` sustituye esos marcadores por los nombres del tenant (persona de la práctica + `legal_name` de la org del contexto). `sinIdentidades` sigue anonimizando **hacia** el proveedor.
- `esBorradorUsable` / `mapearSugerenciasABorradores` quedan como filtro único en API (el front no lo duplicaba).
- Prueba con respuesta realista que trae marcadores: `informes-ia.service.test.ts`.

**Proveedor real:** no se probó. El entorno local tiene `AI_PROVIDER=mock`. La captura usa el arnés mock + rematerialización.

**Capturas:** `despues/b4-borrador-ia.png`, `despues/b4-borrador-ia-390.png` (propuesta con «Camila Soto Rojas» / «Universidad Adventista de Chile»).

## 2. Informe firmado

- Si ya hay informe **final firmado** de la propia organización y no hay borrador, el botón pasa a **«Ver informe firmado»** y abre el editor en lectura (no crea borrador nuevo).
- Aviso de nuevo borrador: sin título de plantilla entre paréntesis.

**Capturas:** `despues/b3-informe-firmado-lectura.png`, `…-390.png`; formulario editable `b3-formulario-informe(-390).png`.

## 3. Evidencia / nombres

- Semilla de captura renombra personas (`Camila Soto Rojas`), oportunidades (`Práctica profesional en laboratorio de suelos`) y plantillas (`Informe final de práctica · universidad`…), apagando sólo en transacción el disparador de vigencia inmutable.
- Indicador «N» de Next.js: oculto en capturas con CSS inyectado (sin cambiar la app).

**Capturas:** plantillas `despues/plantillas-realistas(-390).png`.

## 4. Rúbrica y horas

- Criterios y «Horas de asistencia» / nota: mismo patrón `styles.seccion` + `Input` a ancho completo (sin `size="compact"`).

## 5. Móvil 390

- `Shell.module.css`: `padding-bottom` del `main` bajo 767 reserva alto de la tira fija (`density-control` + paddings).
- `TopBar` / `PageHeader`: menos aire vertical en móvil (estándar compartido, no CSS del módulo).

**Captura:** `despues/b4-borrador-ia-390.png`.

## 6. Puerta

| Árbol | Exit | Pasos en rojo |
|---|---|---|
| Rama | **2** | guiones · **0138** |
| `origin/main` | **9** | esquema · huella · SQL · guiones · inventarios · **0138** · lint · suite-vs-base |

### Guiones (nombres)

Ver `comparacion/GUIONES-FALLAN.txt` y el apéndice en `GATE-rama.log` / `GATE-main.log`:

| | Prueba |
|---|---|
| Rama | `not ok 95 - el repositorio de verdad: el control corre, mide algo y no deja nada sin declarar` |
| Rama | `not ok 168 - el árbol real cumple la regla` |
| Main | `not ok 168 - el árbol real cumple la regla` |
| Main | `not ok 724 - el denominador escrito coincide con un recuento de los servicios` |

La **168** es común y preexistente. 95 (rama) y 724 (main) no son la misma; ninguna la introduce este PR.

### 314-B7 / 314-C19: de «rechazado» a «aceptado»

Tras la migración **0141** (canales C/A), el motor acepta lo que las suites SQL 314-B7 y 314-C19 esperaban rechazar con `42501` (`internship_application_estudiante_inscrita`). Es el canal C según 0141: la empresa puede registrar alumno tomado. Las expectativas SQL de ataque en main quedan desfasadas; la rama documenta el cambio de veredicto (aceptado) sin reeditar migraciones selladas.

### `check-rutas-huerfanas`

Se retiraron de `SIN_PANTALLA` `GET /internships/reports/:id/scores` y `PATCH /internships/templates/:id` porque `InternshipReportEditor` / `InternshipTemplateEditor` ya los llaman.

### 0138 (sin editar la sellada)

La migración **0138** falla el control «no validan a ciegas» en rama y en main (idéntica). Opciones para que decida Cristóbal:

1. **Migración nueva** (p. ej. 0142) que revalide la FK con `SET LOCAL row_security = off` o marque `rls-no-aplica` donde corresponda.
2. **Excepción escrita** en el control de puerta (como 0086/0119), si se acredita que no hay filas de inquilino que el migrador deje de ver.

**No se agregó migración ni se editó la 0138.**

## 7. Búsqueda y Vínculo

- `enlaceDe('internship_opportunity', id)` → `/internships?oportunidad=<id>` (nunca `/internships` genérico). `ficha: false` porque no hay `/internships/:id`; el deep-link va por query.
- Columna **Vínculo** en la tabla de oportunidades (estilo NeedsList / `titleLink`).

**Capturas:** `despues/busqueda-oportunidad(-390).png`, `despues/oportunidades-vinculo(-390).png`.

---

## Fuera de alcance (como pidió Cristóbal)

Pendientes de prácticas en «Mi trabajo» y Ciencia de los datos: no tocados.

## Artefactos en `/opt/cursor/artifacts/`

- `m07-b4-borrador-ia.png` / `m07-b4-borrador-ia-390.png`
- `m07-b3-formulario-informe.png` / `m07-b3-formulario-informe-390.png`
- `m07-b3-informe-firmado-lectura.png` / `…-390.png`
- `m07-busqueda-oportunidad.png` / `…-390.png`
- `m07-oportunidades-vinculo.png` / `…-390.png`
- `m07-plantillas-realistas.png` / `…-390.png`
