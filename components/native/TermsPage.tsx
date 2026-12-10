import { LegalDoc } from "./LegalDoc";
import type { NativeRouteProps } from "./registry";

export function TermsPage(props: NativeRouteProps) {
  return <LegalDoc {...props} />;
}
