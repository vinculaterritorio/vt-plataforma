/**
 * Entrada de línea de comandos de `aprovisionar`. Ejecutar DESDE `apps/api`:
 *
 *     pnpm exec tsx src/tools/aprovisionar-cuenta.cli.ts \
 *       --correo <correo> [--plataforma] [--membresia <organizationId>:<rol>]... \
 *       --actor <correo> [--aplicar]
 *
 * Sin `--aplicar` es un ensayo. Procedimiento: docs/operaciones/APROVISIONAR-CUENTAS.md.
 *
 * La carga del `.env` se importa primero, como en `main.ts`: `@vt/auth` captura
 * `DATABASE_URL` al evaluarse. Para apuntar a otra base se exportan
 * `DATABASE_URL` y `DATABASE_MIGRATION_URL` en el entorno del proceso, que
 * mandan sobre el `.env`.
 *
 * Códigos de salida: 0 hecho (o ensayo limpio) · 1 fallo · 2 petición inválida
 * · 3 quedó algo sin poder hacerse (se dice qué y por qué).
 *
 * Este archivo no tiene lógica propia a propósito: todo lo que se puede
 * equivocar vive en `aprovisionar-cuenta.ts`, que sí tiene pruebas.
 */
import "../env";
import { closePool } from "@vt/auth";
import { codigoDeError } from "../common/logging/codigo-de-error";
import {
  ErrorDeAprovisionamiento,
  aprovisionar,
  cargarPeticion,
  leerArgumentos,
  redactar,
} from "./aprovisionar-cuenta";

async function principal(): Promise<void> {
  const informe = await aprovisionar(cargarPeticion(leerArgumentos(process.argv.slice(2))));
  process.stdout.write(`${redactar(informe)}\n`);
  if (informe.pospuestas > 0) process.exitCode = 3;
}

principal()
  .catch((error: unknown) => {
    if (error instanceof ErrorDeAprovisionamiento) {
      console.error(`no se aprovisionó: ${error.message}`);
      process.exitCode = 2;
      return;
    }
    // Sólo el código: el mensaje de pg puede traer el valor de una clave (el correo).
    console.error(`no se aprovisionó: fallo inesperado (código ${codigoDeError(error)}).`);
    process.exitCode = 1;
  })
  .finally(() => closePool());
