import type React from "react";
import type { Metadata } from "next";
import { GeistMono } from "geist/font/mono";
import { urbanistFont, urduFont, arabicFont } from "@/lib/fonts/fonts";
import { IntlProvider } from "@/components/providers/intl-provider";
import { getMessages } from "next-intl/server";
import Providers from "@/providers/providers";
import Loader from "@/components/shared/loader";
import ScrollToTop from "@/components/shared/scroll-to-top";
import { Suspense } from "react";
import "../globals.css";

export const metadata: Metadata = {
  title: "FoodGo Admin",
  description: "FoodGo delivery operations portal",
  icons: { icon: "/foodgo-mark.svg", apple: "/foodgo-icon.png" },
};

type Props = {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
};

export default async function RootLayout({ children, params }: Props) {
  const resolvedParams = await params;
  const { locale } = resolvedParams;
  let messages: Record<string, unknown> = {};
  try {
    messages = await getMessages({ locale });
  } catch {
    messages = {};
  }

  const isRtl = locale === "ur" || locale === "ar";
  const rtlFont = locale === "ar" ? arabicFont : urduFont;

  const bodyClasses = isRtl
    ? `${locale === "ar" ? "font-arabic" : "font-urdu"} ${rtlFont.variable} ${urbanistFont.variable} ${GeistMono.variable} antialiased`
    : `font-sans ${urbanistFont.variable} ${GeistMono.variable} ${urduFont.variable} ${arabicFont.variable} antialiased`;

  return (
    <html lang={locale} suppressHydrationWarning dir={isRtl ? "rtl" : "ltr"}>
      <body className={bodyClasses}>
        <IntlProvider locale={locale} messages={messages}>
          <Suspense
            fallback={<Loader isLoading text="FoodGo Admin..." variant="default" size="lg" />}
          >
            <Providers>{children}</Providers>
          </Suspense>
          <ScrollToTop />
        </IntlProvider>
      </body>
    </html>
  );
}
