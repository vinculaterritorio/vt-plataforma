# Stack tecnológico — fuentes del Word

El documento rector con formato es `F:\Code\VT\STACK_TECNOLOGICO_SAAS.docx` (**v1.2**, 31-08-2026). Solo afirma lo que el árbol contiene.

Espejo Markdown (agentes): `F:\Code\VT\STACK_TECNOLOGICO_SAAS.md`.

## Regenerar

```powershell
py F:\Code\VT\docs\stack-tecnologico\build_stack_docx.py
```

Requisitos: Python 3 + `python-docx` + `pillow` (`py -m pip install python-docx pillow`).

- `figures.py` — PNG (marca brand-800 / accent-600).
- `build_stack_docx.py` — portada A4, estilos, 7 figuras, tablas, Anexo §12.

No editar el `.docx` a mano: se pisa en la siguiente regeneración.

## Autoridad

El DDL (`vinculaterritorio-repo/db/migrations/`) y `specs/` mandan sobre este documento. El MER no inventa tablas (B-01…B-09 siguen siendo brechas).
