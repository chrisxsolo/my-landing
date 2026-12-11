import FAQGuide from "../../faq/FAQGuide";
import { FAQS } from "./portraitFaqData";

const PORTRAIT_CONTACT = "/contact?sessionType=Individual+Portrait";

export default function PortraitFaqClient() {
  return (
    <FAQGuide
      title="Portrait photos, your questions answered."
      introduction="Booking, posing nerves, what to wear, locations, branding photos, delivery, and San Francisco fog — all in one place. Still wondering something? The contact page is one click away."
      related={{ href: "/portrait-guide", label: "Portrait guide" }}
      groups={FAQS}
      contactCopy="Send your date, what the photos are for, and the location you have in mind. Most inquiries receive a response within 24 hours."
      links={[
        { href: PORTRAIT_CONTACT, label: "Book a Session" },
        { href: "/portrait-guide", label: "Read the portrait guide" },
        { href: "/pricing", label: "See pricing" },
      ]}
    />
  );
}
