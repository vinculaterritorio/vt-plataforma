/**
 * Entrada de línea de comandos de `acunarSesion`. Ejecutar DESDE `apps/api`:
 *
 *     pnpm exec tsx src/tools/acunar-sesion.cli.ts <identityId> [organizationId]
 *
 * Imprime el sid por stdout y nada más, para poder capturarlo:
 *
 *     SID=$(pnpm exec tsx src/tools/acunar-sesion.cli.ts 0000…033 0000…005)
 *
 * El resto —quién es, qué rol tiene— va por stderr. La carga del `.env` se
 * importa primero, como en `main.ts`: hay módulos que leen `process.env` al
 * evaluarse y con el entorno vacío eligen mal en silencio.
 *
 * Este archivo no tiene lógica propia a propósito: todo lo que se puede
 * equivocar vive en `acunar-sesion.ts`, que sí tiene pruebas y sabotaje.
 */
import "../env";
import { closePool } from "@vt/auth";
import { acunarSesion } from "./acunar-sesion";

async function principal(): Promise<void> {
  const [identityId, organizationId] = process.argv.slice(2);

  if (!identityId) {
    console.error(
      "uso: tsx src/tools/acunar-sesion.cli.ts <identityId> [organizationId]\n" +
        "     identityId es un uuid de vt_identity, no de person.",
    );
    process.exitCode = 2;
    return;
  }

  const sesion = await acunarSesion({ identityId, organizationId });

  console.error(
    `sesión acuñada para ${sesion.displayName}` +
      (sesion.role ? ` como ${sesion.role}` : " sin contexto elegido"),
  );
  process.stdout.write(`${sesion.sid}\n`);
}

principal()
  .catch((error: unknown) => {
    console.error(`no se acuñó: ${(error as Error)?.message ?? error}`);
    process.exitCode = 1;
  })
  .finally(() => closePool());
