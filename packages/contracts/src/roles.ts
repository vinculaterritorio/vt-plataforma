/**
 * Catálogo de roles de membresía — data/roles.md §1 y §4.3.
 *
 * Vive aquí, y no en `apps/web`, porque es un CONTRATO: el valor persistido y
 * enviado es siempre el id snake_case, y este mapa es la única traducción
 * permitida a texto de interfaz (T-02). Estaba en `apps/web/src/services/roles.ts`
 * —que lo sigue reexportando, así que ningún consumidor cambia—, y de allí lo
 * importaba también la prueba de la portada pública.
 *
 * Ese último detalle es el motivo del traslado. La portada se separa a su propia
 * aplicación, y su prueba compara las etiquetas que pinta contra este mapa: no
 * es decoración, es lo que impide que la cara pública invente un rol o renombre
 * uno existente, que ya pasó dos veces («Gestión institucional» donde el
 * producto dice «Gestor institucional»). Si el catálogo se quedara en la
 * plataforma, la portada separada tendría que copiarlo —y una copia de un
 * catálogo es un catálogo que se desincroniza— o renunciar a la prueba.
 *
 * Sólo se mueve el MAPA. Las reglas de permiso (`canRegisterNeed`,
 * `canManageMemberships`, …) se quedan en la plataforma a propósito: responden a
 * los guards del API, la portada no las necesita, y traerlas aquí sería mudar
 * decisiones de autorización a un paquete que consume código público.
 */

/** Los tres ids que admite el CHECK de `membership.role` (migración 0001). */
export const ROLE_LABELS: Record<string, string> = {
  gestor_institucional: 'Gestor institucional',
  gestor_regional: 'Gestor regional',
  representante_empresarial: 'Representante empresarial',
};
