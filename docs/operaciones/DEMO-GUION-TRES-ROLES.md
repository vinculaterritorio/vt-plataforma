# Guion de demostración — tres personas, tres papeles

Qué hace cada cuenta, en qué contexto y qué tiene que verse. Sobre
**producción** (<https://www.vinculaterritorio.cl>), con los datos que deja
`db/seed-demo-operadores.sql`.

Sin contraseñas y sin correos: cada persona entra con su propia cuenta de
Google. El procedimiento de datos está en [`DEMO-TRES-CUENTAS.md`](./DEMO-TRES-CUENTAS.md).

---

## Antes de empezar

| | |
|---|---|
| **Tema y densidad** | El interruptor vive en la cuenta. Si se va a proyectar, fijar el tema **claro** antes. |
| **Dos contextos por persona** | Cristóbal y Ricardo tienen dos. Es el corazón de la demostración: **no** empezar sin enseñar el cambio de contexto. |
| **Pantallas que siguen vacías** | Ver la tabla del final. Un vacío ahí **no es un fallo de acceso**: es contenido no sembrado. |

---

## 1 · Cristóbal — la empresa que pide y la universidad que responde

Es el único que tiene los dos lados del triángulo, así que abre la demostración.

| # | Dónde | Qué hacer | Qué tiene que verse |
|---|---|---|---|
| 1 | `/` | Entrar con Google | Vuelve a `/mi-trabajo`, no a la portada |
| 2 | barra superior | Abrir el chip de contexto | **Dos** contextos: la empresa y la universidad |
| 3 | — | Elegir **Cibersecurity For All Spa** (representante empresarial) | El pie del menú dice de qué organización son los datos |
| 4 | `/needs` | Mirar la lista | 6 necesidades · columna **Territorio** · filtro de estado |
| 5 | `/needs` | Pulsar **Borrador**, luego **Todas** | La lista cambia; el recuento cambia; «Todas» nunca desaparece |
| 6 | `/needs/new` | Registrar una necesidad | El CTA **existe** en este contexto: es el rol que puede |
| 7 | chip de contexto | Cambiar a **Universidad Adventista** | Misma persona, otra bandeja. El CTA «Registrar necesidad» **desaparece**: gestión institucional no registra |
| 8 | `/capabilities` | Mirar | 5 capacidades: 3 propias y **2 de la empresa**, compartidas al ecosistema |
| 9 | `/agreements` · `/projects` | Mirar | 2 convenios (uno vigente, uno en borrador) · 2 proyectos (uno en ejecución, uno en formulación) |

**El punto 7 es el argumento**, no un detalle: lo que se puede hacer lo decide
la membresía, no la persona. Conviene decirlo en voz alta mientras se hace.

---

## 2 · Ricardo — el territorio

| # | Dónde | Qué hacer | Qué tiene que verse |
|---|---|---|---|
| 1 | `/` | Entrar con Google | `/mi-trabajo` |
| 2 | chip de contexto | Elegir **Secretaría Técnica de Vinculación Ñuble** (gestor regional) | Contexto de Estado, no de universidad |
| 3 | `/needs` | Mirar | 2 necesidades, en dos estados distintos. **Ninguna de la empresa ni de la universidad** |
| 4 | `/capabilities` | Mirar | **4 capacidades y ninguna propia.** Es lo que el producto existe para hacer: el territorio ve lo que el ecosistema sabe hacer |
| 5 | chip de contexto | Cambiar a **Universidad Adventista** | Otra bandeja, otro rol |
| 6 | `/needs` | Abrir una necesidad estructurada | Historial con lo que pasó y cuándo |

**El punto 3 y el 4 juntos** son la demostración del aislamiento: no ve las
necesidades de nadie más, y sí ve las capacidades que otros comparten. Son dos
reglas distintas y conviene no confundirlas al contarlo.

---

## 3 · Mikhail — la empresa que registra

> **Requiere su primer ingreso.** Hasta que entre una vez con Google no existe su
> identidad y no tiene contextos. Ver `DEMO-TRES-CUENTAS.md`, paso 2.

| # | Dónde | Qué hacer | Qué tiene que verse |
|---|---|---|---|
| 1 | `/` | Entrar con Google | Entra, pero **sin contextos** hasta que se ejecute el paso 3 del procedimiento |
| 2 | — | *(operación re-ejecuta el seed)* | — |
| 3 | chip de contexto | Elegir **Cibersecurity For All Spa** | Representante empresarial |
| 4 | `/needs/new` | Registrar una necesidad | Nace **borrador** y **privada** |
| 5 | `/needs/[id]` | Leer lo que dice la pantalla | «Guardar no publica» y quién puede verlo |
| 6 | `/needs` | Volver a la lista | La suya, entre las demás de la empresa |

---

## Qué NO enseñar, y por qué

| Pantalla | Estado | Qué decir si alguien pregunta |
|---|---|---|
| `/training`, `/internships`, `/funding`, `/knowledge`, `/meetings` | **Vacías** | Los módulos existen y están cableados; no hay contenido sembrado para la demostración. No es un fallo de acceso. |
| `/indicators` | Sin cifras útiles | No hay serie histórica que medir todavía. |
| `/admin/seguridad` | Dice «no verificable» | Es correcto y deliberado: el segundo factor lo decide el proveedor de identidad y la plataforma **no miente** afirmando que está activo. |
| MFA | No existe | Depende del tenant del proveedor (A6). La pantalla lo dice en vez de callarlo. |

**Regla al presentar:** si una pantalla sale vacía, decirlo como lo que es
—«ese módulo aún no tiene contenido cargado»— y no improvisar. El producto
distingue «no hay» de «no puedes ver», y esa distinción es parte de lo que se
está demostrando.

---

## Contenido disponible, medido en producción

Medido con `SET LOCAL ROLE vt_app` y contexto por organización — nunca como
superusuario, que salta la RLS y cuenta de más.

| Organización | Necesidades | Desafíos | Capacidades (propias) | Proyectos | Convenios |
|---|---|---|---|---|---|
| Cibersecurity For All Spa | 6 | 4 | 4 (2) | 0 | 0 |
| Universidad Adventista de Chile | 3 | 1 | 5 (3) | 2 | 2 |
| Secretaría Técnica de Vinculación Ñuble | 2 | 0 | 4 (0) | 0 | 0 |
| *sin contexto activo* | **0** | — | — | **0** | — |

La diferencia entre «capacidades» y «propias» es la visibilidad de ecosistema
funcionando: cada organización ve las suyas más las que otras comparten. Las
necesidades no se comparten nunca, y por eso sus números no se cruzan.
