# Informe inteligente de avance (`pnpm informe`)

El avance del proyecto se reporta con este informe, no con mensajes sueltos de
chat. Tiene la forma de los «smart reports» —que aquí no están disponibles— y
sale de tres fuentes reales. No es una puerta: no entra en `pnpm verify` ni en
`pnpm gate`.

```bash
pnpm informe                                          # últimos 7 días, Markdown en .informes/
pnpm informe -- --desde 2026-09-26 --hasta 2026-10-02 --formato md,html,json
pnpm informe -- --help
```

El rango son días completos en la hora local del equipo; por defecto los
últimos 7 y como tope 28. La salida va a `.informes/` (ignorada por git): el
HTML y el JSON son el detalle local, y lo que se publica es el Markdown.

## De dónde sale cada cosa

| Fuente | Cómo se lee | Qué aporta |
|---|---|---|
| Project 1 e issues de `vt-plataforma` | `bash scripts/gh-vt.sh` (LEARN-049), sólo lectura. O una captura: `--tablero`, `--issues` | Épicas y sus hijos, estado, etiquetas, cierres, evidencia |
| `git` | `git log --all` del rango, por fecha de commit | Commits, rutas tocadas, issues citados, lo que está en `main` y no en `origin/main` |
| Sesiones de Claude Code | `~/.claude/projects/<carpeta>/*.jsonl` y sus `subagents/`, en streaming | Gasto en tokens, herramientas, agentes, fricciones, patrones |

En un worktree sin `.env` el guion usa el `gh-vt.sh` del árbol principal.
`--guardar-captura <dir>` deja `tablero.json` e `issues.json` (los issues ya
sin cuerpos ni comentarios) para repetir el informe sin red.

## Las diez secciones

1. **Frentes de trabajo.** Un frente es una épica del Project, más «sin épica»
   y «sin atribuir». Sesiones y gasto, lado a lado.
2. **Entregables.** Por tipo, según las rutas que tocan los commits de `main`:
   código de producto, pruebas, migraciones, documentación y gobernanza,
   operaciones y entorno.
3. **Coste por sesión según el tipo de salida.** El tipo de una sesión es el
   que más líneas suma entre los commits que produjo.
4. **Resultado de cada tarea.** Por issue: cerrado con evidencia, cerrado sin
   evidencia, arreglo en `main` sin empujar, en curso, bloqueado en el dueño o
   sin actividad.
5. **Fricciones**, con desglose: límite de uso, fallos de herramienta, permisos
   o credencial, entorno no listo, conflictos de merge, bucles de retrabajo e
   interrupciones.
6. **Ineficiencias.** Sesiones sin commit ni cambio en GitHub: sólo recuento y
   coste agregado.
7. **Patrones que conviene empaquetar**, con una propuesta concreta por cada uno.
8. **Sesiones más caras.**
9. **Trabajo autónomo complejo.** Tramo más largo sin intervención, agentes y
   herramientas.
10. **Estado del tablero.** Épicas con hijos abiertos y cerrados, y lo que
    espera al dueño (`decision-humana`, `bloqueada`, `blocked`, `human-decision`).

Al pie, **Cómo se midió**: rango, cuántos transcritos e ítems se leyeron y lo
NO MEDIDO con su motivo. Si una fuente falla, el informe sale igual con esa
parte rotulada NO MEDIDO; el guion sólo termina distinto de 0 si no pudo medir
nada (1) o si las opciones están mal (2).

## Reglas de medida

- **Épica → hijos.** Medido el 02-10-2026: la relación está en los sub-issues
  nativos de GitHub (`parent` en GraphQL), 47 hijos en #304…#308. Las casillas
  `- [ ] #N` del cuerpo de la épica cubrían 39 de esos 47, y se usan sólo para
  un hijo sin `parent`. Las épicas #3…#7 no tienen hijos enlazados por ninguna
  vía. El informe dice cuántos salieron de cada una.
- **Sesión → frente.** Por los issues que la sesión cita en las órdenes de la
  persona, en el encargo de cada agente, en órdenes `gh` sobre un issue y en
  los commits que produjo. Con varios frentes, el gasto se reparte **en
  proporción a las menciones**. Sin ninguna mención válida, «sin atribuir»:
  nunca se reparte a ojo.
- **Un `#N` sólo cuenta dentro del repositorio.** En una sesión del repositorio
  hermano `#7` es otro issue: las menciones escritas con el directorio de
  trabajo fuera de este repositorio no cuentan, salvo la forma calificada
  (`vt-plataforma#7` o la URL). Las sesiones que nunca trabajaron aquí quedan
  fuera y se cuentan aparte.
- **Commit de una sesión.** Su SHA aparece en la salida de un `git commit` de
  la sesión **y** su fecha cae dentro de ella. Dos sesiones simultáneas pueden
  ver el mismo commit; el pie dice cuántos.
- **Gasto.** Tokens de `message.usage`, una vez por `message.id` (cada mensaje
  ocupa varias líneas que repiten su uso), desglosados en entrada, salida,
  escritura de caché y lectura de caché, sesión y agentes. El cliente anota en
  `cost-state` un acumulado mayor que la suma de los mensajes; la causa no está
  determinada y el informe lo dice: lo medido es un suelo.
- **Dinero.** Sólo si el dueño rellena `scripts/informe/precios.json` (por
  modelo, por millón de tokens de cada clase). Nadie escribe precios de
  memoria. Sin tabla, o si falta el precio de un modelo que gastó, la columna
  dice «NO MEDIDO (…)»: una suma parcial parecería un total.
- **«Arreglo en `main` sin empujar»** significa que un commit de
  `origin/main..main` cita el issue abierto. No prueba que el arreglo esté
  completo. No se hace `git fetch`.
- **Fricciones.** Cada resultado fallido cae en una sola categoría, por este
  orden: interrupción, conflicto, permisos o credencial, entorno, fallo de
  herramienta. Retrabajo es el mismo hilo (el principal o un agente)
  escribiendo el mismo archivo 6 veces o más, o fallando 3 veces la misma orden.

## Lo que no mide

- Los cambios de columna del tablero dentro del rango: la lista del Project es
  una foto, sin historia. Se miden cierres y altas de issues por sus fechas.
- Si una sesión sin commits sirvió. Una sesión de lectura o de planificación
  cuenta como «sin resultado».
- Si `origin/main` está al día con GitHub.
- Trabajo hecho fuera de Claude Code, o en otro equipo: los transcritos son
  locales.
- Menciones ambiguas: un `#4` escrito como «paso #4» cuenta para el issue #4.

## Privacidad

Los transcritos contienen lo que la persona escribió y pueden traer secretos
impresos por error. El informe **no copia texto de las conversaciones**: ni
órdenes, ni salidas de herramientas, ni rutas de `.env`, ni tokens, ni el
título de la sesión. Cada sesión se describe con datos derivados —fecha,
duración, modelo, turnos, herramientas, agentes, issues citados y los asuntos
de sus commits, que ya son públicos en git— y su identificador se muestra
abreviado. De una orden de shell sólo queda «programa suborden», con una lista
blanca de programas; de un archivo editado, su ruta relativa al repositorio.
Lo vigila `scripts/pruebas/informe-inteligente.test.mjs`, que alimenta un
transcrito con un secreto y comprueba que no aparece en ninguna salida.

## Publicar

```bash
pnpm informe -- --publicar 304 --simular   # imprime la orden y el cuerpo; no publica
pnpm informe -- --publicar 304             # comenta el issue #304 por scripts/gh-vt.sh
```

Cada `#N` del Markdown deja una referencia cruzada en ese issue. Un comentario
admite 65 536 caracteres: si el informe no cabe, el guion lo dice y no publica.

Las «status updates» del Project también se pueden crear por la API (mutación
`createProjectV2StatusUpdate`, comprobada por introspección el 02-10-2026). El
guion no la ejecuta; la orden está en `pnpm informe -- --help`.

## Pruebas

```bash
node --test scripts/pruebas/informe-inteligente.test.mjs
```

Los fixtures de `scripts/pruebas/fixtures/informe/` son datos inventados y
rotulados como tales. Corren con el resto de `scripts/pruebas/` dentro de
`pnpm verify`.
