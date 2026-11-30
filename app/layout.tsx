import type { Metadata } from "next";
import { Familjen_Grotesk, JetBrains_Mono, Recursive, Schibsted_Grotesk, Space_Grotesk } from "next/font/google";
import { Nav } from "@/components/Nav";
import { PublicOnly } from "@/components/PublicOnly";
import now from "@/content/now.json";
import { role, roleLower, siteUrl } from "@/content/site";
import "./globals.css";

const grotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-grotesk" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains" });
// Candidates for replacing Space Grotesk, shown only with ?font=a|b|c; not preloaded so the default page pays nothing for them.
const schibsted = Schibsted_Grotesk({ subsets: ["latin"], variable: "--font-a", preload: false });
const recursive = Recursive({ subsets: ["latin"], variable: "--font-b", axes: ["CASL"], preload: false });
const familjen = Familjen_Grotesk({ subsets: ["latin"], variable: "--font-c", preload: false });
const fontVariables = [grotesk, jetbrains, schibsted, recursive, familjen].map((f) => f.variable).join(" ");

// Runs before paint so the compared font shows without a flash; the layout cannot read search params itself.
const fontSwitch = `{const f=new URLSearchParams(location.search).get("font");if(/^[abc]$/.test(f))document.documentElement.dataset.font=f}`;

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
    <html lang="en" className={fontVariables} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: fontSwitch }} />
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
