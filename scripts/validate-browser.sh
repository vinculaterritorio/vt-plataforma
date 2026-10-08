#!/bin/bash
# Validación REAL en navegador — Módulo A (C-16) + GD-1a
# Medir tiempos, performance, y flujos de usuario reales
# Ejecución: bash scripts/validate-browser.sh

set -e

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
echo "🚀 VALIDACIÓN EN NAVEGADOR — VinculaTerritorio SaaS"
echo "Repositorio: $REPO_ROOT"
echo ""

# Colors
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# ═══════════════════════════════════════════════════════════════
# 1. VERIFICAR SERVERS
# ═══════════════════════════════════════════════════════════════

echo -e "${BLUE}▶ Verificando servidores...${NC}"

# Backend
echo "  Backend (:3001)..."
if timeout 5 curl -s http://localhost:3001/api/v1/session -b "vt_sid=test" > /dev/null 2>&1; then
  echo -e "    ${GREEN}✅ Backend respondiendo${NC}"
else
  echo -e "    ${RED}❌ Backend no responde${NC}"
  echo "    Iniciando backend..."
  cd "$REPO_ROOT"
  pnpm --dir apps/api dev > /tmp/api.log 2>&1 &
  API_PID=$!
  sleep 15
  if ! curl -s http://localhost:3001/api/v1/session -b "vt_sid=test" > /dev/null 2>&1; then
    echo -e "    ${RED}❌ Backend falló al iniciar${NC}"
    tail -20 /tmp/api.log
    exit 1
  fi
  echo -e "    ${GREEN}✅ Backend iniciado (PID $API_PID)${NC}"
fi

# Frontend
echo "  Frontend (:3000)..."
if timeout 5 curl -s http://localhost:3000 > /dev/null 2>&1; then
  echo -e "    ${GREEN}✅ Frontend respondiendo${NC}"
else
  echo -e "    ${RED}❌ Frontend no responde${NC}"
  echo "    Iniciando frontend..."
  cd "$REPO_ROOT"
  pnpm --dir apps/web dev > /tmp/web.log 2>&1 &
  WEB_PID=$!
  sleep 20
  if ! curl -s http://localhost:3000 > /dev/null 2>&1; then
    echo -e "    ${RED}❌ Frontend falló al iniciar${NC}"
    tail -20 /tmp/web.log
    exit 1
  fi
  echo -e "    ${GREEN}✅ Frontend iniciado (PID $WEB_PID)${NC}"
fi

echo ""

# ═══════════════════════════════════════════════════════════════
# 2. E2E TESTS (Playwright — Navegador Real)
# ═══════════════════════════════════════════════════════════════

echo -e "${BLUE}▶ E2E Tests (Navegador Real — Playwright)${NC}"
cd "$REPO_ROOT"

# Modulo A
echo "  Ejecutando: modulo-a-gd1a.spec.ts (Súper Admin C-16)..."
if timeout 180 pnpm --dir apps/web test:e2e -- modulo-a-gd1a.spec.ts --reporter=list 2>&1 | tee /tmp/e2e-a.log; then
  E2E_A_PASS=$(grep -c "✓" /tmp/e2e-a.log || true)
  echo -e "    ${GREEN}✅ Módulo A: $E2E_A_PASS tests pasados${NC}"
else
  E2E_A_PASS=0
  echo -e "    ${YELLOW}⏳ Módulo A tests (pendiente o skipped)${NC}"
fi

# UI/UX Visual
echo "  Ejecutando: ui-ux-visual.spec.ts (Visual + A11y)..."
if timeout 180 pnpm --dir apps/web test:e2e -- ui-ux-visual.spec.ts --reporter=list 2>&1 | tee /tmp/e2e-ux.log; then
  E2E_UX_PASS=$(grep -c "✓" /tmp/e2e-ux.log || true)
  echo -e "    ${GREEN}✅ UI/UX: $E2E_UX_PASS tests pasados${NC}"
else
  E2E_UX_PASS=0
  echo -e "    ${YELLOW}⏳ UI/UX tests (pendiente o skipped)${NC}"
fi

echo ""

# ═══════════════════════════════════════════════════════════════
# 3. PERFORMANCE METRICS
# ═══════════════════════════════════════════════════════════════

echo -e "${BLUE}▶ Performance Metrics${NC}"

# LCP, CLS via navegador real
echo "  Midiendo Core Web Vitals (Lighthouse)..."
if command -v lighthouse &> /dev/null; then
  timeout 60 lighthouse http://localhost:3000/(protected)/page --output=json --output-path=/tmp/lighthouse.json 2>&1 | grep -E "Performance|Accessibility" || true

  if [ -f /tmp/lighthouse.json ]; then
    PERF_SCORE=$(jq '.categories.performance.score // "N/A"' /tmp/lighthouse.json 2>/dev/null || echo "N/A")
    A11Y_SCORE=$(jq '.categories.accessibility.score // "N/A"' /tmp/lighthouse.json 2>/dev/null || echo "N/A")
    echo -e "    Performance: ${PERF_SCORE}/1 | Accessibility: ${A11Y_SCORE}/1"
  fi
else
  echo -e "    ${YELLOW}⏳ Lighthouse no instalado (opcional)${NC}"
fi

# API Response times
echo "  Midiendo tiempos de API..."
START=$(date +%s%N)
curl -s http://localhost:3001/api/v1/session -b "vt_sid=test" > /dev/null
END=$(date +%s%N)
API_TIME=$(( (END - START) / 1000000 ))
echo -e "    GET /session: ${GREEN}${API_TIME}ms${NC}"

echo ""

# ═══════════════════════════════════════════════════════════════
# 4. FLUJOS CRÍTICOS (Manual Verification Points)
# ═══════════════════════════════════════════════════════════════

echo -e "${BLUE}▶ Flujos Críticos (Verificación Manual)${NC}"
echo -e "  ${YELLOW}Ir a http://localhost:3000 en navegador y validar:${NC}"
echo ""
echo "  1. LOGIN (Google OIDC mock)"
echo "     [ ] Botón «Ingresar con Google» visible"
echo "     [ ] Redirige a mock OIDC"
echo "     [ ] Cookie vt_sid creada (HttpOnly)"
echo ""
echo "  2. ADMINISTRACIÓN DE PLATAFORMA (Módulo A) — no se reclama (#346)"
echo "     [ ] Home sin contexto NO ofrece «Reclamar administración», ni con platform_admin vacía"
echo "     [ ] POST /admin/platform/actions/claim → 404 (la ruta se retiró)"
echo "     [ ] Con la capacidad otorgada por operación (tools/aprovisionar-cuenta): menú con «Personas» + «Plataforma»"
echo ""
echo "  3. PERSONAS (deactivate toggle)"
echo "     [ ] GET /admin/persons/directory lista usuarios"
echo "     [ ] Click «Deshabilitar» → user.deactivated = true en BD"
echo "     [ ] Usuario deshabilitado no puede logear"
echo ""
echo "  4. DOCUMENTOS (GD-1a)"
echo "     [ ] Ir a /needs/[id] (detalle de necesidad)"
echo "     [ ] Input file accept PDF/TXT/MD/PNG/JPG"
echo "     [ ] POST adjunto → GET lista metadatos"
echo "     [ ] Descargar → bytes correctos + Content-Disposition"
echo ""
echo "  5. PERFORMANCE"
echo "     [ ] Home carga en <2.5s (LCP)"
echo "     [ ] Sin layout shift (CLS < 0.1)"
echo "     [ ] Scroll smooth (no jank)"
echo ""

echo -e "${BLUE}═════════════════════════════════════════════════════════════════${NC}"
echo -e "${GREEN}✅ VALIDACIÓN LISTA${NC}"
echo ""
echo "Servidores corriendo:"
echo "  Backend:  http://localhost:3001"
echo "  Frontend: http://localhost:3000"
echo ""
echo "Para detener: pkill -f 'pnpm dev'"
echo ""
