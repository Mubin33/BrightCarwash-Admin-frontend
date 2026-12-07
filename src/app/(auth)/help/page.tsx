import type { Metadata } from "next";
import { LegalPage } from "@/components/pages/legal/LegalPage";

export const metadata: Metadata = { title: "Get Help | Bright Side Car Wash Admin" };

export default function HelpPage() {
  return (
    <LegalPage
      title="Get Help"
      intro="Having trouble signing in or using the dashboard? These steps resolve most issues."
      sections={[
        { heading: "Forgot your password", body: "Use the Forgot password link on the sign in page and follow the emailed instructions." },
        { heading: "Did not receive a code or invitation", body: "Check your spam folder, then ask your administrator to resend the invitation or code." },
        { heading: "Still stuck", body: "Contact your administrator and include the page you were on and any message you saw." },
      ]}
    />
  );
}
