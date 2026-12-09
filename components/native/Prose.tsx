import Link from "next/link";
import { Fragment } from "react";

/** Frozen copy prose carries [label](/path/) links; render them as links, never as literal markdown. */
export function RichText({ text, className }: { text?: string; className?: string }) {
  return <p className={className}><Prose text={text} /></p>;
}

export function Prose({ text }: { text?: string }) {
  if (!text) return null;
  const parts = text.split(/(\[[^\]]+\]\([^)]+\))/g);
  return (
    <>
      {parts.map((part, i) => {
        const m = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
        return m ? <Link key={i} href={m[2]}>{m[1]}</Link> : <Fragment key={i}>{part}</Fragment>;
      })}
    </>
  );
}
