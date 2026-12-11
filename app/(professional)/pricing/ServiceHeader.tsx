import Link from "next/link";
import OptimizedPhoto from "@/app/components/OptimizedPhoto";
import { formatCurrency } from "@/lib/pricing";
import { PRICING_PHOTO_SIZES } from "@/lib/pricingPhotos";
import styles from "./ServiceHeader.module.css";

type Props = {
  title: string;
  image: string | null;
  imageAlt: string;
  description: string;
  price: number;
  priceLabel?: string;
  priceDetail: string;
  bookingHref: string;
  bookingLabel: string;
  options: ReadonlyArray<{ href: string; label: string; detail: string }>;
};

export function ServiceHeader({
  title, image, imageAlt, description, price, priceLabel = "From", priceDetail,
  bookingHref, bookingLabel, options,
}: Props) {
  const [service, ...detail] = title.split(" ");
  return (
    <header className={styles.feature} data-has-photo={Boolean(image)}>
      <div className={styles.copy}>
        <Link href="/pricing" className={styles.back}>All session rates</Link>
        <h1>{service} <em>{detail.join(" ")}</em></h1>
        <p className={styles.description}>{description}</p>
      </div>
      <div className={styles.terms}>
        <p className={styles.rate}>
          <span>{priceLabel}</span> <strong>{formatCurrency(price)}</strong>
          <span>{priceDetail}</span>
        </p>
        <nav className={styles.options} aria-label="Session options">
          {options.map((option) => (
            <a key={option.href} href={option.href}>
              <span><strong>{option.label}</strong><small>{option.detail}</small></span>
              <span aria-hidden="true">→</span>
            </a>
          ))}
        </nav>
        <div className={styles.actions}>
          <Link href={bookingHref} className={styles.book}>{bookingLabel}</Link>
        </div>
      </div>
      {image && (
        <div className={styles.photo}>
          <OptimizedPhoto src={image} alt={imageAlt} sizes={PRICING_PHOTO_SIZES.hero} priority quality={90} />
        </div>
      )}
    </header>
  );
}

export function BookingDetails({ items }: { items: ReadonlyArray<{ heading: string; items: readonly string[] }> }) {
  return (
    <section className={styles.policies} aria-label="Booking details">
      {items.map((item) => (
        <details key={item.heading} data-reveal>
          <summary>{item.heading}</summary>
          <div>{item.items.map((line) => <p key={line}>{line}</p>)}</div>
        </details>
      ))}
    </section>
  );
}
