import FAQGuide from "../../faq/FAQGuide";
import { FAQS } from "./couplesFaqData";

const COUPLES_CONTACT = "/contact?sessionType=Couples+Session";

export default function CouplesFaqClient() {
  return (
    <FAQGuide
      title="Couples photos, your questions answered."
      introduction="Booking, posing, what to wear, locations, engagements, delivery, and San Francisco fog — all in one place. Still wondering something? The contact page is one click away."
      related={{ href: "/couples-guide", label: "Couples guide" }}
      groups={FAQS}
      contactCopy="Send your date, the session type, and the location you have in mind. Most inquiries receive a response within 24 hours."
      links={[
        { href: COUPLES_CONTACT, label: "Book a Session" },
        { href: "/couples-guide", label: "Read the couples guide" },
        { href: "/pricing/couples", label: "See couples pricing" },
      ]}
    />
  );
}
