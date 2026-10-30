# 002 — Triaje del backlog (evaluación fechada)

**Esto no es una spec de producto.** No describe un slice, no cita `VT-*` como
requisitos a construir y no se implementa. Es una **fotografía con fecha y SHA**
del estado de las 40 issues abiertas, hecha para que el dueño pueda decidir qué
atacar sin volver a inventariar.

Vive en `specs/` porque el dueño lo pidió aquí y porque comparte la disciplina
del resto de la carpeta: cada afirmación lleva su evidencia y lo que no se pudo
medir se dice.

| Fecha | Árbol | Alcance |
|---|---|---|
| 2026-09-14 | `origin/main` = `bdcc6b2`; medido desde `diseno/40-listados-y-vacios` = `4ce266e` | 40 issues abiertas de `vinculaterritorio/requerimientos` |

## Cómo se hizo

Cuatro evaluadores en paralelo, cada uno con su lote y obligados a dar **un solo
veredicto por issue** con evidencia ejecutable —`path:línea`, SHA de commit o PR,
o la salida de un comando—. «Parece hecho» no se aceptó.

| Lote | Quién | Issues |
|---|---|---|
| Seguridad, CI y despliegue | backend | 95, 94, 70, 69, 68, 67, 25, 26, 21, 20, 17, 16 |
| Datos, contrato, BI, trazabilidad | bi | 117, 99, 96, 71, 48, 47, 42, 35, 27 |
| UI, diseño y entorno | frontend | 127, 126, 122, 103, 75, 73 |
| Épicas y decisiones humanas | orquestador | 3, 4, 5, 6, 7, 77, 8, 9, 10, 11, 13, 14, 15 |

## Los seis veredictos

- `HECHA_EN_CODIGO` — el criterio ya se cumple, con evidencia ejecutable.
- `PARCIAL` — qué falta, en una línea.
- `VIGENTE` — sigue abierta con razón.
- `OBSOLETA` — superada por una decisión o por el código.
- `DUPLICADA` — de cuál.
- `BLOQUEADA_HUMANO` — depende del dueño, de un pago, de un secreto o de un
  tenant externo. **No se resuelve; se nombra quién decide.**

## Documentos

| Archivo | Qué trae |
|---|---|
| [`triage.md`](triage.md) | La tabla de las 40, el mapa de solapes y el estado del board |
| [`cola.md`](cola.md) | La cola WIP=1: cinco, ordenadas, con el porqué de cada una y de las descartadas |
| [`cierres-propuestos.md`](cierres-propuestos.md) | Texto listo para pegar. **Ningún cierre ejecutado** |
| [`bloqueos-humanos.md`](bloqueos-humanos.md) | Las 18 bloqueadas, con quién decide y qué falta exactamente |

## La reserva que atraviesa todo el documento

**Nada de esto está verificado en producción con sesión.** No existe un
procedimiento autorizado para probar `www.vinculaterritorio.cl` autenticado —eso
es exactamente la issue **#67**, que sigue abierta—, y **GitHub Actions no
ejecuta ningún job** desde el 12-09 por un bloqueo de facturación —**#94**—.

Por tanto, cuando este documento dice que algo está hecho, quiere decir **hecho
en local, sin verificar en CI y sin verificar en producción**. Las dos issues
que se proponen cerrar llevan esa reserva escrita en su propio texto de cierre.

Lo que sí se midió contra producción fueron respuestas anónimas y lecturas de
sólo lectura por el camino documentado (`ssh vt-pg`, `docs/operaciones/DEMO-TRES-CUENTAS.md:42`).
