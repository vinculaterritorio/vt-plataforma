// Precarga (NODE_OPTIONS=--import) SOLO para reproducir #266. No cambia a qué
// dirección escucha el servidor: observa el `listening`, avisa al intruso (otro
// proceso) y espera su respuesta antes de dejar seguir, para que la colisión
// ocurra siempre y no por carrera.
import net from "node:net";
import http from "node:http";

const original = net.Server.prototype.listen;
net.Server.prototype.listen = function (...args) {
  const server = this;
  const cbIdx = args.findIndex((a) => typeof a === "function");
  const cb = cbIdx >= 0 ? args[cbIdx] : undefined;
  if (cbIdx >= 0) args.splice(cbIdx, 1);
  server.once("listening", () => {
    const a = server.address();
    if (!a || typeof a === "string" || a.port === 32660) { cb?.call(server); return; }
    const req = http.get(
      { host: "127.0.0.1", port: 32660, path: `/?port=${a.port}&address=${encodeURIComponent(a.address)}`, agent: false },
      (res) => { res.resume(); res.on("end", () => cb?.call(server)); },
    );
    req.on("error", () => cb?.call(server));
  });
  // El callback del usuario ya no se pasa: lo llamamos nosotros tras el aviso.
  // Para que `listening` siga emitiéndose a los demás oyentes, no se toca.
  return original.apply(server, args);
};
