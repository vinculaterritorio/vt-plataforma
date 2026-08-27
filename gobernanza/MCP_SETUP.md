# MCP del proyecto — qué hay, para qué, y qué requiere autorización

Los servidores declarados en [`.mcp.json`](../.mcp.json) (alcance proyecto, versionado) se cargan al abrir Claude Code en este repo; la primera vez pide aprobarlos. Requisito ya verificado: Node v24 + npx v11 instalados.

| Servidor | Para qué en este proyecto | Autenticación |
|---|---|---|
| `context7` | Documentación actualizada de librerías del stack (Next.js, NestJS, PostgreSQL/pgvector, Auth0, Terraform) al escribir specs y código | Ninguna |
| `playwright` | Abrir y auditar `definicion/03_Ejecucion/C1_Diseno/C1_Prototipo_VS-01/prototipo.html` (accesibilidad UI-04, estados, teclado) y, después, pruebas E2E de `apps/web` | Ninguna (descarga browser en primer uso) |
| `shadcn` | Design system de `vinculaterritorio-repo/packages/ui` (stack B2: Next.js): componentes accesibles como base de los 21 componentes del prototipo | Ninguna |
| `github` (HTTP oficial) | Issues (carga D1), PRs, branch protection (P-11), gestión del repo `vinculaterritorio/requerimientos` | OAuth: ejecutar `/mcp` en una sesión interactiva y autorizar GitHub |

## Diseño

- **Canva** ya está conectado como conector claude.ai de la cuenta (generación/edición/exportación de diseños y presentaciones — útil para el deck ejecutivo y material del gate). No requiere instalación aquí.
- **Figma MCP no se instala a propósito**: la decisión vigente DA-07 fija el carril C1 en HTML sin Figma (ver C-06). Si el Steering revierte DA-07, se agrega en ese momento.

## Diferidos (agregar cuando exista el recurso)

- **Postgres MCP** (`@modelcontextprotocol/server-postgres` o el de GCP Cloud SQL): cuando exista una base de datos real donde aplicar las migraciones 0001–0003 y correr `db/tests/cross-tenant.sql`. Requiere connection string en variable de entorno, nunca en `.mcp.json`.
- **Terraform/GCP**: cuando se active la infra de `vinculaterritorio-repo/infra/envs/staging/`.

## Conectores claude.ai ya disponibles en la cuenta

Canva, Gmail, Google Calendar, Google Drive, Notion, SurveyMonkey, Typeform. Pendientes de autorización (si se necesitaran): Cognito Forms, Docusign, Jotform, Microsoft 365 — se autorizan desde la configuración de conectores en claude.ai.
