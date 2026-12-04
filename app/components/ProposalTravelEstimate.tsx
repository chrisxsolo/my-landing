"use client"

// Travel check for the proposal package. One price ($750 base) plus travel for
// the area, worked out by the same calculateCouplesEstimate and verified
// travel fees as the couples estimator. It deliberately has no package picker:
// the proposal path never shows the 30- or 60-minute couples rates.

import { useMemo, useRef, useState } from "react"
import Link from "next/link"
import {
  COUPLES_LOCATIONS,
  calculateCouplesEstimate,
  formatCurrency,
  type CouplesLocationValue,
} from "@/lib/pricing"
import { BOOKING_POLICY } from "@/lib/pricingCatalog"
import { buildBookingIntentParams } from "@/lib/bookingIntent"
import { couplesPackageIntent, PROPOSAL_PACKAGE, type CouplesCtaSource } from "@/lib/couplesInquiry"
import { PROPOSAL_SESSION_TYPE } from "@/lib/couplesRoutes"
import { trackEvent } from "@/lib/analytics/visitor"
import styles from "@/app/components/RateEstimator.module.css"

const NO_ADD_ONS = {
  extraLocation: false, extraOutfit: false, extra30Min: false,
  proofingGallery: false, rushPreview: false, expedited: false,
} as const

const EVENT_META = { sessionType: PROPOSAL_SESSION_TYPE, package: PROPOSAL_PACKAGE.label }

export default function ProposalTravelEstimate({ source }: { source: CouplesCtaSource }) {
  // Empty until the visitor picks an area: nothing is assumed about where a
  // proposal will happen, so no travel figure shows by default.
  const [location, setLocation] = useState<CouplesLocationValue | "">("")
  const startedRef = useRef(false)

  const estimate = useMemo(
    () => (location ? calculateCouplesEstimate({ packageKey: "proposal", location, ...NO_ADD_ONS }) : null),
    [location],
  )
  const travelKnown = estimate !== null && estimate.travelMethod !== "tbd"
  const total = estimate?.subtotal ?? PROPOSAL_PACKAGE.price

  const travelDisplay =
    estimate === null ? "Depends on the location" :
    estimate.travelMethod === "none" ? "Included" :
    estimate.travelMethod === "tbd" ? "Confirmed after location review" :
    formatCurrency(estimate.travelFee as number)

  const areaLabel = COUPLES_LOCATIONS.find((entry) => entry.value === location)?.label
  const contactParams = buildBookingIntentParams({
    ...couplesPackageIntent("proposal", source),
    ...(areaLabel ? { location: areaLabel } : {}),
    estimatedTotal: total,
    travelPending: !travelKnown,
  })

  function handleLocationChange(value: string) {
    if (!startedRef.current) {
      startedRef.current = true
      trackEvent({ event: "estimator_start", meta: EVENT_META })
    }
    setLocation(value as CouplesLocationValue | "")
  }

  function handleInquire() {
    if (!startedRef.current) return
    trackEvent({ event: "estimator_complete", meta: { ...EVENT_META, estimatedTotalCents: Math.round(total * 100) } })
  }

  return (
    <div className={styles.estimatorCard}>
      <div className={styles.estimatorInputs}>
        <div>
          <label htmlFor="proposal-estimate-location" className={styles.estimatorLabel}>Where are you thinking?</label>
          <select
            id="proposal-estimate-location"
            className={styles.estimatorSelect}
            value={location}
            onChange={(event) => handleLocationChange(event.target.value)}
          >
            <option value="">Not sure yet</option>
            {COUPLES_LOCATIONS.map((entry) => (
              <option key={entry.value} value={entry.value}>{entry.label}</option>
            ))}
          </select>
        </div>
      </div>

      <div className={styles.estimatorResult}>
        <p className={styles.estimatorLabel}>Proposal estimate</p>
        <div className={styles.estimatorRow}>
          <span>Proposal base</span>
          <span>{formatCurrency(PROPOSAL_PACKAGE.price)}</span>
        </div>
        <div className={styles.estimatorRow}>
          <span>Travel</span>
          <span>{travelDisplay}</span>
        </div>
        <div className={styles.estimatorTotalRow}>
          <span className={styles.estimatorTotalLabel}>
            {travelKnown ? "Estimated total" : "Estimated total (before travel)"}
          </span>
          <span className={styles.estimatorTotalValue}>{formatCurrency(total)}</span>
        </div>
        <p className={styles.estimatorDepositMeta}>
          A {BOOKING_POLICY.retainerPercent}% {BOOKING_POLICY.retainerRefundability} retainer reserves the date once
          the plan is confirmed. Nothing is charged when you inquire.
        </p>
      </div>

      <div className={styles.estimatorCtas}>
        <Link href={`/contact?${contactParams.toString()}`} className={styles.estimatorCtaPrimary} onClick={handleInquire}>
          Plan a surprise proposal
        </Link>
        <Link href="/availability" className={styles.estimatorCtaSecondary}>
          Check Availability
        </Link>
      </div>
    </div>
  )
}
