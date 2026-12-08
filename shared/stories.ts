// PEZA Stories: rules shared by the server and the pages.

export const STORY_CATEGORIES = {
  "business-tips": { label: "Business tips", emoji: "💼" },
  "seller-stories": { label: "Seller stories", emoji: "🏪" },
  "buying-guides": { label: "Buying guides", emoji: "🛍️" },
  farming: { label: "Farming & agro", emoji: "🌽" },
  tech: { label: "Tech & gadgets", emoji: "📱" },
  money: { label: "Money & savings", emoji: "💰" },
  lifestyle: { label: "Lifestyle", emoji: "✨" },
} as const;
export type StoryCategory = keyof typeof STORY_CATEGORIES;
export const STORY_CATEGORY_KEYS = Object.keys(STORY_CATEGORIES) as [StoryCategory, ...StoryCategory[]];

export const STORY_LIMITS = { title: 120, excerpt: 240, body: 30000, products: 8, minBody: 300 } as const;

export function slugify(title: string): string {
  return title.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70) || "story";
}

/** Minutes to read, at 200 words a minute. */
export function readingMinutes(body: string): number {
  return Math.max(1, Math.round(body.trim().split(/\s+/).filter(Boolean).length / 200));
}

// ── Story text ────────────────────────────────────────────────────────────────
// Writers use a few simple marks, never HTML:
//   ## Heading      - list item      1. numbered item      > quote
//   **bold**        *italic*         [link text](https://...)
// Blank lines separate paragraphs. Parsed into blocks that the page renders
// as React elements, so nothing a writer types can run as code.

export type Inline = { t: "text"; v: string } | { t: "b"; v: string } | { t: "i"; v: string } | { t: "a"; v: string; href: string };
export type Block =
  | { t: "h"; v: Inline[] }
  | { t: "p"; v: Inline[] }
  | { t: "quote"; v: Inline[] }
  | { t: "ul"; items: Inline[][] }
  | { t: "ol"; items: Inline[][] };

const INLINE = /\*\*([^*]+)\*\*|\*([^*\s][^*]*)\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index! > last) out.push({ t: "text", v: text.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ t: "b", v: m[1] });
    else if (m[2] !== undefined) out.push({ t: "i", v: m[2] });
    else out.push({ t: "a", v: m[3], href: m[4] });
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push({ t: "text", v: text.slice(last) });
  return out;
}

export function parseStory(body: string): Block[] {
  const blocks: Block[] = [];
  const lines = body.replace(/\r\n?/g, "\n").split("\n");
  let para: string[] = [];
  const flush = () => { if (para.length) { blocks.push({ t: "p", v: parseInline(para.join(" ")) }); para = []; } };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^#{2,3}\s+(.+)/))) { flush(); blocks.push({ t: "h", v: parseInline(m[1]) }); continue; }
    if ((m = line.match(/^>\s?(.*)/))) { flush(); const prev = blocks[blocks.length - 1]; if (prev?.t === "quote") prev.v.push({ t: "text", v: " " }, ...parseInline(m[1])); else blocks.push({ t: "quote", v: parseInline(m[1]) }); continue; }
    if ((m = line.match(/^[-*•]\s+(.+)/))) { flush(); const prev = blocks[blocks.length - 1]; if (prev?.t === "ul") prev.items.push(parseInline(m[1])); else blocks.push({ t: "ul", items: [parseInline(m[1])] }); continue; }
    if ((m = line.match(/^\d+[.)]\s+(.+)/))) { flush(); const prev = blocks[blocks.length - 1]; if (prev?.t === "ol") prev.items.push(parseInline(m[1])); else blocks.push({ t: "ol", items: [parseInline(m[1])] }); continue; }
    para.push(line);
  }
  flush();
  return blocks;
}

/** Plain text of the story without marks, for summaries and search engines. */
export function plainText(body: string): string {
  return body.replace(/^#{2,3}\s+|^>\s?|^[-*•]\s+|^\d+[.)]\s+/gm, "").replace(/\*\*([^*]+)\*\*|\*([^*]+)\*/g, "$1$2").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\s+/g, " ").trim();
}

export function autoExcerpt(body: string, max = 180): string {
  const text = plainText(body);
  if (text.length <= max) return text;
  return `${text.slice(0, max).replace(/\s+\S*$/, "")}…`;
}
