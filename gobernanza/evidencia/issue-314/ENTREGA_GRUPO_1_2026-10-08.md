# Entrega #314 · grupo 1 · incidentes de seguridad

Rama: `codex/314-incidentes`, árbol `F:/Code/VT-codex`.
Código medido: `4a87b3117e0cd0bd2068b99e074dcba2b46ac2ea`.
Trabajo previo conservado en `12d694c`; `origin/main` incorporado sin conflictos
en `9987204`. Integración a cargo de la sesión principal.

`ENCARGO.md` es el alcance: una issue, sólo grupo 1. La consulta mediante
`F:/Code/VT/scripts/gh-vt.ps1 issue view 314` devolvió `Bad credentials
(HTTP 401)`: cuerpo de la issue NO MEDIDO, ninguna diferencia acreditada.
Repositorio contrastado: `vinculaterritorio/vt-plataforma`.

La pantalla `/admin/seguridad` permite registrar, decidir la notificación y
cambiar el estado mediante las tres rutas existentes. No se cambió API ni
contrato. El fallo de postura no impide gestionar incidentes; una consulta de
registros fallida sigue siendo desconocida después de guardar, sin afirmar una
lista completa. Sin límite silencioso de diez registros.

Visibilidad de administración de plataforma explícita, guardar no publica,
decidir no envía avisos externos, cierre con decisión resuelta, nota y
confirmación. Errores sin mensajes internos, con instrucciones específicas
ante sesión, permiso, conflicto o conexión. No se muestran reportantes ni UUID
como texto ni se agregan logs del contenido.

## Evidencia ejecutada

- `pnpm --dir apps/web test src/components/IncidentsPanel.test.tsx
  src/services/security.test.ts src/app/(protected)/admin/seguridad/page.test.tsx`:
  exit 0, 27/27 (panel 19, servicio 5, integración 3), sin advertencias React en
  última ejecución. Axe del panel en jsdom: cero violaciones.
- `pnpm --dir apps/web exec tsc --noEmit`: exit 0.
- `node specs/001-vs01-ui/design/tokens/check-contrast.mjs`: exit 0,
  pares críticos WCAG AA en ambos temas. Esto mide el sistema de tokens,
  no el resultado visual del panel en navegador.
- Tokens CSS comparados con declaraciones de producción: ninguno inexistente;
  cero colores literales y cero `--vt-p-*`. Tipografía usa `font-size`.
- `git diff --check`: exit 0.

Pruebas del servicio cubren respuesta, rechazo y codificación del identificador.
Panel cubre notificación con fecha ISO, contenido con rerender, campos mínimos,
cierre pendiente, nota y confirmación, errores/foco, preservación y doble envío.
Integración cubre acciones accesibles, postura caída, lista desconocida y
ausencia de administración. Datos de casos exclusivamente en pruebas.

## Concilio y límites

SPEC: VT-SEC-IR-001 → S-008 → rutas existentes, decisión interina #314 del
07-10. CODE: evidencia anterior ejecutada por supervisor. REVIEW: controles
del servidor conservan autoridad; no se cierra gate de producto sin medición
visual completa. Revisiones backend, BI, frontend, UI/UX y QA convocadas.

CONTRA textual: «Pruebas del componente aislado pueden pasar mientras ninguna
de sus tres acciones resulta accesible en la pantalla real». Corregido mediante
integración y pruebas de página. «Una mutación quitar return de los wrappers
conservaría las aserciones post()». Corregido con respuesta y rechazo. Los
tokens inexistentes y shorthand tipográfico inválido detectados por UI/UX se
corrigieron. La objeción backend sobre reintentar ante permiso/sesión/conflicto
se corrigió con mensajes por estado seguro.

CONTRA pendiente: los campos libres pueden contener datos personales escritos
por quien opera. La advertencia no acredita un filtro automático. No hay nuevos
campos personales, identidades de reportantes expuestas ni logs agregados.

Navegador real, teclado, objetivos táctiles, densidades/temas visuales, axe en
navegador, autorización y persistencia de extremo a extremo: **NO MEDIDO**.
El stack compartido sirve el árbol principal, no esta rama; no se levantó ni
alteró un stack adicional para acreditar esta entrega. La medición DOM no
suplanta navegador. No se declara el gate completo ni la issue cerrada.

No se ejecutaron verify/gate/e2e, ni se abrieron issues, ni se publicó comentario
de cierre. Sin push, despliegue, migración ni modificaciones directas a los
archivos prohibidos. Los cambios heredados de main provienen del merge exigido
por el encargo.

## Continuación solicitada por el dueño · 08-10-2026

El bloque anterior conserva el corte inicial. Esta continuación acredita
pruebas adicionales y navegador sobre código final
`0d07216f81df1ed8642fa1c7e53077a1ae6ac1fa`.

Se corrigieron dos anuncios de accesibilidad: carga del directorio con
`role="status"` (7c327e2) y fallo con `role="alert"` (9efa4b3). La primera
corrección tiene prueba roja antes del arreglo. Se añadieron casos de cierre
con rerender, foco y retirada de acciones; errores de decisión y cierre con
datos conservados; fallo del directorio distinguible de lista vacía.
Pruebas focalizadas: 31/31, panel 23, servicio 5 e integración 3. Tipos: exit 0.

El preflight normal desde este árbol detectó correctamente diferencias con
los paquetes montados desde el árbol principal. No se midió la rama usando
ese stack. `pnpm preflight --e2e` dio LISTO antes de la corroboración:
CPU 44 %, cero conexiones ajenas, puertos propios libres. Ese modo se usó
como precondición, sin lanzar `pnpm e2e`.

QA preparó una API y web de esta rama en puertos dinámicos y una base clonada
desechable. El supervisor volvió a ejecutar el guion focalizado contra el
clon. Chrome instalado, visible, sin `--enable-automation`; ingreso por sesión
acuñada en memoria, sin Google y con AUTH_DEV_LOGIN=false sólo por proceso.
Los nombres del clon usados en capturas fueron ficticios. Los datos de prueba
nunca se escribieron en las bases compartidas ni en producción.

Corroboración del supervisor en el SHA final:

- Registro desde UI: POST 201. Decisión `no_corresponde`: POST 200.
  Contención y cierre con confirmación: POST 200 en ambas acciones.
  Persistencia SQL: `cerrado|no_corresponde|1` para el registro de esa corrida.
- Cierre con decisión pendiente bloqueado con explicación. Tras cierre,
  formularios ausentes y registro sólo lectura.
- API de incidentes: 401 sin sesión; 403 con sesión sin administración.
- Texto de visibilidad presente. Tab desde título alcanza el selector con
  outline visible. Esto es una comprobación focalizada de teclado, no un
  recorrido exhaustivo de todos los controles.
- Fallo de red **SIMULADO** por aborto de POST: formulario conservado,
  instrucciones sin detalles técnicos, alert enfocado.
- Documento a 390 sin desborde horizontal en esa corrida. La navegación
  inferior del shell tiene desplazamiento horizontal propio; no se declara
  eliminada esa característica ni se modifica el shell en este encargo.

La medición encontró etiquetas de organizaciones con área pulsable de
24 px. 0d07216 las amplía localmente usando el token móvil. Nueva medición:
etiquetas 44 px en los cuatro escenarios a 390; campos y botones también
44 px. La misma regla CSS cubre la confirmación, cuya altura no fue medida
separadamente en navegador.

Axe del panel en light/dark × comfortable/compact × 1440/390: ocho escenarios
con cero violaciones. Tres escenarios desktop devolvieron inicialmente tres
comprobaciones incompletas de contraste por elementos fuera de vista; las
nueve comprobaciones se volvieron a ejecutar con cada elemento centrado y
resolvieron cero violaciones y cero incompletas. Se esperó el término de las
transiciones antes de medir. No se deshabilitaron reglas de contraste.
Temas/densidades se fijaron mediante los atributos de configuración del DOM
en el arnés; no se acredita el flujo de preferencias del usuario.

Recibos versionados: `NAVEGADOR_2026-10-08.json`, `AXE_2026-10-08.json`.
Capturas de viewport: `registro-390.png`, `registro-1440-oscuro.png`,
`incidente-cerrado-1440.png`, `incidente-cerrado-390.png`. Los recibos no
incluyen cookies, cabeceras, cuerpos de red ni URLs de conexión con secretos.
Preparación y guion externo: `F:/Code/qa-314/`; no se añade un arnés de prueba
al producto ni se toca `apps/web/e2e/`.

UI/UX revalidó el SHA final con alcance limitado: anuncio de error y objetivos
táctiles corregidos, tokens existentes, ocho escenarios axe y comprobaciones
visibles resueltas. CONTRA conserva los límites: los campos libres admiten
lo que escriba el operador; la advertencia no es un filtro de datos personales.

NO MEDIDO: navegador sobre la versión anterior al panel, recorrido exhaustivo
de teclado, axe de toda la página, carga de red demorada y fallo de directorio
en navegador (cubiertos en DOM), notificación realizada a la Agencia desde UI
real (fecha ISO cubierta en prueba), altura de confirmación en navegador.
No se declara cerrado un gate completo ni se cierra la issue en GitHub.

Limpieza del supervisor: Chrome y procesos propios detenidos; cuatro puertos
de las últimas dos corridas comprobados libres. Base desechable eliminada
después de verificar cero conexiones; consulta posterior confirmó ausencia.
Sólo los dos includes generados por Next fueron retirados de tsconfig.json,
sin cambios de configuración persistentes. El primer intento de limpieza
desde el worktree no encontró el servicio y no escribió; se ejecutó
correctamente desde el hogar de compose. Stack compartido intacto.
