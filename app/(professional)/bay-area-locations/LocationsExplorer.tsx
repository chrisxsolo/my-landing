"use client";

import Link from "next/link";
import { useDeferredValue, useMemo, useState } from "react";
import { GRAD_GUIDE_CSS } from "@/lib/gradGuide";
import type { PublicLocationCard } from "@/lib/locationLibrary/publicData";
import {
  EMPTY_FILTERS, applyFilters, facetOptions, type LocationFilters as Filters, type SortValue,
} from "@/lib/locationLibrary/publicFilters";
import LocationCard from "./LocationCard";
import LocationFilters from "./LocationFilters";
import { LOC_CSS } from "./locationsCss";

const CONTACT_HREF = "/contact";

// Cards beyond this load on "Show more" so a large library stays light on phones.
const PAGE_SIZE = 24;
const EAGER_CARDS = 2;

export default function LocationsExplorer({ locations }: { locations: PublicLocationCard[] }) {
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [sort, setSort] = useState<SortValue>("featured");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const deferredQuery = useDeferredValue(filters.query);

  const facets = useMemo(() => facetOptions(locations), [locations]);
  const filtered = useMemo(
    () => applyFilters(locations, { ...filters, query: deferredQuery }, sort),
    [locations, filters, deferredQuery, sort],
  );
  const visible = filtered.slice(0, limit);

  const change = (next: Filters) => {
    setFilters(next);
    setLimit(PAGE_SIZE);
  };
  const reset = () => change(EMPTY_FILTERS);

  return (
    <main className="gg-page">
      <style>{GRAD_GUIDE_CSS}</style>
      <style>{LOC_CSS}</style>

      <header className="gg-shell loc-intro">
        <p className="gg-sec-kicker">Location guide</p>
        <h1 className="gg-h1">Bay Area <em>photo locations</em></h1>
        <p className="loc-intro-copy">
          Explore my favorite places to shoot, with notes on the light, the crowds,
          and what to expect when you arrive.
        </p>
      </header>

      <section aria-label="Find a location" className="gg-shell">
        <LocationFilters
          filters={filters}
          sort={sort}
          facets={facets}
          shown={filtered.length}
          onChange={change}
          onSort={setSort}
          onReset={reset}
        />
      </section>

      <section className="gg-shell loc-results" aria-label="Location results">
        {filtered.length === 0 ? (
          <div className="gg-empty" style={{ marginTop: 30 }}>
            <p style={{ fontSize: 34, margin: "0 0 12px" }}>🧭</p>
            <h2 className="gg-sec-title">No locations match your filters.</h2>
            <p className="gg-sec-sub" style={{ margin: "8px auto 0", maxWidth: 420 }}>
              Try a broader search, or clear the filters to see the full list again.
            </p>
            <button onClick={reset} className="gg-btn gg-btn--primary" style={{ marginTop: 22 }}>
              Reset filters
            </button>
          </div>
        ) : (
          <>
            <div className="loc-grid">
              {visible.map((location, i) => (
                <LocationCard
                  key={location.id}
                  location={location}
                  eager={i < EAGER_CARDS}
                  onEnvironment={(environment) => change({ ...filters, environment })}
                  onLight={(light) => change({ ...filters, light })}
                />
              ))}
            </div>
            {filtered.length > visible.length ? (
              <div className="loc-more">
                <button type="button" className="gg-btn gg-btn--ghost" onClick={() => setLimit((n) => n + PAGE_SIZE)}>
                  Show more spots ({filtered.length - visible.length})
                </button>
              </div>
            ) : null}
          </>
        )}
      </section>

      {/* ── CTA ────────────────────────────────────────────────────────────── */}
      <section className="gg-cta">
        <div className="gg-shell">
          <div className="gg-cta-card glass-shimmer" data-reveal>
            <div className="gg-cta-squiggle">
              <svg width="50" height="80" viewBox="0 0 50 80" fill="none"><path d="M25 4 C38 16,12 28,25 44 C38 60,12 70,25 78" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinecap="round" /></svg>
            </div>
            <h2 className="gg-cta-title">Found the vibe you want?</h2>
            <p className="gg-cta-sub">
              Send me the spots you are drawn to and I can help narrow them down based on light, traffic, outfits, and the energy you want the photos to have.
            </p>
            <div className="gg-cta-actions">
              <Link href={CONTACT_HREF} className="gg-btn gg-btn--ongreen">Start planning →</Link>
              <Link href="/availability" className="gg-btn gg-btn--onghost">Check availability</Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
