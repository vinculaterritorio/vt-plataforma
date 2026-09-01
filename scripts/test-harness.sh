#!/bin/bash
# Test Harness — VinculaTerritorio Complete Testing Suite
# Ejecutar: bash scripts/test-harness.sh
# O: ./scripts/test-harness.sh (si chmod +x)

set -e

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
echo "🧪 VinculaTerritorio Testing Harness"
echo "Repositorio: $REPO_ROOT"
echo ""

# Colors
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

results=()

# Function to run a test suite
run_suite() {
  local name=$1
  local command=$2
  local timeout=${3:-300}

  echo -e "${BLUE}▶ $name${NC}"
  if timeout $timeout bash -c "$command" 2>&1; then
    echo -e "${GREEN}✅ $name passed${NC}\n"
    results+=("✅ $name")
  else
    echo -e "${RED}❌ $name failed${NC}\n"
    results+=("❌ $name")
  fi
}

# ============================================
# 1. Code Quality
# ============================================
echo -e "${BLUE}═══════════════════════════════════${NC}"
echo -e "${BLUE}1. CODE QUALITY${NC}"
echo -e "${BLUE}═══════════════════════════════════${NC}\n"

run_suite "TypeScript compilation (API)" \
  "cd $REPO_ROOT && pnpm --dir apps/api exec tsc --noEmit" \
  60

run_suite "TypeScript compilation (Web)" \
  "cd $REPO_ROOT && pnpm --dir apps/web exec tsc --noEmit src/" \
  60

run_suite "Linting (boundaries)" \
  "cd $REPO_ROOT && pnpm run boundaries" \
  60

run_suite "Accessibility (contrast)" \
  "cd $REPO_ROOT && pnpm run check:contrast" \
  60

# ============================================
# 2. Unit & Integration Tests
# ============================================
echo -e "${BLUE}═══════════════════════════════════${NC}"
echo -e "${BLUE}2. UNIT & INTEGRATION TESTS${NC}"
echo -e "${BLUE}═══════════════════════════════════${NC}\n"

run_suite "API tests (vitest)" \
  "cd $REPO_ROOT && pnpm --dir apps/api test" \
  120

run_suite "Web tests (vitest)" \
  "cd $REPO_ROOT && pnpm --dir apps/web test" \
  60

# ============================================
# 3. Stress & Boundary Tests
# ============================================
echo -e "${BLUE}═══════════════════════════════════${NC}"
echo -e "${BLUE}3. STRESS & BOUNDARY TESTS${NC}"
echo -e "${BLUE}═══════════════════════════════════${NC}\n"

if [ -f "$REPO_ROOT/apps/api/src/stress.test.ts" ]; then
  run_suite "Stress tests (concurrency, RLS, race)" \
    "cd $REPO_ROOT && pnpm --dir apps/api test src/stress.test.ts" \
    120
else
  echo -e "${YELLOW}⏳ Stress tests not yet available${NC}\n"
fi

if [ -f "$REPO_ROOT/apps/api/src/boundary.test.ts" ]; then
  run_suite "Boundary tests (edge cases, validations)" \
    "cd $REPO_ROOT && pnpm --dir apps/api test src/boundary.test.ts" \
    120
else
  echo -e "${YELLOW}⏳ Boundary tests not yet available${NC}\n"
fi

# ============================================
# 4. E2E Tests (Playwright)
# ============================================
echo -e "${BLUE}═══════════════════════════════════${NC}"
echo -e "${BLUE}4. E2E TESTS (PLAYWRIGHT)${NC}"
echo -e "${BLUE}═══════════════════════════════════${NC}\n"

if [ -f "$REPO_ROOT/apps/web/e2e/modulo-a-gd1a.spec.ts" ]; then
  echo -e "${YELLOW}⏳ E2E tests require running frontend (pnpm dev)${NC}"
  echo "    Run in separate terminal: cd apps/web && pnpm dev"
  echo "    Then: pnpm test:e2e -- modulo-a-gd1a.spec.ts\n"
  results+=("⏳ E2E tests (manual, requires dev server)")
else
  echo -e "${YELLOW}⏳ E2E specs not yet available${NC}\n"
fi

# ============================================
# 5. Load Testing
# ============================================
echo -e "${BLUE}═══════════════════════════════════${NC}"
echo -e "${BLUE}5. LOAD TESTING${NC}"
echo -e "${BLUE}═══════════════════════════════════${NC}\n"

if [ -f "$REPO_ROOT/apps/api/src/load-test.ts" ]; then
  echo -e "${YELLOW}⏳ Load testing harness available${NC}"
  echo "    Run: pnpm --dir apps/api ts-node src/load-test.ts\n"
  results+=("⏳ Load tests (manual, requires dev servers)")
else
  echo -e "${YELLOW}⏳ Load test harness not yet available${NC}\n"
fi

# ============================================
# SUMMARY
# ============================================
echo -e "${BLUE}═══════════════════════════════════${NC}"
echo -e "${BLUE}TEST SUMMARY${NC}"
echo -e "${BLUE}═══════════════════════════════════${NC}\n"

passed=0
failed=0
pending=0

for result in "${results[@]}"; do
  echo "$result"
  if [[ $result == ✅* ]]; then
    ((passed++))
  elif [[ $result == ❌* ]]; then
    ((failed++))
  else
    ((pending++))
  fi
done

echo ""
echo "Results: ${GREEN}$passed passed${NC} | ${RED}$failed failed${NC} | ${YELLOW}$pending pending${NC}"

if [ $failed -eq 0 ]; then
  echo -e "${GREEN}🎉 All automated tests passed!${NC}"
  exit 0
else
  echo -e "${RED}❌ Some tests failed. See output above.${NC}"
  exit 1
fi
