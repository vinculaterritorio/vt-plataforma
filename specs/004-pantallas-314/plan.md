# Plan 004 — Pantallas que faltan de #314

**Método:** spec-driven. No se construye un requisito sin su S-0nn en `spec.md`. WIP=1: una issue a la vez, en el orden de abajo.
**No se re-decide:** el API y el contrato de esas rutas ya existen. La pantalla llama a lo que hay. No se añade una ruta nueva para «acomodar» la UI.
**Stack:** el del repo (Next.js, NestJS, PostgreSQL). Sin Tailwind, sin JWT en el cliente.

## Orden

| Orden | Requisito | Por qué ahí | Bloqueo |
|---|---|---|---|
| 1 | S-013 | Es una declaración, no una pantalla. Saca dos rutas de la espera sin tocar el ingreso | Ninguno |
| 2 | S-012 | Una sección sobre un historial que ya existe | Ninguno |
| 3 | S-017 | El listado de conocimiento ya existe; falta el enlace a la ficha | Ninguno |
| 4 | S-018 | El alta de fuentes ya existe; falta editar | Ninguno |
| 5 | S-019 | La reunión ya lista participantes; falta sumar | Ninguno |
| 6 | S-014 | Pantalla nueva de administración, sólo plataforma | Ninguno |
| 7 | S-015 | Toca la reserva territorial de #332. La serie es de la organización; la comparación no se abre a cualquier membresía | #332 ya cerrada en su regla |
| 8 | S-016 | Cinco rutas y una confirmación de cierre. Lo último porque es la pieza más grande | Quién postula queda fuera |

## Hecho cuando

`node scripts/check-rutas-huerfanas.mjs` imprime 0 operaciones a la espera de #314. Cada requisito tiene su prueba nombrada en «Verificado por». #314 se cierra en ese momento, no antes.

## Qué este plan no hace

No elige quién postula a una práctica. No retira rutas del contrato. No migra producción. No despliega el API.
