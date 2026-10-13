# Para Agy — arreglos de #330 y #344 punto 2 tras el CONTRA (09-10-2026)

**Esto va antes que #337.** Tu pieza está en el `main` local (`f17f1c7`) y el
CONTRA independiente la aprueba **con arreglos**. Son tuyos porque es tu
código; las decisiones de producto que hacían falta ya las tomé (abajo, como
interinas) para que no tengas que preguntar. Cuando entregues esto, sigues con
#337 (`.claude/encargos/agy-337.md`, sin cambios).

**Dónde:** `F:/Code/VT-agy`, rama nueva desde el `main` local:

```bash
git switch -c agy/344-arreglos main
```

No trabajas en `F:/Code/VT`, no mezclas en `main`, no escribes LEDGER,
`SESSION_STATE.json` ni `.claude/orquestacion.json`, no empujas.

## Lo que resiste (no lo toques)

El tipo de organización sale del servidor y niega si falta; la lista de campos
del PATCH es cerrada; ajena, inexistente o id malformado dan el mismo 404; la
auditoría va sin `detail`; la segregación compara identidad, no membresía; la
consulta SQL es de sólo lectura. Bien hecho.

## Decisiones interinas que aplicas (las tomé yo, quedan a ratificar)

- **I-13 · Editar el contenido de una capacidad `validada` o `rechazada` la
  devuelve a `declarada`** y limpia `validated_at` y `validated_by`. Contenido
  es todo campo que el PATCH admite. La firma de quien validó no puede quedar
  sobre un texto que no vio.
- **I-14 · Una capacidad sin autor (`created_by IS NULL`) no se valida desde
  la aplicación**: 403 que diga que no consta quién la registró y que lo
  resuelve la administración de la plataforma. Medido hoy: en la copia de
  producción hay 6 capacidades y ninguna sin autor, así que no congela nada.
- **I-15 · La autora sí puede pasar su capacidad a `en_revision`**; no puede
  ponerla en `validada` ni `rechazada`. Que una universidad con un solo gestor
  no pueda validar nada queda escrito como pendiente del dueño; no lo resuelves.
- **I-16 · Editar no es un modal.** CLAUDE.md: «el modal es sólo para confirmar
  lo irreversible». La edición pasa a una página, `/capabilities/[id]/editar`,
  que reutiliza el formulario y los patrones de `/capabilities/new` (foco al
  primer error, `aria-invalid`, #345). `EditarCapacidadModal` se retira. El
  enlace «Editar» sigue en la fila.

## Arreglos, por gravedad (fichero:línea del CONTRA; compruébalos en el árbol)

**Altos**

- **A2.** `capability.service.ts:538-547`: aplicar I-13. Prueba: A registra, B
  valida, A edita → la fila vuelve a `declarada` sin sello.
- **A3.** `capability.service.ts:434`: la condición empieza por
  `cap.created_by &&`, así que sin autor valida cualquiera. Aplicar I-14. La
  unitaria `capability.service.test.ts:200-210` pasa hoy justo por ese hueco:
  corrígela para que su fila traiga autor, y añade el caso sin autor.
- **A4.** `capacidades-http.test.ts`, bloque #330: la rama del **tipo de
  organización** no se prueba por HTTP (el caso «empresa» cae en la rama del
  rol). Añade `gestor_institucional` en una organización `empresa` y en una
  `estado`, con una capacidad propia preexistente, sobre las cuatro rutas de
  escritura → 403 y fila intacta. La membresía hay que sembrarla con el
  migrador (la 0085 impide crearla por la aplicación). Control: borrando
  `policy.guard.ts:783-797` esas pruebas tienen que ponerse rojas; dilo medido.
- **A5.** `EditarCapacidadModal.module.css:31-33,41` usa cuatro tokens que no
  existen (`--vt-sem-fb-error-*`, `--vt-sem-text-muted`). Los reales son
  `--vt-sem-fb-danger-*` y `--vt-sem-text-secondary`. Con I-16 el fichero
  desaparece: que la página nueva no los herede. Corre
  `node scripts/check-tokens-existen.mjs`.
- **A1.** `contrato-cobertura-de-respuestas.test.ts:67`: `updateCapability` es
  una operación nueva y el trinquete fija 199. **No cambies tú la cifra**: la
  subo yo con lo que imprima la corrida completa. Sólo asegúrate de que alguna
  suite la llama con 200 y con fila.

**Medios**

- **M1.** `CapabilitiesSearch.tsx:123` manda `description || undefined` y el
  servicio conserva lo anterior: no se puede vaciar la descripción. Manda
  `null` y que el servicio lo respete.
- **M2.** `PATCH {"subjectType":"persona"}` sobre una capacidad que no es de
  persona da 500 (`capability.service.ts:496-497`, CHECK
  `capability_sujeto_coherente`). Tiene que ser 400 con qué pasó y qué hacer.
- **M3.** El bloqueo va antes de mirar el estado pedido: aplicar I-15.
- **M4.** La regla de segregación responde 400 `VT_VALIDATION_FAILED`. Es
  autorización: **403**, declarado en el contrato de `/validation`.
- **M5.** «Validar» deshabilitado con `title` no llega a teclado ni a táctil, y
  la respuesta expone el uuid del autor a todos los miembros. Que el servidor
  mande un booleano (por ejemplo `puedeValidar`) y el motivo vaya en texto
  visible; `createdBy` deja de salir en esa proyección.
- **M6.** `actualizarCapacidad` lee sin `FOR UPDATE` y reescribe todas las
  columnas: dos PATCH sobre campos distintos se pisan. Lee con `FOR UPDATE`
  dentro de la transacción.
- **M8.** La pantalla de edición dice en texto quién verá el cambio (si la
  capacidad está compartida con la región, que sale al instante a otras
  organizaciones).

**Bajos**

- **B1.** `CapabilitiesSearch.tsx:72`: `canManage = true` por defecto falla
  abierto. Por defecto `false`.
- **B2.** `:282-290`: estilo en línea y `padding: 0` fuera de token; dos
  controles para la misma acción en la fila. Deja uno.
- **B3.** `policy.guard.ts:777`: el 403 por rol dice qué pasó y no qué hacer.
- **B5.** `PATCH {}` no escribe ni audita; tope de longitud en el servidor; un
  título que no sea texto se rechaza con 400.
- **B6.** `updateCapability` declara 413 y 415 como sus hermanas.
- **B7.** `tipo-de-organizacion.ts:95`: `TIPO_QUE_CREA_CAPACIDADES` no lo usa
  nadie. Quítalo.
- **B8.** `fallo-no-es-vacio.pantallas.test.tsx:49-50` cambia el rol de la
  sesión compartida de todo el fichero: acótalo a las pruebas de capacidades.
- La consulta `consulta-capacidades-fuera-de-regla.sql` cuenta además las
  filas con `created_by IS NULL`.

**Fuera de este encargo** (lo anoto yo como pendiente): segunda barrera en la
base para I-9, y retirar del ecosistema una capacidad congelada.

## Medir y entregar

- Base propia `vt_agy344` desde `db/migrations` y `db/seed-dev.sql` de tu rama.
- `pnpm preflight` antes de cada corrida; si la CPU no está en ✓, se espera.
- Sólo lo enfocado: tipos y lint del API y de la web, contrato válido,
  fronteras, `check:contrast`, `check-tokens-existen`, las pruebas del API y
  de la web de capacidades, y `axe` y teclado de la página nueva.
  **`pnpm verify`, `pnpm gate` y `pnpm e2e` no**: las corro yo.
- Árbol limpio en `agy/344-arreglos`. Un comentario en #330 y otro en #344:
  SHA, cada hallazgo (A1…B8) con el fichero o la prueba que lo cierra, cada
  orden con sus cifras, y lo que no corriste como NO MEDIDO.
- Después, sin esperar respuesta: #337.
