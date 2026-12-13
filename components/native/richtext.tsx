import type { ReactNode } from "react";

const MD_INLINE = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*/g;

/** Renders a frozen copy body as prose, with its markdown links as anchors (external links open in a new tab). */
export function Rich({ text, className, inline }: { text: string; className?: string; inline?: boolean }) {
  const parts: ReactNode[] = [];
  let last = 0;
  let key = 0;
  MD_INLINE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = MD_INLINE.exec(text)) !== null) {
    if (m.index > last) parts.push(<span key={key++}>{text.slice(last, m.index)}</span>);
    last = m.index + m[0].length;
    if (m[3]) {
      parts.push(<strong key={key++}>{m[3]}</strong>);
      continue;
    }
    const href = m[2];
    const external = /^https?:\/\//i.test(href);
    parts.push(
      <a key={key++} href={href} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
        {m[1]}
      </a>,
    );
  }
  if (last < text.length) parts.push(<span key={key++}>{text.slice(last)}</span>);
  // Inline mode: for slots the kit already renders as a <p> (Section/HeroTool lead), so no nested <p>.
  if (inline) return <>{parts}</>;
  return <p className={className}>{parts}</p>;
}

/** The page's lead: the approved hero copy, cut at its first sentence end so the first screen stays one sentence. */
export function firstSentence(text: string): string {
  const first = text.split(/(?<=[.!?])\s+/)[0];
  return first && first.length > 0 ? first : text;
}
