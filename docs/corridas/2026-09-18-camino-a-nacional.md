# 18-09-2026 · Del demo al producto: qué se hizo, qué falta y qué no es código

Informe de estado pedido por el dueño. Todo lo que sigue sale de `git` y de
corridas de la puerta autoritativa; nada de memoria.

---

## 1 · Dónde estamos, con números

**56 commits locales sobre `origin/main`, 0 por detrás. 111 archivos,
+7.734 / −236. Nada empujado** en el momento de escribir esto. `origin/main` no
se ha movido desde el 17-09 a las 12:48 (`fa2c1d8`).

De los 56, **26 son del 18-09**. Ese día el proyecto dejó de ganar pantallas y
empezó a ganar cimientos.

| Zona | Archivos tocados |
|---|---|
| `apps/api` | 29 |
| `apps/web` | 29 |
| `apps/landing` | 17 |
| `scripts` (la puerta) | 13 |
| `packages/*` | 12 |
| `db` | 3 |

---

## 2 · Los cambios, por tema

### Cimientos para escala nacional

| Commit | Qué |
|---|---|
| `9316e91` | **Chile entra en la base**: 16 regiones y 346 comunas con su CUT oficial (Decreto Exento 1.115 de 2018). Las sumas de control viajan DENTRO de la migración. |
| `bf6a144` | El catálogo **sale por API**. Escribirlo destapó dos defectos: permisos que faltaban y la eñe al final del alfabeto. |
| `20c519a` | **El ingreso sobrevive a otra instancia** (bloqueo P-25) y el `id_token` queda atado a su petición con el `nonce` que no existía. |
| `780a683` | El PKCE en vuelo **dejaba un secreto en memoria por cada login abandonado**, en una ruta pública. |
| `20da635` | Control de **imágenes sin root** en la puerta — y encontró una que sí lo era. |

### Seguridad y corte mudo

`855df35` CORS que reflejaba cualquier origen con credenciales (#26) ·
`7827fb8` la base escuchando fuera del loopback (#25) · `0bf38c2` controlador de
auth huérfano que exponía `dev/login` · `d657fe5` cabeceras del portal (HSTS,
anti-clickjacking, no-sniff) · `bc98f3f` `aba42c2` `0a46493` `59fd7f6` `660100f`
cinco cortes mudos cerrados · `0fba136` el directorio **mentía** al buscar con
una letra.

### Rendimiento, medido

| Commit | Antes | Después |
|---|---|---|
| `910e40b` `736880e` `ece4094` | `ILIKE '%q%'`, **167,2 ms**, ciego a la eñe | índice GIN, **0,465 ms**, la encuentra |
| `8afc24e` | `/network` devolvía **22 MB** | tope declarado |
| `1d49b20` | malla llena: **4 cuadros/segundo** | **61** |

### La pantalla `/red`

`d6035dc` `56a5479` `c955a26` `a11a862` `5cd01cd` `0aca4cb` `9404416` `c806b0b`
`6a43f81`: de cero a un mapa y un grafo que se cruzan, con los co-firmantes
vinculados entre sí.

### La puerta misma

`08858be` `cd0e434` `a351c78` `19ec38e` `b5b3c1f` `aa75ca5` `0cb778b` `672df59`
`0da1d43` `3c35541` `4563c3d`: once controles que no podían ponerse rojos, ahora
pueden. Más tres flakes cerrados (`e26c341`, `da9e8f5`).

---

## 3 · Lo que falta, en dos listas

La distinción importa más que el total: una lista es trabajo y la otra es
calendario.

### A · Lo que NINGÚN código arregla (es del dueño)

1. **Rotar los tres secretos filtrados.** Un JWT y una clave de BD siguen
   versionados en HEAD; el SAST está en FAIL por eso.
2. **Elegir host de PostgreSQL de producción** (P-25). Sin `DATABASE_URL` no hay
   despliegue; cuatro documentos proponen cuatro proveedores distintos.
3. **Poner el IdP real.** Los `AUTH0_*` están vacíos en todos los entornos, y hay
   que decidir UNA pila: hoy conviven Google directo y Auth0, contradiciéndose
   entre `/login` y `/admin/security`.
4. **Dar acceso a Vercel a la cuenta que firma los commits** (#139). Costó 9 h de
   producción sirviendo código viejo el 11-09-2026.
5. **Decidir el despliegue del API** (#70): hoy Railway sólo por CLI a mano.
6. **Encargar la validación legal de la Ley 21.719**, vigente el **01-12-2026**.
   `data/privacidad.md §4` dice que «ninguna obligación está operacionalizada».
7. **Políticas y presupuesto**: auto-registro en producción, matriz de roles
   (P-05), umbrales small-N (P-16), y GitHub Team para branch protection y CI
   obligatoria (P-11).

### B · Lo que sí es código

| Qué | Estado |
|---|---|
| **Modelo territorial** | ~70%. Base ✅, API ✅, alta con comuna ✅. Falta quitarlo del frontend y migrar las organizaciones existentes. |
| **Las 346 comunas son TRANSCRITAS, no oficiales** | Se cierra dejando la planilla de SUBDERE en `db/territorio/cut-oficial.csv`: el control pasa a contrastar fila por fila. |
| **Ingesta masiva** | **0%.** Sin esto no se incorpora un país: hoy es alta de a una. |
| Runner de migraciones de producción | Abierto. Hoy son 57 migraciones a mano por `ssh`. |
| `claim` de admin sin `@RequirePolicy` | Abierto. |
| CSP con nonce | Pendiente declarado: una CSP sin nonce rompe la hidratación de Next. |
| `/red` sin spec de navegador | Abierto, y es donde aparecieron tres de los defectos del 18-09. |

**Estimación honesta del código que falta para «nacional»: dos o tres sesiones
como la del 18-09**, con la ingesta masiva como pieza grande. La lista A no tiene
estimación porque no es esfuerzo.

---

## 4 · El riesgo mayor, dicho claro

**56 commits sin empujar son hoy el mayor riesgo del proyecto.** Hay otra
identidad trabajando sobre el mismo repositorio, y cuanto más crece esta rama más
caro es el encuentro. Todo esto está verde en la puerta autoritativa, y **verde en
una máquina no es verde en la de nadie más**.

Segundo riesgo, más barato de arreglar: la última corrida de la puerta falló por
el ENTORNO y no por el código —`source database "vt_ci" is being accessed by
other users`, porque un servidor de desarrollo tenía tomada la base que la puerta
clona—. Conviene parar los servidores antes de correr la puerta, o la puerta
enseña un rojo que no existe. Un rojo falso es peor que ningún control: enseña a
ignorarlo.

---

## 5 · Lo que esta jornada deja como método

- **Once de los doce defectos que importaron aparecieron ejecutando, no leyendo.**
  El arrastre que no se quedaba, la eñe al final del alfabeto, los permisos que
  faltaban, los 4 cuadros por segundo: ninguno se ve en un diff.
- **Un control que no puede ponerse rojo no es un control.** El de Docker encontró
  una imagen en cuanto se enchufó; el del territorio se rompió solo cuando cambió
  la forma de lo que vigila, que es exactamente lo que debía hacer.
- **Comprobar ANTES de escribir ahorró un defecto**: devolver el nombre oficial de
  las regiones («Metropolitana de Santiago») habría mandado a «sin ubicar» a todas
  las organizaciones que declararan su comuna, porque la canonización del frontend
  compara exacto contra el nombre corto.
- **Tres flakes mordieron la puerta el mismo día.** Cada uno enseña a desconfiar de
  un rojo, y eso cuesta más caro que el rojo.
