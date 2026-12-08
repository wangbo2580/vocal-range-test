import type { ReactNode } from "react";

/**
 * The site's copy renderer: turns the approved copy's [label](href) links
 * into real anchors and **bold** into <strong>, so frozen prose never shows
 * its markup as brackets.
 */
export function renderCopy(text: string): ReactNode {
  const parts = text.split(/(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((part, i) => {
        const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
        if (link) {
          return (
            <a key={i} href={link[2]}>
              {link[1]}
            </a>
          );
        }
        const bold = part.match(/^\*\*([^*]+)\*\*$/);
        if (bold) return <strong key={i}>{bold[1]}</strong>;
        return <span key={i}>{part}</span>;
      })}
    </>
  );
}

export function Copy({ text }: { text: string }) {
  return <>{renderCopy(text)}</>;
}
