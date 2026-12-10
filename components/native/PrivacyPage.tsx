import { LegalDoc } from "./LegalDoc";
import type { NativeRouteProps } from "./registry";

export function PrivacyPage(props: NativeRouteProps) {
  return <LegalDoc {...props} />;
}
