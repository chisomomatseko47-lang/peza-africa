import { describe, it, expect } from "vitest";
import { parseDocDataUrl } from "./storage.js";
const b64 = (s: string | Buffer) => Buffer.from(s).toString("base64");
describe("parseDocDataUrl", () => {
  it("accepts real PDFs and PNGs", () => {
    expect(parseDocDataUrl(`data:application/pdf;base64,${b64("%PDF-1.7 test")}`).ext).toBe("pdf");
    expect(parseDocDataUrl(`data:image/png;base64,${b64(Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2]))}`).ext).toBe("png");
  });
  it("rejects disguised files and other types", () => {
    expect(() => parseDocDataUrl(`data:application/pdf;base64,${b64("<script>")}`)).toThrow(/doesn't look like/);
    expect(() => parseDocDataUrl(`data:text/html;base64,${b64("<p>")}`)).toThrow(/PDF, JPEG or PNG/);
  });
});
