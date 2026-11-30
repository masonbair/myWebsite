import type { Metadata } from "next";
import { JetBrains_Mono, Schibsted_Grotesk } from "next/font/google";
import { Nav } from "@/components/Nav";
import { PublicOnly } from "@/components/PublicOnly";
import now from "@/content/now.json";
import { role, roleLower, siteUrl } from "@/content/site";
import "./globals.css";

const schibsted = Schibsted_Grotesk({ subsets: ["latin"], variable: "--font-schibsted" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains" });

// Temporary: picks a background pattern from ?bg=a|b|c|d to compare; runs before paint since the layout cannot read search params.
const bgSwitch = `{const b=new URLSearchParams(location.search).get("bg");if(/^[abcd]$/.test(b))document.documentElement.dataset.bg=b}`;

const title = `Mason Bair | ${role.title} & Digital Nomad`;

const description =
  `My name is Mason Bair. I am a ${roleLower} at ${role.employer}. I am a digital nomad (${now.countriesVisited} countries so far) and I bake with honey instead of sugar.`;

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
    <html lang="en" className={`${schibsted.variable} ${jetbrains.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: bgSwitch }} />
      </head>
      <body className="font-sans antialiased">
        <PublicOnly>
          <Nav />
        </PublicOnly>
        {children}
      </body>
    </html>
  );
}
