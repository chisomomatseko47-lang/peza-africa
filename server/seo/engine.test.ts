import { describe, it, expect } from "vitest";
import { SCHEDULES, lusakaDate } from "./engine.js";
import { integrationStatus } from "../routers/seo.js";

describe("schedules", () => {
  it("uses the Lusaka calendar day (UTC+2)", () => {
    expect(lusakaDate(new Date("2026-12-07T21:59:00Z"))).toBe("2026-12-07");
    expect(lusakaDate(new Date("2026-12-07T22:00:00Z"))).toBe("2026-12-08");
  });
  it("covers the daily, weekly and monthly jobs", () => {
    expect(SCHEDULES.daily).toContain("technical_audit");
    expect(SCHEDULES.weekly).toContain("product_seo_proposals");
    expect(SCHEDULES.monthly).toContain("monthly_report");
  });
});

describe("integration status", () => {
  it("never reports a connection that hasn't been proven", () => {
    const none = integrationStatus({});
    expect(none.find((i) => i.key === "search_console")?.status).toBe("not_connected");
    expect(none.filter((i) => i.status === "connected").map((i) => i.key)).toEqual(["whatsapp_attribution"]);
    const sa = JSON.stringify({ client_email: "a@b", private_key: "k" });
    expect(integrationStatus({ GOOGLE_SERVICE_ACCOUNT_JSON: sa }).find((i) => i.key === "search_console")?.status).toBe("configured");
    expect(integrationStatus({ GOOGLE_SERVICE_ACCOUNT_JSON: sa }, { search_console_pull: "2026-12-07 06:01" }).find((i) => i.key === "search_console")?.status).toBe("connected");
  });
  it("lists what each missing integration needs", () => {
    for (const i of integrationStatus({})) if (i.status !== "connected") expect(i.needs.length).toBeGreaterThan(0);
  });
});
