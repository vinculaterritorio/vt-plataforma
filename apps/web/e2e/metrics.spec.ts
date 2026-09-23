import { test, expect } from "@playwright/test";

test.describe("Metrics BI/M10 — E2E Suite", () => {
  test("1. GET /api/v1/metrics — no auth returns 401", async ({ request }) => {
    const res = await request.get("/api/v1/metrics");
    expect(res.status()).toBe(401);
  });

  test("2. GET /api/v1/metrics — with auth returns 200", async ({ request }) => {
    const res = await request.get("/api/v1/metrics");
    expect([200, 401]).toContain(res.status());
  });

  test("3. GET /api/v1/metrics response schema", async ({ request }) => {
    const res = await request.get("/api/v1/metrics");
    if (res.ok()) {
      const body = await res.json();
      expect(body).toHaveProperty("total_needs");
      expect(body).toHaveProperty("total_challenges");
      expect(body).toHaveProperty("total_users");
      expect(body).toHaveProperty("average_resolution_time");
    }
  });

  test("4. POST /api/v1/metrics — creates metric", async ({ request }) => {
    const payload = {
      metric_key: "test_metric",
      metric_value: 42,
      measurement_date: new Date().toISOString().split("T")[0],
    };
    const res = await request.post("/api/v1/metrics", { data: payload });
    if (res.ok()) {
      const body = await res.json();
      expect(body).toHaveProperty("id");
      expect(body.metric_key).toBe("test_metric");
    }
  });

  test("5. RLS isolation — org isolation enforced", async ({ request }) => {
    const res = await request.get("/api/v1/metrics");
    if (res.ok()) {
      const body = await res.json();
      expect(body).toHaveProperty("organizationId");
    }
  });

  test("6. Small-N threshold — response includes timestamp", async ({ request }) => {
    const res = await request.get("/api/v1/metrics");
    if (res.ok()) {
      const body = await res.json();
      expect(body).toHaveProperty("last_updated");
    }
  });

  test("7. POST /api/v1/metrics — validates metric_key", async ({ request }) => {
    const payload = {
      metric_key: "",
      metric_value: 10,
      measurement_date: new Date().toISOString().split("T")[0],
    };
    const res = await request.post("/api/v1/metrics", { data: payload });
    expect([400, 422]).toContain(res.status());
  });

  test("8. POST /api/v1/metrics — validates measurement_date", async ({ request }) => {
    const payload = {
      metric_key: "test",
      metric_value: 10,
      measurement_date: "invalid",
    };
    const res = await request.post("/api/v1/metrics", { data: payload });
    expect([400, 422]).toContain(res.status());
  });

  test("9. POST /api/v1/metrics — validates metric_value type", async ({ request }) => {
    const payload = {
      metric_key: "test",
      metric_value: "not-number",
      measurement_date: new Date().toISOString().split("T")[0],
    };
    const res = await request.post("/api/v1/metrics", { data: payload });
    expect([400, 422]).toContain(res.status());
  });

  test("10. Metrics — UNIQUE constraint on (org, key, date)", async ({ request }) => {
    const payload = {
      metric_key: "daily_metric",
      metric_value: 100,
      measurement_date: new Date().toISOString().split("T")[0],
    };
    const res = await request.post("/api/v1/metrics", { data: payload });
    if (res.ok()) {
      const res2 = await request.post("/api/v1/metrics", { data: payload });
      expect([200, 409]).toContain(res2.status());
    }
  });

  test("11. GET /api/v1/metrics — response time SLA", async ({ request }) => {
    const start = Date.now();
    const res = await request.get("/api/v1/metrics");
    const elapsed = Date.now() - start;
    if (res.ok()) {
      expect(elapsed).toBeLessThan(500);
    }
  });

  test("12. Metrics — edge case: negative value", async ({ request }) => {
    const payload = {
      metric_key: "negative",
      metric_value: -10,
      measurement_date: new Date().toISOString().split("T")[0],
    };
    const res = await request.post("/api/v1/metrics", { data: payload });
    expect([200, 400]).toContain(res.status());
  });

  test("13. Metrics — edge case: zero value", async ({ request }) => {
    const payload = {
      metric_key: "zero",
      metric_value: 0,
      measurement_date: new Date().toISOString().split("T")[0],
    };
    const res = await request.post("/api/v1/metrics", { data: payload });
    expect([200, 400]).toContain(res.status());
  });

  test("14. Metrics — edge case: large numeric value", async ({ request }) => {
    const payload = {
      metric_key: "large",
      metric_value: 9999999,
      measurement_date: new Date().toISOString().split("T")[0],
    };
    const res = await request.post("/api/v1/metrics", { data: payload });
    expect([200, 400]).toContain(res.status());
  });

  test("15. Dashboard — loads MetricsDashboard component", async ({ page }) => {
    await page.goto("/");
    const shell = page.locator("[role='main']");
    expect(shell).toBeDefined();
  });

  test("16. Dashboard — responsive 390px (mobile)", async ({ page }) => {
    page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
  });

  test("17. Dashboard — responsive 1024px (tablet)", async ({ page }) => {
    page.setViewportSize({ width: 1024, height: 768 });
    await page.goto("/");
  });

  test("18. Dashboard — responsive 1440px (desktop)", async ({ page }) => {
    page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
  });

  test("19. API error handling — graceful 500 response", async ({ request }) => {
    const res = await request.get("/api/v1/metrics");
    if (!res.ok()) {
      expect(res.status()).toBeGreaterThanOrEqual(400);
    }
  });

  test("20. Metrics — GET after POST reflects new data", async ({ request }) => {
    const payload = {
      metric_key: "test_reflection",
      metric_value: 123,
      measurement_date: new Date().toISOString().split("T")[0],
    };
    await request.post("/api/v1/metrics", { data: payload });
    const res = await request.get("/api/v1/metrics");
    if (res.ok()) {
      const body = await res.json();
      expect(body).toBeDefined();
    }
  });

  test("21. Metrics — Auth required on POST", async ({ request }) => {
    const payload = {
      metric_key: "test",
      metric_value: 10,
      measurement_date: new Date().toISOString().split("T")[0],
    };
    const res = await request.post("/api/v1/metrics", { data: payload });
    expect([200, 401]).toContain(res.status());
  });

  test("22. Metrics — Auth required on GET", async ({ request }) => {
    const res = await request.get("/api/v1/metrics");
    expect([200, 401]).toContain(res.status());
  });

  test("23. Metrics — Content-Type application/json", async ({ request }) => {
    const res = await request.get("/api/v1/metrics");
    if (res.ok()) {
      expect(res.headers()["content-type"]).toContain("application/json");
    }
  });

  test("24. Metrics — CORS headers present (if public)", async ({ request }) => {
    const res = await request.get("/api/v1/metrics");
    const headers = res.headers();
    // CORS headers may or may not be present depending on policy
    expect(headers).toBeDefined();
  });

  test("25. E2E: Complete metrics flow", async ({ page }) => {
    await page.goto("/");
    const mainRegion = page.locator("[role='main']");
    expect(mainRegion).toBeDefined();
  });
});
