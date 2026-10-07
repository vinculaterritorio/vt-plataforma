# QA medio: cinco correcciones aisladas

Refs #344. Entrega parcial: puntos 3–7, un commit por punto. Los puntos 1 y 2 permanecen pendientes; no cerrar la issue.

| Punto | Fichero o prueba | Resultado medido: comando y cifra |
| --- | --- | --- |
| 1. Necesidades ajenas | Reservado a #327 y #329 | No modificado ni medido en esta rama. |
| 2. Editar/validar capacidad | Dependiente de #330, reservado a Claude | No modificado ni medido en esta rama; no ampliar permisos ni incorporar un endpoint paralelo. |
| 3. Cabecera recortada | `TopBar.module.css`, `Shell.module.css`, `TopBar-responsive.test.ts`; JSON y PNG en esta carpeta | `node gobernanza/evidencia/issue-344/medir-cabecera.cjs --antes` y sin `--antes`: contexto/salida completos pasan de **2/9 a 9/9** anchuras (320–1440). Fixture del componente real en Chrome, CSS/tokens reales, foco programático. A 390: contexto 48 px, salida 44 px. `pnpm --dir apps/web exec vitest run src/components/TopBar-responsive.test.ts src/components/TopBar.test.tsx --maxWorkers=1`: antes 1 fallo nuevo; después **11/11**. |
| 4. Duplicados exactos | `platform-admin.repository.ts`, `organizaciones-duplicadas-http.test.ts` | `node --env-file=F:/Code/VT/.env gobernanza/evidencia/issue-344/probar-api.cjs src/organizaciones-duplicadas-http.test.ts`: antes **3 fallos**, después **3/3**, repetible. Dos altas simultáneas: **201/409 y una fila**. Agregando `src/ingesta-organizaciones-http.test.ts src/modules/organizaciones/ingesta.test.ts`: **58/58**. Sólo base desechable propia `vt_codex_344`, clon de `vt_ci_modulos`. |
| 5. Combobox al salir | `packages/ui/src/components/combobox/combobox.test.tsx` | `pnpm --dir packages/ui exec vitest run src/components/Combobox/combobox.test.tsx --maxWorkers=1`: antes **2 fallos/24 aciertos**, después **26/26**. Tab/Shift+Tab cierran; conservan selección y foco externo; los casos previos conservan clic/teclado. |
| 6. Candidatas antes de matching | `challenges/[id]/page.test.tsx` | `pnpm --dir apps/web exec vitest run 'src/app/(protected)/challenges/[id]/page.test.tsx' --maxWorkers=1`: antes **4 fallos nuevos**, después **35/35**. Oculto en draft/submitted/admissible/rejected, disponible en published/closed, como `challenge.matchable`. |
| 7. Cifras y referencias internas | `indicators/page.test.tsx`, `indicators.test.ts`, `IndicatorCatalog.test.tsx` | `pnpm --dir apps/web exec vitest run src/components/IndicatorCatalog.test.tsx src/services/indicators.test.ts 'src/app/(protected)/indicators/page.test.tsx' --maxWorkers=1`: **28/28**, luego servicio **11/11** tras aclarar M08. Antes: página y precisión fallaban. Decimal `3.141592` → **3,1 días**, `0.005` → **Menos de 0,1 días**, cero conserva **0**. Fórmula/fuente del catálogo siguen en detalle nativo cerrado; no cambian cálculos ni estados propuestos. |

`pnpm --dir apps/web exec tsc --noEmit`, `pnpm --dir apps/api exec tsc --noEmit`, `pnpm --dir packages/ui exec tsc --noEmit`: **salida 0**. ESLint de los 9 ficheros TS/TSX web modificados y los 2 API: **salida 0**. `node scripts/check-contrast.mjs packages/ui/src/styles/tokens.css`: **todos los pares críticos cumplen AA**.

## Decisión interina y límites

La duplicación exacta se define como nombre con espacios extremos recortados + tipo. Se serializan las altas con un único bloqueo advisory transaccional, compartido por el alta individual y la ingesta. Evita invertir el orden de bloqueos en archivos concurrentes. Es reversible y no necesita migración. No impone equivalencia de mayúsculas/acentos ni protege cambios de nombre por edición o escrituras SQL ajenas a este repositorio. Rendimiento del bloqueo durante una ingesta no medido.

Las explicaciones corresponden al snapshot actual; las definiciones del catálogo siguen siendo la fuente firmable. Revisiones estáticas BE/BI/FE/UI-UX/QA: sin bloqueo restante en el alcance; CONTRA objetó prueba no portable/repetible, ambas corregidas. No se acredita cierre del gate completo.

## NO MEDIDO

- `pnpm verify`, `pnpm gate`, `pnpm e2e`: prohibidos en esta sesión; la puerta completa corresponde al integrador.
- Aplicación autenticada completa, sesión/contexto/buscador, recorrido real con Tab de la cabecera, axe del nuevo summary, temas/densidades completos. Las capturas de cabecera son una fixture geométrica; el isotipo no carga en ella.
- Producción, migraciones, endpoints/archivos reservados, edición de capacidades y listados ajenos.
- Rendimiento de ingestas concurrentes y unicidad fuera del camino de alta del repositorio.

Las advertencias existentes de `act`, `pg` y formato de módulo de ESLint no son resultados funcionales. Sin despliegue, merge ni cierre de issues. Integración a main a cargo de Claude tras revisión y puerta.
