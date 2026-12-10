import { LegalDoc } from "./LegalDoc";
import type { NativeRouteProps } from "./registry";

export function CookiesPage(props: NativeRouteProps) {
  return <LegalDoc {...props} />;
}
