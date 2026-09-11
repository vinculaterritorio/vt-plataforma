# Decisiones que te esperan — 05-09-2026

Cinco módulos seguidos toparon con las mismas ausencias. Ninguna es un problema
técnico: son decisiones de producto o de negocio que el backlog congelado deja
abiertas, y cada una tiene **requisitos concretos parados detrás**.

Están aquí en una sola página porque llevaba toda la noche acumulándolas dentro
de comentarios de código, y ahí no las va a leer nadie.

**Ninguna bloquea seguir construyendo.** En todos los casos se implementó lo que
sí se puede imponer y se dejó escrito, en el código y en su test, qué falta y por
qué. Lo que no se hizo en ningún caso fue inventar el valor y seguir.

---

## 1. No existe modelo de región · **bloquea 5 requisitos, uno P0 de arquitectura**

*Actualizado el 06-09-2026: eran tres. Al medir la trazabilidad contra el
registro maestro ANX-01 —367 requisitos, no los 125 del catálogo de módulos—
aparecieron dos más, y uno de ellos cambia el precio de esperar.*

**Qué falta.** `organization.ecosystem_id` es una columna `uuid` **sin tabla
detrás, sin clave foránea y nula en las cinco organizaciones del seed**. No hay
forma de saber qué organizaciones comparten región.

**Qué está parado por esto:**

| Requisito | Qué pide | Qué se hizo |
|---|---|---|
| VT-M02-RF-007 | visibilidad institucional, regional o autorizada | Dos niveles: `institucional` y `ecosistema`. `regional` se rechaza con un mensaje que explica por qué, no con un 400 mudo |
| VT-M04-RF-009 | ampliar búsqueda interregional sólo cuando esté autorizada | No implementado. Una autorización para cruzar un límite que no existe es teatro |
| VT-M10-RF-004 | ámbito temporal, institucional o regional | Dos ámbitos: `organizacion` y `plataforma`. El temporal sí está completo |
| VT-BPM-010 | la colaboración interregional requiere autorización de ámbito | No implementado, por lo mismo |
| **VT-REQ-ARCH-002** | **P0** — «la multirregionalidad debe ser **estructural** desde V1.0» | **No lo es.** Los otros cuatro son funcionales; éste es de arquitectura |

**Y esto último es lo que cambia el coste.** «Estructural» significa que
atraviesa el esquema: hoy son 61 tablas, y las que llevarían región no son una ni
dos. Decidirlo ahora es añadir una tabla y una clave foránea; decidirlo cuando
haya datos de varias regiones en producción es una migración con datos vivos,
sobre tablas bajo RLS, y con un aislamiento que hoy es `organization_id` a secas.
El coste de esperar no es lineal.

**Lo que dice la documentación ya destilada.** `data/dimensiones.md` §3.1 y §3.2
lo dejan abierto —¿se incorpora el nivel provincia?, ¿se adopta el código único
territorial (CUT)?, ¿ecosistema ≡ región?— y su propio mini-gate acogió esta
objeción, que es exactamente el patrón que me encontré tres veces:

> «declarar "territorio" dimensión canónica cuando la columna real es texto libre
> es prometer lo que el modelo no soporta (patrón X-01)»

**Un precedente que conviene mirar.** `need.visibility` y `challenge.visibility`
aceptan `private`, `ecosystem` y `public` desde la migración 0002, y **la política
RLS de ambas tablas ignora el campo por completo**: `organization_id =
vt_current_org()` y nada más. Hoy son decoración. Ese es el resultado de declarar
un nivel que no se puede imponer.

**Lo que hay que decidir:** modelar `ecosystem` como tabla con pertenencia
explícita (y decidir si es 1:1 con región), o retirar «regional» de los tres
requisitos vía CR. Cualquiera de las dos cierra el asunto; dejarlo abierto es lo
único que no funciona.

---

## 2. Las trece fórmulas de indicadores no están firmadas · **P-03**

**Qué falta.** `data/metricas.md` es taxativo: «toda definición de abajo es
**PROPUESTA del agente pendiente de firma del dueño de analítica (P-03)** — no es
baseline hasta esa firma». Trece fórmulas escritas, cero firmadas.

**Qué se hizo.** Las definiciones viven como **dato** con estado de firma, no
cableadas en código. Nacen `propuesta`; firmar exige quién y cuándo, y no se
puede firmar una fórmula sin numerador ni ventana. El tablero rotula cada tarjeta
con «Fórmula propuesta, sin firmar» mientras lo esté.

**Se cargaron nueve de trece, y las cuatro que faltan tampoco son un olvido:**

- **M-14** («empresas atendidas») y **M-15** («resultado atribuible») están
  `[VACÍO]` en el documento: falta una definición de negocio previa. Una fila con
  el numerador vacío daría a entender que sólo falta calcularla.
- **M-09** y **M-10** son telemetría de Cloud Monitoring, no salen de esta base
  de datos. Cargarlas prometería una serie que nadie escribe.

**Lo que hay que decidir:** firmar las nueve —o las que procedan, corrigiendo lo
que haga falta— y responder qué constituye «empresa atendida» (M-14) y con qué
metodología se distingue atribución de contribución (M-15).

**Cuánto cuesta no decidirlo:** las cifras se pueden ver y discutir, pero ninguna
se puede citar como oficial. Que es exactamente lo correcto mientras no estén
firmadas.

---

## 3. El umbral *small-N* no está fijado · **P-16**

**Qué falta.** El número mínimo de casos por celda para poder publicar una
comparación entre organizaciones sin identificar a personas. `data/privacidad.md`
§3 lo deja `[VACÍO]`: «B4 §90 exige umbral según indicador y contexto — fijarlos
es decisión, no destilación».

**Qué se hizo.** **No se inventó un número.** Sin umbral configurado, la
comparación entre organizaciones se **deniega** nombrando la decisión pendiente
(ADR-027, denegar por defecto). Se lee así:

> «Las comparaciones entre organizaciones necesitan un umbral mínimo de casos
> para no identificar a personas, y todavía no está fijado (decisión P-16,
> data/privacidad.md §3). Configura VT_SMALL_N_THRESHOLD cuando esté acordado.»

Un valor de `0` o negativo se trata como **no configurado**, no como cero: un
umbral de 0 desactivaría la protección pareciendo configurada, que es peor que no
tenerla.

**Lo que hay que decidir:** el número, y si es uno solo o depende de la métrica.
Se configura en `VT_SMALL_N_THRESHOLD`.

---

## 4. La taxonomía de capacidades está vacía

**Qué falta.** Qué categorías tiene el ecosistema de Ñuble. VT-M02-RF-002 pide
«clasificar mediante taxonomía común» y el backlog congelado no trae el árbol.

**Qué se hizo.** La tabla existe, es jerárquica y compartida entre organizaciones
—una taxonomía por institución haría imposible comparar, que es lo único para lo
que sirve—, se administra desde plataforma, y **nace vacía**. Inventar las
categorías desde el código sería decidir producto.

**Cuánto cuesta no decidirlo:** las capacidades se registran y se buscan por
texto igual; lo que no se puede es filtrar por categoría.

---

## 4-bis. Con un solo gestor, un desafío no sale de «enviado a revisión» · **P-05**

*Añadido el 06-09-2026, al cerrar el ciclo de vida de M03.*

**Qué falta.** Quién revisa la admisibilidad cuando la organización tiene una
sola persona con rol de gestión.

**Qué se hizo, y por qué aparece esto.** La revisión exige cuatro ojos: el CHECK
`challenge_revision_no_es_autorrevision` (migración 0036) impide que la haga
quien creó el desafío, y va por **identidad**, no por rol —una regla de rol se
esquivaría cambiando de contexto, porque una misma persona puede tener dos
membresías con roles distintos en la misma organización, y en el corpus sembrado
María las tiene—.

El documento dice que revisa la Secretaría Técnica. **Medido: hoy no puede.**
`challenge` tiene una sola política de RLS, `organization_id =
vt_current_org()`, así que la Secretaría Técnica no ve los desafíos de otra
organización ni para leerlos. El rol `gestor_regional` está en la lista de
revisores para el día que exista una política que se los enseñe; hoy es
inalcanzable.

Consecuencia: la revisión real la hace **otro `gestor_institucional` de la misma
organización**, y una organización que sólo tenga uno se queda atascada. En el
corpus sembrado le pasa a la UnACh, cuya única persona es María.

**Las tres salidas, y lo que cuesta cada una.** (1) Que la Secretaría Técnica vea
los desafíos `submitted` de las organizaciones de su territorio: es una política
de RLS nueva y una decisión sobre qué es «su territorio», que a su vez depende de
la decisión 1 de este documento —no existe modelo de región—. (2) Exigir dos
gestores por organización: barato en código, caro en la realidad. (3) Permitir la
autorrevisión dejando constancia: rompe el control que RF-004 existe para poner.

**Cuánto cuesta no decidirlo:** RF-004, RF-005, RF-006, RF-007, RF-009 y RF-010
funcionan y están probados —47 pruebas contra el motor, 41 por HTTP—, pero en una
organización con un solo gestor el desafío se queda en «enviado a revisión» para
siempre. No es un defecto del código: es la regla de cuatro ojos haciendo su
trabajo sin que haya un segundo par.

---

## 5. No existe el rol «estudiante» · **bloquea que una estudiante postule sola**

**Qué falta.** El catálogo de roles de membresía tiene **tres** —
`gestor_institucional`, `gestor_regional`, `representante_empresarial`— y lo
impone un `CHECK` (migración 0004). `data/roles.md` no menciona «estudiante» en
ninguna parte.

**Qué está parado por esto.** VT-M07-RF-005 pide «permitir postulación o
manifestación de interés». Hoy **una estudiante no puede entrar a la plataforma
y postular por sí misma**, porque no puede tener membresía.

**Qué se hizo.** Lo que sí se puede hacer sin inventar nada: su institución
registra la postulación a su nombre. La postulante es una `person` —el plano de
identidad global, que existe para cualquiera— y se guarda además **quién la
registró**. El día que se añada el rol, la misma tabla sirve sin cambios.

**Lo que hay que decidir:** añadir `estudiante` al catálogo vía CR —toca un
catálogo congelado— o aceptar que las postulaciones las registra la institución.
La segunda opción es coherente y funciona; la primera cambia quién es usuario de
la plataforma, que es una decisión de producto de otro tamaño.

---

## 7. Firmar o rechazar **CR-VT-0001** · **bloquea 6 requisitos, dos de ellos P0**

*Añadido el 06-09-2026, cuando la trazabilidad contra ANX-01 permitió contarlo.*

Estaba en la lista de abajo como un renglón entre otros cinco, y no lo es: es la
decisión con más requisitos detrás después de la del modelo de región, y la única
con **dos P0** parados.

    VT-SEC-IAM-004  (P0)  acceso de soporte excepcional, temporal y auditado
    VT-SEC-ADM-001  (P0)  el mismo requisito, escrito dos veces en el registro
    VT-M01-RF-008         delegar administración bajo control
    VT-IAM-RF-007         administración institucional delegable bajo control
    VT-SEC-IAM-007        revisión periódica de accesos privilegiados
    VT-NFR-SUP-001        diagnóstico de soporte sin acceso indiscriminado

Todos son la misma capacidad: **el act-as**, cerrado a propósito el 05-09-2026.
Su historia completa está en la primera sección de `ESTADO_MEDIDO`, y conviene
recordarla al decidir: **figuró como «verificado» durante meses sin haber
funcionado nunca** —escribía en una tabla que el middleware no lee y calculaba la
respuesta sobre un contexto mutado en memoria—. Cuando se arregló eso, resultó
que la sesión que hace falta **ni siquiera cabe en la tabla**: el CHECK
`vt_session_contexto_coherente` prohíbe organización sin membresía.

**Qué hay que decidir**, y no es «sí o no» a una función: `VT-US-0017` enumera
cinco condiciones para el acceso de soporte, y **dos no se pueden entregar hoy**
—la aprobación de un segundo responsable es imposible porque `claimPlatformAdmin`
sólo permite que exista UN administrador de plataforma, y la notificación a la
organización afectada no existe—. Entregar tres de cinco es recortar un P0 de
seguridad congelado.

Las tres salidas, con lo que cuesta cada una:

1. **Firmar CR-VT-0001 tal cual**: hay que construir el segundo responsable y la
   notificación antes de abrir el act-as. Es trabajo, no una firma.
2. **Firmar una versión recortada**, diciendo por escrito qué dos condiciones se
   difieren y hasta cuándo. Barato hoy, y queda un P0 de seguridad entregado a
   medias con nombre y fecha.
3. **Rechazarlo**: el soporte no entra al contenido de un cliente, y los seis
   requisitos se declaran como decisión de negocio en vez de como deuda.

Mientras tanto, el código está preparado en la dirección correcta y no en la
cómoda: la exportación masiva escrita el 06-09 deja `need.export` y
`challenge.export` **fuera** de lo que podría hacer quien actúa como una
organización. Esa rama no se puede ejercer hoy —el act-as está cerrado— y por eso
se dice aquí en vez de darla por probada.

---

## 8. ¿Cuántos días vale una verificación? · **el mecanismo ya está, falta el número**

*Añadido el 06-09-2026.*

Toda fuente, instrumento y convocatoria del catálogo de financiamiento lleva
`verified_on`, y la migración 0018 lo llama, con razón, «lo que separa un dato de
un rumor». Hasta hoy ese dato **estaba y no decía nada**: una convocatoria
comprobada hace ocho meses se veía igual que una comprobada ayer.

Ya está el mecanismo —`VT-INT-FUND-002` y `VT-AI-GOV-003`, cerrados el 06-09—:
las tres fichas dicen cuántos días llevan sin comprobarse y si están pendientes
de verificación. Lo que falta es **el umbral**, que es tuyo:

- Hoy son **90 días**, un valor de arranque defendible para convocatorias
  públicas, **no una respuesta**.
- Cambiarlo es una variable de entorno, `VT_DIAS_HASTA_REVERIFICAR`, o una línea
  en `apps/api/src/modules/funding/frescura.ts`.
- **Lo que cuesta equivocarse por lo alto**: el catálogo enseña como vigente algo
  que ya cambió, y alguien postula a una convocatoria con las bases viejas.
- **Y por lo bajo**: media lista sale marcada como pendiente, nadie da abasto
  para reverificarla, y la marca deja de significar nada porque está en todo.

Quien conoce el ritmo real de las fuentes —cada cuánto cambian las bases de
CORFO, ANID o un municipio— sabe este número; yo no, y ponerlo a ojo con más
precisión que ésta sería inventarlo.

---

## 6. Fuera del producto, pero pendiente y con riesgo

Esto no es del backlog, es de operación, y lleva abierto desde el inicio de la
sesión:

- **Rotar las credenciales que llegaron por WhatsApp.** El `.env` compartido por
  ese canal trae `AUTH0_CLIENT_SECRET`, `GEMINI_API_KEY` y la contraseña de base
  de datos. Trátalas como comprometidas.
- **`AUTH_DEV_LOGIN` no puede valer `true`** en Railway ni en Vercel: es un
  camino de escalada anónima reproducido en local.
- Registrar `https://vinculaterritorio.vercel.app/api/v1/auth/callback` en Google
  Cloud Console.
- Romper el bucle de redirección entre el ápice y el `www` de
  `vinculaterritorio.cl`.
- Renombrar `VT_AI_PROVIDER` → `AI_PROVIDER` en Railway y Vercel.
- Firmar o rechazar **CR-VT-0001** (act-as). Ya no cabe en un renglón: tiene su
  propia sección, la 7, con los seis requisitos que bloquea.

---

## Cómo leer esto

Cada una de las cinco primeras está escrita también en el código que la
necesita, junto a la restricción que la espera, y con un test que fija el
comportamiento actual. Cuando decidas cualquiera de ellas, el sitio donde tocar
está señalado y es uno solo.

## Cuánto pesa cada una, medido el 06-09-2026

Ya no hace falta estimarlo: con los 367 requisitos de ANX-01 citados en el código
o declarados con su motivo, se puede **contar** cuántos depende de cada decisión.

| Decisión | Requisitos parados | De ellos P0 |
|---|---|---|
| 1 · modelo de región | 5 | 1 |
| 7 · CR-VT-0001 (act-as) | 6 | 2 |
| 3 · umbral small-N | 2 | 0 |

Las otras tres no bloquean requisitos del registro maestro: bloquean el uso del
producto, que es otra cosa y no menos urgente —una taxonomía vacía deja el
matching sin vocabulario, y con un solo gestor no sale ningún desafío de
revisión—.
