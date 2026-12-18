# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).

## [Sin publicar] — 2026-12-17

### Cambiado
- Dependencias actualizadas dentro de sus rangos semver (sin saltos mayores):
  - Frontend: `next` 16.5.3, `react` / `react-dom` 19.3.1, `lucide-react` 1.94.0, `eslint-config-next` 16.5.3.
  - API: `@nestjs/*` 10.4.22, `pg` 8.23.1, `helmet` 7.2.0, `rxjs` 7.8.2, `reflect-metadata` 0.2.2.
  - Herramientas: `eslint` 10.17.0, `@typescript-eslint/*` 8.76.0, `eslint-plugin-security` 4.2.1,
    `typescript` 5.9.3, `vitest` 3.2.7, `turbo` 2.11.17, `@playwright/test` / `playwright-core` 1.66.0,
    `tsx`, `tsc-alias`, `yaml`.
- Las pruebas que crean necesidades envían `communeCut` y `sectorCode` (calidad en origen) en lugar del
  texto libre de territorio.

### Corregido
- Prueba de aceptación de integraciones: la exclusión de `modules/ai` ahora normaliza el separador de
  rutas de Windows.

### Pendiente (cambios mayores no aplicados)
`@nestjs/*` 12, `helmet` 9, `typescript` 7, `vitest` 5, `jsdom` 31, `jest-axe` 11,
`@testing-library/jest-dom` 8, `@vitejs/plugin-react` 6, `node-fetch` 3, `@types/node` 26.
Requieren decisión y migración propia.
