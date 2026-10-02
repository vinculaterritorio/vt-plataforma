/**
 * Levantar el servidor de una prueba HTTP en 127.0.0.1, que es donde la prueba
 * le va a hablar (#266).
 *
 * Las pruebas piden a `http://127.0.0.1:<puerto>`. Hasta el 29-09-2026 abrían
 * con `listen` en el puerto 0 SIN dirección, y Node entonces escucha en `::` (IPv6 de
 * doble pila). Esa escucha NO reserva `127.0.0.1:<puerto>`: otro proceso puede
 * abrir 127.0.0.1 en ese mismo puerto y, por ser la dirección más concreta,
 * las conexiones a 127.0.0.1 le llegan a él. Medido en Windows 11 con Node 24
 * (dos procesos, los dos órdenes): el bind ajeno sale OK y la petición la
 * contesta el ajeno. En macOS el asignador de puertos efímeros de IPv4 y el de
 * IPv6 no se ven entre sí, así que la colisión ocurre sola; es la firma de
 * #266: 10 de 11 en rojo con «Unexpected token '<', "<!DOCTYPE "…» —el 404 en
 * HTML de OTRO servidor— y en verde la única prueba que espera un 404.
 *
 * Escuchando en 127.0.0.1 el puerto queda tomado en la dirección exacta que
 * usa la URL: un bind ajeno a 127.0.0.1:<puerto> da EADDRINUSE, y uno a `::` o
 * 0.0.0.0 es menos concreto y no le quita las conexiones.
 *
 * No hay reintentos: si el servidor no quedó donde la prueba va a llamar, se
 * para con un error que lo dice, en vez de dejar que cada petición falle con
 * un JSON ilegible.
 */
import type { INestApplication } from "@nestjs/common";
import type { Server } from "node:net";

export const HOST_DE_PRUEBA = "127.0.0.1";

/** El origen `http://127.0.0.1:<puerto>` de un servidor que YA escucha en loopback. */
export function origenDePrueba(server: Pick<Server, "address">): string {
  const dir = server.address();
  if (!dir || typeof dir === "string" || dir.address !== HOST_DE_PRUEBA) {
    throw new Error(
      `El servidor de la prueba escucha en ${JSON.stringify(dir)} y la prueba ` +
        `llamaría a ${HOST_DE_PRUEBA}: las peticiones podrían llegar a otro proceso (#266). ` +
        `Levántalo con escucharEnLoopback().`,
    );
  }
  return `http://${HOST_DE_PRUEBA}:${dir.port}`;
}

/** `app.listen` en un puerto efímero de 127.0.0.1. Devuelve el origen real. */
export async function escucharEnLoopback(app: INestApplication): Promise<string> {
  await app.listen(0, HOST_DE_PRUEBA);
  return origenDePrueba(app.getHttpServer() as Server);
}
