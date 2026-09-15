/**
 * Declaraciones de ambiente para el typecheck de @vt/ui.
 *
 * En apps/web esto lo aporta `next-env.d.ts` (lo genera Next). Este paquete no
 * es Next, así que declara por su cuenta lo mismo: un import de `*.module.css`
 * es un mapa de nombre-de-clase a su versión con hash. Sin esto, `tsc` no sabe
 * qué es `import styles from "./x.module.css"` y da «Cannot find module» en los
 * catorce componentes — un ruido que escondería un error de tipos de verdad.
 */
declare module "*.module.css" {
  const classes: { readonly [key: string]: string };
  export default classes;
}
