import LegalBody from "@/components/site/LegalBody";
import type { SiteConfig } from "@/lib/site-config";

export default function TermsPage({ config, content }: { config: SiteConfig; content: unknown }) {
  return <LegalBody config={config} content={content} />;
}
