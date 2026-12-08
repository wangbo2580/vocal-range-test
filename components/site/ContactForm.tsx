"use client";

import { useState } from "react";
import type { UiStrings } from "@/lib/ui-strings";

type Props = { t: UiStrings };

export default function ContactForm({ t }: Props) {
  const [status, setStatus] = useState("");
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setStatus(t.statusSending);
    try {
      const response = await fetch("/api/_site/contact", { method: "POST", body: data });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (response.ok) {
        setOk(true);
        setStatus(t.statusStored);
        form.reset();
      } else {
        setOk(false);
        setStatus(body.error ? `${t.statusError} (${body.error})` : t.statusError);
      }
    } catch {
      setOk(false);
      setStatus(t.statusNetwork);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="contact-form" data-shipsite-contact onSubmit={onSubmit}>
      <label>
        {t.emailLabel}
        <input type="email" name="email" required autoComplete="email" />
      </label>
      <label>
        {t.subjectLabel}
        <select name="subject" defaultValue="result">
          <option value="result">{t.subjectResult}</option>
          <option value="billing">{t.subjectBilling}</option>
          <option value="privacy">{t.subjectPrivacy}</option>
          <option value="other">{t.subjectOther}</option>
        </select>
      </label>
      <label>
        {t.messageLabel}
        <textarea name="message" required rows={6} />
      </label>
      <button type="submit" aria-busy={busy ? "true" : undefined} disabled={busy}>
        {busy ? t.sendingLabel : t.sendLabel}
      </button>
      <p className="contact-status" data-shipsite-status role="status" aria-live="polite" data-ok={ok ? "true" : undefined}>
        {status}
      </p>
    </form>
  );
}
