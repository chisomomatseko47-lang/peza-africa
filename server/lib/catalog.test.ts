import { describe, expect, it } from "vitest";
import { sellerDecisionAllowed, SELLER_DECISIONS } from "./catalog";

describe("seller decisions", () => {
  it("approves pending or previously rejected applicants", () => {
    expect(sellerDecisionAllowed("approve", "pending")).toBe(true);
    expect(sellerDecisionAllowed("approve", "rejected")).toBe(true);
    expect(sellerDecisionAllowed("approve", "approved")).toBe(false);
    expect(sellerDecisionAllowed("approve", "suspended")).toBe(false);
  });
  it("only rejects pending applications", () => {
    expect(sellerDecisionAllowed("reject", "pending")).toBe(true);
    expect(sellerDecisionAllowed("reject", "approved")).toBe(false);
  });
  it("suspends approved sellers and reinstates suspended ones", () => {
    expect(sellerDecisionAllowed("suspend", "approved")).toBe(true);
    expect(sellerDecisionAllowed("suspend", "pending")).toBe(false);
    expect(sellerDecisionAllowed("reinstate", "suspended")).toBe(true);
    expect(sellerDecisionAllowed("reinstate", "approved")).toBe(false);
  });
  it("never acts on someone who never applied", () => {
    for (const d of Object.keys(SELLER_DECISIONS) as (keyof typeof SELLER_DECISIONS)[]) expect(sellerDecisionAllowed(d, null)).toBe(false);
  });
  it("maps each decision to the right status", () => {
    expect(SELLER_DECISIONS.approve.to).toBe("approved");
    expect(SELLER_DECISIONS.reject.to).toBe("rejected");
    expect(SELLER_DECISIONS.suspend.to).toBe("suspended");
    expect(SELLER_DECISIONS.reinstate.to).toBe("approved");
  });
});
