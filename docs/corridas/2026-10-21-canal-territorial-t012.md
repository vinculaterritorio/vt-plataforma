# Corrida 2026-10-21 — T012 del canal territorial (recorrido del gestor)

**Rama**: `claude/005-canal-territorial` · **Tarea**: T012 (#005, US1) · **Issues**: #441
**Entorno**: stack local Docker (`vt_postgres` en el volumen canónico `vt_postgres_data`,
migraciones hasta la 0124, `vt_api` :3001 y `vt_web` :3000 en verde). Navegador: Chrome
de Windows real, lanzado con depuración remota y SIN `--enable-automation`; el driver
(`recorrido-t012.cjs`) corre sobre el node de Windows y se conecta por CDP a
`127.0.0.1:9222`. La sesión del gestor se acuñó por fuera con
`acunar-sesion.cli.ts` (Carla Muñoz …033, gestor_regional de la Corporación Territorial
de Chillán …006) y se inyectó como `vt_sid`: la identidad la pone la base, no el
cliente (FR-006).

## Qué se midió

| Paso | Resultado |
|---|---|
| El formulario `/canal-territorial/nueva` se ofrece a la sesión territorial | ok (captura `01-formulario-del-gestor.png`) |
| **SC-001** — alta con los datos a mano | **6,8 s** (< 180 s) |
| **SC-002** — `GET /needs/:id` devuelve el texto original | verbatim, byte a byte |
| FR-021 — nace privada aunque el deseo fue «Del ecosistema» | `visibility=private`, `status=draft` |
| FR-001 — comuna de catálogo | `communeCut=16101` |
| El borrador aparece en el listado del gestor, como suyo | `ownedByActiveOrganization=true` |

Comprobación directa en base (superusuario, la misma fila `d2ade9cb-…`):
`origin=canal_formulario · status=draft · visibility=private · desired_visibility=ecosystem ·
commune_cut=16101 · sector_code=salud · contact_email=gestion@corporacionchillan.cl ·
original_text conservado verbatim (t)`.

El texto del caso llevaba tildes, «comillas latinas», signos de exclamación inicial y
saltos de línea: el borrador los conserva todos (SC-002 no es sólo el caso feliz ASCII).

## Evidencia

- `gobernanza/evidencia/canal-005-t012/01-formulario-del-gestor.png` — el formulario, antes.
- `gobernanza/evidencia/canal-005-t012/02-borrador-creado.png` — la ficha del borrador creado, después.
- `gobernanza/evidencia/canal-005-t012/recibo.json` — pasos, tiempos y medidas del driver.
- `gobernanza/evidencia/canal-005-t012/recorrido-t012.cjs` — el driver, repetible.

## Cómo repetir

1. `pnpm --dir apps/api exec tsx src/tools/acunar-sesion.cli.ts 00000000-0000-4000-8000-000000000033 00000000-0000-4000-8000-000000000006 gestor_regional` → sid.
2. Chrome con `--remote-debugging-port=9222` (perfil aparte), sin `--enable-automation`.
3. `node recorrido-t012.cjs <sid>` (con `VT_PLAYWRIGHT_CORE` y `VT_EVIDENCIA_DIR`
   apuntando al árbol; el `.bat` de la sesión muestra los valores exactos).

## Notas

- El driver cronometra desde el primer campo hasta el clic en «Enviar borrador»: 6,8 s.
  La barra SC-001 («menos de tres minutos con los datos a mano») queda holgada incluso
  multiplicando por diez la interacción manual.
- La sesión acuñada fuera del navegador es el mismo mecanismo que usa la evidencia de
  #348 (humo por rol): la cookie sólo transporta el sid; quién es y qué puede hacer la
  decide el servidor.
