import { LegalDoc, legalMetadata } from "@/components/legal/LegalDoc";

export function generateMetadata() {
  return legalMetadata("dieu-khoan");
}

export default function Page() {
  return <LegalDoc slug="dieu-khoan" />;
}
