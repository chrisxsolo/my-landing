import { BOOKING_POLICY, PRICING_CATALOG } from "@/lib/pricingCatalog";
import type { Metadata } from "next";
import { buildPageMetadata } from "@/lib/seo/siteMetadata";
import PolicyDocument from "@/app/components/public-site/PolicyDocument";

export const metadata: Metadata = buildPageMetadata({
  title: "Terms of Service",
  description: "Terms and conditions for booking and working with SoloXSnaps: retainers, rescheduling, delivery, and photo usage.",
  path: "/terms",
});

const sections = [
  {
    title: "Overview",
    body: <>
      These terms govern your use of soloxsnaps.com and any photography services provided
      by soloxsnaps (operated by Chris Solorzano, San Francisco, CA). By submitting an
      inquiry or booking a session, you agree to these terms.
    </>,
  },
  {
    title: "Booking and payment",
    body: <>
      <ul>
        <li>
          A session is confirmed after the {BOOKING_POLICY.retainerPercent}%{" "}
          {BOOKING_POLICY.retainerRefundability} retainer has been received.
        </li>
        <li>
          The remaining balance is due {BOOKING_POLICY.remainingBalanceDeadline} unless
          otherwise agreed in writing.
        </li>
        <li>
          Pricing shown on the site is subject to change. Quoted prices are locked in at
          the time of booking confirmation.
        </li>
      </ul>
    </>,
  },
  {
    title: "Rescheduling and cancellations",
    body: <>
      <ul>
        <li>
          Rescheduling requests made at least 72 hours before the session will be
          accommodated at no extra charge, subject to availability.
        </li>
        <li>
          Cancellations within 24 hours of the session forfeit the retainer and may incur
          an additional fee.
        </li>
        <li>
          In the event of severe weather or an emergency on the photographer&apos;s end,
          the session will be rescheduled at no penalty.
        </li>
      </ul>
    </>,
  },
  {
    title: "Photos and delivery",
    body: <>
      <ul>
        <li>
          Standard edited galleries are delivered within{" "}
          {PRICING_CATALOG.standardTurnaroundDays / 7} weeks after the session.
        </li>
        <li>
          You receive a personal-use license for all delivered photos — you may print,
          share, and use them for personal purposes.
        </li>
        <li>
          Commercial use of any photo requires written permission from soloxsnaps.
        </li>
        <li>
          soloxsnaps retains the right to use session photos for portfolio, website, and
          social media purposes. Notify us in writing before your session if you require
          full privacy.
        </li>
      </ul>
    </>,
  },
  {
    title: "Client responsibilities",
    body: <>
      <ul>
        <li>
          Clients are responsible for arriving on time. Late arrivals reduce session time
          without a refund.
        </li>
        <li>
          Clients are responsible for securing any permits required for chosen shoot
          locations.
        </li>
      </ul>
    </>,
  },
  {
    title: "Limitation of liability",
    body: <>
      In the unlikely event of equipment failure, illness, or other circumstances beyond
      our control, soloxsnaps&apos;s liability is limited to a refund of amounts paid. We
      are not liable for indirect or consequential losses.
    </>,
  },
  {
    title: "Governing law",
    body: <>
      These terms are governed by the laws of the State of California.
    </>,
  },
  {
    title: "Contact",
    body: <>
      Questions? Email us at{" "}
      <a href="mailto:soloxsnaps@gmail.com">
        soloxsnaps@gmail.com
      </a>.
    </>,
  },
];

export default function TermsPage() {
  return <PolicyDocument title={<>Terms of <em>Service</em></>} updated="May 15, 2025" sections={sections} />;
}
