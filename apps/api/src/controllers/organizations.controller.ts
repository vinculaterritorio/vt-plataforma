/**
 * Directorio de organizaciones.
 *
 * Existe porque RF-003 —relacionar múltiples organizaciones con un proyecto— no
 * es operable sin él: el único listado que había, `/admin/organizations`, exige
 * `platform.admin`, y un gestor institucional no puede llamarlo. La alternativa
 * era una pantalla que pide un uuid escrito a mano, que no es una pantalla.
 *
 * `organization` no está bajo RLS a propósito (plano de identidad global,
 * ADR-045): entre miembros del ecosistema saber qué instituciones participan no
 * es un secreto. Lo que sigue protegido es todo lo que cuelga de cada una. Aun
 * así exige contexto activo: no es público. Y ESCRIBIR no se hace aquí, sino en
 * `/admin/organizations`, donde ya vivía el alta.
 *
 * EL TOPE DEJA DE SER MUDO (10-09-2026)
 * -------------------------------------
 * Este listado tenía `LIMIT 50` y ninguna forma de saber si eran todas. Cincuenta
 * de cincuenta y cincuenta de ochenta se leen exactamente igual. Peor: la ficha
 * de una organización —`/organizations/[id]`— resolvía su nombre buscándolo
 * DENTRO de este listado, así que a partir de la número 51 la ficha mostraba
 * «Organización del ecosistema» en vez del nombre, sin error y sin aviso. La
 * ausencia de información parecía información.
 *
 * Ahora el listado acepta `limit`/`offset` y responde `X-Total-Count`, que es la
 * misma forma que usa `GET /needs` desde el 06-09. NO se inventa una tercera
 * forma de paginar: la puerta cuenta las formas en uso y el tope es dos.
 *
 * Y la ficha ya no se saca del listado: para eso está `GET /organizations/:id`.
 */
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import { Request, Response } from "express";
import { withTenantContext } from "@vt/auth";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { RequirePolicy } from "../guards/policy.guard";
import { acotarLimite, acotarDesplazamiento } from "../listado/tope";
import { isUuid } from "../db/membership.repository";
import { createOrganization, existeComuna, isOrgKind, updateOrganization, type FichaOrganizacion } from "../db/platform-admin.repository";
import { domainCtx } from "./support";
import { registrarEvento } from "../modules/audit/audit.service";
import { withTx } from "@vt/auth";
import { aConsulta } from "../busqueda/consulta";
import { alcanceDeLaFila, alcanceVigente } from "../territorio/alcance";
import {
  leerCobertura,
  normalizar,
  reemplazarCobertura,
  type EntradaDeCobertura,
} from "../db/cobertura.repository";

/** El identificador de correlación que el middleware deja en la petición. */
const cid = (req: Request): string =>
  ((req as unknown as { correlationId?: string }).correlationId as string) || "";

/** Una fila del directorio, tal y como la devuelve la base. */
type Fila = Record<string, unknown>;

/** Las filas de una consulta, venga el arreglo o el objeto de `pg` con `rows`. */
const filasDe = (r: unknown): Fila[] =>
  Array.isArray(r) ? (r as Fila[]) : ((r as { rows?: Fila[] }).rows ?? []);

/*
 * LA REGIÓN SALE DEL CATÁLOGO, NO DEL TEXTO LIBRE — 19-09-2026.
 *
 * `region` es una columna de texto heredada, y desde la migración 0057 el sitio
 * donde una organización está de verdad es `comuna_cut`. La red ya resolvía así
 * —`COALESCE(r.nombre_corto, o.region)`— y este directorio no, con una
 * consecuencia que se ve de un vistazo: las cinco organizaciones del corpus salían
 * ubicadas en el mapa y VACÍAS en el directorio. Dos pantallas del mismo producto
 * en desacuerdo sobre dónde está una institución.
 *
 * El `COALESCE` deja el texto como respaldo para las que aún no declaran comuna,
 * que son todas las que existían antes. No se borra: se relega.
 *
 * Y se añade la COMUNA, que es la precisión que el texto nunca tuvo: una ficha que
 * dice «Ñuble» y no «Chillán Viejo» ha perdido lo que el catálogo aporta.
 */
const comoFicha = (f: Fila) => ({
  id: f.id,
  legalName: f.legal_name,
  kind: f.kind,
  abbreviation: f.abbreviation ?? null,
  region: f.region ?? null,
  comuna: f.comuna ?? null,
  comunaCut: f.comuna_cut ?? null,
  email: f.email ?? null,
  website: f.website ?? null,
  description: f.description ?? null,
  createdAt: f.created_at,
  updatedAt: f.updated_at,
});

const noExiste = (req: Request): NotFoundException =>
  new NotFoundException({
    error: {
      code: "VT_NOT_FOUND",
      message: "Esa organización no está en el directorio.",
      correlationId: cid(req),
    },
  });

@Controller("organizations")
export class OrganizationsController {
  @Get()
  @RequirePolicy("organization.view")
  async listar(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Query("q") q?: string,
    @Query("limit") limit?: string,
    @Query("offset") offset?: string,
    @Query("region") region?: string,
    @Query("comuna") comuna?: string,
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);

    // El texto viaja como parámetro. Interpolarlo daría a cualquiera con sesión
    // un SELECT arbitrario, y aquí NO hay RLS que limite el daño.
    const filtro = (q ?? "").trim();
    const limite = acotarLimite(limit);
    const desplazamiento = acotarDesplazamiento(offset);

    /*
     * FILTRO TERRITORIAL — lo que el catálogo de la 0057 hace posible y hasta hoy
     * no se podía preguntar: «qué organizaciones hay en Chillán Viejo».
     *
     * Un código mal formado o que no existe da 400 y NO una lista vacía. Los dos
     * son fallos de quien llama, pero contestar «cero organizaciones» a una región
     * inventada afirma algo sobre el país que no es verdad: no es que no haya
     * ninguna, es que esa región no existe. Mismo criterio y mismo mensaje que el
     * alta de una organización, que ya apunta a /territorio/*.
     */
    const codigoRegion = (region ?? "").trim() || null;
    const cutComuna = (comuna ?? "").trim() || null;
    const malFormado = (mensaje: string) => {
      throw new BadRequestException({
        error: { code: "VT_VALIDATION_FAILED", message: mensaje, correlationId: cid(req) },
      });
    };
    if (codigoRegion !== null && !/^[0-9]{2}$/.test(codigoRegion)) {
      malFormado("La región se identifica con su código de dos dígitos. Consulta /territorio/regiones.");
    }
    if (cutComuna !== null && !/^[0-9]{5}$/.test(cutComuna)) {
      malFormado("La comuna se identifica con su código territorial de 5 dígitos (CUT). Consulta /territorio/comunas.");
    }

    /*
     * La política del alcance se lee AQUÍ, una vez por petición, y no dentro de
     * la transacción: si la variable de entorno estuviera mal escrita, esto
     * lanza antes de abrir conexión y el error dice qué valor se puso. Ver
     * decisión 4 de ADR-075.
     */
    const alcance = alcanceVigente(process.env);
    const hayFiltroTerritorial = codigoRegion !== null || cutComuna !== null;

    const { filas, total } = await enTransaccion((tx) =>
      withTenantContext(tx, ctx, async (t) => {
        // La búsqueda va por el `tsvector` con índice GIN (`organization.busqueda`,
        // migración 0047), NO por `legal_name ILIKE '%q%'`: aquel hacía scan
        // secuencial —insostenible a escala nacional— y era ciego a la eñe
        // («Ñuble» no casa «%nuble%»). `aConsulta` es el MISMO conversor del
        // buscador global: normaliza la eñe igual que la columna indexada y pone
        // prefijo en la última palabra. Un texto demasiado corto o sólo de
        // símbolos NO acota a «todo» —ese era el viejo agujero del `%`—: acota a
        // nada, con `WHERE false`.
        /*
         * La EXISTENCIA se comprueba contra el catálogo antes de filtrar. Sin
         * esto, `region=99` devolvería cero y quien lo lea concluirá que no hay
         * organizaciones allí, cuando lo que pasa es que la 99 no es una región.
         */
        if (codigoRegion) {
          const hay = (await t.query(`SELECT 1 FROM region WHERE codigo = $1`, [
            codigoRegion,
          ])) as Fila[];
          if (hay.length === 0) {
            malFormado(`No existe ninguna región con el código ${codigoRegion}. Consulta /territorio/regiones.`);
          }
        }
        if (cutComuna) {
          const hay = (await t.query(`SELECT 1 FROM comuna WHERE cut = $1`, [cutComuna])) as Fila[];
          if (hay.length === 0) {
            malFormado(`No existe ninguna comuna con el código ${cutComuna}. Consulta /territorio/comunas.`);
          }
        }

        const consulta = filtro ? aConsulta(filtro) : null;

        /*
         * EL WHERE SE ACUMULA, no se escribe a mano por caso.
         *
         * Con un solo filtro bastaba concatenar; con tres, escribir las
         * combinaciones a mano son ocho ramas y el conteo tiene que repetirlas
         * TODAS. Ese es el defecto clásico de este sitio: un total calculado con
         * un filtro distinto al del listado no es un error visible —sale un número
         * y nadie sospecha—, y aquí la cifra es lo que dice si lo devuelto son
         * todas. Acumulando, listado y conteo consumen las mismas condiciones.
         */
        const condiciones: string[] = [];
        const valores: unknown[] = [];
        const puesto = (v: unknown) => {
          valores.push(v);
          return `$${valores.length}`;
        };

        if (filtro) {
          // Un texto demasiado corto o sólo de símbolos acota a NADA, no a todo:
          // ése era el viejo agujero del `%`.
          if (consulta) condiciones.push(`busqueda @@ to_tsquery('spanish', ${puesto(consulta)})`);
          else condiciones.push("false");
        }
        /*
         * DOMICILIO Y COBERTURA — decisión 4 de ADR-075, aplicada aquí.
         *
         * Hasta hoy el filtro miraba sólo `comuna_cut`, que es DÓNDE ESTÁ la
         * organización. Desde la 0062 también se puede declarar DÓNDE OPERA, y
         * quien busca «quién puede ayudarme en Quirihue» quiere las dos: con sólo
         * el domicilio, una consultora que trabaja allí desde Chillán no existe
         * para quien la necesita.
         *
         * Las dos ramas están implementadas y la política elige (`alcance.ts`).
         * Los dos predicados se construyen SIEMPRE aunque la rama activa use uno
         * solo: son los que marcan cada fila, y una rama que sólo se compila
         * cuando está encendida es una rama sin probar.
         */
        const territorio: string[] = [];
        const territorioCobertura: string[] = [];
        if (codigoRegion) {
          const p = puesto(codigoRegion);
          territorio.push(`left(o.comuna_cut, 2) = ${p}`);
          territorioCobertura.push(`left(oc.comuna_cut, 2) = ${p}`);
        }
        if (cutComuna) {
          const p = puesto(cutComuna);
          territorio.push(`o.comuna_cut = ${p}`);
          territorioCobertura.push(`oc.comuna_cut = ${p}`);
        }

        const hayTerritorio = territorio.length > 0;
        const porDomicilio = hayTerritorio ? `(${territorio.join(" AND ")})` : "false";
        const porCobertura = hayTerritorio
          ? `EXISTS (SELECT 1 FROM organization_cobertura_comuna oc
                      WHERE oc.organization_id = o.id AND ${territorioCobertura.join(" AND ")})`
          : "false";

        if (hayTerritorio) {
          condiciones.push(
            alcance === "solo_domicilio" ? porDomicilio : `(${porDomicilio} OR ${porCobertura})`,
          );
        }

        /*
         * Región y comuna se aplican las DOS, unidas por AND, aunque una implique
         * la otra. Si llegan en desacuerdo --comuna de Ñuble con región de
         * Valparaíso-- el resultado es cero, que es la verdad, en vez de que una
         * gane en silencio sobre la otra.
         */
        const donde = condiciones.length ? `WHERE ${condiciones.join(" AND ")}` : "";

        /*
         * SOLO id y nombre, y no es un descuido: el directorio sirve para elegir
         * una contraparte, no para inspeccionar el ecosistema. Cada campo extra
         * sería una decisión que nadie tomó, y hay una prueba que lo fija. La
         * ficha completa vive en GET /organizations/:id.
         *
         * La excepción es `alcance`, y es una decisión TOMADA: ADR-075 dice que
         * el filtro devuelve domicilio y cobertura «marcando cuál es cuál», y sin
         * marca la lista afirmaría presencia local donde sólo hay cobertura. Sólo
         * viaja CUANDO HAY FILTRO territorial: sin él no significa nada —¿alcance
         * respecto de qué?— y un campo que a veces miente es peor que uno que a
         * veces no está.
         */
        const marca = hayTerritorio
          ? `, ${porDomicilio} AS por_domicilio, ${porCobertura} AS por_cobertura`
          : "";

        const filas = (await t.query(
          `SELECT o.id, o.legal_name${marca}
             FROM organization o
            ${donde}
            ORDER BY o.legal_name
            LIMIT ${puesto(limite)} OFFSET ${puesto(desplazamiento)}`,
          valores,
        )) as Fila[];

        // El total se cuenta con las MISMAS condiciones y sin tope: es la cifra
        // que permite saber si lo devuelto son todas. Contar otra cosa sería peor
        // que no contar, porque parecería una respuesta. Por eso reusa `donde` y
        // los mismos valores, recortados a los del filtro.
        const cuenta = (await t.query(
          `SELECT COUNT(*)::int AS n FROM organization o ${donde}`,
          valores.slice(0, valores.length - 2),
        )) as Fila[];
        return { filas, total: Number(cuenta[0]?.n ?? 0) };
      }),
    );

    res.setHeader("X-Total-Count", String(total));
    res.setHeader("X-Limit", String(limite));
    res.setHeader("X-Offset", String(desplazamiento));

    return filas.map((f) => ({
      id: f.id,
      legalName: f.legal_name,
      // Sólo cuando hubo filtro territorial. Ver `territorio/alcance.ts`.
      ...(hayFiltroTerritorial
        ? { alcance: alcanceDeLaFila(Boolean(f.por_domicilio), Boolean(f.por_cobertura)) }
        : {}),
    }));
  }

  @Get(":id")
  @RequirePolicy("organization.view")
  async ficha(@Req() req: Request, @Param("id") id: string) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);

    // Un id que no es uuid se responde 404 y no se manda a la base: el cast
    // `$1::uuid` reventaría con 22P02 y el cliente vería un 500 donde lo que
    // pasa es que pidió algo que no existe.
    if (!isUuid(id)) throw noExiste(req);

    const filas = await enTransaccion((tx) =>
      withTenantContext(tx, ctx, async (t) =>
        (await t.query(
          `SELECT o.id, o.legal_name, o.kind, o.abbreviation,
                  COALESCE(r.nombre_corto, o.region) AS region,
                  c.nombre AS comuna, o.comuna_cut,
                  o.email, o.website, o.description, o.created_at, o.updated_at
             FROM organization o
             LEFT JOIN comuna c ON c.cut = o.comuna_cut
             LEFT JOIN region r ON r.codigo = c.region_codigo
            WHERE o.id = $1::uuid`,
          [id],
        )) as Fila[],
      ),
    );

    const fila = filas[0];
    // 404 y no una ficha vacía: «no existe» y «existe y no tiene nombre» son
    // cosas distintas, y confundirlas es lo que hacía la pantalla antes.
    if (!fila) throw noExiste(req);
    return comoFicha(fila);
  }

  /**
   * La ficha de MI organización — VT-M01-RF-002.
   *
   * ──────────────────────────────────────────────────────────── POR QUÉ EXISTE
   *
   * Editar una ficha era `PATCH /platform/organizations/:id`, que exige
   * `platform.admin`. Es decir: una universidad no podía corregir su propio
   * correo, ni su web, ni poner la comuna que le falta. Cada cambio de cada
   * institución del país era una petición al dueño de la plataforma --una cola de
   * soporte con forma de producto--.
   *
   * Y la comuna era peor que un trámite: `FichaOrganizacion` NO la incluía, así
   * que una organización creada sin comuna no podía recibirla NUNCA, por ninguna
   * ruta. Se quedaba en «sin ubicar» del mapa nacional para siempre.
   *
   * ──────────────────────────────────────────── QUÉ NO SE PUEDE CAMBIAR AQUÍ
   *
   * El NOMBRE LEGAL y el TIPO. No es un olvido y la pantalla lo dice:
   *
   *   · `legal_name` no tiene restricción de unicidad --lo dice el propio código
   *     de la ingesta--, así que permitir renombrarse a voluntad deja que una
   *     organización adopte el nombre de otra. A escala nacional eso es
   *     suplantación, y la detectaría el suplantado, tarde.
   *   · `kind` decide cómo entra en el emparejamiento y en el directorio; que una
   *     empresa se declare universidad no es mantener su ficha.
   *
   * Las dos siguen siendo del dueño de la plataforma, que puede comprobarlas.
   *
   * ───────────────────────────────────────────────────────────── LA ORGANIZACIÓN
   *
   * SIEMPRE `ctx.organizationId` (ADR-026). No se acepta ningún identificador del
   * cliente, ni en la ruta ni en el cuerpo: si se aceptara, el guard diría que sí
   * --tiene el rol en SU organización-- y la escritura caería en otra.
   */
  @Patch("mine")
  @RequirePolicy("organization.manage")
  async actualizarLaMia(@Body() body: Record<string, unknown>, @Req() req: Request) {
    exigirBaseDeDatos(req);
    const ctx = exigirContexto(req);

    const malo = (mensaje: string): never => {
      throw new BadRequestException({
        error: { code: "VT_VALIDATION_FAILED", message: mensaje, correlationId: cid(req) },
      });
    };

    /** Ausente = no tocar. `null` o vacío = borrar. Son cosas distintas. */
    const texto = (clave: string, max: number): string | null | undefined => {
      if (!(clave in body)) return undefined;
      const crudo = body[clave];
      if (crudo === null) return null;
      const v = String(crudo).trim();
      if (v.length === 0) return null;
      if (v.length > max) malo(`El campo «${clave}» no puede pasar de ${max} caracteres.`);
      return v;
    };

    const ficha: FichaOrganizacion = {};
    for (const [clave, max] of [
      ["abbreviation", 32],
      ["email", 254],
      ["website", 400],
      ["description", 2000],
    ] as const) {
      const v = texto(clave, max);
      if (v !== undefined) ficha[clave] = v;
    }

    // El mismo listón que el alta: el CHECK de la base existe, pero un 500 del
    // motor no le dice a nadie qué escribió mal.
    if (typeof ficha.email === "string" && !/^[^@\s]+@[^@\s]+$/.test(ficha.email)) {
      malo("Ese correo no tiene forma de correo: falta la arroba o sobra un espacio.");
    }

    if ("comunaCut" in body) {
      const crudo = body.comunaCut;
      if (crudo === null || String(crudo).trim() === "") {
        ficha.comunaCut = null;
      } else {
        const cut = String(crudo).trim();
        if (!/^[0-9]{5}$/.test(cut)) {
          malo("La comuna se identifica con su código territorial de 5 dígitos (CUT). Consulta /territorio/comunas.");
        }
        ficha.comunaCut = cut;
      }
    }

    if (Object.keys(ficha).length === 0) {
      malo("No mandaste ningún campo que se pueda cambiar: abbreviation, email, website, description o comunaCut.");
    }

    return withTx(async (tx) => {
      /*
       * La comuna se comprueba contra el catálogo ANTES de escribir. La clave
       * foránea la cazaría igual, pero como «error interno del servidor»: quien
       * está corrigiendo su ficha leería que el producto está roto en vez de que
       * ese código no existe.
       */
      if (typeof ficha.comunaCut === "string") {
        const hay = (await tx.query(`SELECT 1 FROM comuna WHERE cut = $1`, [ficha.comunaCut])) as Fila[];
        if (!(Array.isArray(hay) ? hay : []).length) {
          throw new BadRequestException({
            error: {
              code: "VT_VALIDATION_FAILED",
              message: `No existe ninguna comuna con el código ${ficha.comunaCut}. Consulta /territorio/comunas.`,
              correlationId: cid(req),
            },
          });
        }
      }

      const org = await updateOrganization(tx, ctx.organizationId, ficha);
      if (!org) throw noExiste(req);

      /*
       * La evidencia va en la MISMA transacción: si no entra la constancia, no
       * entra el cambio. Y del detalle sale sólo CUÁNTOS campos se tocaron --la
       * bitácora no lleva texto libre--: para los valores está el estado.
       */
      await registrarEvento(tx, ctx, {
        eventType: "OrganizationUpdated",
        subjectType: "organization",
        subjectId: org.organizationId,
        detail: {
          organizationId: org.organizationId,
          kind: org.kind,
          rowCount: Object.keys(ficha).length,
        },
      });

      return {
        organizationId: org.organizationId,
        organizationName: org.legalName,
        kind: org.kind,
      };
    });
  }

  /**
   * Dónde OPERA mi organización — ADR-075, migración 0062.
   *
   * Leer la propia basta con `organization.view`: quien puede ver la ficha puede
   * ver dónde dice operar. Escribirla exige `organization.manage`, porque es una
   * afirmación sobre uno mismo que el directorio entero va a leer.
   */
  @Get("mine/cobertura")
  @RequirePolicy("organization.view")
  async coberturaDeLaMia(@Req() req: Request) {
    exigirBaseDeDatos(req);
    const ctx = exigirContexto(req);
    return withTx(async (tx) =>
      withTenantContext(tx, ctx, async (t) => ({
        cobertura: await leerCobertura(t, String(ctx.organizationId)),
      })),
    );
  }

  /**
   * La cobertura se manda ENTERA y reemplaza a la anterior.
   *
   * No hay altas ni bajas sueltas: quien mantiene esto la piensa completa, y con
   * un reemplazo mandar lo mismo dos veces no cambia nada. La organización sale
   * SIEMPRE de `ctx.organizationId` (ADR-026); si se aceptara del cuerpo, el
   * guard diría que sí —tiene el rol en SU organización— y la escritura caería
   * en otra.
   */
  @Put("mine/cobertura")
  @RequirePolicy("organization.manage")
  async fijarCoberturaDeLaMia(@Body() body: Record<string, unknown>, @Req() req: Request) {
    exigirBaseDeDatos(req);
    const ctx = exigirContexto(req);

    const malo = (mensaje: string): never => {
      throw new BadRequestException({
        error: { code: "VT_VALIDATION_FAILED", message: mensaje, correlationId: cid(req) },
      });
    };

    const crudas = body.cobertura;
    if (!Array.isArray(crudas)) {
      malo("Manda «cobertura» como una lista. Para no cubrir nada, manda una lista vacía.");
    }
    const lista = crudas as unknown[];

    /*
     * Un tope, y no por rendimiento: 346 comunas más 16 regiones es todo el país,
     * así que cualquier cosa por encima de 400 no es una declaración de cobertura
     * sino un error de quien la construye —o alguien probando el límite—.
     */
    if (lista.length > 400) {
      malo("Son demasiadas: el país entero son 16 regiones o 346 comunas. Declara la región completa en vez de sus comunas una a una.");
    }

    const entradas: EntradaDeCobertura[] = lista.map((cruda, i) => {
      const e = (cruda ?? {}) as Record<string, unknown>;
      const region = String(e.regionCodigo ?? "").trim();
      if (!/^[0-9]{2}$/.test(region)) {
        malo(`La entrada ${i + 1} no trae «regionCodigo» de 2 dígitos. Consulta /territorio/regiones.`);
      }
      const comunaCruda = e.comunaCut;
      if (comunaCruda === undefined || comunaCruda === null || String(comunaCruda).trim() === "") {
        return { regionCodigo: region, comunaCut: null };
      }
      const comuna = String(comunaCruda).trim();
      if (!/^[0-9]{5}$/.test(comuna)) {
        malo(`La entrada ${i + 1} no trae «comunaCut» de 5 dígitos. Déjalo vacío para cubrir la región entera.`);
      }
      return { regionCodigo: region, comunaCut: comuna };
    });

    return withTx(async (tx) =>
      withTenantContext(tx, ctx, async (t) => {
        /*
         * Contra el catálogo ANTES de escribir. Las claves foráneas y el CHECK de
         * la 0062 cazarían lo mismo, pero como «error interno del servidor»: quien
         * está declarando dónde trabaja leería que el producto está roto en vez de
         * que ese código no existe.
         */
        for (const e of entradas) {
          const hayRegion = filasDe(
            await t.query(`SELECT 1 FROM region WHERE codigo = $1`, [e.regionCodigo]),
          );
          if (hayRegion.length === 0) {
            malo(`No existe ninguna región con el código ${e.regionCodigo}. Consulta /territorio/regiones.`);
          }
          if (e.comunaCut !== null) {
            const hayComuna = filasDe(
              await t.query(`SELECT 1 FROM comuna WHERE cut = $1 AND region_codigo = $2`, [
                e.comunaCut,
                e.regionCodigo,
              ]),
            );
            if (hayComuna.length === 0) {
              malo(`La comuna ${e.comunaCut} no existe o no es de la región ${e.regionCodigo}. Consulta /territorio/comunas.`);
            }
          }
        }

        const { subsumidas } = normalizar(entradas);
        const cobertura = await reemplazarCobertura(t, String(ctx.organizationId), entradas);

        /*
         * La bitácora no lleva texto libre —ni la lista de comunas, que además
         * puede ser de 346—: van los CONTADORES. Para saber qué cubre hay que
         * mirar la cobertura, que es dato vivo; el registro dice que alguien la
         * cambió, quién y cuánto.
         */
        await registrarEvento(t, ctx, {
          eventType: "OrganizationCoverageSet",
          subjectType: "organization",
          subjectId: String(ctx.organizationId),
          detail: { rowCount: cobertura.length, subsumidas: subsumidas.length },
        });

        /*
         * `subsumidas` viaja de vuelta. Un servidor que descarta parte de lo que
         * le mandaron y contesta como si nada enseña a desconfiar de lo que
         * devuelve: aquí quien escribió ve que su comuna ya estaba incluida en la
         * región que declaró.
         */
        return { cobertura, subsumidas };
      }),
    );
  }

  /**
   * Alta de organización (R-3).
   *
   * Operador y gestor institucional pueden crear su propia organización.
   * Requiere `organization.create` policy. Operador sin contexto puede hacerlo.
   *
   * organizationId nace en servidor. No inventa membresía ni GORE/CORFO/SERCOTEC.
   */
  @Post()
  @HttpCode(201)
  @RequirePolicy("organization.create")
  async createOrganization_(
    @Body() body: { legalName?: string; kind?: string; comunaCut?: string },
    @Req() req: Request,
  ) {
    const legalName = String(body?.legalName ?? "").trim();
    const kind = String(body?.kind ?? "").trim();
    if (legalName.length < 2 || legalName.length > 200) {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message: "Indica el nombre legal de la organización (entre 2 y 200 caracteres).",
          correlationId: cid(req),
        },
      });
    }
    if (!isOrgKind(kind)) {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message:
            "El tipo debe ser universidad, empresa, estado u operador. No se inventan roles.",
          correlationId: cid(req),
        },
      });
    }

    const comunaCut = body?.comunaCut == null ? null : String(body.comunaCut).trim();
    if (comunaCut !== null && comunaCut !== "" && !/^\d{5}$/.test(comunaCut)) {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message: "La comuna se identifica con su código territorial de 5 dígitos (CUT).",
          correlationId: cid(req),
        },
      });
    }

    const ctx = await domainCtx(req);
    return enTransaccion(async (tx) => {
      if (comunaCut) {
        if (!(await existeComuna(tx, comunaCut))) {
          throw new BadRequestException({
            error: {
              code: "VT_VALIDATION_FAILED",
              message: `No existe ninguna comuna con el código ${comunaCut}. Consulta /territorio/comunas.`,
              correlationId: cid(req),
            },
          });
        }
      }
      const org = await createOrganization(tx, {
        legalName,
        kind,
        comunaCut: comunaCut || null,
      });
      const auditCtx = { ...ctx, organizationId: org.organizationId };
      await registrarEvento(tx, auditCtx, {
        eventType: "OrganizationCreated",
        subjectType: "organization",
        subjectId: org.organizationId,
        detail: { organizationId: org.organizationId, kind },
      });
      return {
        organizationId: org.organizationId,
        organizationName: org.legalName,
        kind: org.kind,
        comunaCut: org.comunaCut ?? null,
      };
    });
  }
}
