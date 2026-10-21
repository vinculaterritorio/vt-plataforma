/**
 * CanalTerritorialController — #005, US2 (T013, T014) y US3 (T020, T021, T024).
 *
 * Las rutas del canal territorial. Una decisión de emplazamiento, tomada antes
 * de escribir nada y quedando aquí escrita:
 *
 *   · `GET /canal-territorial/borradores` y `GET /canal-territorial/borradores/:id`
 *     llevan el prefijo propio y vivirían naturalmente en
 *     `@Controller("canal-territorial")`.
 *   · `POST /needs/:id/validacion` NO: su prefijo es `/needs`, que ya es de
 *     `NeedsController`. Las opciones eran o abrir un segundo
 *     `@Controller("needs")` aquí (la superficie `/needs` partida en dos
 *     ficheros, y dos clases peleando por el mismo prefijo), o poner el
 *     handler en `NeedsController` (el acto del canal viviendo lejos del canal).
 *
 * Se elige la tercera vía: `@Controller()` a secas, con las rutas COMPLETAS en
 * cada método. Así las rutas de US2 y US3 viven en UN solo controlador, como
 * pide tasks.md («el mismo controlador/servicio»), sin tocar la superficie de
 * `NeedsController`. El costo —el prefijo deja de estar en el decorador de
 * clase— se paga de una forma visible; el `politicas-cableadas` sigue viendo
 * el router real y exigiendo su `@RequirePolicy` en cada handler.
 *
 * QUÉ NO HACE este controlador: decidir quién ve qué. La cola, el acto y la
 * carga delegan en `need.service` y `canal/carga.service`, y lo que cada
 * sesión lee lo decide la base — la política de la 0124 con el alcance
 * `canal_validacion` que declara `@vt/auth`, y la 0125 para el lote—, no un
 * filtro por organización escrito aquí (S-004).
 */
import { Controller, Get, Post, Body, Param, Query, Req, HttpCode, BadRequestException } from "@nestjs/common";
import type { Request } from "express";
import type { RequestContext, NeedValidacionInput } from "@vt/contracts";
import * as needService from "../modules/needs/need.service";
import * as cargaService from "../modules/canal/carga.service";
import { enTransaccion } from "../db/pool";
import { RequirePolicy } from "../guards/policy.guard";
import { exigirBaseDeDatos, exigirContexto } from "./needs.controller";

type Fila = Record<string, unknown>;

/**
 * La ficha mínima de la cola (validacion.md): título, sector, comuna, fecha y
 * el `desiredVisibility` como NOTA — el deseo del gestor, que nunca gobierna
 * (FR-003). El `contactEmail` NO viaja en listados, jamás: es PII mínima
 * (FR-001) y sólo sale en la ficha individual de quien valida.
 */
const comoBorradorDeLaCola = (fila: Fila) => ({
  id: fila.id,
  title: fila.title,
  sectorCode: fila.sector_code ?? null,
  communeCut: fila.commune_cut ?? null,
  communeName: fila.commune_name ?? null,
  createdAt: fila.created_at,
  desiredVisibility: fila.desired_visibility ?? null,
});

/**
 * La ficha individual de quien valida: la de la cola más el texto, el estado,
 * de quién es y el contacto. Ésta es la ÚNICA respuesta del API donde el
 * `contactEmail` de una necesidad del canal sale a otra organización, y sólo
 * para la que tiene el mandato (0122).
 */
const comoBorradorDelCanal = (fila: Fila) => ({
  ...comoBorradorDeLaCola(fila),
  description: fila.description,
  status: fila.status,
  // La visibilidad VIGENTE: la que quien valida fijó al admitir. El deseo
  // del gestor viaja aparte, como nota (`desiredVisibility`), y nunca gobierna.
  visibility: fila.visibility,
  organizationName: fila.organization_name ?? null,
  contactEmail: fila.contact_email ?? null,
});

@Controller()
export class CanalTerritorialController {
  /**
   * La cola de quien valida (T013, FR-007). `?estado=draft` (defecto) son los
   * borradores pendientes del canal, de CUALQUIER organización territorial;
   * `?estado=archivados` los que el canal archivó. Para quien no tiene mandato
   * la respuesta es 200 con la cola vacía — el contrato de validación lo dice
   * así: la lectura no filtra por parámetros lo que la identidad no puede ver,
   * y la ruta de decisión es la que 404.
   */
  @Get("canal-territorial/borradores")
  @RequirePolicy("need.view")
  async cola(@Req() req: Request, @Query("estado") estado?: string) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const vista = (estado ?? "").trim() || "draft";
    const { items, total } = await enTransaccion((tx) => needService.listarBorradoresDelCanal(tx, ctx, vista));
    return { items: items.map(comoBorradorDeLaCola), total };
  }

  /**
   * La ficha individual (T013): el contacto y el texto, sólo para el mandato.
   * Para cualquier otra organización —y para lo que la política de la 0124 no
   * deja ver: plataforma, ajena, convertida— responde el MISMO 404 que si la
   * necesidad no existiera (FR-010).
   */
  @Get("canal-territorial/borradores/:id")
  @RequirePolicy("need.view")
  async ficha(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const fila = await enTransaccion((tx) => needService.obtenerBorradorDelCanal(tx, ctx, id));
    return comoBorradorDelCanal(fila);
  }

  /**
   * El acto de validar (T014, FR-007). `admitir` (draft → structured, con la
   * visibilidad decidida: defecto `ecosystem`, `public` sólo explícito),
   * `pedir_antecedentes` (sin transición: constancia en la bitácora y sigue
   * draft) y `archivar` (draft → archived). 404 indistinguible para quien no
   * tiene mandato o para lo que no es del canal; 409 si ya fue decidido; 400
   * con `accion` desconocida. El guard (`need.validate`) ya cerró la primera
   * puerta antes de que este handler corra.
   */
  @Post("needs/:id/validacion")
  @HttpCode(200)
  @RequirePolicy("need.validate")
  async validar(@Param("id") id: string, @Body() input: NeedValidacionInput, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    // 200 y no el 201 por defecto de Nest: es un ACTO sobre un recurso
    // existente, como `apply-suggestion` — no se crea nada.
    const fila = await enTransaccion((tx) => needService.validarBorradorDelCanal(tx, ctx, id, input ?? ({} as NeedValidacionInput)));
    return comoBorradorDelCanal(fila);
  }

  /**
   * La carga por archivo (T020, FR-008, FR-009). Quien carga es la MISMA
   * autoridad que valida —el mandato (canal_validador, 0122)—: el guard
   * `need.validate` ya cerró la puerta antes de que este handler corra, y sin
   * mandato responde el MISMO 404 indistinguible que en el acto de validar
   * (carga.md dice «403 sin mandato»; el guard deliberó el 404 el 20-10 para
   * FR-010 y se queda consistente con T013/T014 —el cuerpo es el de `noExiste`
   * y no dice por qué no existe—).
   *
   * ENSAYO POR DEFECTO: sin `?aplicar=1` no se crea ningún borrador; el
   * informe se persiste igual (0125), que es lo que después sirve el GET. Sólo
   * `1`/`true` escriben: fail-closed, ante la duda no se escribe.
   *
   * El CSV entra como texto en el campo `csv` (el cuerpo JSON de esta
   * plataforma admite 100 KB —mismo límite que la ingesta de organizaciones—,
   * y el tope de filas de `FILAS_MAXIMAS` cabe de sobra en él). Si el archivo
   * no parsea —vacío, cabecera que no es la plantilla, tope excedido— la
   * respuesta es 400 con el motivo: informa, no corta en silencio.
   *
   * 200 y no 201, como la ingesta de organizaciones: la respuesta es un
   * INFORME y puede describir cero creaciones.
   */
  @Post("canal-territorial/imports")
  @HttpCode(200)
  @RequirePolicy("need.validate")
  async cargar(@Body() body: { csv?: unknown }, @Query("aplicar") aplicar: string | undefined, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const csv = typeof body?.csv === "string" ? body.csv : null;
    if (csv === null) {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message:
            "Manda el archivo en el campo `csv`, como texto. La primera línea son " +
            "las cabeceras: communeCut, sectorCode, description, contactEmail, consent…",
          correlationId: (req as { correlationId?: string }).correlationId || "",
        },
      });
    }
    // Sólo `1` y `true` aplican; cualquier otra cosa —incluido `?aplicar=0`—
    // se queda en ensayo. Fail-closed: ante una duda sobre lo que quiso decir
    // quien llamó, la respuesta correcta es no escribir.
    const escribir = aplicar === "1" || aplicar === "true";
    const informe = await enTransaccion((tx) => cargaService.importarDelCanal(tx, ctx, csv, escribir));
    return cargaService.resumirLaCarga(informe);
  }

  /**
   * El reporte persistente del lote (T021): totales y, fila a fila, resultado,
   * motivo, `needId`/`candidataDe` y la `resolucion` de cada candidata. Sólo
   * para quien tiene mandato, con el mismo guard que la carga: para los demás
   * el MISMO 404 indistinguible —para ellos el lote no existe—.
   */
  @Get("canal-territorial/imports/:id")
  @RequirePolicy("need.validate")
  async informeDeLaCarga(@Param("id") id: string, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    const informe = await enTransaccion((tx) => cargaService.obtenerInformeDeLaCarga(tx, ctx, id));
    const { items, crudas: _crudas, ...totales } = informe;
    return {
      ...totales,
      items: items.map((item) => ({
        nroFila: item.numero,
        resultado: item.resultado,
        motivo: item.motivo,
        needId: item.needId,
        candidataDe: item.candidataDe,
        resolucion: item.resolucion,
      })),
    };
  }

  /**
   * Las candidatas a fusionar pendientes (T024, FR-008/Q3=A): la fila cruda
   * junto al borrador existente con el que chocó (misma comuna + mismo
   * sector) y el lote del que vino. Sólo para quien tiene mandato —mismo
   * guard que la carga y el informe—: para los demás, el MISMO 404
   * indistinguible.
   */
  @Get("canal-territorial/candidatas")
  @RequirePolicy("need.validate")
  async candidatas(@Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    return enTransaccion((tx) => cargaService.listarCandidatasDelCanal(tx, ctx));
  }

  /**
   * El acto de resolver una candidata (T024): `fusionar` la deja `fusionada`
   * vinculada a `candidata_de` —NADA se copia ni se borra; enriquecer el
   * borrador existente es del camino ordinario de edición— y `descartar` la
   * deja `descartada`. 404 indistinguible para quien no tiene mandato o para
   * una candidata que no existe; 409 si otra persona ya la resolvió (la carrera
   * la convierte el candado de la fila en 409); 400 con `resolucion`
   * desconocida. El `:id` es el de la fila del lote (`canal_carga_fila`): la
   * candidata ES la fila, y su vínculo al borrador ya es `candidata_de` —un
   * identificador propio sería una tercera clave que nadie tiene a mano.
   *
   * La segunda barrera del acto vive en la base (ADR-042): el disparador
   * `canal_carga_fila_solo_se_resuelve` (0126) impide reescribir la fila y
   * re-resolver, y firma la decisión con la identidad de la sesión.
   */
  @Post("canal-territorial/candidatas/:id")
  @HttpCode(200)
  @RequirePolicy("need.validate")
  async resolverCandidata(@Param("id") id: string, @Body() input: { resolucion?: unknown }, @Req() req: Request) {
    const ctx = exigirContexto(req);
    exigirBaseDeDatos(req);
    // 200 y no 201: es un ACTO sobre una fila existente, como la validación —
    // no se crea nada; ni siquiera un vínculo, porque candidata_de ya existía.
    return enTransaccion((tx) => cargaService.resolverCandidataDelCanal(tx, ctx, id, input ?? {}));
  }
}
