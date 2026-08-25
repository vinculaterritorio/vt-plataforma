# VinculaTerritorio — por dónde entrar

Índice de la carpeta. Si no sabes dónde está algo, empieza aquí.

**Mapa visual completo:** https://claude.ai/code/artifact/367e3055-351e-44d1-a955-c609a4793059

---

## Los cinco archivos para desarrollar

En este orden. Con estos cinco tienes el qué, el cómo, el estado y las tareas.

1. `03_Ejecucion/PAQUETE COORDINADO DE ARRANQUE.docx` — el rector de ejecución: las 10 pantallas (§III), épicas y stories (§IV), work packages WP01–WP18 (§V), gates (§VII).
2. `03_Ejecucion/E1_Fundacion/E1_Sprint0_Plan_Convenciones.md` — el manual de trabajo diario: monorepo, convenciones de git, reglas de seguridad, ambientes.
3. `03_Ejecucion/Gobernanza/GOBERNANZA_GO-TO-CODE_Checklist.md` — el tablero de estado. Qué está en verde, amarillo o rojo, y quién lo bloquea.
4. `~/Desktop/vinculaterritorio-repo/README.md` — el repositorio: qué está listo, qué falta, comandos del primer push.
5. `03_Ejecucion/D1_Backlog/D1_Backlog_VS-01.csv` — las 51 tareas del primer vertical slice.

**Si te sientes perdido**, el mejor relato de cómo llegó el proyecto hasta aquí está en
`03_Ejecucion/Gobernanza/01_Bitacora_Consolidada_Sesion_Arranque.docx`.

---

## Qué hay en cada carpeta

| Carpeta | Contiene | Cómo tratarla |
|---|---|---|
| `01_Estrategia/` | Estrategia consolidada y la propuesta institucional de CorÑuble | Lectura única. Explica el porqué, no el qué |
| `02_Baseline_Controlado/` | DMR V1.0, A5, Architecture Baseline, B1–B4 y los 13 anexos | **Congelado.** Consulta, nunca edición. Cambiar algo exige un CR-VT formal |
| `03_Ejecucion/` | Paquete Coordinado, gobernanza, diseño C1, backlog D1, fundación E1 | El trabajo vivo. Aquí pasas el día |
| `04_Planificacion/` | Evaluación independiente + paquete y libro de control del Gate G0 | Plan y fechas. Se actualiza en cada gate |
| `05_Presentaciones/` | Presentación ejecutiva vigente | Para presentar el proyecto |
| `99_Historico/` | Borradores, conversaciones y planillas MRR superadas | **No usar como fuente.** Existe versión posterior de todo esto |

El repositorio vive **fuera** de esta carpeta, en `~/Desktop/vinculaterritorio-repo/`, porque es
código destinado a git y no debe mezclarse con el árbol documental.

---

## Reglas que conviene no romper

1. **No edites nada dentro de `02_Baseline_Controlado/Anexos/`.** Está en solo lectura a propósito. El manifiesto SHA-256 verifica 13/13 y esa evidencia hay que preservarla. Para levantarlo: `chmod -R u+w` sobre la carpeta.

2. **No uses las planillas de `99_Historico/`.** `MRR_V1_0_A2`, `MRR_RTM_V1_0_A3` y `MRR_RTM_Registros_A4` parecen más completas que los anexos y no lo son: son versiones previas al baseline. Los vigentes son **ANX-01** (requisitos) y **ANX-02** (trazabilidad).

3. **No renombres archivos.** Los documentos se citan entre sí por nombre exacto, y el catálogo de la presentación lista los 24 archivos. La carpeta lleva el estado; el nombre se queda quieto.

4. **Nada se crea en cuentas personales.** Repositorio, GCP, Auth0 y dominios pertenecen a Digital Ventures (regla E1-WP01).

---

## Pendientes conocidos

- **Gate G0: lunes 24 de agosto de 2026.** El baseline lo situaba el día 4, que caía domingo; el paquete V1.1 lo corrigió al día 5. Se llega con 4,9% de avance ponderado sobre los 85 días y tres decisiones para el Steering. Todo el material está en `04_Planificacion/VT_Gate_G0/`.
- **Falta el Master Execution Plan V1.0 en Word.** La evaluación de `04_Planificacion/` lo dictamina, y el paquete del Gate G0 confirma que los archivos del 22-08 «no están en este equipo». Lo que sí existe es el libro de control en V1.1.
- **Hay una copia gemela de esta carpeta** en `~/Desktop/VinculaTerritorio-`, byte a byte idéntica al estado previo a la reorganización. Sirve como respaldo; decide si conservarla o retirarla, pero no trabajes en las dos a la vez.
- **`DESHACER_reorganizacion.sh`** en esta misma carpeta revierte la reorganización en un comando, si hiciera falta.

---

*Índice generado el 23-08-2026. La fuente viva del estado del proyecto es el checklist GO-TO-CODE, no este archivo.*
