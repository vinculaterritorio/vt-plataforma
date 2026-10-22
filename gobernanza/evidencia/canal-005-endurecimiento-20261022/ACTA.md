# Endurecimiento del canal territorial — 2026-10-22

Rama `claude/005-canal-territorial`. Sigue a la auditoría
`gobernanza/evidencia/canal-005-seguridad-20261022/AUDITORIA.md`. No declara el
canal seguro: dice qué hueco se cerró, con qué prueba, y qué queda abierto.

## Commits

| SHA | Qué |
|---|---|
| `d0d81abe` | Rescate del trabajo sin confirmar de una sesión cerrada (los controles de título y FR-016, sin medir) |
| `cfb52cf7` | Pruebas de los cinco huecos del encargo |
| `2f9cf58e` | FR-020 en el servidor: alta del canal sin `consent: true` → 400 |
| `6c404f0c` | `next` a `^16.4.1` (resuelve 16.4.2) por GHSA-2464-fhr4-w9xw y GHSA-673q-mjm6-r5xr |

## Huecos cerrados

Cada control se quitó a mano con `mutar.py` (aplica la mutación, corre el
fichero de prueba, restaura y borra el residuo que la corrida mutada deja en
`vt_dev`). «Roja» = la prueba falla con el control quitado.

| Hueco | Fichero del control | Prueba que queda roja sin el control | Resultado |
|---|---|---|---|
| Título obligatorio en el formulario (servidor) | `need.service.ts` | `canal-formulario-territorial-http` «B · título vacío» | roja sin control; verde con él |
| Título obligatorio en el archivo (columna) | `carga-parser.ts` `COLUMNAS_EXIGIDAS` | `carga-del-canal-http` D4b | ídem |
| Título obligatorio en el archivo (celda) | `carga.service.ts` | `carga-del-canal-http` C7 | ídem |
| Título obligatorio en la pantalla | `nueva/page.tsx` `validar` | `nueva/page.test.tsx` «sin Título no envía» | ídem |
| FR-016 en el servidor (beneficiario, urgencia) | `need.service.ts` | `canal-formulario-territorial-http` «B · sin tipo de beneficiario…», «B · sin urgencia…» | ídem |
| FR-016 en el archivo (columnas) | `carga-parser.ts` | `carga-del-canal-http` D4b | ídem |
| FR-016 en el archivo (celda vacía) | `carga.service.ts` `exigido` | `carga-del-canal-http` C5 (reescrita: ya no congela la brecha) | ídem |
| FR-016 en la pantalla | `nueva/page.tsx` `validar` | `nueva/page.test.tsx` «sin Tipo de beneficiario / Urgencia no envía» | ídem |
| Bitácora de la carga sin correo, texto ni título | `carga.service.ts` (insert de `NeedCreated`) | `carga-del-canal-http` B2b | roja con correo, título o texto en el `detail`. El correo sólo lo para esta prueba: el CHECK `audit_event_detail_sin_texto_libre` (0040) para el texto largo, no el correo |
| El 404 indistinguible no nombra el mandato | `carga`, `validacion`, `candidatas` `page.tsx` | las tres `page.test.tsx` «un 404 indistinguible…» | roja en las tres; `cambiar-contexto-revalida` (SIN_PETICION_AL_MONTAR) sigue verde |
| La vista `nueva` sólo para `gestor_regional` de una territorial | `nueva/page.tsx` + `canUseCanalTerritorial` | `nueva/page.test.tsx` «no se ofrece…» (universidad, empresa, territorial con otro rol, sin contexto) | ídem |
| No se envía sin la declaración (pantalla) | `nueva/page.tsx` | «sin la declaración no envía» | ídem |
| El texto dice que guardar no publica y que el deseo no es la visibilidad | `nueva/page.tsx` | «dice que guardar no publica…» | ídem |
| El cuerpo del alta no lleva `organizationId` | `nueva/page.tsx` | «el alta no lleva organizationId» | ídem |
| **FR-020 en el servidor** (fila 25 de la auditoría) | `need.service.ts` | `canal-formulario-territorial-http` «B · FR-020» (ausente, `false`, `"true"`, `1` → 400) | roja sin control y con `!input.consent`; la página que deja de mandar `consent` pone roja «el alta no lleva organizationId» |

## Puerta

- `cfb52cf7`: 1 fallida, «sin vulnerabilidades críticas» (next@16.3.8, dos
  críticos). Resto en verde. `puerta-cfb52cf7.txt`.
- `6c404f0c`: **Todo pasa**, `gate_exit=0`. web 2588/2588, API 3245 + 11
  omitidas, ui 524, landing 14, 57 suites SQL. `pnpm audit`: 0 críticos, 3
  altos. `puerta-6c404f0c.txt`.

## Entorno

`vt_dev` estaba en 99 de 113 migraciones y sin el corpus del canal: las cinco
suites del canal fallaban en el arranque (FK de `vt_session`). Respaldo
`~/.vinculaterritorio/respaldos/vt_dev-antes-de-migrar-20261022.dump`, luego
`migrar.mjs --aplicar` (con `PSQL_BIN` del contenedor: no hay `psql` en el
host) y `db/seed-dev.sql`. Una corrida mutada deja borradores que convierten en
«candidata» las filas de la corrida siguiente (A3, C7 en rojo sin mutación):
por eso `mutar.py` limpia al terminar.

## Abierto

- #469: el tipo `territorial` no se puede crear (web ni API, aunque el contrato
  lo declara) ni se ve en pantalla. Sin eso, en producción nadie registra
  brechas por el canal.
- Auditoría: logs del canal sin PII (VT-NFR-OBS-004) y forma del cuerpo de
  error (VT-NFR-RES-002) siguen sin prueba escrita.
- Sin recorrido en navegador del formulario con la declaración. `vt_web` local
  sigue con el Next anterior hasta recrearse.
- Sin mezclar a `main` ni desplegar.

## Quién recibe la brecha (aclaración del 22-10)

Registra el gestor de la organización territorial (`gestor_regional` en una
organización `territorial`; el catálogo de roles sigue en tres). La recibe y
la valida UNACH (VCM) por la fila de `canal_validador`. La Secretaría Técnica
(`gestor_regional` en una `operador`) no valida en el piloto; la Seremi
(`estado`) sólo observa lo que UNACH abrió. Fuente:
`gobernanza/propuestas/ESPECIFICACION_CANAL_TERRITORIAL_2026-10-20.md`.
