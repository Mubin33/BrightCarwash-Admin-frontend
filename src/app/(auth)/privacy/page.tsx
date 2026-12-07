import type { Metadata } from "next";
import { LegalPage } from "@/components/pages/legal/LegalPage";

export const metadata: Metadata = { title: "Privacy Policy | Bright Side Car Wash Admin" };

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro="This dashboard is for authorised Bright Side Car Wash staff. This page explains how staff and customer information is handled inside it."
      sections={[
        { heading: "Information we handle", body: "Staff account details, customer and lead records, bookings and chat transcripts are stored to run the business." },
        { heading: "How it is used", body: "Information is used only to operate the car wash, support customers and keep the service secure. It is not sold to third parties." },
        { heading: "Access and security", body: "Access is limited by role. Sessions are protected and activity is recorded in the activity log." },
        { heading: "Your rights", body: "To request access, correction or deletion of personal information, contact your administrator." },
      ]}
    />
  );
}
