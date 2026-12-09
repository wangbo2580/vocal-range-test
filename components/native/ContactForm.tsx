"use client";

import { useState } from "react";

/**
 * The contact form: posts to the site's own Worker (/api/_site/contact),
 * which stores the message in D1, and reports the outcome in the status line.
 */
export default function ContactForm({ submitLabel }: { submitLabel: string }) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setStatus("Sending…");
    try {
      const body = new URLSearchParams(new FormData(form) as unknown as Record<string, string>);
      body.set("path", "/contact/");
      const response = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
      });
      if (response.ok) {
        setStatus("Your message was stored. We reply by email, usually within two working days.");
        form.reset();
      } else {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        setStatus(
          data?.error === "message_required"
            ? "Please write a message first."
            : data?.error === "message_too_long"
              ? "Your message is over 5,000 characters — split it into two messages."
              : data?.error === "invalid_email"
                ? "That email address does not look complete."
                : "The message could not be stored. Please try again in a minute."
        );
      }
    } catch {
      setStatus("The message could not be sent. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="contact-form" data-shipsite-contact onSubmit={onSubmit}>
      <div className="field">
        <label htmlFor="contact-email">Your email (for the reply)</label>
        <input type="email" id="contact-email" name="email" autoComplete="email" required />
      </div>
      <div className="field">
        <label htmlFor="contact-message">Your message</label>
        <textarea id="contact-message" name="message" rows={7} required maxLength={5000} />
      </div>
      <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
        {submitLabel}
      </button>
      <p className="contact-status" data-shipsite-status role="status" aria-live="polite">{status}</p>
    </form>
  );
}
