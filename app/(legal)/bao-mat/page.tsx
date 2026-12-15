import { LegalDoc, legalMetadata } from "@/components/legal/LegalDoc";

export function generateMetadata() {
  return legalMetadata("bao-mat");
}

export default function Page() {
  return <LegalDoc slug="bao-mat" />;
}
