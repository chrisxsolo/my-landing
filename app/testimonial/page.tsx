import type { Metadata } from "next";
import { editorial } from "@/app/components/public-site/theme";
import TestimonialForm from "./TestimonialForm";

export const metadata: Metadata = {
  title: "Share Your Experience",
  description: "Share feedback about your soloxsnaps photography experience.",
  robots: { index: false, follow: false },
};

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function firstValue(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export default async function TestimonialPage({ searchParams }: Props) {
  const params = await searchParams;
  return (
    <div className={editorial.variable}>
      <TestimonialForm
        source={firstValue(params.source)}
        galleryId={firstValue(params.galleryId)}
        sessionType={firstValue(params.sessionType)}
      />
    </div>
  );
}
