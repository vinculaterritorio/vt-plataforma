# Veredicto: ¿operamos hoy con el modelo de datos correcto, partiendo de la necesidad?

**Para el dueño · 03-10-2026 · issue #298 · sólo lectura, no se arregló nada**

## PARCIAL

**El modelo es correcto para lo que una organización hace con su propia necesidad. No es correcto para lo que el producto promete: que la necesidad de una empresa llegue a la universidad que la estructura y a la Secretaría Técnica que la mira.** Eso hoy no tiene camino en los datos, y es una decisión tuya pendiente (P-05), no un defecto de programación.

## Por qué sí

- **La necesidad está bien construida.** Tiene dueño (organización) y autor obligatorios, aislamiento forzado por el motor, control de ediciones simultáneas y código oficial de comuna.
- **La cadena hacia afuera existe de verdad.** Necesidad → desafío → clasificación y candidatos → proyecto → convenios y postulaciones, todo con claves foráneas reales.
- **Lo que corre es lo que dicen las migraciones.** La base local y una base construida desde cero dan las mismas 73 tablas, 159 claves foráneas y 48 tablas aisladas. No hay esquemas escondidos.

## Por qué no del todo

1. **Una necesidad no puede salir de su organización** (ALTA). Sólo la ve quien pertenece a la empresa que la registró. La columna de visibilidad existe con tres valores, pero nadie la lee ni la cambia. No hay ninguna tabla que relacione una necesidad con otra organización. «La industria registra y la universidad estructura» no puede ocurrir entre dos organizaciones distintas. `data/roles.md` ya lo decía; aquí queda medido.
2. **El estado «estructurada» no ocurre nunca** (MEDIA). El modelo declara cuatro estados y el producto usa dos: borrador y convertida.
3. **Varias reglas las cuida sólo el programa, no la base** (MEDIA). El motor acepta un desafío de una organización apuntando a la necesidad de otra, dos desafíos para la misma necesidad, y eventos de historial sobre una necesidad que no existe. Hoy el API lo impide; no hay segunda barrera.
4. **El territorio aún no es confiable y el rubro no existe** (MEDIA). Texto y código de comuna pueden contradecirse; en la base local ninguna de las 28 necesidades tiene código. No hay ninguna columna para el rubro, que es la mitad de la pregunta «por comuna y por rubro».

Además hay tres documentos con cifras o estructura que ya no son las reales (BAJA). El detalle, con la evidencia de cada punto, está en [`BRECHAS.md`](BRECHAS.md).

## Qué te toca decidir

| Decisión | Qué destraba |
|---|---|
| **P-05**: ¿quién, fuera de la organización dueña, puede ver y trabajar una necesidad? | El punto 1. Sin esto, la universidad sólo estructura necesidades propias |
| ¿«Estructurada» es un estado real del proceso o se retira? | El punto 2 y la métrica de necesidades activas |
| ¿La necesidad lleva rubro (y contacto)? | La pregunta Q-G1 completa |

Lo demás (puntos 3 y 4) es trabajo técnico que no necesita decisión; no se abrió ninguna issue nueva desde aquí.

## Qué no se midió

**Producción.** Todo esto sale del catálogo construido desde las migraciones y de la base local. Que producción tenga el mismo esquema y cuántas necesidades tienen comuna allá no se comprobó: el agente no accede a producción. Cómo se mide está en [`RECIBO.md`](RECIBO.md).

---

Modelo real completo: [`MER_REAL.md`](MER_REAL.md) (diagramas) y [`MR_REAL.md`](MR_REAL.md) (73 de 73 tablas). Consultas repetibles: [`consultas.sql`](consultas.sql) y [`experimentos.sql`](experimentos.sql).
