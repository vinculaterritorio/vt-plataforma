#!/usr/bin/env python3
"""Carga el backlog VS-01 (D1_Backlog_VS-01.csv) como issues de GitHub.

Requisitos previos (Gate de Gobernanza A4):
  - GitHub Organization creada y controlada por Digital Ventures.
  - Repositorio creado (ej. digital-ventures/vinculaterritorio).
  - `gh` CLI autenticado con permisos sobre el repositorio.

Uso:
  python3 D1_carga_github_issues.py --repo <org>/<repo> [--dry-run]

Crea labels (tipo, prioridad, épica), un milestone "VS-01" y un issue por fila
del CSV, con trazabilidad Requirement ID / Verification ID en el cuerpo.
Después de la carga, agregar los issues al GitHub Project del equipo
(`gh project item-add`) y estimar en refinamiento con el Tech Lead.
"""
import argparse, csv, subprocess, sys, pathlib

CSV_PATH = pathlib.Path(__file__).parent / "D1_Backlog_VS-01.csv"

TYPE_LABELS = {"UserStory": "user-story", "EngStory": "engineering-story", "Test": "test-case"}

def run(cmd, dry):
    print("+", " ".join(cmd))
    if not dry:
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0 and "already exists" not in (r.stderr or ""):
            print(r.stderr, file=sys.stderr)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", required=True)
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()

    rows = list(csv.DictReader(open(CSV_PATH, encoding="utf-8")))

    labels = {"vs-01": "0e8a16", "user-story": "1d76db", "engineering-story": "5319e7",
              "test-case": "fbca04", "P0": "b60205", "P1": "d93f0b"}
    for r in rows:
        ep = r["Epic"].split(" ")[0].lower()
        labels.setdefault(ep, "c5def5")
    for name, color in labels.items():
        run(["gh", "label", "create", name, "--repo", a.repo, "--color", color, "--force"], a.dry_run)

    run(["gh", "api", f"repos/{a.repo}/milestones", "-f", "title=VS-01",
         "-f", "description=Identidad, contexto, necesidad y desafío"], a.dry_run)

    for r in rows:
        title = f'{r["ID"]} — {r["Title"]}'
        body = (
            f'**Épica:** {r["Epic"]}\n**Feature:** {r["Feature"]}\n\n'
            f'**Requirement IDs:** {r["Requirements"]}\n'
            f'**Verification IDs:** {r["Verification"]}\n\n'
            f'**Criterios de aceptación:**\n'
            + "".join(f"- {c.strip()}\n" for c in r["Acceptance"].split(";"))
            + f'\n**Dependencias:** {r["Dependencies"]}\n\n'
            f'_Fuente: PAQUETE COORDINADO DE ARRANQUE.docx §IV · DMR V1.0 Baseline (ANX-01/ANX-02)._'
        )
        lbls = f'vs-01,{TYPE_LABELS[r["Type"]]},{r["Priority"].split("/")[0]},{r["Epic"].split(" ")[0].lower()}'
        run(["gh", "issue", "create", "--repo", a.repo, "--title", title,
             "--body", body, "--label", lbls, "--milestone", "VS-01"], a.dry_run)

if __name__ == "__main__":
    main()
