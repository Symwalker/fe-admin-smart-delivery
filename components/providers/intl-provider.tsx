"use client";

// Resilient next-intl client provider.
//
// Why this exists: a missing translation key must NEVER crash a screen. With the
// default config, a missing key (e.g. a backend order status the i18n catalog
// hasn't caught up to) surfaces as an IntlError thrown during render — and any
// unguarded `t(...)` call site then white-screens or hangs the whole subtree.
//
// Here we:
//   • onError → swallow MISSING_MESSAGE (warn in dev only); rethrow nothing.
//   • getMessageFallback → render a humanized leaf ("foodgo.status.resolved"
//     → "resolved") instead of the raw dotted key, so the UI degrades to
//     readable text rather than an error.

import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";

interface IntlProviderProps {
  locale: string;
  messages: Record<string, unknown>;
  children: ReactNode;
}

export function IntlProvider({ locale, messages, children }: IntlProviderProps) {
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={messages}
      onError={(error) => {
        // Missing keys are non-fatal: never throw, just note in dev.
        if (String(error.code) === "MISSING_MESSAGE") {
          if (process.env.NODE_ENV !== "production") {
            // eslint-disable-next-line no-console
            console.warn(`[i18n] ${error.message}`);
          }
          return;
        }
        // Other errors (e.g. malformed ICU) are real — surface them.
        // eslint-disable-next-line no-console
        console.error(error);
      }}
      getMessageFallback={({ key }) => {
        const leaf = key.split(".").pop() ?? key;
        return leaf.replace(/_/g, " ");
      }}
    >
      {children}
    </NextIntlClientProvider>
  );
}
