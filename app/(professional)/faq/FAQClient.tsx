import FAQGuide from "./FAQGuide";
import { FAQS } from "./faqData";

export default function FAQClient() {
  return <FAQGuide title="Photography FAQ"
    introduction="Answers about booking a session, choosing outfits and locations, and receiving your photographs."
    related={{ href: "/faq/graduation", label: "Graduation photography FAQ" }}
    groups={FAQS}
    contactCopy="Tell me what kind of session you’re after, your ideal date and location, and anything you’re unsure about. Most inquiries receive a response within 24 hours."
    links={[{ href: "/contact", label: "Send a message" }, { href: "/pricing", label: "See pricing" }]}
  />;
}
