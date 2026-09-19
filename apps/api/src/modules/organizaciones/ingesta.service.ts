/**
 * Aplicar un listado de organizaciones — la mitad que sí toca la base.
 *
 * Vive separada de `ingesta.ts` a propósito: allí se lee el archivo y aquí se
 * decide qué hacer con él. Mezcladas, un fallo de lectura y uno de escritura se
 * parecen, y hay que reproducir la petición entera para saber cuál fue.
 *
 * ───────────────────────────────────── VT-INT-IMP-001 (P0), LAS CUATRO CONDICIONES
 *
 * «Las importaciones deben validar, previsualizar, reportar errores y requerir
 * confirmación». El registro lo daba por no hecho --«no hay importaciones de ningún
 * tipo; cuando las haya, las cuatro condiciones van con ellas»-- y aquí están las
 * cuatro, cada una en su sitio:
 *
 *   · VALIDAR ......... `motivoDeRechazo` para la forma, y el catálogo territorial
 *                       para la comuna, ANTES de insertar nada.
 *   · PREVISUALIZAR ... el ensayo es el modo POR DEFECTO: devuelve el informe
 *                       entero sin escribir una fila.
 *   · REPORTAR ....... cada rechazo lleva su NÚMERO DE FILA y su motivo en
 *                       castellano, porque quien corrige tiene la planilla abierta.
 *   · CONFIRMAR ...... `?aplicar=1` explícito, y fail-closed: cualquier otro valor
 *                       se queda en ensayo.
 *
 * ──────────────────────────────────────────────── ENSAYO POR DEFECTO, Y NO AL REVÉS
 *
 * `aplicar` hay que pedirlo. Sin él, esto lee, juzga, informa y NO escribe nada.
 *
 * Es deliberado y va contra la costumbre: normalmente el modo seguro es el que se
 * pide. Aquí no, porque el daño no es simétrico. Una carga nacional que se aplica
 * por accidente deja cientos de organizaciones que hay que borrar a mano —y
 * borrarlas no es trivial: una organización con convenios colgando no se borra—.
 * Una que se queda en ensayo cuesta una segunda llamada.
 *
 * ─────────────────────────────────────────── O ENTRA TODO, O NO ENTRA NADA
 *
 * Si hay UNA sola fila rechazada, `aplicar` no escribe. No es rigidez: el ensayo ya
 * enseñó exactamente cuáles están mal, así que no se pierde nada por arreglarlas
 * antes. Lo que sí se perdería con una aplicación parcial es saber qué quedó
 * dentro: un listado de mil filas con doce malas dejaría 988 organizaciones creadas
 * y un archivo que ya no se puede volver a subir tal cual.
 *
 * Las filas que YA EXISTEN no son un rechazo: se cuentan, se informan y se saltan.
 * Volver a subir el mismo archivo tiene que ser inofensivo, porque es exactamente
 * lo que hace quien corrige tres filas de mil.
 */
import type { Tx } from "@vt/auth";
import {
  createOrganization,
  todasLasComunas,
  nombresDeOrganizaciones,
} from "../../db/platform-admin.repository";
import {
  catalogoDe,
  leerListado,
  motivoDeRechazo,
  resolverComuna,
  normalizarNombre,
  repetidasEnElArchivo,
  resumir,
  type Informe,
  type TipoOrganizacion,
  type Veredicto,
} from "./ingesta";

/**
 * Lee, juzga y —si se pide— escribe.
 *
 * Las organizaciones nacen SIN membresía: dar de alta una institución no es lo mismo
 * que meter a alguien dentro, y mezclarlo haría que cargar el país repartiera
 * accesos sin que nadie lo decidiera.
 *
 * ──────────────────────────────── POR QUÉ LA BITÁCORA NO SE ESCRIBE AQUÍ
 *
 * La primera versión llamaba a `registrarEvento` en este bucle, y la puerta la
 * rechazó: ADR-001 prohíbe que un módulo importe el interior de otro, y
 * `../audit/audit.service` es exactamente eso. La lista de aristas publicadas lleva
 * trinquete —sólo puede bajar—, así que añadir una habría sido gastar el
 * presupuesto de acoplamiento del proyecto en una comodidad.
 *
 * Así que este servicio DEVUELVE qué creó, con su identificador, y el controlador
 * escribe los apuntes. Es lo mismo que ya hacía el alta de una en una, y sigue
 * siendo atómico: controlador y servicio comparten la misma transacción.
 */
export async function importarOrganizaciones(
  tx: Tx,
  csv: string,
  aplicar: boolean,
): Promise<Informe> {
  const lectura = leerListado(csv);
  if (lectura.problemas.length > 0) {
    return resumir([], lectura.separador, lectura.problemas, false);
  }

  const repetidas = repetidasEnElArchivo(lectura.filas);

  /*
   * Los nombres que ya existen, en UNA consulta. Normalizados con la misma función
   * que usa el archivo: si fueran dos normalizaciones distintas, «Universidad de
   * Concepción» del archivo y «Universidad de Concepcion» de la base pasarían por
   * distintas y la carga crearía el duplicado que este paso existe para evitar.
   */
  const existentes = new Map<string, string>();
  for (const o of await nombresDeOrganizaciones(tx)) {
    existentes.set(normalizarNombre(o.legalName), o.organizationId);
  }

  /*
   * El catálogo entero, UNA vez. Antes se preguntaba comuna por comuna --una
   * consulta por cada fila con código--, y con 400 filas son 400 viajes a la base
   * para leer una tabla de 346 que no cambia. Además es lo que permite resolver por
   * NOMBRE, que necesita verlas todas para saber si hay ambigüedad.
   */
  const catalogo = catalogoDe(await todasLasComunas(tx));

  const veredictos: Veredicto[] = [];
  for (const fila of lectura.filas) {
    const motivo = motivoDeRechazo(fila);
    if (motivo) {
      veredictos.push({ estado: "rechazada", fila, motivo });
      continue;
    }

    const repiteA = repetidas.get(fila.numero);
    if (repiteA !== undefined) {
      veredictos.push({
        estado: "rechazada",
        fila,
        motivo: `Esta institución ya aparece en la fila ${repiteA} de este mismo archivo.`,
      });
      continue;
    }

    /*
     * La comuna se comprueba contra el catálogo ANTES de insertar. La clave foránea
     * la cazaría igual, pero saldría como «error interno del servidor», que le dice
     * a quien subió el archivo que el producto está roto en vez de que hay un código
     * mal escrito en su fila 47.
     */
    const territorio = resolverComuna(fila.cut, catalogo);
    if ("motivo" in territorio) {
      veredictos.push({ estado: "rechazada", fila, motivo: territorio.motivo });
      continue;
    }

    const yaExiste = existentes.get(normalizarNombre(fila.nombreLegal));
    if (yaExiste) {
      veredictos.push({ estado: "ya-existe", fila, organizationId: yaExiste });
      continue;
    }

    veredictos.push({ estado: "nueva", fila, cutResuelto: territorio.cut });
  }

  const hayRechazos = veredictos.some((v) => v.estado === "rechazada");
  if (!aplicar || hayRechazos) {
    /*
     * Se devuelve `aplicado: false` incluso cuando se PIDIÓ aplicar y no se pudo.
     * El campo dice lo que pasó, no lo que se pidió: quien automatice esto tiene
     * que poder distinguir «no escribí porque era un ensayo» de «no escribí porque
     * doce filas estaban mal», y para eso está `rechazadas`.
     */
    return resumir(veredictos, lectura.separador, lectura.problemas, false);
  }

  for (const v of veredictos) {
    if (v.estado !== "nueva") continue;
    const org = await createOrganization(tx, {
      legalName: v.fila.nombreLegal.trim(),
      kind: v.fila.tipo as TipoOrganizacion,
      // El CÓDIGO al que se resolvió, no lo que traía el archivo: ahí puede venir
      // «Chillán» y en la base tiene que entrar «16101».
      comunaCut: v.cutResuelto ?? null,
    });
    // El identificador vuelve en el veredicto: es lo que el controlador necesita
    // para dejar un apunte POR organización, y lo que quien llamó necesita para
    // saber qué se creó sin volver a consultar.
    v.organizationId = org.organizationId;
  }

  return resumir(veredictos, lectura.separador, lectura.problemas, true);
}
