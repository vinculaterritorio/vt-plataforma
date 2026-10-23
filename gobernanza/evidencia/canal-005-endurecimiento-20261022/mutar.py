"""Uso: mutar.py <fichero> <testfile> <old> <new>
Aplica la mutación, corre el fichero de prueba, imprime las pruebas que fallan y restaura."""
import subprocess, sys, shutil
f, test = sys.argv[1:3]
pares = list(zip(sys.argv[3::2], sys.argv[4::2]))
src = open(f, encoding="utf-8").read()
mut = src
for old, new in pares:
    assert mut.count(old) == 1, f"old aparece {mut.count(old)} veces: {old!r}"
    mut = mut.replace(old, new)
shutil.copy(f, f + ".mutbak")
try:
    open(f, "w", encoding="utf-8").write(mut)
    r = subprocess.run(["npx", "vitest", "run", test], capture_output=True, text=True, timeout=600)
    out = r.stdout + r.stderr
    fails = sorted({l.strip() for l in out.splitlines() if l.strip().startswith(("×", "FAIL"))})
    print("\n".join(fails) or "(ninguna falla)")
    print([l for l in out.splitlines() if l.strip().startswith("Tests ")])
finally:
    shutil.move(f + ".mutbak", f)
    limpiar = """BEGIN; SET LOCAL row_security = off;
CREATE TEMP TABLE resto AS SELECT id FROM need WHERE created_at > now() - interval '15 minutes'
  AND origin LIKE 'canal%' AND (title = '' OR title ~ '^r005');
UPDATE canal_carga_fila SET need_id = NULL WHERE need_id IN (SELECT id FROM resto);
UPDATE canal_carga_fila SET candidata_de = NULL WHERE candidata_de IN (SELECT id FROM resto);
DELETE FROM audit_event WHERE subject_id IN (SELECT id FROM resto);
DELETE FROM field_origin WHERE subject_id IN (SELECT id FROM resto);
DELETE FROM need_idempotencia WHERE need_id IN (SELECT id FROM resto);
DELETE FROM need WHERE id IN (SELECT id FROM resto);
SELECT 'residuo borrado: ' || count(*) FROM resto; COMMIT;"""
    r2 = subprocess.run(["docker","exec","-i","vt_postgres","psql","-U","postgres","-d","vt_dev","-Atq","-v","ON_ERROR_STOP=1"], input=limpiar, capture_output=True, text=True)
    print((r2.stdout + r2.stderr).strip())
