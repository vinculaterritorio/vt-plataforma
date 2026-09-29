/**
 * Lo que el API escribe en el log al arrancar sobre su configuración (#178,
 * LEARN-011). Función pura: recibe el entorno y devuelve las líneas, para que
 * la prueba mida ESTE código y no una copia suya.
 *
 * La URL de la base sale sin usuario ni contraseña. Antes se ocultaba con
 * `/:[^@]*@/`, que corta en la PRIMERA arroba: con una contraseña como `p@ss`
 * el log se quedaba con `ss`. Aquí se parsea la URL y sólo se escriben
 * protocolo, host, puerto y base.
 */
export interface LineasDeArranque {
  log: string[];
  error: string[];
}

export function urlDeBaseSinCredenciales(crudo: string | undefined): string {
  if (!crudo || crudo.trim() === "") return "(not set)";
  try {
    const url = new URL(crudo);
    const puerto = url.port ? `:${url.port}` : "";
    return `${url.protocol}//***@${url.hostname}${puerto}${url.pathname}`;
  } catch {
    // Si no se puede parsear, no se escribe nada de ella: podría ser la clave.
    return "(no se pudo leer)";
  }
}

export function lineasDeArranque(env: NodeJS.ProcessEnv): LineasDeArranque {
  const entorno = env.NODE_ENV || "development";
  const pgsslmode = env.PGSSLMODE || "not set";
  const log = [
    "[build] bootstrap initiated",
    `[build] environment=${entorno}`,
    `[build] database_url=${urlDeBaseSinCredenciales(env.DATABASE_URL)}`,
    `[build] pgsslmode=${pgsslmode}`,
  ];
  const error: string[] = [];
  if ((entorno === "production" || entorno === "staging") && pgsslmode === "disable") {
    error.push(`[ERROR] PGSSLMODE=disable in ${entorno} environment — SSL verification disabled!`);
  }
  return { log, error };
}
