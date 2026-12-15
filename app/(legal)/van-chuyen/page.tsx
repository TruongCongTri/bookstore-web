import { LegalDoc, legalMetadata } from "@/components/legal/LegalDoc";

export function generateMetadata() {
  return legalMetadata("van-chuyen");
}

export default function Page() {
  return <LegalDoc slug="van-chuyen" />;
}
