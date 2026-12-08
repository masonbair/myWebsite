import type { Metadata } from "next";
import { DESCRIPTION, PlacesPage, TITLE } from "@/components/places/PlacesPage";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/places" },
  openGraph: {
    type: "website",
    siteName: "Mason Bair",
    title: `${TITLE} | Mason Bair`,
    description: DESCRIPTION,
    url: "/places",
  },
};

export default function Page() {
  return <PlacesPage asked="" />;
}
