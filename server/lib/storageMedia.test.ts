import { describe, it, expect } from "vitest";
import { parseDealMediaDataUrl } from "./storage.js";
const url = (mime: string, bytes: number[] | string) => `data:${mime};base64,${Buffer.from(bytes as never).toString("base64")}`;

describe("parseDealMediaDataUrl", () => {
  it("accepts voice notes, photos and videos with matching signatures", () => {
    expect(parseDealMediaDataUrl(url("audio/webm", [0x1a, 0x45, 0xdf, 0xa3, 0, 0])).kind).toBe("voice");
    expect(parseDealMediaDataUrl(url("audio/webm;codecs=opus", [0x1a, 0x45, 0xdf, 0xa3])).ext).toBe("webm");
    expect(parseDealMediaDataUrl(url("audio/ogg", "OggS....")).kind).toBe("voice");
    expect(parseDealMediaDataUrl(url("audio/mp4", "\0\0\0\x20ftypM4A ")).ext).toBe("m4a");
    expect(parseDealMediaDataUrl(url("image/jpeg", [0xff, 0xd8, 0xff, 0xe0])).kind).toBe("image");
    expect(parseDealMediaDataUrl(url("image/webp", "RIFF\0\0\0\0WEBPVP8 ")).ext).toBe("webp");
    expect(parseDealMediaDataUrl(url("video/mp4", "\0\0\0\x18ftypisom")).kind).toBe("video");
  });
  it("rejects disguised files, unknown types and oversized uploads", () => {
    expect(() => parseDealMediaDataUrl(url("image/png", "<html>"))).toThrow(/doesn't match/);
    expect(() => parseDealMediaDataUrl(url("text/html", "<p>"))).toThrow(/voice note/);
    expect(() => parseDealMediaDataUrl(url("image/jpeg", Array(3 * 1024 * 1024 + 10).fill(0xff)))).toThrow(/too large/);
  });
});
