"use client";

import React from "react";
import { ShieldAlert } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";

export function SafetyDisclaimer({ compact = false }: { compact?: boolean }) {
  const { t } = useLanguage();

  return (
    <div
      className={`rounded-xl border border-hairline bg-canvas-soft p-4 text-xs font-sans ${
        compact ? "px-3.5 py-2.5 text-xs" : "p-4 text-sm"
      }`}
      role="note"
      aria-label={t.safety.ariaLabel}
    >
      <div className="flex items-start gap-2.5">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
        <div className="min-w-0 space-y-1">
          <p className="font-sans font-semibold text-ink">{t.safety.title}</p>
          <p className="leading-relaxed text-ink-muted">
            {compact ? t.safety.compactBody : t.safety.body}
          </p>
        </div>
      </div>
    </div>
  );
}
