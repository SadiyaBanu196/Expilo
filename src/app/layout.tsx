import type { Metadata } from "next";
import { LanguageProvider } from "@/context/LanguageContext";
import { ExpiloProvider } from "@/context/ExpiloContext";
import { AppShell } from "@/components/AppShell";
import "./globals.css";

export const metadata: Metadata = {
  title: "EXPILO — Medicine Expiry Tracker",
  description:
    "Keep track of household medicine expiry dates and reminders privately on your device.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <LanguageProvider>
          <ExpiloProvider>
            <AppShell>{children}</AppShell>
          </ExpiloProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
