import type { ReactNode } from "react";
import { FilterFocusProvider } from "./_components/FilterLink";
import { CoverProvider } from "./_components/PortfolioSpread";

export default function PortfolioLayout({ children }: { children: ReactNode }) {
  return (
    <CoverProvider>
      <FilterFocusProvider>{children}</FilterFocusProvider>
    </CoverProvider>
  );
}
