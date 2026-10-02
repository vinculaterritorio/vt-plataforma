/**
 * Entrada de línea de comandos de `conciliarTerritorios` (#296). DESDE `apps/api`:
 *
 *     pnpm exec tsx src/tools/conciliar-territorio.cli.ts              # ENSAYO: sólo informa
 *     pnpm exec tsx src/tools/conciliar-territorio.cli.ts --aplicar    # escribe
 *     … --mostrar-texto   # incluye el texto de las que no casan (puede traer datos personales)
 *     … --json            # el informe como JSON por stdout, para guardarlo
 *     … --organizacion=<uuid>   # sólo esa organización (se puede repetir)
 *     … --ejemplos=<n>    # cuántas de las que no casan se listan; sin esto, TODAS
 *
 * Sin `--aplicar` no escribe nada. La base es la de `DATABASE_URL`, y lo
 * primero que imprime es CUÁL: la local y la de producción se llaman igual
 * (`vt`), así que el nombre solo no distingue nada. Aplicarla en producción es
 * decisión del dueño, con respaldo antes.
 *
 * Como `acunar-sesion.cli.ts`, este archivo no tiene lógica propia: lo que se
 * puede equivocar vive en `conciliar-territorio.ts`, que sí tiene pruebas.
 */
import "../env";
import { closePool } from "@vt/auth";
import { conciliarTerritorios, redactarInforme } from "./conciliar-territorio";

const OPCIONES = new Set(["--aplicar", "--mostrar-texto", "--json"]);
const ORGANIZACION = "--organizacion=";
const EJEMPLOS = "--ejemplos=";

/** Host, puerto y base, sin usuario ni contraseña. */
function destino(): string {
  const cruda = process.env.DATABASE_URL?.trim();
  if (!cruda) return "DATABASE_URL sin definir";
  try {
    const u = new URL(cruda);
    return `${u.hostname}:${u.port || "5432"}${u.pathname}`;
  } catch {
    return "DATABASE_URL ilegible";
  }
}

async function principal(): Promise<void> {
  const args = process.argv.slice(2);
  const desconocida = args.find(
    (a) => !OPCIONES.has(a) && !a.startsWith(ORGANIZACION) && !/^--ejemplos=[0-9]+$/.test(a),
  );
  if (desconocida) {
    console.error(
      `opción desconocida: ${desconocida}\n` +
        "uso: tsx src/tools/conciliar-territorio.cli.ts [--aplicar] [--mostrar-texto] [--json] [--organizacion=<uuid>]… [--ejemplos=<n>]",
    );
    process.exitCode = 2;
    return;
  }
  const aplicar = args.includes("--aplicar");
  const organizaciones = args
    .filter((a) => a.startsWith(ORGANIZACION))
    .map((a) => a.slice(ORGANIZACION.length));

  console.error(`base: ${destino()}`);
  console.error(aplicar ? "modo: APLICAR (escribe)" : "modo: ensayo (no escribe; añade --aplicar para escribir)");

  const informe = await conciliarTerritorios({
    aplicar,
    mostrarTexto: args.includes("--mostrar-texto"),
    // Sin tope por defecto: el informe ES la lista de lo que queda por
    // conciliar, y una lista cortada en diez deja necesidades sin dueño.
    ejemplos: Number(
      args.find((a) => a.startsWith(EJEMPLOS))?.slice(EJEMPLOS.length) ?? Number.MAX_SAFE_INTEGER,
    ),
    ...(organizaciones.length > 0 ? { organizaciones } : {}),
  });

  if (args.includes("--json")) {
    process.stdout.write(`${JSON.stringify(informe, null, 2)}\n`);
    return;
  }

  process.stdout.write(`${redactarInforme(informe)}\n`);
}

principal()
  .catch((error: unknown) => {
    console.error(`no se concilió: ${(error as Error)?.message ?? error}`);
    process.exitCode = 1;
  })
  .finally(() => closePool());
