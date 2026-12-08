import { describe, expect, it } from "vitest";
import { autoExcerpt, parseInline, parseStory, plainText, readingMinutes, slugify } from "./stories";

describe("stories text", () => {
  it("parses headings, paragraphs, lists and quotes", () => {
    const blocks = parseStory("## Start small\nSell to friends first.\nThen grow.\n\n- Keep records\n- Save daily\n\n1. Plan\n2. Act\n\n> Patience pays");
    expect(blocks.map((b) => b.t)).toEqual(["h", "p", "ul", "ol", "quote"]);
    expect(blocks[1]).toEqual({ t: "p", v: [{ t: "text", v: "Sell to friends first. Then grow." }] });
    expect(blocks[2]).toMatchObject({ t: "ul", items: [[{ t: "text", v: "Keep records" }], [{ t: "text", v: "Save daily" }]] });
  });

  it("parses bold, italic and safe links only", () => {
    expect(parseInline("a **big** *deal* [PEZA](https://shop.peza.africa)")).toEqual([
      { t: "text", v: "a " }, { t: "b", v: "big" }, { t: "text", v: " " }, { t: "i", v: "deal" }, { t: "text", v: " " }, { t: "a", v: "PEZA", href: "https://shop.peza.africa" },
    ]);
    // javascript: links stay as plain text
    expect(parseInline("[x](javascript:alert(1))")).toEqual([{ t: "text", v: "[x](javascript:alert(1))" }]);
  });

  it("treats HTML as plain text", () => {
    expect(parseStory("<script>alert(1)</script>")).toEqual([{ t: "p", v: [{ t: "text", v: "<script>alert(1)</script>" }] }]);
  });

  it("makes slugs, excerpts and reading time", () => {
    expect(slugify("How to Start a Poultry Business in Zambia!")).toBe("how-to-start-a-poultry-business-in-zambia");
    expect(slugify("!!!")).toBe("story");
    expect(plainText("## Hi\n**bold** and [link](https://x.y)")).toBe("Hi bold and link");
    expect(autoExcerpt("word ".repeat(100), 20)).toBe("word word word word…");
    expect(readingMinutes("word ".repeat(450))).toBe(2);
    expect(readingMinutes("")).toBe(1);
  });
});
