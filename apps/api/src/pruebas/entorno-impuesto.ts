/**
 * Los valores de entorno que TODA corrida de vitest del API impone, con la
 * configuración que sea.
 *
 * Vivían sólo en `test-setup.ts`, que es un `setupFiles` de `vitest.config.ts`
 * (la suite completa). `vitest.unit.config.ts` no carga ese fichero —exige
 * `DATABASE_URL`, y la configuración unitaria existe justo para correr sin
 * base—, así que el subconjunto de unidad corría con lo que trajera la máquina:
 * sin `AI_PROVIDER`, `ai.test.ts` daba 2 fallos de 59 («AI_PROVIDER no está
 * configurado»), y con el `AI_PROVIDER=gemini` de un `.env` exportado al shell
 * habría construido el adaptador real. Medido el 02-10-2026.
 *
 * Aquí queda UNA lista y la leen las dos configuraciones: `test-setup.ts` la
 * aplica después de cargar el `.env`, y `vitest.unit.config.ts` la pasa como
 * `test.env`. No importa nada: la lee un fichero de configuración.
 *
 * Cada valor responde a un daño concreto:
 *
 *   AI_PROVIDER=mock        · ninguna prueba llama a un proveedor de pago.
 *   GEMINI_API_KEY=''       · y si alguna lo intentara, no lleva credencial (#95).
 *   AUTH0_*=''              · el flujo de acceso se prueba contra el OIDC de
 *                             mentira, nunca contra el tenant real.
 *   AUTH_DEV_LOGIN='false'  · `auth/dev-login.ts` permite fijar contexto sin
 *                             autenticarse; encenderla en la suite enmascararía
 *                             justo lo que hay que probar.
 */
export const ENTORNO_IMPUESTO: Readonly<Record<string, string>> = {
  AI_PROVIDER: "mock",
  GEMINI_API_KEY: "",
  AUTH0_DOMAIN: "",
  AUTH0_CLIENT_ID: "",
  AUTH0_CLIENT_SECRET: "",
  AUTH_DEV_LOGIN: "false",
};
