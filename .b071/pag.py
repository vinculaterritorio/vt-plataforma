p='scripts/check-paginacion.mjs'
t=open(p,encoding='utf8').read()
i=t.index("/*\n * El contrato sigue sin declarar paginación")
j=t.index("if (problemas.length > 0) {")
nuevo = """/*
 * LA COMPROBACIÓN DEL CONTRATO SE BORRÓ EL 29-09-2026 (#71), como pedía ella
 * misma. Aquí vivía «el contrato sigue sin declarar paginación», con la orden de
 * borrarla —no invertirla— el día que el contrato la declarara. Ese día llegó:
 * `openapi.yaml` declara `limit`/`offset` y las cabeceras `X-Total-Count` en los
 * listados que las usan, y el envoltorio `{data, meta}` en las dos rutas de
 * auditoría de plataforma que lo devuelven. Declara LO QUE HAY, las dos formas,
 * cada una en su operación: la elección de UNA sigue siendo del dueño y por eso
 * `MECANISMOS_MAXIMO` sigue en 2.
 */

"""
t = t[:i] + nuevo + t[j:]
a = """console.log(
  `${encontrados.length} forma(s) de paginación en uso (tope ${MECANISMOS_MAXIMO}): ` +
    `${encontrados.join(" · ")} · el contrato no declara ninguna, y esa deriva sigue abierta`,
);"""
assert t.count(a)==1
t = t.replace(a, """console.log(
  `${encontrados.length} forma(s) de paginación en uso (tope ${MECANISMOS_MAXIMO}): ` +
    `${encontrados.join(" · ")} · el contrato declara cada una en su operación; elegir una sigue abierto`,
);""")
open(p,'w',encoding='utf8',newline='\n').write(t)
