import type { Metadata } from "next";
import { buildPageMetadata } from "@/lib/seo/siteMetadata";
import PolicyDocument from "@/app/components/public-site/PolicyDocument";

export const metadata: Metadata = buildPageMetadata({
  title: "Privacy Policy",
  description: "How SoloXSnaps collects, uses, and protects the personal information you share when you inquire or book a session.",
  path: "/privacy",
});

const sections = [
  {
    title: "Who we are",
    body: <>
      soloxsnaps is a Bay Area photography business operated by Chris Solorzano. We photograph
      graduations and families throughout the San Francisco Bay Area. Our website is{" "}
      <a href="https://soloxsnaps.com">soloxsnaps.com</a>.
    </>,
  },
  {
    title: "What information we collect",
    body: <>
      When you fill out our contact or booking form, we collect:
      <ul>
        <li>Your name and email address</li>
        <li>Your phone number (optional)</li>
        <li>Details about your photography session (date, location, type)</li>
        <li>Any messages you send us</li>
      </ul>
      If you sign in to your client dashboard, we also collect your Google account email
      through Google OAuth so we can identify your account.
    </>,
  },
  {
    title: "How we use your information",
    body: <>
      We use the information you provide solely to:
      <ul>
        <li>Respond to your inquiry or booking request</li>
        <li>Coordinate and confirm your photography session</li>
        <li>Deliver your gallery and communicate about your photos</li>
        <li>Send important updates related to your booking</li>
      </ul>
      We do not sell, rent, or share your personal information with third parties for
      marketing purposes.
    </>,
  },
  {
    title: "Google OAuth",
    body: <>
      We use Google Sign-In to let clients access their private gallery dashboard. When you
      sign in with Google, we receive your name and email address from Google. We do not
      access your Google Drive, Gmail, or any other Google data. You can revoke access at
      any time at{" "}
      <a href="https://myaccount.google.com/permissions">
        myaccount.google.com/permissions
      </a>.
    </>,
  },
  {
    title: "Data storage",
    body: <>
      Your information is stored securely in Supabase, a GDPR-compliant database provider.
      We retain your contact and booking information for up to 2 years after your session,
      after which it is deleted.
    </>,
  },
  {
    title: "Cookies",
    body: <>
      Our site uses only session cookies required for authentication. We do not use
      advertising cookies or tracking pixels.
    </>,
  },
  {
    title: "Your rights",
    body: <>
      You may request to view, update, or delete your personal information at any time by
      emailing us at{" "}
      <a href="mailto:soloxsnaps@gmail.com">
        soloxsnaps@gmail.com
      </a>. We will respond within 30 days.
    </>,
  },
  {
    title: "Contact",
    body: <>
      Questions about this policy? Reach us at{" "}
      <a href="mailto:soloxsnaps@gmail.com">
        soloxsnaps@gmail.com
      </a>.
    </>,
  },
];

export default function PrivacyPage() {
  return <PolicyDocument title={<>Privacy <em>Policy</em></>} updated="May 15, 2025" sections={sections} />;
}
