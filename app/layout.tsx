import type { Metadata } from "next";
import { JetBrains_Mono, Schibsted_Grotesk } from "next/font/google";
import { DevAgentation } from "@/components/dev/DevAgentation";
import { Nav } from "@/components/Nav";
import { PublicOnly } from "@/components/PublicOnly";
import { RecommendBubble } from "@/components/RecommendBubble";
import { pastCountryCount } from "@/content/places";
import { role, roleLower, siteUrl } from "@/content/site";
import "./globals.css";

const schibsted = Schibsted_Grotesk({ subsets: ["latin"], variable: "--font-schibsted" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains" });

const title = `Mason Bair | ${role.title} & Digital Nomad`;

const description =
  `My name is Mason Bair. I am a ${roleLower} at ${role.employer}. I am a digital nomad (${pastCountryCount} countries so far) and I bake with honey instead of sugar.`;

// Share images come from the opengraph-image files, so none are listed here.
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: title, template: "%s | Mason Bair" },
  description,
  openGraph: { type: "website", siteName: "Mason Bair", title, description, url: "/" },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${schibsted.variable} ${jetbrains.variable}`}>
      <body className="font-sans antialiased">
        <PublicOnly>
          <Nav />
        </PublicOnly>
        {children}
        <PublicOnly>
          <RecommendBubble />
        </PublicOnly>
        {process.env.NODE_ENV === "development" && <DevAgentation />}
      </body>
    </html>
  );
}
