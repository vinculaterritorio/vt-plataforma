/**
 * Entrada de línea de comandos de `conciliarTerritorios` (#296). DESDE `apps/api`:
 *
 *     pnpm exec tsx src/tools/conciliar-territorio.cli.ts              # ENSAYO: sólo informa
 *     pnpm exec tsx src/tools/conciliar-territorio.cli.ts --aplicar    # escribe
 *     … --mostrar-texto   # incluye el texto de las que no casan (puede traer datos personales)
 *     … --json            # el informe como JSON por stdout, para guardarlo
 *     … --organizacion=<uuid>   # sólo esa organización (se puede repetir)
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
import { conciliarTerritorios, type EjemploSinCasar } from "./conciliar-territorio";

const OPCIONES = new Set(["--aplicar", "--mostrar-texto", "--json"]);
const ORGANIZACION = "--organizacion=";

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

const linea = (e: EjemploSinCasar): string =>
  `    necesidad ${e.needId} · organización ${e.organizationId}` +
  (e.cuts ? ` · entre ${e.cuts.join(", ")}` : "") +
  (e.texto !== undefined ? ` · «${e.texto}»` : "");

async function principal(): Promise<void> {
  const args = process.argv.slice(2);
  const desconocida = args.find((a) => !OPCIONES.has(a) && !a.startsWith(ORGANIZACION));
  if (desconocida) {
    console.error(
      `opción desconocida: ${desconocida}\n` +
        "uso: tsx src/tools/conciliar-territorio.cli.ts [--aplicar] [--mostrar-texto] [--json] [--organizacion=<uuid>]…",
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
    ...(organizaciones.length > 0 ? { organizaciones } : {}),
  });

  if (args.includes("--json")) {
    process.stdout.write(`${JSON.stringify(informe, null, 2)}\n`);
    return;
  }

  const salida = [
    `organizaciones recorridas: ${informe.organizaciones}`,
    `necesidades con territorio en texto y sin comuna: ${informe.candidatas}`,
    `  casan con exactamente una comuna: ${informe.casan}`,
    `  ambiguas (no se tocan):           ${informe.ambiguas}`,
    `  sin coincidencia (no se tocan):   ${informe.sinCoincidencia}`,
    aplicar ? `escritas: ${informe.escritas}` : "escritas: 0 (ensayo)",
  ];
  if (informe.porComuna.length > 0) {
    salida.push("casan, por comuna:");
    for (const c of informe.porComuna) {
      salida.push(`    ${c.cut} ${c.nombre}: ${c.necesidades} — escrito como ${c.grafias.map((g) => `«${g}»`).join(", ")}`);
    }
  }
  if (informe.ejemplos.ambiguas.length > 0) {
    salida.push("ambiguas (ejemplos):", ...informe.ejemplos.ambiguas.map(linea));
  }
  if (informe.ejemplos.sinCoincidencia.length > 0) {
    salida.push("sin coincidencia (ejemplos):", ...informe.ejemplos.sinCoincidencia.map(linea));
  }
  process.stdout.write(`${salida.join("\n")}\n`);
}

principal()
  .catch((error: unknown) => {
    console.error(`no se concilió: ${(error as Error)?.message ?? error}`);
    process.exitCode = 1;
  })
  .finally(() => closePool());
