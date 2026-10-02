# Veredicto del modelo de datos real, de la necesidad hacia afuera (#298)

**02-10-2026 · base medida: `vt` local (127.0.0.1:55432), sólo lectura · producción no se consultó**

## ¿Operamos con el modelo correcto? — **PARCIAL**

**Sí** para lo que el producto hace hoy dentro de una organización: registrar una necesidad, estructurarla con ayuda de la IA, convertirla en desafío y dejar rastro. **No todavía** para confiar en dos familias de cifras: las **territoriales** y las de **vinculación entre organizaciones**. El defecto no está en los datos que hay, sino en lo que el modelo permite o no puede expresar.

## Por qué sí

- **El esquema es el que dicen las migraciones.** 73 tablas y 3 vistas; 67 migraciones, 67 recibos; ningún objeto de más ni de menos.
- **El aislamiento entre organizaciones lo impone la base.** 48 tablas con RLS, las 48 con FORCE, 65 políticas, ninguna tabla con RLS y sin política.
- **La necesidad está bien anclada.** Organización y autor obligatorios, texto original conservado, bloqueo contra sobrescritura, sugerencias atadas a la necesidad y a su organización.
- **Las reglas de estado viven en la base** (209 CHECK, 11 triggers): un desafío no se admite sin revisión de otra persona; un candidato sólo existe para un desafío enviado; una invitación sólo para un candidato elegido por una persona.
- **El catálogo territorial está completo:** 16 regiones y 346 comunas con su código oficial.
- **Lo medido está limpio:** 0 desafíos sobre una necesidad de otra organización, 0 referencias a objetos que ya no existen.

## Por qué no del todo — reparos por gravedad

| # | Reparo | Qué le hace a las cifras | Issue |
|---|---|---|---|
| 1 | **Territorio.** La comuna de la necesidad es opcional y el API aún acepta territorio como texto sin código. Una necesidad sólo puede tener una comuna. En local, 7 de 10 necesidades no tienen territorio | Lo que no tiene código cae en «Sin territorio» o en celdas de texto | #296 |
| 2 | **La vinculación ocurre dentro de una sola organización.** La visibilidad de necesidad y desafío no abre nada: ninguna otra organización puede leerlos. La invitación a colaborar no tiene destinataria y la responde quien la envió | Toda cifra de vinculación cuenta lo que una organización anotó, no un acto de la contraparte | sin issue |
| 3 | **«Ecosistema» no existe como entidad.** Compartir «con el ecosistema» es compartir con todas las demás organizaciones de la plataforma | Con un segundo territorio no se podrá acotar nada a un ecosistema | sin issue |
| 4 | Entre tablas de una misma organización, 17 relaciones no obligan a que ambos lados sean del mismo inquilino; lo cuida el código | Correctas hoy; sin garantía del modelo | sin issue |
| 5 | 9 referencias por «tipo + id» sin integridad; la bitácora admite cualquier tipo de evento y de sujeto | Los indicadores que cuentan eventos pierden lo mal escrito sin avisar | sin issue |
| 6 | El ciclo de la necesidad no está en el modelo: de cuatro estados se escriben dos y ninguna transición guarda su fecha | No hay «archivadas», «estructuradas» ni abandono | sin issue |
| 7 | La necesidad no se clasifica ni se ata a una unidad; el catálogo de categorías está vacío | «¿Qué tipos de necesidad hay?» no se responde | sin issue |
| 8 | Las sugerencias de IA reemplazadas se borran | El denominador de M-08 queda incompleto | #283 |
| 9 | No hay capa analítica: los indicadores se calculan al vuelo; 9 definiciones, 0 mediciones | Sin serie histórica | sin issue |
| 10 | 25 tablas sin RLS; una con dato de organización (`membership_pendiente`) | Seguridad, no cifras | #300; esa tabla, sin issue |
| 11 | Higiene: una tabla de legado, tres objetos sin uso, una restricción duplicada, una tabla sin clave primaria | Ninguno | #317 en parte |

Reparos menores (índices, `updated_at`, vocabulario, documentación atrasada): [`BRECHAS.md`](BRECHAS.md) BR-12 a BR-15.

## Decisiones que son del dueño (se enuncia la consecuencia, no se elige)

- **¿Rechazar territorio sin comuna?** (#296) Rechazar: toda necesidad nueva lleva código y un cliente antiguo recibe error. Aceptar: siguen naciendo celdas de texto que hay que conciliar.
- **¿Ecosistema ≡ región?** Si lo es, se deriva del catálogo de regiones y sobra la columna suelta. Si no, hace falta la tabla y acotar por ella cinco políticas de lectura.
- **#283.** Registro duradero de sugerencias: M-08 completo, con migración y un evento más por consulta. Aceptar el sesgo: sin costo, y M-08 queda «sobre el juego vigente».
- **#281.** k = 5 en el directorio por región: el recuento oculto deja de poder reconstruirse y las regiones pequeñas dejan de ser navegables. No aplicarlo: la supresión actual sigue siendo reconstruible.
- **#282.** Si la tabla de administración es «vista comparativa»: se suprimen recuentos pequeños y la administración deja de verlos. Si no lo es: queda como excepción escrita.

## Cobertura y límites

**73 de 73 tablas con veredicto:** 38 correctas, 32 con reparo, 2 sin uso, 1 de legado. **3 de 3 vistas:** 2 correctas, 1 sin uso ([`INVENTARIO_TABLAS.md`](INVENTARIO_TABLAS.md)). **47 de las 73 tablas están vacías en esta base:** para ellas se dictaminó la estructura, no los datos. Producción no se midió. Detalle: [`RECIBO.md`](RECIBO.md).

Modelo: [`MER_REAL.md`](MER_REAL.md) · [`MR_REAL.md`](MR_REAL.md) · consultas: [`consultas.sql`](consultas.sql)
