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
import { Controller, Get, NotFoundException, Param, Query, Req, Res } from "@nestjs/common";
import { Request, Response } from "express";
import { withTenantContext } from "@vt/auth";
import { enTransaccion } from "../db/pool";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";
import { RequirePolicy } from "../guards/policy.guard";
import { acotarLimite, acotarDesplazamiento } from "../listado/tope";
import { isUuid } from "../db/membership.repository";
import { aConsulta } from "../busqueda/consulta";

/** El identificador de correlación que el middleware deja en la petición. */
const cid = (req: Request): string =>
  ((req as unknown as { correlationId?: string }).correlationId as string) || "";

/** Una fila del directorio, tal y como la devuelve la base. */
type Fila = Record<string, unknown>;

const comoFicha = (f: Fila) => ({
  id: f.id,
  legalName: f.legal_name,
  kind: f.kind,
  abbreviation: f.abbreviation ?? null,
  region: f.region ?? null,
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
  ) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);

    // El texto viaja como parámetro. Interpolarlo daría a cualquiera con sesión
    // un SELECT arbitrario, y aquí NO hay RLS que limite el daño.
    const filtro = (q ?? "").trim();
    const limite = acotarLimite(limit);
    const desplazamiento = acotarDesplazamiento(offset);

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
        const consulta = filtro ? aConsulta(filtro) : null;
        const donde = filtro
          ? consulta
            ? "WHERE busqueda @@ to_tsquery('spanish', $3)"
            : "WHERE false"
          : "";
        const parametros = consulta
          ? [limite, desplazamiento, consulta]
          : [limite, desplazamiento];
        // SOLO id y nombre, y no es un descuido: el directorio sirve para
        // elegir una contraparte, no para inspeccionar el ecosistema. Cada
        // campo extra sería una decisión que nadie tomó, y hay una prueba que
        // lo fija. La ficha completa vive en GET /organizations/:id.
        const filas = (await t.query(
          `SELECT id, legal_name
             FROM organization
            ${donde}
            ORDER BY legal_name
            LIMIT $1 OFFSET $2`,
          parametros,
        )) as Fila[];
        // El total se cuenta con el MISMO filtro y sin tope: es la cifra que
        // permite saber si lo devuelto son todas. Contar otra cosa sería peor
        // que no contar, porque parecería una respuesta.
        const dondeCuenta = filtro
          ? consulta
            ? "WHERE busqueda @@ to_tsquery('spanish', $1)"
            : "WHERE false"
          : "";
        const cuenta = (await t.query(
          `SELECT COUNT(*)::int AS n FROM organization ${dondeCuenta}`,
          consulta ? [consulta] : [],
        )) as Fila[];
        return { filas, total: Number(cuenta[0]?.n ?? 0) };
      }),
    );

    res.setHeader("X-Total-Count", String(total));
    res.setHeader("X-Limit", String(limite));
    res.setHeader("X-Offset", String(desplazamiento));

    return filas.map((f) => ({ id: f.id, legalName: f.legal_name }));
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
          `SELECT id, legal_name, kind, abbreviation, region, email, website,
                  description, created_at, updated_at
             FROM organization
            WHERE id = $1::uuid`,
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
}
