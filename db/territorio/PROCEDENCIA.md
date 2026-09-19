# De dónde salió el catálogo territorial

La regla de esta casa: **un fixture generado no es un oráculo; sólo lo es uno
recibido de la fuente**. Este directorio existe para que esa frase se pueda
comprobar en vez de creer.

## Lo recibido

| | |
|---|---|
| Archivo | `CUT_2018_v04.xls` |
| Qué es | La planilla de Códigos Únicos Territoriales que publica SUBDERE |
| De dónde | <https://www.subdere.gov.cl/sites/default/files/documentos/CUT_2018_v04.xls> |
| Enlazada desde | <https://www.subdere.gov.cl/documentacion/c%C3%B3digos-%C3%BAnicos-territoriales-actualizados-al-06-de-septiembre-2018> |
| Bajada el | 19-09-2026 |
| Tamaño | 69.120 bytes |
| sha256 | `d1b7fc3abb93cea3d115861579297d8bbdc9a7c762c958e646cd01b804df1ea0` |
| Contenido | 1 hoja, 347 filas (cabecera + 346 comunas), 7 columnas |

El archivo declara dentro de sí que lo creó Microsoft Excel para Macintosh, autor
`rosorio`, creado el 07-06-2016 y guardado por última vez el **12-04-2022**. Esa
última fecha importa: la planilla se llama «2018» pero se tocó después, y en un
punto se aparta del decreto que dice codificar (ver más abajo).

## Lo derivado

`cut-oficial.csv` NO está escrito a mano. Sale de la planilla con esto, y se
puede rehacer:

```bash
pip install xlrd            # lector de .xls antiguos (BIFF), no es dependencia del proyecto
python - <<'PY'
import xlrd, io
h = xlrd.open_workbook("db/territorio/CUT_2018_v04.xls").sheet_by_index(0)
cab = [str(c.value).strip() for c in h.row(0)]
iC, iN, iR = (cab.index(x) for x in ("Código Comuna 2018", "Nombre Comuna", "Código Región"))
filas = [(str(h.cell_value(r, iC)).strip(),
          str(h.cell_value(r, iN)).strip(),
          str(h.cell_value(r, iR)).strip()) for r in range(1, h.nrows)]
io.open("db/territorio/cut-oficial.csv", "w", encoding="utf-8", newline="").write(
    "cut,nombre,region" + chr(10) + chr(10).join(",".join(f) for f in filas) + chr(10))
PY
```

Lo lee `scripts/check-territorio.mjs`, que contrasta fila por fila **el CUT, el
nombre y la región** contra lo que la base declara.

## La segunda fuente, y por qué hizo falta

El contraste contra la planilla devolvió cuatro diferencias, y **dos de ellas
eran de la planilla, no nuestras**. Para saber cuál era cuál hubo que ir al
instrumento legal:

**Decreto Exento 1.115**, Ministerio del Interior y Seguridad Pública, publicado
en el **Diario Oficial N° 42.161 del 21-09-2018** (10 páginas; la tabla de
comunas son imágenes escaneadas de las páginas 2 a 8):
<https://www.subdere.gov.cl/sites/default/files/documentos/DTO-1115-SEPT_2018.pdf>

El decreto escribe los nombres **con tilde** — en la misma página conviven
«Doñihue», «Machalí», «Requínoa», «Chépica», «Concepción», «Tomé», «Hualpén» —,
así que cuando la planilla pierde una tilde no es una decisión: es un defecto
del archivo. 78 de los 346 nombres de la planilla sí la llevan, de modo que
tampoco es un problema de codificación.

## El resultado, entero

| CUT | La base decía | La planilla | El decreto | Quién fallaba |
|---|---|---|---|---|
| 06204 | Marchigüe | Marchihue | **Marchihue** | nosotros → migración 0061 |
| 16206 | Ránquil | Ranquil | **Ranquil** | nosotros → migración 0061 |
| 08206 | Los Álamos | Los Alamos | **Los Álamos** | la planilla → declarado |
| 08301 | Los Ángeles | Los Angeles | **Los Ángeles** | la planilla → declarado |
| 16207 | Treguaco | Treguaco | **Trehuaco** | los dos, y el contraste NO lo ve |

Las dos declaradas viven en `LA_PLANILLA_SE_EQUIVOCA`, dentro del control, y
**caducan solas**: si SUBDERE corrige la planilla, la declaración deja de ser
cierta y el control se pone rojo pidiendo que se borre.

## Lo que sigue abierto, y es del dueño

**16207 — «Treguaco» o «Trehuaco».** Es el caso incómodo, porque nuestra lista y
la planilla **coinciden**: el contraste fila por fila lo da por bueno y no lo
vería nunca. Es el oráculo circular de manual, y sólo apareció leyendo el
decreto escaneado.

- El decreto de 2018 —el instrumento legal— dice **Trehuaco**.
- La planilla v04, guardada en 2022, dice **Treguaco**. La ficha de la comuna en
  el propio sitio de SUBDERE también.

Hoy la base sigue «Treguaco», que es lo que el Estado usa **ahora**. El control
lo grita en cada corrida aunque salga verde. Cerrarlo de verdad pide preguntarle
a SUBDERE o a la municipalidad cuál es el nombre vigente; no es una decisión que
pueda tomar este repositorio.
