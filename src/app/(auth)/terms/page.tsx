import type { Metadata } from "next";
import { LegalPage } from "@/components/pages/legal/LegalPage";

export const metadata: Metadata = { title: "Terms of Use | Bright Side Car Wash Admin" };

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Use"
      intro="By signing in you agree to use this dashboard only for Bright Side Car Wash business purposes."
      sections={[
        { heading: "Authorised use", body: "Accounts are personal. Do not share your credentials or one-time codes with anyone." },
        { heading: "Data handling", body: "Customer and lead data must only be used for work purposes and must not be exported or shared without approval." },
        { heading: "Monitoring", body: "Actions taken in the dashboard are logged for security and audit purposes." },
        { heading: "Changes", body: "These terms may be updated from time to time. Continued use means you accept the updated terms." },
      ]}
    />
  );
}
