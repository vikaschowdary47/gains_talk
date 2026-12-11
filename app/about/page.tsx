import type { Metadata } from "next";
import Link from "next/link";
import LegalPage, { CONTACT_EMAIL } from "@/components/LegalPage";

export const metadata: Metadata = {
  title: "About VEER LABS · GainsTalk",
  description: "VEER LABS is the business behind GainsTalk, a software product for fitness and wellness coaches.",
};

export default function About() {
  return (
    <LegalPage title="About VEER LABS">
      <p><strong>VEER LABS</strong> is the business behind <strong>GainsTalk</strong>, a software product for fitness and wellness coaches.</p>

      <h2>Our product</h2>
      <p>GainsTalk helps coaches manage client conversations from connected messaging channels in one place. It can organize incoming messages and prepare reply drafts for a coach to review, edit and approve.</p>

      <h2>Business and product</h2>
      <p><strong>Legal business name:</strong> VEER LABS</p>
      <p><strong>Product name:</strong> GainsTalk</p>
      <p><strong>Website:</strong> <a href="https://www.gainstalk.com">www.gainstalk.com</a></p>
      <p>GainsTalk is a product developed and operated by VEER LABS. GainsTalk is not a separate legal entity.</p>

      <h2>Contact</h2>
      <p>For questions about VEER LABS or GainsTalk, contact <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>

      <p><Link href="/privacy">Privacy policy</Link> · <Link href="/terms">Terms of service</Link> · <Link href="/data-deletion">Data deletion</Link></p>
    </LegalPage>
  );
}
