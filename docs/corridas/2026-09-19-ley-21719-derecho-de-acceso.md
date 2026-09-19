# 19-09-2026 · Ley 21.719: el derecho de acceso, y el mapa que faltaba

**Qué se pidió:** «¿qué te parece seguir con la ley 21.719?».

**Qué se entregó:** el **derecho de acceso** funcionando —endpoint, pantalla,
registro y pruebas por los dos lados— y, debajo, el **inventario de datos
personales atado al esquema vivo** con un control en la puerta. Lo legal sigue
siendo legal y no se ha tocado.

## La corrección al encuadre anterior

Durante cuatro sesiones repetí que «la 21.719 es encargo legal, no código». Es
verdad a medias, y la mitad falsa es cara: lo legal decide **qué**, pero buena
parte del **cómo** es código que no se improvisa en la última semana. Quedan
**diez** para la vigencia (01-12-2026).

Lo que hizo viable construir sin abogado es que **el trabajo legal difícil ya
estaba hecho en el repositorio**: `data/privacidad.md` §1 clasifica columna por
columna qué es dato personal. No hubo que inventar criterio; hubo que **ejecutar
el que ya estaba firmado**.

## Los cinco hallazgos, ninguno encontrado leyendo

### 1. `data/privacidad.md` §1 estaba incompleto, y no por poco

§1 clasifica **nueve filas**. El esquema real tiene **55 columnas con llave
foránea a una persona** y **22 columnas cuyo nombre es de dato personal**.

De las que §1 no menciona, seis son datos personales de verdad, y tres de ellas
guardan **el nombre o el correo de personas que pueden no tener cuenta**:

| Columna | Qué guarda |
|---|---|
| `training_enrollment.person_label` | Nombre en texto libre de quien se matricula. La migración 0021 lo eligió así: «hoy no existe el rol de estudiante» |
| `meeting_participant.external_label` | Nombre en texto libre de quien asiste sin ser miembro. El CHECK `meeting_participant_identificado` **garantiza que existe** |
| `platform_admin_pendiente.email` | Correo de quien va a administrar la plataforma, guardado **antes** de que exista su fila en `person` |
| `identity_link_request.email` / `.subject` | `candidate_vt_identity_id` admite NULL: puede no haber identidad a la que colgarlo |
| `organization.email` | Correo de contacto. En una empresa unipersonal es el de una persona natural |
| `rate_limit_counter.subject` | La identidad **o la dirección IP**, y no hay columna que diga cuál |

**La consecuencia, dicha en voz alta:** una persona sin cuenta que ejerza su
derecho de acceso **no puede ser atendida consultando por su identidad**. Hace
falta un procedimiento por nombre o correo, y no existe. Está **contado**, no
tapado: hoy son **nueve columnas** y la puerta lo grita en cada corrida.

### 2. El apunte de auditoría no cabía en `audit_event`, y forzarlo era un defecto de privacidad

La primera versión escribía en `audit_event`. La base lo impidió por dos razones
buenas:

1. `audit_event.organization_id` es **NOT NULL** con clave foránea. Una solicitud
   de derechos no es de ningún inquilino: es de una persona.
2. `audit_event` tiene **RLS forzada por organización**. Ponerle la última
   organización activa habría dejado que **los administradores de esa institución
   leyeran que esta persona ejerció un derecho**. Una fuga creada por el propio
   mecanismo de cumplimiento.

De ahí la migración **0058**, `privacy_request`, **sin RLS por organización a
propósito** —y con ese motivo escrito en `db/huella-rls.txt`, para que nadie lo
lea como un olvido—.

### 3. El nombre de una columna decidía si el control la veía

Al escribir 0058 la columna se llamaba `identificador_declarado`, guardaba el
correo de una persona sin cuenta, y **el patrón del control no la veía**. Habría
entrado en la base sin que nadie la clasificara.

Dos arreglos: se renombró a `nombre_o_correo_declarado`, y se añadió un **tercer
camino de descubrimiento** —columnas cuyo COMMENT en la base diga «dato
personal»— para que quien escriba una migración pueda declararlo
**explícitamente** en vez de depender de cómo la bautizó.

Y el límite que queda, escrito en el propio guion porque no se puede cerrar: una
columna personal que ni encaje en el patrón, ni se declare en un COMMENT, ni
apunte a una persona, sigue pasando desapercibida. El control **estrecha** el
hueco; no lo cierra.

### 4. Once tests en verde no probaban lo que su comentario decía

El comentario del test afirmaba que el caso «sin sesión, 401» cazaba la falta de
`@RequirePolicy`. Se midió quitando la anotación: **los once siguieron en verde**,
porque el 401 lo da `exigirIdentidad`. Quien lo caza es
`politicas-cableadas.test.ts`, que lee el metadato del router real —con la
anotación quitada falla con «rutas sin @RequirePolicy: GET
/api/v1/mis-datos-personales»—. El comentario se corrigió para decir lo que se
mide y no lo que se supone.

### 5. Una fuga que dependía del orden de las filas

Se saboteó el filtro de la consulta de persona a `WHERE i.id = $1 OR true`: la
consulta empezó a devolver a **todas** las personas y **los once tests siguieron
en verde**, porque el servicio se quedaba con `[0]` y la primera fila resultó ser
la correcta por azar. Una fuga que depende del orden es una fuga que aparece el
día que la tabla crece.

Arreglo: `vt_identity.id` es clave primaria, así que más de una fila es
**imposible**; ahora el servicio se rompe en voz alta en vez de entregar a
cualquiera. Con la guarda puesta, el mismo sabotaje da 500.

## Lo que quedó construido

| Pieza | Qué hace |
|---|---|
| `apps/api/src/modules/privacidad/inventario-personal.ts` | El inventario: 36 entradas explícitas + una regla de autoría por nombre de columna |
| `scripts/check-inventario-personal.mjs` | Lo confronta contra el esquema **vivo** por tres caminos. Rojo si algo no está clasificado; rojo si hay entradas muertas; **grita** las que no se alcanzan por identidad |
| `db/migrations/0058_registro_de_solicitudes_arcop.sql` | `privacy_request`: el registro de solicitudes, con el catálogo completo de derechos de la ley y el plazo legal **deliberadamente vacío** |
| `apps/api/src/modules/privacidad/datos-personales.service.ts` | Reúne lo de una identidad. Las RLS se respetan leyendo una vez por organización con membresía, no esquivándolas |
| `apps/api/src/controllers/datos-personales.controller.ts` | `GET /mis-datos-personales`, con `Content-Disposition: attachment` |
| `SELF_POLICIES` en `policy.guard.ts` | Tercera clase de política: exige identidad y **nada más** |
| `/cuenta` → «Tus datos personales» | El botón por el que una persona real llega a todo lo anterior |

### La cadena que impide la deriva

Es lo que más valor tiene y lo más fácil de no ver:

    esquema vivo  ──(check-inventario-personal.mjs)──▶  INVENTARIO
    INVENTARIO    ──(datos-personales-http.test.ts)──▶  COLUMNAS_SERVIDAS
    COLUMNAS_SERVIDAS ─────────────────────────────▶  la consulta que se ejecuta

Una migración que añada una columna con datos de una persona pone **la puerta**
roja. Clasificarla como alcanzable sin escribir su consulta pone **la suite**
roja. Sin esa cadena, dentro de seis meses el esquema tendría columnas que la
exportación no conoce y nadie se enteraría hasta que alguien ejerciera su
derecho.

### La tercera clase de política, y por qué hacía falta

`DOMAIN_POLICIES` exige contexto activo con membresía real. `PLATFORM_POLICIES`
exige administrar la plataforma. Ninguna sirve aquí:

- quien entró y **no ha elegido organización** tiene el derecho;
- quien se quedó **sin membresía** también —y es justo entonces cuando es más
  probable que lo ejerza—.

Exigir contexto activo habría convertido un derecho en un privilegio de quien
está dentro de una institución. Y dejar el handler **sin** política tampoco era
opción: `canActivate` empieza con `if (!requiredPolicy) return true`, así que
habría quedado abierto del todo.

## Controles probados por los dos lados

| Control | Cómo se puso rojo |
|---|---|
| `check-inventario-personal` (nombre) | `ALTER TABLE organization ADD COLUMN telefono_contacto text` → exit 1 |
| `check-inventario-personal` (llave foránea) | `ALTER TABLE need ADD COLUMN aprobado_por uuid REFERENCES vt_identity(id)` → exit 1 |
| Su juicio, con datos sintéticos | 17 pruebas en `scripts/pruebas/`, incluida «si alguien renombra `INVENTARIO`, no se inventa un inventario vacío que pase» |
| `@RequirePolicy` puesta | Quitada → `politicas-cableadas.test.ts` falla nombrando la ruta |
| Los datos son de quien pide | `WHERE i.id <> $1` → dos tests rojos, uno de ellos por el nombre ajeno en el texto |
| Fuga por orden de filas | `OR true` → 500 con el motivo, en vez de entregar a cualquiera |
| El inventario y la exportación no se separan | Quitada una línea de `COLUMNAS_SERVIDAS` → «el inventario dice que estas columnas se alcanzan por identidad y `reunirDatosPersonales` no las consulta» |
| El plazo legal sigue vacío | `ALTER ... SET DEFAULT now() + interval '30 days'` → rojo. El día que alguien le ponga un default, sabrá que está tomando una decisión jurídica |

## Trinquetes movidos a mano

| Trinquete | Antes → después | Por qué |
|---|---|---|
| `TABLAS_ESPERADAS` | 70 → **71** | `privacy_request` |
| `db/huella-rls.txt` | +1 línea, con su motivo | `privacy_request\|0\|0`, sin RLS **a propósito** |
| `db/migrations/SELLOS.txt` | 51 → **52** migraciones | `--sellar` |
| `DISTANCIA_MAXIMA` | 159 → **160** | `GET /mis-datos-personales`; el contrato congelado se escribió antes de que la ley existiera |
| `scripts/trazabilidad-declarada.mjs` | motivo ampliado | Ver abajo: **no** se borró |

### La declaración que NO se borró, y es el punto más fino

La puerta salió roja con: *«VT-PRIV-PORT-001 — declarado como no citado, pero
está citado […]. La declaración caducó: bórrala.»*

Lo fácil era borrarla. Habría sido **falso**. `VT-PRIV-PORT-001` es la
portabilidad de los datos **del cliente** —la organización que se lleva lo suyo si
deja la plataforma, y que sigue sin una línea de código—. Lo que se implementó es
el derecho de **una persona** sobre **sus** datos. Son dos derechos distintos con
dos titulares distintos.

Así que se hizo lo contrario: el **código** dejó de citar ese ID (cita la regla
que de verdad aplica, `privacidad.md` §2.4) y la **declaración se quedó**, con la
distinción escrita dentro para que nadie vuelva a leerlas como la misma cosa. Dar
por cumplido un requisito que sigue vacío es exactamente la falsa seguridad
contra la que avisa el mini-gate de D5.

## Lo que sigue siendo del dueño y de un abogado

Nada de esto lo cierra código, y no se ha tocado:

1. **El plazo legal de respuesta** (A4-OI-011 / P-04). La columna existe y se
   escribe NULA.
2. **El texto del aviso de privacidad** (WF-01 lo pinta de prototipo).
3. **Las bases de licitud** por tratamiento.
4. **La matriz de retención**, vacía.
5. **El delegado** y el modelo de prevención.
6. **El procedimiento manual** para las nueve columnas sin identidad.
7. **Si M07 toca menores.**

Y siguen abiertos, como en las cuatro sesiones anteriores: rotar los tres
secretos filtrados, elegir el host de PostgreSQL de producción (P-25), el IdP
real, el acceso a Vercel (#139), el despliegue del API (#70) y P-11.

## Lectura honesta

La fila de ARCOP en `data/privacidad.md` §4 pasó de ✗-en-la-práctica a **◐**, y
**no a ✔**. Un derecho de cinco con código, un plazo sin definir y nueve columnas
fuera de alcance no es cumplimiento: es la primera obligación con maquinaria.

Lo que sí es nuevo de verdad es que **el mapa dejó de poder envejecer en
silencio**.
