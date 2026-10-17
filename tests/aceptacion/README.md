# Suite de aceptación 1:1 — VinculaTerritorio

Un caso de aceptación ejecutable por cada requisito del baseline (`definicion/`,
ANX-01/ANX-02, 367 requisitos VT-*). Prioridad: P0 y mixtos P0/P1 (156), luego
P1 (207), luego P2 (4).

## Fuentes de verdad

| Qué | Dónde |
|---|---|
| Requisitos (obligación + criterio operacional del RTM) | `tests/aceptacion/requisitos.json` (generado de ANX-01 + ANX-02) |
| Qué está cubierto y dónde | los propios ficheros de prueba, escaneados por `lib-cobertura.mjs` |
| Justificaciones sin prueba automatable | `tests/aceptacion/bloqueados.json` (con `issue` y `razón`) |
| Trinquete | `node --test tests/aceptacion/cobertura.test.mjs` |

## Convenciones de las pruebas

1. **Pruebas dedicadas API**: `apps/api/src/aceptacion/<tema>.test.ts`.
   **Web**: `apps/web/src/aceptacion/<tema>.test.tsx`. **E2E**:
   `apps/web/e2e/aceptacion/<tema>.spec.ts`.
2. Cada `it` nombra su requisito: `it("VT-SEC-IAM-001 · default deny …", …)`.
   Un mismo fichero cubre varios requisitos de su módulo. El ID en el nombre
   es lo que el trinquete cuenta; un ID sólo en comentario NO cuenta.
3. Las aserciones se escriben contra la **obligación y el criterio de
   `requisitos.json`** (que vienen de `definicion/`), no contra el código. Si
   la implementación difiere, la prueba se escribe contra definicion/ y la
   discrepancia se reporta como hallazgo en la issue, no se «adapta».
4. **Ambos lados** cuando el criterio lo pida (positivo y negativo): el que
   puede y el que recibe 403/404 indistinguible.
5. **Nada declarado-but-not-built se finge**: prueba `it.skip` con el ID y el
   issue en el nombre — `it.skip("VT-M02-RF-004 · búsqueda semántica (xfail
   #N)", …)`. El trinquete lo cuenta como xfail-documentado y exige el issue.
6. Reutiliza el arnés compartido `apps/api/src/aceptacion/arnes.ts`
   (`arrancar(marca)` → app Nest + base de datos reales, personas propias con
   marca de corrida, sesiones de arnés, helpers HTTP). Para el corpus C1 usa
   `src/mocks/mock-corpus.ts`; para SQL propio, `migrador.sinTenant/comoOrg`.
7. Reglas de las suites vigentes: PostgreSQL real; fixtures con MARCA única y
   borrado por marca en `afterAll`; cero dato sintético fuera del corpus;
   cero roles admin/member; cero `expect(true)`; cero `it.fails`; mensajes de
   fallo accionables.
8. Una suite pesada a la vez (WIP=1). Comando de corrida (entorno dedicado):

   ```bash
   export PATH="$HOME/.local/bin:$PATH"
   DBU=$(grep '^DATABASE_URL=' .env | cut -d= -f2- | tr -d '"')
   DBM=$(grep '^DATABASE_MIGRATION_URL=' .env | cut -d= -f2- | tr -d '"')
   export DATABASE_URL="${DBU/:55432/:55433}"
   export DATABASE_MIGRATION_URL="${DBM/:55432/:55433}"
   pnpm -C apps/api exec vitest run src/aceptacion/<fichero>
   ```

## Estados que el trinquete distingue

`verde` (prueba dedicada) · `xfail-documentado` (skip con issue) ·
`verde-via-existente` (test vigente ya nombra el ID en un `it`) · `mencionado`
(ID sólo en prosa: **no cuenta**) · `bloqueado` (justificación escrita) ·
`sin-cobertura` (rojo para P0).

`% ejecutable = (verde + verde-via-existente) / total de la prioridad`.
