import { Fragment } from "react";
import { parseStory, type Inline } from "../../../shared/stories";

function Inlines({ parts }: { parts: Inline[] }) {
  return <>{parts.map((p, i) => {
    if (p.t === "b") return <strong key={i} className="font-semibold text-peza-brown">{p.v}</strong>;
    if (p.t === "i") return <em key={i}>{p.v}</em>;
    if (p.t === "a") return <a key={i} href={p.href} target="_blank" rel="noopener noreferrer nofollow ugc" className="font-medium text-peza-orange underline decoration-peza-orange/30 underline-offset-2 hover:decoration-peza-orange">{p.v}</a>;
    return <Fragment key={i}>{p.v}</Fragment>;
  })}</>;
}

/** Renders story text as React elements: nothing a writer types can run as code. */
export default function StoryBody({ body }: { body: string }) {
  const blocks = parseStory(body);
  return (
    <div className="space-y-5 text-[17px] leading-[1.75] text-slate-700">
      {blocks.map((b, i) => {
        if (b.t === "h") return <h2 key={i} className="pt-3 text-[22px] font-extrabold leading-snug tracking-tight text-peza-brown"><Inlines parts={b.v} /></h2>;
        if (b.t === "quote") return <blockquote key={i} className="border-l-4 border-peza-gold bg-peza-cream/60 py-3 pl-5 pr-4 text-lg italic text-peza-brown-light rounded-r-xl"><Inlines parts={b.v} /></blockquote>;
        if (b.t === "ul") return <ul key={i} className="list-disc space-y-2 pl-6 marker:text-peza-orange">{b.items.map((it, j) => <li key={j}><Inlines parts={it} /></li>)}</ul>;
        if (b.t === "ol") return <ol key={i} className="list-decimal space-y-2 pl-6 marker:font-bold marker:text-peza-orange">{b.items.map((it, j) => <li key={j}><Inlines parts={it} /></li>)}</ol>;
        return <p key={i}><Inlines parts={b.v} /></p>;
      })}
    </div>
  );
}
