# CLAUDE.md — Reglas de diseño VinculaTerritorio VS-01

Instrucciones permanentes para trabajar en la interfaz. Aplican a todo el código de interfaz sin excepción.
**Origen:** `design_handoff_vinculaterritorio/CLAUDE.md` del proyecto Claude Design `840550c6` (base entregada por el dueño, 27-08-2026 — L-021), con una corrección medida: el anillo de foco en modo claro usa marca-600 (brand-500 daba 2.96:1 sobre lienzo; ver `tokens/tokens.css:55`).

## Sistema visual

- La fuente única de verdad es `tokens/tokens.css`. No se define ningún color, tamaño, espaciado, radio, sombra ni duración fuera de ese archivo.
- **Ningún componente escribe `--vt-p-*`** (primitivos) ni un literal de color. Solo consume `--vt-sem-*`, `--vt-space-*`, `--vt-radius-*`, `--vt-font-*`, `--vt-motion-*`, `--vt-ease-*`, `--vt-density-*` y, excepcionalmente, `--vt-cmp-*`.
- Un token nuevo de capa 3 (`--vt-cmp-*`) requiere justificación escrita en el PR: qué decisión irreductible representa y por qué no se deduce de la capa semántica.
- La marca es conmutable por tenant (`--vt-tenant-brand-*`, once variables). El cobre (`--vt-sem-ai-*`) y los colores de feedback no lo son.
- El espaciado se escribe por nombre (`var(--vt-space-lg)`), nunca `16px`.

## Accesibilidad — no negociable

- WCAG 2.2 AA: 4.5:1 texto, 3:1 bordes de control y estados. `node tokens/check-contrast.mjs` debe pasar.
- El color nunca es el único portador de significado: todo estado lleva además texto o forma (icono, subrayado, barra lateral, patrón).
- Operable íntegramente por teclado. Orden de tabulación = orden visual.
- Una fila de tabla accionable se activa mediante un **enlace o botón real** dentro de la celda de título. Nunca `onclick` sobre `<tr>`, nunca `tabindex` sobre elementos no interactivos.
- El anillo de foco (`:focus-visible`) nunca se suprime. En contenedores con `overflow:hidden` se usa `.vt-focus-inset`.
- Objetivos táctiles ≥44px bajo 768px. La densidad compact no existe en móvil.
- Campos de contraseña `type="password"`. Etiquetas siempre visibles, nunca solo `placeholder`.
- Todo componente nuevo pasa `axe` sin violaciones y tiene una prueba de recorrido por teclado.

## Reglas de producto

- **Guardar ≠ publicar.** Toda pantalla que guarde algo enuncia en texto quién puede verlo.
- **Cambiar de contexto recalcula permisos ya autorizados; no otorga nuevos.** Tras conmutar contexto, la vista se revalida contra el servidor; nunca se asume continuidad de permisos.
- El combobox de contexto deshabilita opciones **según el ecosistema del contexto activo**, resuelto en tiempo de ejecución, no por una lista estática.
- **Panel de IA**: el texto original y la sugerencia son siempre distinguibles (fondo, borde y subrayado punteado, no solo color). Nada se incorpora sin acción explícita. «Aplicar» toma el texto tal como quedó tras la edición de la persona, y el evento se registra como *aplicada con edición* cuando el texto difiere de la sugerencia original.
- Los errores dicen **qué pasó y qué hacer**. Nunca stack traces, identificadores internos, nombres de servicio ni códigos sin traducción.
- Si un dato o una decisión no está en el brief, se marca `TBD` con la pregunta concreta que hay que responder. No se inventa.

## Movimiento

- Duraciones: `100ms` estados, `150ms` despliegue en sitio, `250ms` entrada de capa. Nada supera 250ms.
- No se anima nunca: entrada de filas/celdas/valores de tabla, cambios de cifra, el reemplazo de skeleton por contenido, los badges de estado, el cambio de contexto.
- `prefers-reduced-motion: reduce` está en el CSS base y no se contrarresta.

## Antipatrones prohibidos

Gradientes decorativos · sombras difusas sin borde · emojis como iconografía · texto gris claro sobre gris · más de un tono por estado en un badge · densidad única · modales para todo (el modal es solo para confirmar lo irreversible) · animación de entrada en contenido de datos · «AI sparkles» moradas.

## Definición de terminado de un componente

1. Los cinco estados interactivos: rest, hover, active, focus-visible, disabled. Y donde corresponda: loading, error, readonly.
2. Las dos densidades, comfortable y compact.
3. Los dos temas, claro y oscuro, verificados con `check-contrast`.
4. Comportamiento responsive declarado en 1440 / 1024 / 390.
5. Prueba de teclado y `axe` sin violaciones.
6. Regla de uso escrita: «úsalo cuando… / no lo uses para…».
7. Cero literales de color y cero `--vt-p-*` en el archivo del componente.

## Nota sobre los previews v1 de esta carpeta

Los previews `01..10-*.html` fueron escritos contra los tokens v1 del prototipo C1 y migrados a este sistema mediante la capa de compatibilidad documentada al inicio de su bloque de estilos. La capa de compatibilidad es **solo del arnés de previews**: el código real de `packages/ui` consume directamente `--vt-sem-*` y nunca los alias v1. La validación pieza a pieza es tarea del rol UI/UX (`.claude/agents/ui-ux.md`).
