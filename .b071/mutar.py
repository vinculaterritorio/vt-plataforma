import sys
p = sys.argv[1]
modo = sys.argv[2]
t = open(p, encoding="utf8").read()
if modo == "sobra":
    # Operación declarada que nadie sirve.
    t = t.replace("\ncomponents:\n", "\n  /no-existe-b071:\n    get:\n      responses:\n        \"200\": {description: x}\ncomponents:\n", 1)
elif modo == "falta":
    # Quitar la declaración de GET /work-queue (servida).
    i = t.index("  /work-queue:\n")
    j = t.index("\n  /", i + 5)
    t = t[:i] + t[j + 1:]
open(p, "w", encoding="utf8", newline="\n").write(t)
