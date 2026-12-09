"use client";

import { RichText } from "./Prose";

import { useState } from "react";
import { Container, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { Prose } from "./Prose";
import type { NativeRouteProps } from "./registry";

export default function ContactPage({ content, config, route }: NativeRouteProps) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setStatus("Sending…");
    try {
      const res = await fetch("/api/_site/contact", { method: "POST", body: new FormData(form) });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && data.ok) {
        setStatus("Your message was sent. We read every message and answer within a few business days.");
        form.reset();
      } else {
        setStatus(data.error ? `Could not send: ${data.error}` : "Could not send your message. Please try again.");
      }
    } catch {
      setStatus("Could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const writeAbout = content.sections?.find((s) => s.id === "write-about");
  const limits = content.sections?.find((s) => s.id === "limits");
  const response = content.sections?.find((s) => s.id === "response");

  return (
    <div className="vt-page">
      <SiteHeader config={config} currentPath={route?.path} />
      <main id="main">
        <Container className="vt-page-head">
          <h1>{content.h1}</h1>
          <RichText className="vt-lede" text={content.heroText} />
        </Container>
        <Section id="write-about" title={writeAbout?.title} lead={writeAbout?.body}>
          <div className="ss-topic-list">
            {(writeAbout?.steps ?? []).map((step) => (
              <div key={step.title} className="ss-topic">
                <h3>{step.title}</h3>
                <p><Prose text={step.body} /></p>
              </div>
            ))}
          </div>
        </Section>
        <Section id="form" title="Write to us">
          <form className="vt-contact-form" data-shipsite-contact onSubmit={submit}>
            <label htmlFor="cf-email">Your email (for the reply)</label>
            <input id="cf-email" name="email" type="email" required autoComplete="email" />
            <label htmlFor="cf-subject">Subject</label>
            <input id="cf-subject" name="subject" type="text" placeholder="What the message is about" />
            <label htmlFor="cf-message">Your message</label>
            <textarea id="cf-message" name="message" rows={7} required></textarea>
            <button className="ss-btn ss-btn-primary" type="submit" aria-busy={busy || undefined} disabled={busy}>
              {busy ? "Sending…" : "Send message"}
            </button>
            <p data-shipsite-status role="status" aria-live="polite">{status}</p>
          </form>
        </Section>
        <Section id="limits" title={limits?.title} lead={limits?.body} />
        <Section id="response" title={response?.title} lead={response?.body} />
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
