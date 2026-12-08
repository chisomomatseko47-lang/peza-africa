import { describe, it, expect } from "vitest";
import { normalizeZambianPhone, maskPhone, toWhatsAppId } from "./phone.js";

describe("normalizeZambianPhone", () => {
  it.each([
    ["0977123456", "+260977123456"],
    ["097 712 3456", "+260977123456"],
    ["977123456", "+260977123456"],
    ["260977123456", "+260977123456"],
    ["+260977123456", "+260977123456"],
    ["+260 97-712-3456", "+260977123456"],
    ["00260977123456", "+260977123456"],
    ["0966123456", "+260966123456"],
  ])("normalises %s", (input, expected) => {
    expect(normalizeZambianPhone(input)).toBe(expected);
  });

  it.each([[null], [undefined], [""], ["   "], ["abc"], ["12345"], ["0977"], ["+2609771234567890"]])("rejects %s", (input) => {
    expect(normalizeZambianPhone(input as string | null | undefined)).toBeNull();
  });

  it("masks numbers for logs and strips the plus for WhatsApp", () => {
    expect(maskPhone("+260977123456")).toBe("+260***456");
    expect(maskPhone(null)).toBe("(none)");
    expect(toWhatsAppId("+260977123456")).toBe("260977123456");
  });
});
