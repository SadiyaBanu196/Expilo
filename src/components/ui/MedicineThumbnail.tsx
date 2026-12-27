"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  Bandage,
  Droplets,
  FileText,
  Pill,
  ShieldPlus,
  Snowflake,
  Sparkles,
} from "lucide-react";
import { DEMO_MEDICINE_IMAGES } from "@/lib/media/packageCredits";
import { MedicineCategory, MedicineItem } from "@/types/expilo";
import { useLanguage } from "@/context/LanguageContext";

const CATEGORY_ICON: Record<MedicineCategory, React.ComponentType<{ className?: string }>> = {
  Emergency: AlertCircle,
  "Pain & Fever": Pill,
  Allergy: Sparkles,
  "First Aid": Bandage,
  Digestive: Droplets,
  "Cold & Flu": Snowflake,
  Prescription: FileText,
  Other: ShieldPlus,
};

interface MedicineThumbnailProps {
  medicine: Pick<MedicineItem, "id" | "name" | "category" | "source" | "imagePreviewUrl">;
  size?: "sm" | "md" | "lg";
  showSampleTag?: boolean;
}

export function MedicineThumbnail({
  medicine,
  size = "md",
  showSampleTag = true,
}: MedicineThumbnailProps) {
  const { t } = useLanguage();
  const [imgError, setImgError] = useState(false);

  // Never assign a sample photo to user-entered or scanned medicines.
  // Only demo items fall back to the verified Wikimedia Commons sample images.
  const resolvedSrc =
    medicine.imagePreviewUrl ||
    (medicine.source === "demo" ? DEMO_MEDICINE_IMAGES[medicine.id] : undefined);

  const sizeClasses =
    size === "sm"
      ? "h-12 w-12 rounded-xl"
      : size === "lg"
      ? "h-28 w-28 sm:h-32 sm:w-32 rounded-2xl"
      : "h-16 w-16 rounded-xl";

  const Icon = CATEGORY_ICON[medicine.category ?? "Other"] ?? ShieldPlus;

  if (!resolvedSrc || imgError) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center border border-hairline bg-surface-chip text-ink-subtle ${sizeClasses}`}
        aria-hidden="true"
      >
        <Icon className={size === "lg" ? "h-8 w-8" : size === "sm" ? "h-5 w-5" : "h-6 w-6"} />
      </div>
    );
  }

  return (
    <div
      className={`relative shrink-0 overflow-hidden border border-hairline bg-canvas ${sizeClasses}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={resolvedSrc}
        alt={medicine.name}
        loading="lazy"
        onError={() => setImgError(true)}
        className="h-full w-full object-cover"
      />
      {showSampleTag && medicine.source === "demo" && size !== "sm" && (
        <span className="absolute bottom-1 left-1 rounded-xs bg-ink/90 px-1.5 py-0.5 text-[9px] font-sans font-medium text-on-primary">
          {t.common.samplePhoto}
        </span>
      )}
    </div>
  );
}
