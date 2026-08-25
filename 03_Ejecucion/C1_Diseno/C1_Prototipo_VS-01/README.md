# C1-A · Prototipo navegable VS-01 (sin Figma)

**Archivo:** `prototipo.html` — autocontenido, sin dependencias externas. Se abre con doble clic en cualquier navegador.
**Cubre:** WF-01 a WF-10 del PAQUETE COORDINADO DE ARRANQUE §III.5.
**Rol conductor:** Tech Lead / C1 (ver acuerdo de rol en `GOBERNANZA_Registro_Dia0.md` §7).

## Por qué HTML y no Figma

Figma **no aparece** en el DMR V1.0 Baseline ni en ninguno de los 13 anexos controlados: sólo se menciona en el Paquete Coordinado, que es un documento de ejecución (Nivel 2). Por lo tanto, la herramienta de prototipado **no forma parte del alcance congelado** y cambiarla no requiere CR-VT.

Lo que el Gate C1-A exige en sustancia se mantiene íntegro: WF-01 a WF-10 definidos, prototipo navegable, sistema de diseño, responsive, accesibilidad y coherencia del selector de contexto con IAM.

Ventaja adicional: los tokens y componentes ya están escritos en CSS estándar, de modo que migran directo a `/packages/ui` (Next.js + React + TypeScript) sin una etapa de traducción desde una herramienta de diseño.

## Cómo revisarlo

Abre `prototipo.html` y recorre el flujo completo:

1. **WF-01 Login** — prueba los botones "Simular error" y "Simular sesión expirada".
2. **WF-02 Contexto** — con la persona *Multi-membresía* verás el caso crítico: dos membresías activas y una revocada, deshabilitada y no seleccionable.
3. **WF-03 Inicio** — contexto activo visible; empty state con acción.
4. **WF-05 Nueva necesidad** — la organización se deriva del contexto y no es editable; guardar no publica.
5. **WF-06/07 Detalle + IA** — pulsa "Ayúdame a estructurar". Cada sugerencia se puede aplicar, editar o descartar, y queda registrada en el historial. Activa **"IA caída"** en la barra superior para comprobar que se puede seguir trabajando sin IA.
6. **WF-08 Conversión** — stepper de 7 pasos que reutiliza lo ya ingresado.
7. **WF-09 Desafío** — marcado explícitamente como no publicado, con vínculo a la necesidad de origen.
8. **WF-10 Historial** — eventos de negocio con actor y fecha; las sugerencias aplicadas y descartadas quedan registradas.
9. **Administración** — con la persona *Multi-membresía* cambia el contexto a Secretaría Técnica para ver la pestaña; con Gestor institucional se muestra el estado de permiso denegado.

Los cinco componentes añadidos al final se recorren en el mismo flujo: el **combobox** de Territorio en WF-05, el **skeleton** al pulsar "Ayúdame a estructurar", los **toasts** al aplicar o descartar sugerencias, el **modal** que confirma la conversión en WF-08 y el **drawer** que se abre desde el chip de contexto de la barra superior.

Controles de la barra superior (andamiaje del prototipo, no del producto): selector de **persona**, **Escritorio / Móvil** para responsive, e **IA caída** para el modo degradado.

## Design System — los 21 componentes

Button · Input · Textarea · Select · **Combobox** · Checkbox · Status Badge · Context Selector · Stepper · Card · Table/List · Empty State · Alert · **Toast** · **Modal** · **Drawer** · AI Suggestion Panel · Timeline · **Loading/Skeleton** · Error State · Permission State.

Los cinco últimos en incorporarse no son CSS suelto: cada uno resuelve un problema concreto del recorrido y por eso está montado sobre un flujo real.

| Componente | Dónde vive en el VS-01 | Por qué ahí |
|---|---|---|
| **Combobox** | Territorio en WF-05 | El territorio es una lista controlada del ecosistema, demasiado larga para un `select` y que no admite texto libre. Filtra al escribir, se opera con ↑ ↓ Enter Esc, y un territorio fuera del ecosistema activo aparece pero no es seleccionable |
| **Skeleton** | Panel de IA en WF-06 | La generación de sugerencias tarda. El esqueleto tiene la forma de las sugerencias que van a llegar, y el botón queda en estado *loading* con `aria-busy` |
| **Toast** | Aplicar/descartar sugerencia, guardar y seguir, cambio de contexto, creación del desafío | Confirmaciones que no deben interrumpir ni ocupar sitio permanente. Región `aria-live="polite"`, se descartan solas o a mano. No duplican la alerta persistente de "borrador guardado": esa se queda en la pantalla donde el trabajo continúa |
| **Modal** | Confirmación de "Crear desafío en borrador" (WF-08, paso 7) | Es la única acción del recorrido que crea una entidad nueva. El modal enuncia lo que sí y lo que no ocurre: la necesidad se conserva, nada se publica, el envío a admisibilidad no es de este incremento |
| **Drawer** | Cambio de contexto desde el chip de la barra superior | Cambiar de contexto no debería costar abandonar la pantalla. En escritorio es hoja lateral; en móvil, hoja inferior |

**Coherencia con IAM.** El drawer y la pantalla WF-02 construyen sus opciones con la misma función (`opcionCtx`), de modo que la regla —sólo membresías activas, la revocada deshabilitada y no seleccionable, seleccionar no otorga permisos nuevos— no puede divergir entre las dos superficies. Esto es material para la revisión pendiente del IAM Architect: hay un solo sitio que revisar.

**Los 8 estados.** Normal, hover y focus visible por tokens compartidos; *disabled* (opción de contexto revocada, opción de combobox fuera del ecosistema, botón durante la carga); *loading* (skeleton y `.btn[data-cargando]` con `aria-busy`); *error* (combobox con `aria-invalid` más mensaje bajo el campo, toast de error cuando la IA no responde); *responsive* (drawer lateral en 1180 y hoja inferior en 390; toasts a ancho completo en móvil); *accesibilidad* (`role="dialog"` con `aria-modal`, foco atrapado y devuelto al elemento de origen, cierre con Esc y con clic en el velo, `role="combobox"` con `aria-expanded`/`aria-activedescendant`, `aria-live` en los toasts, y `prefers-reduced-motion` respetado en todas las animaciones).

## Trazabilidad

Cada pantalla lleva al pie sus Requirement IDs, verificados uno a uno contra ANX-01 (MRR) y ANX-02 (RTM).

| WF | Requisitos |
|----|-----------|
| WF-01 | VT-INT-IAM-001 · VT-SEC-API-001 |
| WF-02 | VT-UX-CTX-001 · VT-UX-CTX-002 · VT-IAM-RF-002 · VT-IAM-RF-011 |
| WF-03 | VT-UX-IAM-001 · VT-SEC-TEN-001 |
| WF-04 | VT-M03-RF-001 · VT-SEC-TEN-001 |
| WF-05 | VT-M03-RF-001 · VT-UX-FRM-002 · VT-SEC-DAT-001 |
| WF-06 | VT-AI-01-001 · VT-AI-01-003 · VT-AI-IAM-001 · VT-SEC-AI-001 · VT-AI-PRIV-001 |
| WF-07 | VT-M03-RF-001 |
| WF-08 | VT-M03-RF-002 |
| WF-09 | VT-M03-RF-002 · VT-M03-RF-003 · VT-SEC-VIS-001 |
| WF-10 | VT-SEC-AUD-001 · VT-SEC-IAM-006 |
| Permission State | VT-UX-ADM-001 · VT-SEC-TEN-001 |

## Estado frente al Gate C1-A

| Condición | Estado |
|---|---|
| WF-01 a WF-10 definidos | ✅ Implementados y navegables |
| Prototipo navegable | ✅ Recorrido completo del VS-01 |
| Selector de contexto coherente con IAM | ✅ Sólo membresías activas; revocada deshabilitada; el texto declara que no otorga permisos nuevos. **Requiere revisión formal del IAM Architect** |
| Sin funcionalidades fuera del DMR | ✅ Las áreas futuras no aparecen como operativas |
| Design System inicial | ✅ Tokens y los 21 componentes implementados, cada uno usado en un flujo real del VS-01 |
| Responsive | ✅ Escritorio 1180 y móvil 390 |
| Accesibilidad | 🟡 Foco visible, roles ARIA, navegación por teclado y contraste AA en texto principal. **Falta auditoría con lector de pantalla** |
| Revisión UX/Security/Accessibility | 🔴 Pendiente: es revisión humana, no un artefacto |

## Pendientes antes de cerrar C1-A

1. Revisión del selector de contexto por el IAM Architect.
2. Auditoría de accesibilidad con lector de pantalla (referencia AA; el estándar exacto sigue abierto en A4-OI-022).
3. Revisión conjunta UX / Product / Security, que es la condición humana del gate.

## Verificación realizada

Sintaxis JavaScript validada con `node --check`; todos los identificadores referenciados por el script existen en el HTML y ninguno está duplicado; todos los destinos de navegación tienen su pantalla; y las 10 pantallas se revisaron visualmente renderizadas, sin desbordes ni solapamientos.

Los cinco componentes nuevos se ejercitaron en el navegador sobre el recorrido completo, sin errores en consola: filtrado y recorrido por teclado del combobox con selección, estado de error y opción deshabilitada no seleccionable; skeleton y botón en *loading* que dan paso a las sugerencias; toasts en las cuatro situaciones que los usan; modal con foco propio que crea el desafío al confirmar; y drawer que cambia el contexto activo, recalcula la pestaña de Administración, se cierra con Esc y se presenta como hoja inferior en móvil.
