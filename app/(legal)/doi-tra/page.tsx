import { LegalDoc, legalMetadata } from "@/components/legal/LegalDoc";

export function generateMetadata() {
  return legalMetadata("doi-tra");
}

export default function Page() {
  return <LegalDoc slug="doi-tra" />;
}
