import FAQGuide from "../../faq/FAQGuide";
import { FAQS } from "./familyFaqData";

const FAMILY_CONTACT = "/contact?sessionType=Family+Session";

export default function FamilyFaqClient() {
  return (
    <FAQGuide
      title="Family photos, your questions answered."
      introduction="Booking, session length, what to wear, kids, grandparents, delivery, and fall timing — all in one place. Still wondering something? The contact page is one click away."
      related={{ href: "/family-guide", label: "Family guide" }}
      groups={FAQS}
      contactCopy="Send your date, who’s joining, and the location you have in mind. Most inquiries receive a response within 24 hours."
      links={[
        { href: FAMILY_CONTACT, label: "Book a Session" },
        { href: "/family-guide", label: "Read the family guide" },
        { href: "/pricing/families", label: "See family pricing" },
      ]}
    />
  );
}
