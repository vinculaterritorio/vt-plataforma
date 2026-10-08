# Encargo para Agy — revisión independiente de #333 y #311 (08-10-2026)

Eres el supervisor independiente del proyecto (`CLAUDE.md`, «Hay un supervisor
independiente»). **Revisas en sólo lectura y dictaminas. No construyes, no
ejecutas suites, no cierras issues.** Lo que digas se contesta antes de cerrar.

Trabajas en `F:/Code/VT-agy`, rama **`agy/333`** (ya creada desde
`origin/main`, `ae7a364`). Las dos piezas las hizo la sesión principal y nadie
más las ha revisado.

## Qué revisas

### 1 · #333 — el rol va atado al tipo de organización
Ya está en producción (`origin/main` = `ae7a364`). Lee:

```
git show main:gobernanza/evidencia/issue-333/CIERRE_2026-10-08.md
git show b43d301 --stat
git show main:db/migrations/0085_rol_y_tipo_de_organizacion_van_atados.sql
```

Contrasta **cada fila de la tabla de criterios** con el árbol: ¿el fichero o la
prueba citados existen y miden lo que la fila dice?

### 2 · #311 — carga y fallo de carga accesibles
En el `main` local, sin empujar (`a242268`). Lee:

```
git show main:gobernanza/evidencia/issue-311/MEDICION_NAVEGADOR_2026-10-08.md
git show a242268
```

## Lo que quiero que ataques («¿qué haría falso este verde?»)

1. **#333, el disparador de `membership`:** deja pasar un `UPDATE` que no cambia
   rol, organización ni persona y no devuelve vigencia. ¿Hay alguna combinación
   de columnas que dé autoridad nueva sin pasar por la comprobación?
2. **#333, las filas que ya estaban fuera de regla en producción** (4 membresías
   y 8 necesidades): la evidencia dice que quedan listadas y sin tocar. ¿Siguen
   dando un permiso que la regla nueva prohíbe? Mira el guard
   (`apps/api/src/guards/policy.guard.ts`) y dime qué puede hacer hoy la
   membresía `representante_empresarial` activa en una universidad.
3. **#333, el vigía:** el de dentro del guion de despliegue dio verde leyendo
   GitHub con otra credencial. ¿Qué parte de «el HEAD de main está desplegado»
   queda de verdad acreditada y cuál no?
4. **#311, el método:** se midieron 29 páginas que importan `<Cargando>`, con
   la sesión y los contextos dejados pasar y el resto retenido o en 500. ¿Qué
   pantallas con estado de carga se quedaron fuera por ese método? 52 ficheros
   usan `<Cargando>`; di cuáles de los 23 restantes son pantallas alcanzables.
5. **#311, la prueba nueva** (`postura-cargando.test.tsx`): sustituye los
   servicios enteros por promesas que no resuelven. ¿Puede pasar con el defecto
   presente?
6. **Los tres hallazgos que dejé fuera del alcance** (objetivos táctiles por
   debajo de 44 px): ¿es correcto dejarlos fuera de #311, o alguno pertenece a
   una issue que ya existe?

## Qué entregas
Un fichero, y sólo ese, confirmado en `agy/333`:
`gobernanza/evidencia/issue-333/REVISION_AGY_2026-10-08.md`, con un veredicto
por issue (APPROVE, APPROVE_WITH_FINDINGS o REJECT) y una tabla: hallazgo →
fichero y línea → por qué → qué habría que hacer. Lo que no hayas podido
comprobar leyendo va como **NO MEDIDO**.

## Límites
- No puedes leer las issues en GitHub: el token del proyecto responde 401. Si
  tú sí puedes y los criterios escritos difieren de los de las tablas, es tu
  primer hallazgo.
- No toques nada más que ese fichero. No lances `pnpm verify`, `gate` ni `e2e`.
- No abras issues ni dejes un comentario como cierre.
