import FAQGuide from "../FAQGuide";
import { FAQS } from "./graduationFaqData";

export default function GraduationFAQClient() {
  return <FAQGuide title="Graduation photography FAQ"
    introduction="Answers about caps and gowns, campus portraits, props, and timing your graduation session."
    related={{ href: "/faq", label: "All photography questions" }}
    groups={FAQS}
    contactCopy="Send the date, campus, and anything you’re not sure about. Most inquiries receive a response within 24 hours."
    links={[{ href: "/contact", label: "Send a message" }, { href: "/grad-guide", label: "Read the grad guide" }, { href: "/pricing/grads", label: "See grad pricing" }]}
  />;
}
