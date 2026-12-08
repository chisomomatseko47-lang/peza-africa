import { describe, it, expect } from "vitest";
import { createTestDb } from "./pgliteDb.js";

describe("migrations", () => {
  it("all apply on a fresh Postgres (except the Supabase-only function lockdown)", async () => {
    const { failed } = await createTestDb();
    // 0013 revokes grants on a function only Supabase creates.
    expect(failed.map((f) => f.file)).toEqual(["0013_lockdown_rls_function.sql"]);
  }, 60_000);
});
