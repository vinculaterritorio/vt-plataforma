# Solicitud Claude Design — Entrega 2 + Entrega 3 (pantallas reales)

**Para:** claude.ai/design · **Proyecto destino:** «VinculaTerritorio VS-01» (`26c44a4a-b7aa-47e1-ba13-ea57e399e8ce`) o uno nuevo titulado **«VinculaTerritorio VS-01 — Pantallas»** si el actual está saturado de previews de átomos.
**Qué no es:** rediseñar tokens, copiar el `prototipo.html` de C1, ni un dashboard de impacto (M10 es P1).
**Qué sí es:** GUI de producto hi-fi, densa, operable, lista para que `packages/ui` + `vt-web` la implementen.

Los HTML de C1 y los previews `01..10-*.html` son **decisiones de base** (recorrido, reglas, tokens). No están escritos en piedra como look-and-feel de producción. Esta entrega **los supera** sin romper las reglas duras de `CLAUDE.md`.

---

## Prompt 0 — Pegar primero (contrato del proyecto)

```
Eres el diseñador de producto de VinculaTerritorio, un SaaS B2B multi-tenant
(universidad–territorio, Chile: Ñuble/Biobío). Usuarios en sesiones largas,
alta densidad de datos, IAM con contexto conmutable, IA acotada con humano
en el circuito. No es un consumer app, no es un chatbot, no es un dashboard
de marketing.

TRABAJO: construir la Entrega 2 (anatomía de 21 componentes) y la Entrega 3
(shell + pantallas reales) en alta fidelidad. No me des un plan: construye
artefactos HTML autocontenidos, uno por archivo, publicables como cards
de Claude Design.

SISTEMA VISUAL — ya existe, no lo rediseñes:
- Tokens de producción: tres capas OkLCh. Componentes SOLO usan --vt-sem-*,
  --vt-space-* (por nombre, nunca 16px), --vt-radius-*, --vt-font-*,
  --vt-motion-*, --vt-ease-*, --vt-density-*. Cero hex, cero --vt-p-*.
- UI: Libre Franklin 400/500/600/700. Mono (IDs, cifras): IBM Plex Mono.
- Iconos: Lucide (línea 1.5, 20px comfortable / 16px compact). Nunca emoji.
- Marca tenant conmutable (--vt-tenant-brand-*). El cobre es SOLO asistencia
  IA. Success/warning/danger/info no son marca.
- Elevación 0–4: sombra Y borde juntos. Modal solo para lo irreversible.
- Movimiento ≤250ms. Nunca animes filas, cifras, skeleton→contenido, badges,
  ni el cambio de contexto.
- Temas: cada pantalla en claro Y oscuro (data-theme). Densidades comfortable
  y compact (compact prohibida bajo 768px).
- Breakpoints obligatorios de cada PANTALLA: 1440, 1024, 390.
- Contraste WCAG 2.2 AA medido: texto 4.5:1, controles 3:1. Color nunca es
  el único portador de significado. Anillo de foco 2px, nunca suprimido;
  en overflow hidden usa foco inset.

REGLAS DE PRODUCTO (inviolables):
1. Guardar ≠ publicar. Toda pantalla que persiste enuncia EN TEXTO quién ve el dato.
2. Cambiar contexto recalcula permisos ya autorizados; no otorga nuevos.
   organizationId jamás aparece como campo editable ni viaja del cliente.
3. Combobox de territorio: opciones deshabilitadas según el ecosistema del
   contexto ACTIVO (runtime), no una lista estática.
4. Panel IA: original vs sugerencia distinguibles (fondo + borde + subrayado
   punteado, no solo color). Nada se incorpora sin acción. «Aplicar» toma el
   texto editado. Evento «aplicada con edición» si difiere. IA caída no impide guardar.
5. Fila de tabla accionable = enlace o botón REAL en el título. Nunca onclick en <tr>.
6. Errores: qué pasó y qué hacer. Cero stack traces, IDs internos o códigos crudos.
7. Password: type="password". Labels siempre visibles.

FUERA DE ALCANCE (no los pintes como si existieran):
- Matching, capacidades, proyectos, tableros M10, comparaciones entre instituciones.
- Opción «Compartible con Secretaría Técnica» (retirada de VS-01 hasta P-05).
- Admisibilidad / bandeja ST de revisión (VS-02).
- SSO institucional, MFA de usuario ordinario.
- Campos «área/categoría» y «contacto/responsable» si no caben con naturalidad:
  márcalos TBD, no los inventes como flujo feliz.

PERSONAS (fixtures del prototipo, reutilízalas; no inventes otras instituciones):
- María: gestora UnACh + Secretaría Técnica Ñuble (multi-membresía; una revocada).
- Rodrigo: gestor institucional Biobío.
- Carla: usuaria empresa, una sola membresía.

ANTIPATRONES: glassmorphism, gradientes decorativos, sombras sin borde,
AI sparkles moradas, bento grids de marketing, ilustraciones vacías, skeletons
que no respetan la forma del contenido, scroll horizontal en tablas a 390px
(a 390 la tabla ES lista de tarjetas).

FORMATO DE CADA ARCHIVO:
<!-- @dsCard group="<grupo>" name="<nombre>" -->
HTML autocontenido. link a tokens.css del proyecto. Pie de trazabilidad:
WF-xx · S-00x · VT-* (solo IDs que existan).
Construye YA el primer entregable; no preguntes confirmación del sistema visual.
```

---

## Prompt 1 — Entrega 2: anatomía (un archivo, tres grupos)

```
Construye AHORA la Entrega 2: hoja de anatomía de componentes, no pantallas.

Archivo: 20-anatomia-componentes.html
group="sistema" name="Anatomía de componentes VS-01"

Para CADA uno de estos 21, una fila: rest / hover / focus-visible / disabled /
(+ loading | error | readonly donde aplique), comfortable y compact, claro y oscuro.
Iconos Lucide. Cero emoji.

Átomos: Button (primario, secundario, terciario, destructivo) · Input · Textarea ·
Select · Checkbox · Radio · Status Badge (draft, structured, converted, archived,
submitted — un tono por estado + texto).
Moléculas: Combobox (opción fuera de ecosistema deshabilitada, visible) · Alert ·
Toast · Card · Skeleton · Empty State.
Organismos: Table (enlace real en título) · Stepper (7 pasos, paso 3 activo) ·
Timeline · Modal (solo confirmación irreversible) · Drawer.
Dominio: Context Selector (membresía revocada disabled) · AI Suggestion Panel
(original vs sugerencia) · Error State · Permission State.

Cada componente lleva en un caption de una línea: «úsalo cuando… / no lo uses para…».
No hagas pantallas aún. Publica este archivo.
```

---

## Prompt 2 — Shell (antes de cualquier WF)

```
Construye AHORA el shell de producto. Sin él las pantallas se rehacen.

Archivo: 30-shell.html
group="producto" name="Shell 1440 / 1024 / 390"

Tres viewports en el mismo archivo (1440 · 1024 · 390), claro y oscuro.

Escritorio 1440: barra superior con chip de contexto (org + rol, siempre visible),
búsqueda local, Lucide; nav lateral colapsable (Mi trabajo, Necesidades, Desafíos,
Historial; Administración solo si el contexto es ST — si no, no la muestres como
rota, no la muestres); área de contenido con breadcrumb; densidad comfortable.

1024: nav colapsada a iconos + tooltip (texto, no solo icono en aria-label).

390: bottom nav ≤4 destinos; chip de contexto abre hoja inferior (drawer);
objetivos ≥44px; compact no existe.

Estados del shell a mostrar como variantes:
- María en UnACh (gestora)
- María intenta usar membresía revocada (opción visible, disabled, texto
  «no otorga permisos nuevos»)
- IA degradada: banner persistente no bloqueante «Asistencia no disponible.
  Puedes seguir guardando.»

No pongas datos de Org B en el chrome de Org A. Publica.
```

---

## Prompt 3 — Pantallas del recorrido (hi-fi, no wireframe)

Pega **uno por sesión**. No pidas las diez de golpe.

### 3a · Acceso + contexto (WF-01, WF-02)

```
Construye 31-acceso-contexto.html (group="flujos" name="WF-01 Acceso y WF-02 Contexto").
1440 y 390, claro y oscuro.

WF-01: login institucional calmado. No expongas Auth0. Campos correo + contraseña
(type=password) con labels visibles. Estados: reposo, error de credencial
(«No pudimos validar. Revisa correo y contraseña.»), sesión expirada
(«Tu sesión caducó. Vuelve a entrar; tu trabajo en borrador no se perdió.»).
Teclado: orden visual. Nada de tokens en la página.

WF-02: lista de membresías ACTIVAS de María. UnACh gestora y ST Ñuble
seleccionables. La revocada visible, disabled, no seleccionable.
Copy: «Seleccionar activa permisos ya autorizados; no otorga nuevos».
Si hubiera una sola membresía, esta pantalla no existiría (autoselección):
muestra una nota de diseño, no un estado falso.

Pie: WF-01 · S-001 · VT-INT-IAM-001 · VT-SEC-API-001
     WF-02 · S-003 · VT-UX-CTX-001 · VT-UX-CTX-002 · VT-IAM-RF-011
```

### 3b · Mi trabajo + lista (WF-03, WF-04)

```
Construye 32-mi-trabajo.html (group="flujos" name="WF-03 Mi trabajo y WF-04 Lista").
1440 / 1024 / 390. Shell del prompt 2.

WF-03: h1 «Mi trabajo». Chip de contexto UnACh / gestora. Acciones rápidas:
«Registrar necesidad» (primario) y «Continuar borrador» (secundario, disabled
con texto si no hay borrador). Tabla/lista de borradores RECIENTES del contexto:
título como enlace real, estado badge, actualizado (IBM Plex Mono, tabular),
visibilidad en caption «Solo tu organización». Empty state con CTA
«Registrar la primera necesidad» — no ilustración decorativa.
NO inventes «tareas pendientes» ni «actividad reciente» (diferidas). Márcalas
TBD en una nota de diseño, no como módulos vacíos que parecen rotos.

WF-04: pestañas Necesidades | Desafíos, búsqueda, filtros de estado.
A 390: tarjetas, nunca tabla con scroll-x.
Permiso denegado (URL directa a org ajena): Permission State de Tanda 4,
no un 404 técnico.

Datos: 4–6 necesidades de UnACh (Ñuble), títulos creíbles de vinculación
territorio (riego, capital humano, pyme forestal). Cero filas de otra org.

Pie: WF-03 · S-004 · VT-UX-IAM-001 · VT-SEC-TEN-001
     WF-04 · S-005 · VT-M03-RF-001
```

### 3c · Necesidad + IA (WF-05, WF-06, WF-07) — la pantalla más importante

```
Construye 33-necesidad-ia.html (group="flujos" name="WF-05..07 Necesidad e IA").
1440: formulario 44ch a la izquierda, panel IA overlay (elevación 2) a la derecha.
1024: panel IA debajo, no aplastado.
390: panel IA como hoja; formulario a ancho completo.

WF-05: org derivada del contexto, readonly, no es un select. Título, descripción
(textarea), territorio = combobox (lista Ñuble; comunas de Biobío visibles pero
disabled si el ecosistema activo es Ñuble). Visibilidad fija «Privada · solo tu
organización» en caption permanente. Guardar borrador no cambia visibilidad.
NO ofrezcas «Compartible con Secretaría Técnica».

WF-06: botón «Ayúdame a estructurar». Skeleton CON LA FORMA de las sugerencias.
Sugerencias: problema / objetivo / territorio propuesto. Original y sugerencia
siempre distinguibles (superficie cobre semántica + borde + subrayado punteado).
Acciones por sugerencia: Aplicar · Editar · Descartar.
Estado «edición en curso»: textarea; Aplicar persiste ESE texto.
Variante «IA caída»: banner + el resto del formulario operable.

WF-07: detalle borrador. Bloque «texto original» inmutable visualmente distinto
de «estructura». Acciones: editar, IA, convertir a desafío. Archivar: solo si
el copy deja claro que no es borrar. Historial recortado (3 eventos) con CTA
al WF-10.

Variantes en el mismo archivo o cards hermanas: empty, loading, error de guardado
(«No se guardó. Revisa la red e inténtalo; el original no se perdió.»).

Pie: S-005 · S-006 · VT-M03-RF-001 · VT-UX-FRM-002 · VT-SEC-DAT-001 ·
     VT-AI-01-001 · VT-AI-01-003 · VT-UX-AI-001
```

### 3d · Conversión + desafío + historial (WF-08, WF-09, WF-10)

```
Construye 34-conversion-historial.html
(group="flujos" name="WF-08 Conversión, WF-09 Desafío, WF-10 Historial").

WF-08: stepper de 7 pasos — Problema, Objetivo, Alcance, Actores, Territorio,
Confidencialidad, Revisión. Reutiliza lo de la Need (campos prellenados,
editables). Paso 7: resumen + modal de confirmación (ÚNICO modal del flujo):
«Se crea un desafío en borrador, privado, no publicado. La necesidad se
conserva. El envío a revisión no está en este incremento.»
Primario del modal: «Crear desafío en borrador».

WF-09: detalle desafío draft. Badge «No publicado». Vínculo a la Need de origen.
Sin CTA de publicar ni de admisibilidad (eso es VS-02; no lo simules).

WF-10: timeline de negocio, no logs. Eventos: NeedCreated, SuggestionApplied,
SuggestionAppliedEdited, SuggestionDiscarded, ChallengeCreated, ContextSwitched.
Actor, fecha (mono), marca «asistencia IA» cuando performed_by_ai. Append-only:
no hay editar/borrar. Vacío: «Aún no hay actividad en este objeto.»

1440 / 390, claro y oscuro. Pie: S-007 · S-008 · VT-M03-RF-002 · VT-SEC-AUD-001 ·
VT-SEC-VIS-001.
```

---

## Prompt 4 — Recorrido navegable (cierre)

```
Construye 35-recorrido.html (group="prototipo" name="Recorrido VS-01 navegable").
Un único HTML con estado mínimo en JS (como el prototipo C1, PERO con el shell
y la fidelidad de los archivos 30–34, no con el look del prototipo viejo).

Recorrido clicable: WF-01 → 02 → 03 → 05 → 06/07 → 08 → 09 → 10.
Controles de andamiaje (no son producto): persona María/Rodrigo/Carla,
viewport 1440/390, interruptor IA caída, tema claro/oscuro.

Demuestra: membresía revocada disabled; org del body ignorada (org siempre
del chip); aplicar sugerencia editada; guardar ≠ publicar; 390 = tarjetas.

Esto sustituye al prototipo C1 como referencia visual de implementación.
El C1 permanece como evidencia histórica en definicion/ (no lo copies).
```

---

## Cómo usarlo

### Desde Cursor (preferido)

1. Settings → MCP → autenticar **claude-design** (detalle: `gobernanza/MCP_SETUP.md`).
2. En el chat: `/design` o «ejecuta Prompt 2 del PROMPT_CLAUDE_DESIGN». El skill `claude-design-vt` toma el canal (MCP → DesignSync → HTML local + Playwright).
3. Un prompt por turno: 0 contrato → 1 anatomía → 2 shell → 3a–3d pantallas → 4 recorrido.
4. El agente `ui-ux` valida (DoD de 7 puntos) y deja el HTML en `specs/001-vs01-ui/design/`.

### Desde claude.ai/design (si el MCP no autentica)

1. Abre [claude.ai/design](https://claude.ai/design) → proyecto **VinculaTerritorio VS-01** (o crea «Pantallas»).
2. Pega **Prompt 0**, espera a que cargue tokens/reglas.
3. Pega **Prompt 1**, luego **2**, luego **3a→3d**, luego **4**. Un archivo por turno.
4. En Cursor, el agente `ui-ux` valida cada HTML y lo versiona en `specs/001-vs01-ui/design/`.

Recién entonces CODE-02/04 implementan en React. No se copia el HTML: se recrea con los patrones de `packages/ui`.

## Criterio de «avanzado» (si falla, se pide de nuevo)

- Se siente producto en producción (Linear / Notion / gov.uk density), no kit de componentes.
- Jerarquía: un `h1` por vista; measure 68ch prosa / 44ch form.
- Empty / loading / error / permission diseñados, no «próximamente».
- Oscuro es luminosidad de superficie, no inversión fea.
- 390 no es desktop encogido.
- Lucide consistente; cero emoji.
- Pie con `S-###` y `VT-*` reales.
