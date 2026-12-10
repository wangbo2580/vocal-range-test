"use client";

import { useState, type FormEvent } from "react";
import { uiStringsFor, formatMessage } from "@/lib/ui-strings";

type Props = { t: ReturnType<typeof uiStringsFor> };

/** The contact form: posts to the site's own Worker, which stores the message and answers through the status line. */
export function ContactForm({ t }: Props) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setStatus(null);
    try {
      const data = new FormData(form);
      const res = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: String(data.get("email") ?? ""),
          message: String(data.get("message") ?? ""),
          path: window.location.pathname,
        }),
      });
      const out = (await res.json().catch(() => null)) as { ok?: boolean } | null;
      if (res.ok && out?.ok) {
        setStatus({ ok: true, text: t.contactStored });
        form.reset();
      } else {
        setStatus({ ok: false, text: formatMessage(t.contactError, {}) });
      }
    } catch {
      setStatus({ ok: false, text: formatMessage(t.contactError, {}) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="pg-form" data-shipsite-contact onSubmit={onSubmit}>
      <div>
        <label htmlFor="contact-email">{t.contactEmailLabel}</label>
        <input id="contact-email" className="field-input" type="email" name="email" required autoComplete="email" />
      </div>
      <div>
        <label htmlFor="contact-message">{t.contactMessageLabel}</label>
        <textarea id="contact-message" className="field-input" name="message" rows={6} required />
      </div>
      <div>
        <button className="btn btn-primary" type="submit" disabled={busy} aria-busy={busy}>
          {busy ? t.contactSending : t.contactSend}
        </button>
      </div>
      <p
        className="pg-form-status"
        data-shipsite-status
        role="status"
        aria-live="polite"
        data-ok={status ? (status.ok ? "true" : "false") : undefined}
      >
        {status ? status.text : ""}
      </p>
    </form>
  );
}
