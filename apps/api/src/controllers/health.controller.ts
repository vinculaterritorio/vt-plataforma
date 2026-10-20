/**
 * Salud del servicio — VT-NFR-OBS-001 y VT-INT-OBS-001.
 *
 * «Health checks para componentes críticos» y «health operacional de
 * integraciones». Las dos declaraciones decían lo mismo, medido: **no hay
 * endpoint de salud**, y «con la aplicación sin desplegar no habría quien lo
 * consultara, pero es de lo primero que hace falta el día que se despliegue».
 *
 * Se escribe ahora, antes del despliegue, por el mismo motivo que el límite de
 * peticiones: la plataforma que lo va a alojar lo pide para decidir si mandar
 * tráfico, y llegar sin él significa desplegar a ciegas la primera vez.
 *
 * ---------------------------------------------------- POR QUÉ SON DOS Y NO UNO
 *
 * Responden preguntas distintas y quien las hace es distinto:
 *
 *   · `/health/live`  — «¿el proceso está vivo?». NO toca nada externo. Si
 *     fallara por la base, un hipo del pool haría que el alojamiento reiniciara
 *     el proceso, que es lo peor que puede hacer: matar al único que podría
 *     recuperarse solo.
 *
 *   · `/health/ready` — «¿puede atender?». Sí toca la base y mira la IA. Un
 *     'no' aquí quita al proceso del reparto de tráfico sin matarlo.
 *
 * ------------------------------------------------- QUÉ NO DICEN, Y POR QUÉ
 *
 * Ni versiones, ni cadenas de conexión, ni nombres de tabla, ni el mensaje del
 * error. Son endpoints SIN sesión —una sonda no trae cookie— así que cualquiera
 * en Internet los puede leer: lo que digan es información pública. Dicen si cada
 * pieza responde y cuánto tardó, y el commit del código desplegado.
 *
 * ------------------------------------------ EL COMMIT, Y SÓLO EL COMMIT — #237
 *
 * Hasta el 28-09-2026 esto decía «nada de versiones» sin excepción, y el commit
 * iba sólo al log de arranque. El precio: el vigía (`vigilar-produccion.mjs`)
 * sólo podía saber qué corre producción con el CLI de Railway autenticado y con
 * la línea `[build]` todavía dentro de las últimas del log; sin eso, NO MEDIDO.
 * El dueño pidió el SHA en `/health` (issue #237) y se publica con este balance:
 *
 *   · Qué sale: el SHA de git del código de la imagen (`commit`), o `null`.
 *     Validado como hexadecimal de 7 a 40 caracteres (`identidad-de-build.ts`):
 *     ningún otro valor del entorno se refleja.
 *   · Qué NO sale, y sigue sin salir: versiones de paquetes, de Node o de Nest,
 *     `NODE_ENV`, hosts, puertos, cadenas de conexión, mensajes de error.
 *   · Por qué el SHA sí: el repositorio es privado, así que el SHA no lleva a
 *     ningún código ni a ninguna versión de dependencia; es una etiqueta opaca
 *     para quien no tiene acceso. Para quien lo tiene, cierra el falso verde del
 *     vigía, que fue un incidente real (veinte horas, 17-09-2026).
 *   · Lo que sí filtra, y se acepta: que dos respuestas con SHA distinto
 *     delatan un despliegue. No es un secreto.
 *
 * ---------------------------------------------------------------- LA CACHÉ
 *
 * `ready` guarda su resultado unos segundos. Sin eso, un endpoint público y sin
 * autenticar que hace una consulta a la base es un amplificador: una petición
 * barata para quien la manda y cara para quien la recibe. Y el límite de
 * peticiones no lo cubre, porque cuenta identidades y aquí no hay ninguna.
 */
import { Controller, Get, Res } from "@nestjs/common";
import type { Response } from "express";
import { consultar, hayBaseDeDatos } from "../db/pool";
import { TABLAS_MINIMAS, evaluarEsquema } from "../esquema-minimo";
import { killSwitchActivo } from "../modules/ai/ai.registry";
import { commitDeBuild } from "../identidad-de-build";

/** Segundos que vale una respuesta de `ready`. Ver «LA CACHÉ». */
const CACHE_SEGUNDOS = 5;

type Estado = "ok" | "degradado" | "caido";

interface Comprobacion {
  nombre: string;
  estado: Estado;
  /**
   * Milisegundos medidos, o `null` cuando no se midió nada: sin base
   * configurada no hay consulta, y la IA no llama al proveedor. Un `0` ahí se
   * leía como «respondió al instante» (S-30 de `INVENTARIO_CIFRAS_332.md`, #332).
   */
  latenciaMs: number | null;
  /** Sólo para lo que puede estar apagado a propósito, como la IA. */
  nota?: string;
}

let cacheado: { hasta: number; cuerpo: unknown; codigo: number } | null = null;

/** Sólo para las pruebas: olvida la respuesta guardada. */
export const olvidarSalud = () => {
  cacheado = null;
};

@Controller("health")
export class HealthController {
  /**
   * Vivo. No consulta nada: si este proceso puede contestar, está vivo.
   */
  @Get("live")
  live() {
    return { estado: "ok" as Estado };
  }

  @Get("ready")
  async ready(@Res() res: Response) {
    const ahora = Date.now();
    if (cacheado && cacheado.hasta > ahora) {
      res.status(cacheado.codigo).json(cacheado.cuerpo);
      return;
    }

    const comprobaciones: Comprobacion[] = [await this.base(), this.ia()];

    // La IA degradada no impide atender: el producto está diseñado para seguir
    // sin ella (VT-BPM-003, «si cae la IA, se sigue guardando»). Lo que impide
    // atender es no tener base de datos.
    const base = comprobaciones[0]!;
    const estado: Estado =
      base.estado === "caido"
        ? "caido"
        : comprobaciones.some((c) => c.estado !== "ok")
          ? "degradado"
          : "ok";

    // 503 y no 500: el servicio no está roto, está sin poder atender todavía, y
    // esa diferencia es la que hace que un balanceador reintente en vez de
    // marcar el despliegue como fallido.
    const codigo = estado === "caido" ? 503 : 200;
    // `commit`: SHA o null, nunca otra cosa. Ver «EL COMMIT, Y SÓLO EL COMMIT».
    const cuerpo = { estado, comprobaciones, commit: commitDeBuild() };

    cacheado = { hasta: ahora + CACHE_SEGUNDOS * 1000, cuerpo, codigo };
    res.status(codigo).json(cuerpo);
  }

  /**
   * `/health` a secas — el mismo cuerpo y el mismo código que `/health/ready`.
   *
   * Lo pide el contrato: `specs/001-vs01/contracts/openapi.yaml` declara la ruta
   * `/health`, y `contrato-openapi.test.ts` compara lo declarado contra lo que
   * el AppModule sirve de verdad; una ruta en el papel que nadie sirve sale en
   * la lista `desaparecidas` y pone el test rojo. Fuera de eso, casi toda sonda
   * de alojamiento prueba primero la raíz del recurso.
   *
   * Es un ALIAS, no una segunda comprobación: delega en `ready` para que la
   * caché, el 503 y el criterio de degradado sean UNA sola implementación. Dos
   * endpoints de salud que se calculan por separado acaban discrepando, y el
   * día que discrepen nadie va a saber a cuál creerle.
   *
   * Se descarta la versión que traía el merge del 07-09-2026, que abría un
   * `Pool` propio y devolvía `{status, database, uptime, version, timestamp}`:
   * (a) metía `err.message` en la respuesta de un endpoint público y sin sesión
   * —justo lo que el bloque «QUÉ NO DICEN» de arriba prohíbe, porque el mensaje
   * de `pg` trae la cadena de conexión—; (b) publicaba la versión del paquete,
   * que es reconocimiento gratis; (c) creaba un segundo pool al margen de
   * `db/pool.ts`, sin caché, o sea el amplificador que la caché existe para
   * evitar. Su `health.test.ts` afirma sobre ese cuerpo `{status,database}` y
   * por eso no vale contra esta implementación: quien mide esta ruta es
   * `salud-http.test.ts`, con 9 casos.
   */
  @Get()
  async raiz(@Res() res: Response) {
    return this.ready(res);
  }

  // ------------------------------------------------------------- privados

  private async base(): Promise<Comprobacion> {
    const desde = Date.now();
    if (!hayBaseDeDatos()) {
      return { nombre: "base-de-datos", estado: "caido", latenciaMs: null };
    }
    try {
      /*
       * Se comprueba la RESPUESTA, no sólo que no reventara. Medido en su día:
       * con la primera versión —que sólo miraba si había excepción— quitar la
       * consulta entera dejaba la suite en 7 de 7. Una comprobación de salud que
       * pasa sin haber comprobado nada es peor que no tenerla: dice que sí en el
       * momento exacto en que alguien confía en ella.
       *
       * Y AFIRMA EL ESQUEMA, no sólo la conexión — #175.
       *
       * Esto era `SELECT 1 AS uno`. Probaba el camino entero —pool, conexión,
       * rol, red— y **una base vacía lo pasaba igual**. El 17-09-2026 eso costó
       * una auditoría: la consola de Railway decía «You have no tables» y
       * `/health` decía `ok`, y las dos cosas podían ser ciertas a la vez porque
       * miraban bases distintas. La respuesta salió de consultar por SSH.
       *
       * Ahora la misma consulta contesta las dos preguntas: si vuelve con filas,
       * la conexión funciona; si vuelven las siete, la base es la migrada.
       * Sigue sin tocar datos de negocio, así que no depende de RLS ni de que
       * haya nada dentro.
       */
      const presentes = await consultar<{ table_name: string }>(
        `SELECT table_name FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
        [[...TABLAS_MINIMAS]],
      );

      // La respuesta llegó: la conexión está viva pase lo que pase con el
      // esquema. `caido` se reserva para «no contestó».
      const veredicto = evaluarEsquema(presentes.map((f) => f.table_name));
      if (!veredicto.completo) {
        // Qué falta va al log, no a la respuesta: `/health` es público y no dice
        // nombres de tabla. Lo que el cliente ve es que no puede atender.
        console.error(
          `[salud] la base contesta pero NO tiene el esquema del producto. ` +
            `Faltan: ${veredicto.faltan.join(", ")}. ` +
            `Revisa que DATABASE_URL apunte a la base migrada y que las migraciones se hayan aplicado.`,
        );
        return {
          nombre: "base-de-datos",
          estado: "caido",
          latenciaMs: Date.now() - desde,
          nota: "esquema incompleto",
        };
      }
      return { nombre: "base-de-datos", estado: "ok", latenciaMs: Date.now() - desde };
    } catch {
      // El mensaje del error NO sale: puede traer la cadena de conexión.
      return { nombre: "base-de-datos", estado: "caido", latenciaMs: Date.now() - desde };
    }
  }

  private ia(): Comprobacion {
    // No se llama al proveedor: una sonda cada pocos segundos contra un servicio
    // que se cobra por uso es una factura, no una comprobación. Se mira lo que
    // sí es nuestro —el interruptor— y se dice.
    const apagada = killSwitchActivo();
    return {
      nombre: "asistencia-ia",
      estado: apagada ? "degradado" : "ok",
      latenciaMs: null,
      ...(apagada ? { nota: "interruptor de emergencia activado" } : {}),
    };
  }
}
