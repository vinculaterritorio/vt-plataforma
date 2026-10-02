# Recibo — #311 (estados de carga accesibles) y #289 (reparos 1, 2 y 3), medidos en navegador

Fecha: 02-10-2026. Árbol: worktree `agent-a98442d83dac5ebab`, sobre `main` `90cdd53`.
Navegador: Chromium (canal `msedge`), Playwright, un trabajador, cero reintentos.

## Cómo se midió

Sólo los specs afectados, nunca la suite entera, en puertos y base PROPIOS para no
tocar ni el stack de uso (3000/3001, base `vt`) ni la suite del árbol principal
(3100/3101, base `vt_e2e`), y con el candado del árbol principal tomado mientras
corría (una suite pesada a la vez):

```bash
VT_CANDADO_SUITE='F:/Code/VT/.vt-suite.lock' \
VT_E2E_BASE=vt_e2e_agente289 VT_E2E_WEB_PORT=3110 VT_E2E_API_PORT=3111 VT_E2E_OIDC_PORT=9191 \
node scripts/candado-suite.mjs e2e-289-311-tres-specs -- \
  node scripts/e2e.mjs --sin-reconstruir \
  e2e/admin-users-ancho.spec.ts e2e/alerta-a-la-vista.spec.ts e2e/cargando-accesible.spec.ts
```

(`--sin-reconstruir` porque la base se construyó en la primera corrida del día; sin
esa opción la orden es la misma y la reconstruye.) El preflight dio LISTO en cada
corrida medida; dos intentos se negaron con CPU al 91 % y no cuentan.

## Verde — `e2e-verde-28-de-28.log`

Exit 0, **28 passed** de 28: 6 de `admin-users-ancho`, 6 de `alerta-a-la-vista`,
16 de `cargando-accesible`.

`cargando-accesible.spec.ts` (#311), a 1440 px y a 390 px, con la consulta
retenida: una región `role="status"` con el texto de la espera, visible, dentro de
la ventana y sin recorte horizontal; axe (WCAG 2.2 AA, página armada con su shell)
con **0 infracciones** en las 16.

| Pantalla | Consulta retenida | Texto de la región de estado |
|---|---|---|
| `/admin/users` | `/admin/persons/directory` | Cargando personas… |
| `/admin` | `/needs/ai/usage` | Cargando consumo… |
| `/indicators` | `/indicators/definitions` | Cargando indicadores… |
| `/red` | `/network` | Cargando la red de vínculos… |
| `/organizations/[id]` | `/territorio/comunas` | Cargando el catálogo de comunas… |
| `/agreements` (detalle) | `/agreements/{id}/organizations` | Cargando el detalle de este convenio… |
| `/admin/seguridad` | `/admin/security` | Consultando la postura de seguridad… |
| `/cuenta` | `/auth/providers` | Consultando cómo entras… |

## Rojo — `e2e-rojo-resumen.log`

Misma orden (sin `alerta-a-la-vista`), con las fuentes de producto de #311 en su
versión de `90cdd53` y dos mutaciones de control en `MembresiasDePersona`
(el botón vuelve a desmontarse; nombre y rol vuelven a encoger a la par):
exit 1, **19 failed, 3 passed** de 22.

- Las 16 de `cargando-accesible`: no hay región de estado con ese texto.
- `#289 · a 1440 px el rol plegado se lee`: «Gestor regional» se ve 50,53 de 88,53 px.
- `#289 · a 1024 px el rol plegado se lee`: 21,94 de 88,53 px.
- `#289 · con «Ver completa» abierto…`: el foco cayó en `<body>`.

`alerta-a-la-vista` tuvo su propia mutación (el gancho `useAlertaALaVista` vaciado):
exit 1, 6 failed de 6, `viewport ratio 0`. Restaurado: 6 passed.

## Lo que este recibo NO mide

- La cascada de tres «Cargando…» al entrar y el cambio de contexto sin desmontar
  (los otros criterios de #311) no se midieron en navegador aquí: tienen prueba en
  jsdom (`cambiar-contexto-no-desmonta.test.tsx`).
- Las respuestas del API se sirven desde el spec (`page.route`): se mide la
  pantalla, no el API.
- Contraste: lo que axe calcula en esas 16 páginas, en tema claro y densidad por
  defecto. Tema oscuro y densidad compacta, no.
