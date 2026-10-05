/**
 * El MOTIVO de un 409 al guardar un borrador, para que lo lea una máquina (#316).
 *
 * `PATCH /needs/{id}` y `PATCH /challenges/{id}` responden 409 `VT_CONFLICT`
 * por dos hechos distintos, y hasta el 05-10-2026 los dos llegaban iguales
 * —mismo código, `details: []`—:
 *
 *   · la versión guardada ya no es la que el cliente leyó (B-06): otra sesión
 *     guardó antes. Se arregla recargando y volviendo a aplicar el cambio.
 *   · el recurso ya no está en borrador (convertido, archivado, enviado a
 *     revisión). No se arregla reintentando: ese guardado no va a pasar.
 *
 * Lo único que los separaba era la frase, y una frase no es un contrato: la web
 * los distinguía releyendo el recurso después del 409.
 *
 * No se inventa un código de error nuevo. El envelope ya tiene `error.details`
 * —lista de objetos con códigos y nombres de campo, nunca valores (#219)— y
 * ahí va: `details: [{ reason: "version_mismatch" }]` o
 * `details: [{ reason: "not_draft" }]`. Los dos valores están declarados en el
 * esquema `Error` del contrato; cambiar uno es romper al cliente que lo lee.
 *
 * El estado se mira ANTES que la versión, así que un recurso fuera de borrador
 * responde `not_draft` mande la versión que mande.
 */
export const MotivoDeConflicto = {
  /** `expectedVersion` no coincide con la versión guardada. */
  VERSION_DESFASADA: "version_mismatch",
  /** El recurso ya no está en borrador y no se edita. */
  NO_ES_BORRADOR: "not_draft",
} as const;

export type ValorDeMotivoDeConflicto = (typeof MotivoDeConflicto)[keyof typeof MotivoDeConflicto];

/** El `details` de un `DomainError` de conflicto con su motivo. */
export const motivoDeConflicto = (motivo: ValorDeMotivoDeConflicto): ReadonlyArray<Record<string, string>> => [
  { reason: motivo },
];
