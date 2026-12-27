"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  FlaskConical,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { AddMedicineInput, useExpilo } from "@/context/ExpiloContext";
import { useLanguage } from "@/context/LanguageContext";
import { daysInMonth, formatIsoDate } from "@/lib/dates/parser";
import { interpolate } from "@/lib/i18n";
import { detectDuplicates, normalizeMedicineName } from "@/lib/inventory/duplicates";
import { SCANNER_EXAMPLE_PACKAGES } from "@/lib/media/packageCredits";
import { OcrExtractionResult } from "@/lib/ocr/parser";
import { getSamplePackageSpecs } from "@/lib/ocr/samplePackages";
import {
  createSharedOcrWorker,
  OcrScanProgress,
  runPackageOcr,
} from "@/lib/ocr/tesseractRunner";
import { SafetyDisclaimer } from "@/components/ui/SafetyDisclaimer";
import {
  DateVerificationStatus,
  ExpiryPrecision,
  MedicineCategory,
} from "@/types/expilo";

interface ScannedDraftItem {
  id: string;
  label: string;
  isSamplePackage: boolean;
  sourceBlobOrUrl: File | string;
  originalPreviewUrl: string;
  thumbnailPreviewUrl: string;
  processedPreviewUrl: string;
  status: "queued" | "scanning" | "ready" | "error";
  progress: OcrScanProgress | null;
  errorMessage?: string;
  extraction?: OcrExtractionResult;
  name: string;
  expiryPrecision: ExpiryPrecision;
  dayInput: string;
  monthInput: string;
  dateUnknown: boolean;
  batchNumber: string;
  category: MedicineCategory;
  quantity: string;
  stockConfirmed: boolean;
  userVerifiedDate: boolean;
  showProcessedPreview: boolean;
  showMoreFields: boolean;
}

const CATEGORIES: MedicineCategory[] = [
  "Emergency",
  "Pain & Fever",
  "Allergy",
  "First Aid",
  "Digestive",
  "Cold & Flu",
  "Prescription",
  "Other",
];

function makeDraftId(): string {
  return `draft_${Math.random().toString(36).slice(2, 10)}`;
}

function revokeDraftPreviewUrls(items: ScannedDraftItem[]): void {
  for (const draft of items) {
    for (const url of [
      draft.originalPreviewUrl,
      draft.thumbnailPreviewUrl,
      draft.processedPreviewUrl,
    ]) {
      if (url.startsWith("blob:")) {
        URL.revokeObjectURL(url);
      }
    }
  }
}

export default function BulkScannerPage() {
  const router = useRouter();
  const { state, addMedicines, logScanEvents, effectiveNow } = useExpilo();
  const { t } = useLanguage();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sharedWorkerRef = useRef<Awaited<ReturnType<typeof createSharedOcrWorker>> | null>(
    null
  );

  const [drafts, setDrafts] = useState<ScannedDraftItem[]>([]);
  const draftsRef = useRef<ScannedDraftItem[]>([]);
  draftsRef.current = drafts;
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [enhanceContrast, setEnhanceContrast] = useState(true);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const getSharedWorker = async () => {
    if (!sharedWorkerRef.current) {
      sharedWorkerRef.current = await createSharedOcrWorker();
    }
    return sharedWorkerRef.current;
  };

  useEffect(() => {
    return () => {
      const worker = sharedWorkerRef.current;
      sharedWorkerRef.current = null;
      if (worker) {
        void worker.terminate().catch(() => undefined);
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      revokeDraftPreviewUrls(draftsRef.current);
      draftsRef.current = [];
    };
  }, []);

  const processSingleDraft = async (
    draftId: string,
    source: File | string,
    binarize = false
  ) => {
    setDrafts((prev) =>
      prev.map((d) =>
        d.id === draftId
          ? {
              ...d,
              status: "scanning",
              errorMessage: undefined,
              progress: {
                stage: "preprocessing",
                progress: 5,
                statusText: t.scanner.readingPhoto,
              },
            }
          : d
      )
    );

    try {
      const sharedWorker = await getSharedWorker();
      const output = await runPackageOcr(
        source,
        { enhanceContrast, binarize },
        (progress) => {
          setDrafts((prev) =>
            prev.map((d) => (d.id === draftId ? { ...d, progress } : d))
          );
        },
        sharedWorker
      );

      const ext = output.extraction;
      const suggestedDate = ext.suggestedExpiryDate ?? "";
      const suggestedPrecision =
        ext.suggestedPrecision === "month"
          ? "month"
          : ext.suggestedPrecision === "day"
          ? "day"
          : "day";

      const isDateUncertain =
        ext.suggestedVerificationStatus !== "verified" || !suggestedDate;

      logScanEvents([
        {
          type: "ocr_completed",
          title: `OCR extraction completed (${ext.ocrConfidence}% confidence)`,
          description: `Extracted "${ext.medicineName || "unidentified name"}" · Date status: ${ext.dateParse.status}.`,
        },
        ...(ext.dateParse.status === "ambiguous" ||
        ext.dateParse.status === "mfg_only" ||
        ext.dateParse.status === "unreadable"
          ? [
              {
                type: "date_ambiguity_detected" as const,
                title: `Date uncertainty flagged for "${ext.medicineName || "scanned item"}"`,
                description:
                  ext.dateParse.warning ??
                  "Expiry date requires explicit user verification before trusting.",
              },
            ]
          : []),
      ]);

      setDrafts((prev) =>
        prev.map((d) =>
          d.id === draftId
            ? {
                ...d,
                status: "ready",
                originalPreviewUrl: output.originalPreviewUrl,
                thumbnailPreviewUrl:
                  output.thumbnailPreviewUrl || output.originalPreviewUrl,
                processedPreviewUrl: output.processedPreviewUrl,
                extraction: ext,
                name: ext.medicineName || d.name,
                expiryPrecision: isDateUncertain
                  ? ext.suggestedPrecision === "month"
                    ? "month"
                    : "day"
                  : suggestedPrecision,
                dayInput:
                  suggestedPrecision === "day" && suggestedDate ? suggestedDate : "",
                monthInput:
                  suggestedPrecision === "month" && suggestedDate
                    ? suggestedDate.slice(0, 7)
                    : "",
                dateUnknown:
                  ext.dateParse.status === "unreadable" ||
                  ext.dateParse.status === "mfg_only",
                batchNumber: ext.batchNumber,
                userVerifiedDate: false,
              }
            : d
        )
      );
    } catch (err) {
      if (sharedWorkerRef.current) {
        const failedWorker = sharedWorkerRef.current;
        sharedWorkerRef.current = null;
        void failedWorker.terminate().catch(() => undefined);
      }
      const detail =
        err instanceof Error && err.message
          ? err.message
          : t.scanner.ocrFailedFallback;
      setDrafts((prev) =>
        prev.map((d) =>
          d.id === draftId
            ? {
                ...d,
                status: "error",
                errorMessage: detail,
              }
            : d
        )
      );
    }
  };

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setSaveNotice(null);

    const newDrafts: ScannedDraftItem[] = Array.from(files).map((file) => ({
      id: makeDraftId(),
      label: file.name,
      isSamplePackage: false,
      sourceBlobOrUrl: file,
      originalPreviewUrl: URL.createObjectURL(file),
      thumbnailPreviewUrl: "",
      processedPreviewUrl: "",
      status: "queued",
      progress: null,
      name: "",
      expiryPrecision: "day",
      dayInput: "",
      monthInput: "",
      dateUnknown: false,
      batchNumber: "",
      category: "Other",
      quantity: "",
      stockConfirmed: true,
      userVerifiedDate: false,
      showProcessedPreview: false,
      showMoreFields: false,
    }));

    setDrafts((prev) => [...prev, ...newDrafts]);
    logScanEvents([
      {
        type: "medicine_scanned",
        title: `Queued ${newDrafts.length} package image(s) for bulk OCR`,
        description: "Running on-device image preprocessing and Tesseract OCR.",
      },
    ]);

    for (const draft of newDrafts) {
      await processSingleDraft(draft.id, draft.sourceBlobOrUrl);
    }
  };

  const handleLoadSamplePackages = async () => {
    setSaveNotice(null);
    const specs = getSamplePackageSpecs(effectiveNow);

    const newDrafts: ScannedDraftItem[] = specs.map((spec) => {
      const dataUrl = spec.generateImageDataUrl();
      return {
        id: makeDraftId(),
        label: spec.label,
        isSamplePackage: true,
        sourceBlobOrUrl: dataUrl,
        originalPreviewUrl: dataUrl,
        thumbnailPreviewUrl: dataUrl,
        processedPreviewUrl: "",
        status: "queued",
        progress: null,
        name: "",
        expiryPrecision: "day",
        dayInput: "",
        monthInput: "",
        dateUnknown: false,
        batchNumber: "",
        category: spec.category,
        quantity: "1 pack",
        stockConfirmed: true,
        userVerifiedDate: false,
        showProcessedPreview: false,
        showMoreFields: false,
      };
    });

    setDrafts((prev) => [...prev, ...newDrafts]);
    logScanEvents([
      {
        type: "medicine_scanned",
        title: `Bulk scanned ${newDrafts.length} sample medicine package images`,
        description:
          "Generated sample medicine box images and executed real Tesseract.js OCR extraction.",
      },
    ]);

    for (const draft of newDrafts) {
      await processSingleDraft(draft.id, draft.sourceBlobOrUrl);
    }
  };

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(t.scanner.cameraUnsupported);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 50);
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? `${t.scanner.cameraErrorPrefix} ${err.message}`
          : t.scanner.cameraUnsupported
      );
    }
  };

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraOpen(false);
  };

  const captureFromCamera = async () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/png");

    const draft: ScannedDraftItem = {
      id: makeDraftId(),
      label: `Camera ${new Date().toLocaleTimeString()}`,
      isSamplePackage: false,
      sourceBlobOrUrl: dataUrl,
      originalPreviewUrl: dataUrl,
      thumbnailPreviewUrl: dataUrl,
      processedPreviewUrl: "",
      status: "queued",
      progress: null,
      name: "",
      expiryPrecision: "day",
      dayInput: "",
      monthInput: "",
      dateUnknown: false,
      batchNumber: "",
      category: "Other",
      quantity: "",
      stockConfirmed: true,
      userVerifiedDate: false,
      showProcessedPreview: false,
      showMoreFields: false,
    };

    setDrafts((prev) => [...prev, draft]);
    logScanEvents([
      {
        type: "medicine_scanned",
        title: "Captured medicine package via camera",
        description: "Processing local camera frame with Tesseract OCR.",
      },
    ]);
    await processSingleDraft(draft.id, dataUrl);
  };

  const updateDraft = (id: string, patch: Partial<ScannedDraftItem>) => {
    setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };

  const computeDraftExpiryIso = (d: ScannedDraftItem): string | null => {
    if (d.dateUnknown) return null;
    if (d.expiryPrecision === "day") return d.dayInput || null;
    if (d.expiryPrecision === "month" && /^\d{4}-\d{2}$/.test(d.monthInput)) {
      const [y, m] = d.monthInput.split("-").map(Number);
      return formatIsoDate(y, m, daysInMonth(y, m));
    }
    return null;
  };

  const buildSaveInput = (d: ScannedDraftItem): AddMedicineInput | null => {
    if (!d.name.trim()) return null;
    const expiryIso = computeDraftExpiryIso(d);
    const verificationStatus: DateVerificationStatus =
      !d.dateUnknown && expiryIso && d.userVerifiedDate
        ? "verified"
        : d.dateUnknown
        ? "unreadable"
        : "needs_review";

    const correctedFromOcr =
      Boolean(d.extraction) &&
      (d.name.trim() !== d.extraction?.medicineName ||
        expiryIso !== d.extraction?.suggestedExpiryDate ||
        Boolean(d.extraction?.requiresReview && d.userVerifiedDate));

    const ocrRawText = d.extraction?.dateParse.rawMatchedText || "";
    const dateParseStatus = d.extraction?.dateParse.status;
    let rawExpiryText: string;
    if (d.dateUnknown || !expiryIso) {
      if (dateParseStatus === "mfg_only") {
        rawExpiryText = ocrRawText
          ? `No expiry date found (manufacturing date only: ${ocrRawText})`
          : "No expiry date found (manufacturing date only)";
      } else if (dateParseStatus === "unreadable") {
        rawExpiryText = ocrRawText
          ? `Expiry date unreadable on package (OCR read: ${ocrRawText})`
          : "Expiry date unreadable / not verified";
      } else if (dateParseStatus === "ambiguous" && ocrRawText) {
        rawExpiryText = `Expiry date unverified (OCR read: ${ocrRawText})`;
      } else {
        rawExpiryText = "Expiry date marked unknown by user";
      }
    } else if (
      d.extraction &&
      d.extraction.suggestedExpiryDate === expiryIso &&
      ocrRawText &&
      !d.dateUnknown
    ) {
      rawExpiryText = ocrRawText;
    } else {
      rawExpiryText = d.expiryPrecision === "month" ? d.monthInput : d.dayInput;
    }

    return {
      name: d.name.trim(),
      expiryDate: expiryIso,
      expiryPrecision: d.dateUnknown || !expiryIso ? "unknown" : d.expiryPrecision,
      rawExpiryText: rawExpiryText || "Manual / Unverified",
      batchNumber: d.batchNumber.trim() || undefined,
      quantity: d.quantity.trim() || undefined,
      category: d.category,
      dateVerificationStatus: verificationStatus,
      stockConfirmed: d.stockConfirmed,
      source: "ocr",
      ocrConfidence: d.extraction?.ocrConfidence,
      ocrRawText: d.extraction?.rawText,
      imagePreviewUrl: d.thumbnailPreviewUrl || d.originalPreviewUrl,
      userCorrectedFromOcr: correctedFromOcr,
    };
  };

  const removeDraft = (draftId: string) => {
    const target = draftsRef.current.find((d) => d.id === draftId);
    if (target) revokeDraftPreviewUrls([target]);
    setDrafts((prev) => prev.filter((item) => item.id !== draftId));
  };

  const clearDrafts = () => {
    revokeDraftPreviewUrls(draftsRef.current);
    setDrafts([]);
  };

  const saveSingleDraft = (d: ScannedDraftItem) => {
    const payload = buildSaveInput(d);
    if (!payload) return;
    addMedicines([payload]);
    revokeDraftPreviewUrls([d]);
    setDrafts((prev) => prev.filter((item) => item.id !== d.id));
    setSaveNotice(interpolate(t.scanner.savedSingleNotice, { name: payload.name }));
  };

  const readyDrafts = useMemo(
    () => drafts.filter((d) => d.status === "ready" && d.name.trim().length > 0),
    [drafts]
  );

  const isOcrBusy = useMemo(
    () => drafts.some((d) => d.status === "scanning" || d.status === "queued"),
    [drafts]
  );

  const saveAllReady = () => {
    const payloads = readyDrafts
      .map(buildSaveInput)
      .filter((x): x is AddMedicineInput => x !== null);
    if (payloads.length === 0) return;
    addMedicines(payloads);
    revokeDraftPreviewUrls(readyDrafts);
    const savedIds = new Set(readyDrafts.map((d) => d.id));
    setDrafts((prev) => prev.filter((d) => !savedIds.has(d.id)));
    setSaveNotice(interpolate(t.scanner.savedBatchNotice, { count: payloads.length }));
  };

  const exampleDescriptions = [
    t.scanner.sampleLabels.paracetamol,
    t.scanner.sampleLabels.ors,
    t.scanner.sampleLabels.cetirizine,
    t.scanner.sampleLabels.antiseptic,
  ];

  return (
    <div className="space-y-6">
      {/* Scanner Header */}
      <div className="rounded-xl border border-hairline bg-canvas p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="min-w-0">
            <span className="text-eyebrow font-mono text-accent">{t.nav.scan}</span>
            <h1 className="mt-1.5 text-heading-lg font-sans text-ink">
              {t.scanner.title}
            </h1>
            <p className="mt-1 text-body-sm font-sans text-ink-muted">
              {t.scanner.subtitle}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                void handleFilesSelected(e.target.files);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              disabled={isOcrBusy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-[38px] items-center gap-2 rounded-pill bg-primary px-4 text-button font-sans text-on-primary transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Upload className="h-4 w-4" />
              <span>{t.scanner.uploadPhotos}</span>
            </button>
            <button
              type="button"
              onClick={() => (cameraOpen ? stopCamera() : void startCamera())}
              className="inline-flex h-[38px] items-center gap-2 rounded-pill bg-surface-muted px-4 text-button font-sans text-ink transition hover:bg-surface-chip"
            >
              <Camera className="h-4 w-4" />
              <span>{cameraOpen ? t.scanner.closeCamera : t.scanner.useCamera}</span>
            </button>
            <button
              type="button"
              disabled={isOcrBusy}
              onClick={() => void handleLoadSamplePackages()}
              className="inline-flex h-[38px] items-center gap-2 rounded-pill border border-accent-line bg-accent-tint px-4 text-button font-sans text-accent transition hover:bg-accent hover:text-on-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              <FlaskConical className="h-4 w-4" />
              <span>{t.scanner.trySampleScans}</span>
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3 text-caption font-sans text-ink-muted">
          <label className="flex items-center gap-2 font-medium text-ink">
            <input
              type="checkbox"
              checked={enhanceContrast}
              onChange={(e) => setEnhanceContrast(e.target.checked)}
              className="rounded border-input accent-accent"
            />
            {t.scanner.improveContrast}
          </label>
          <span>{t.scanner.localPrivacyNote}</span>
        </div>
      </div>

      {cameraError && (
        <div className="rounded-xl border border-accent-line bg-accent-wash p-4 text-body-sm font-sans text-ink">
          {cameraError}
        </div>
      )}

      {saveNotice && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent-line bg-accent-wash p-4 text-body-sm font-sans text-ink">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-accent" />
            <span>{saveNotice}</span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => router.push("/inventory")}
              className="h-8 rounded-pill border border-hairline bg-canvas px-3.5 text-caption font-sans text-ink transition hover:bg-surface-muted"
            >
              {t.scanner.viewInventory}
            </button>
            <button
              type="button"
              onClick={() => router.push("/tasks")}
              className="h-8 rounded-pill bg-primary px-3.5 text-caption font-sans text-on-primary transition hover:opacity-90"
            >
              {t.scanner.openTasks}
            </button>
          </div>
        </div>
      )}

      {/* Camera Viewfinder (GitBook framed mockup window) */}
      {cameraOpen && (
        <div className="rounded-xl border border-hairline bg-canvas p-5 shadow-[0_4px_12px_rgba(0,0,0,0.15)]">
          <div className="flex items-center justify-between pb-3">
            <div className="flex items-center gap-2.5">
              <span className="flex items-center gap-1.5" aria-hidden="true">
                <span className="h-2.5 w-2.5 rounded-full bg-hairline-strong" />
                <span className="h-2.5 w-2.5 rounded-full bg-hairline-strong" />
                <span className="h-2.5 w-2.5 rounded-full bg-hairline-strong" />
              </span>
              <h2 className="text-body-sm font-sans font-medium text-ink">
                {t.scanner.cameraHeading}
              </h2>
            </div>
            <button
              type="button"
              onClick={stopCamera}
              className="rounded-sm p-1 text-ink-subtle transition hover:bg-surface-nav-pill hover:text-ink"
              aria-label={t.scanner.closeCamera}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="relative overflow-hidden rounded-lg bg-primary">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="max-h-80 w-full object-contain"
            />
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              disabled={isOcrBusy}
              onClick={() => void captureFromCamera()}
              className="inline-flex h-[38px] items-center gap-2 rounded-pill bg-primary px-4 text-button font-sans text-on-primary transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {t.scanner.capturePhoto}
            </button>
          </div>
        </div>
      )}

      {/* Queue Action Bar */}
      {drafts.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas px-5 py-3.5">
          <div className="text-body-sm font-sans text-ink-muted">
            <span>{interpolate(t.scanner.queueCount, { count: drafts.length })}</span>
            {" · "}
            <span className="font-medium text-accent">
              {interpolate(t.scanner.readyCount, { count: readyDrafts.length })}
            </span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={clearDrafts}
              className="h-8 rounded-pill bg-surface-muted px-3.5 text-button-sm font-sans text-ink transition hover:bg-surface-chip"
            >
              {t.scanner.clearQueue}
            </button>
            <button
              type="button"
              disabled={readyDrafts.length === 0}
              onClick={saveAllReady}
              className="inline-flex h-8 items-center gap-1.5 rounded-pill bg-primary px-4 text-button-sm font-sans text-on-primary transition hover:opacity-90 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {interpolate(t.scanner.saveAllReady, { count: readyDrafts.length })}
            </button>
          </div>
        </div>
      )}

      {/* Empty State + Realistic Package Examples */}
      {drafts.length === 0 ? (
        <div className="space-y-6">
          <div className="rounded-xl border border-dashed border-hairline-strong bg-canvas p-8 text-center">
            <Camera className="mx-auto h-9 w-9 text-accent" />
            <h2 className="mt-3 text-title font-sans text-ink">
              {t.scanner.emptyTitle}
            </h2>
            <p className="mx-auto mt-1 max-w-lg text-body-sm font-sans text-ink-muted">
              {t.scanner.emptyBody}
            </p>
            <div className="mx-auto mt-5 grid max-w-2xl grid-cols-1 gap-3 text-left text-caption font-sans text-ink-muted sm:grid-cols-3">
              <div className="rounded-lg border border-hairline bg-canvas-soft p-3.5">
                {t.scanner.tipsStep1}
              </div>
              <div className="rounded-lg border border-hairline bg-canvas-soft p-3.5">
                {t.scanner.tipsStep2}
              </div>
              <div className="rounded-lg border border-hairline bg-canvas-soft p-3.5">
                {t.scanner.tipsStep3}
              </div>
            </div>
          </div>

          {/* Realistic Medicine Package Reference Gallery */}
          <div className="rounded-xl border border-hairline bg-canvas p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-body-sm font-sans font-medium text-ink">
                {t.scanner.examplesHeading}
              </h2>
              <span className="text-caption font-sans text-ink-subtle">
                {t.scanner.examplesCaption}
              </span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {SCANNER_EXAMPLE_PACKAGES.map((ex, idx) => {
                const desc = exampleDescriptions[idx];
                return (
                  <div
                    key={ex.id}
                    className="overflow-hidden rounded-sm border border-hairline bg-canvas-soft"
                  >
                    <div className="relative h-28 w-full bg-surface-muted">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={ex.imagePath}
                        alt={desc.title}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute left-2 top-2 rounded-full bg-primary px-2 py-0.5 text-[10px] font-medium text-on-primary">
                        {t.scanner.samplePhotoBadge}
                      </span>
                    </div>
                    <div className="p-3">
                      <p className="text-caption font-sans font-medium text-ink">
                        {desc.title}
                      </p>
                      <p className="mt-0.5 text-[11px] font-sans leading-snug text-ink-subtle">
                        {desc.note}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {drafts.map((draft) => {
            const dupes = draft.name.trim()
              ? detectDuplicates(
                  {
                    name: draft.name,
                    batchNumber: draft.batchNumber,
                    expiryDate: computeDraftExpiryIso(draft),
                  },
                  state.medicines
                )
              : [];
            const normalizedDraftName = normalizeMedicineName(draft.name);
            const queuedDuplicates =
              normalizedDraftName.length > 0
                ? drafts.filter(
                    (other) =>
                      other.id !== draft.id &&
                      other.status === "ready" &&
                      normalizeMedicineName(other.name) === normalizedDraftName
                  )
                : [];

            return (
              <div
                key={draft.id}
                className="rounded-xl border border-hairline bg-canvas p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="truncate text-body-sm font-sans font-medium text-ink">
                      {draft.label}
                    </span>
                    {draft.isSamplePackage && (
                      <span className="rounded-full border border-accent-line bg-accent-wash px-2.5 py-0.5 text-[11px] font-medium text-accent">
                        {t.scanner.samplePhotoBadge}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {(draft.status === "ready" || draft.status === "error") && (
                      <button
                        type="button"
                        onClick={() =>
                          void processSingleDraft(draft.id, draft.sourceBlobOrUrl, true)
                        }
                        className="inline-flex h-8 items-center gap-1 rounded-pill border border-hairline bg-canvas px-3 text-caption font-sans text-ink-muted transition hover:bg-surface-nav-pill hover:text-ink"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        {t.scanner.retryScan}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removeDraft(draft.id)}
                      className="rounded-sm p-1.5 text-ink-subtle transition hover:bg-accent-tint hover:text-accent"
                      title={t.scanner.removeFromQueue}
                      aria-label={`${t.scanner.removeFromQueue} ${draft.label}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
                  {/* Image Preview Column */}
                  <div className="space-y-2.5 lg:col-span-4">
                    <div className="overflow-hidden rounded-xl border border-hairline bg-canvas-soft shadow-[0_4px_12px_rgba(0,0,0,0.15)]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={
                          draft.showProcessedPreview && draft.processedPreviewUrl
                            ? draft.processedPreviewUrl
                            : draft.originalPreviewUrl
                        }
                        alt={draft.label}
                        className="h-48 w-full object-contain p-2"
                      />
                    </div>

                    {draft.extraction && (
                      <details className="rounded-lg border border-hairline bg-canvas-soft p-3 text-caption">
                        <summary className="cursor-pointer font-sans font-medium text-ink-muted">
                          {t.scanner.scanDetailsToggle}
                        </summary>
                        <div className="mt-2 space-y-2">
                          {draft.processedPreviewUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft(draft.id, {
                                  showProcessedPreview: !draft.showProcessedPreview,
                                })
                              }
                              className="gitbook-text-link inline-flex items-center gap-1 text-caption font-sans font-medium"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              {draft.showProcessedPreview
                                ? t.scanner.showOriginalImage
                                : t.scanner.showProcessedImage}
                            </button>
                          )}
                          <div>
                            <p className="font-sans font-medium text-ink-muted">
                              {t.scanner.extractedTextLabel}
                            </p>
                            <pre className="mt-1 whitespace-pre-wrap font-mono text-[11px] text-ink-muted">
                              {draft.extraction.rawText || t.scanner.noTextFound}
                            </pre>
                          </div>
                        </div>
                      </details>
                    )}
                  </div>

                  {/* Verification & Edit Column */}
                  <div className="space-y-3.5 lg:col-span-8">
                    {draft.status === "scanning" || draft.status === "queued" ? (
                      <div className="flex flex-col items-center justify-center rounded-xl border border-hairline bg-canvas-soft py-10">
                        <Loader2 className="h-6 w-6 animate-spin text-accent" />
                        <p className="mt-2 text-body-sm font-sans font-medium text-ink">
                          {draft.status === "scanning"
                            ? t.scanner.readingPhoto
                            : t.scanner.waitingInQueue}
                        </p>
                        <div className="mt-2.5 h-2 w-48 overflow-hidden rounded-full bg-surface-muted">
                          <div
                            className="h-full bg-accent transition-all"
                            style={{ width: `${draft.progress?.progress ?? 5}%` }}
                          />
                        </div>
                      </div>
                    ) : (
                      <>
                        {draft.errorMessage && (
                          <div className="rounded-xl border border-accent-line bg-accent-wash p-3 text-caption font-sans text-accent">
                            {draft.errorMessage}
                          </div>
                        )}

                        {draft.extraction && draft.extraction.warnings.length > 0 && (
                          <div className="rounded-xl border border-accent-line bg-accent-wash p-3.5 text-caption font-sans text-ink">
                            <div className="flex items-center gap-1.5 font-medium text-accent">
                              <AlertTriangle className="h-4 w-4 shrink-0 text-accent" />
                              <span>{t.scanner.verificationRequired}</span>
                            </div>
                            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-ink-muted">
                              {draft.extraction.warnings.map((w, i) => (
                                <li key={i}>{w}</li>
                              ))}
                            </ul>

                            {draft.extraction.dateParse.candidates
                              .filter((c) => c.alternatives && c.alternatives.length > 0)
                              .map((cand, idx) => (
                                <div key={idx} className="mt-2.5 flex flex-wrap gap-1.5">
                                  {cand.alternatives!.map((alt) => (
                                    <button
                                      key={alt.isoDate}
                                      type="button"
                                      onClick={() =>
                                        updateDraft(draft.id, {
                                          expiryPrecision: alt.precision,
                                          dayInput: alt.isoDate,
                                          dateUnknown: false,
                                          userVerifiedDate: false,
                                        })
                                      }
                                      className="rounded-pill border border-accent-line bg-canvas px-3 py-1 font-sans text-ink transition hover:bg-accent-tint hover:text-accent"
                                    >
                                      {interpolate(t.scanner.useDateOption, {
                                        option: alt.description,
                                      })}
                                    </button>
                                  ))}
                                </div>
                              ))}
                          </div>
                        )}

                        {(dupes.length > 0 || queuedDuplicates.length > 0) && (
                          <div className="rounded-xl border border-accent-line bg-promo-tint p-3.5 text-caption font-sans text-ink">
                            <p className="font-medium text-accent">
                              {t.scanner.duplicateWarning}
                            </p>
                            <ul className="mt-1 list-disc pl-4 text-ink-muted">
                              {dupes.map((m) => (
                                <li key={m.existingItem.id}>{m.existingItem.name}</li>
                              ))}
                              {queuedDuplicates.map((other) => (
                                <li key={other.id}>
                                  {interpolate(t.scanner.queuedDuplicateNote, {
                                    name: other.name,
                                    label: other.label,
                                  })}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        <div>
                          <label className="block text-caption font-sans font-medium text-ink-muted">
                            {t.scanner.medicineNameLabel}
                          </label>
                          <input
                            type="text"
                            value={draft.name}
                            onChange={(e) => updateDraft(draft.id, { name: e.target.value })}
                            placeholder={t.scanner.medicineNamePlaceholder}
                            className="mt-1 h-10 w-full rounded-md border border-input bg-canvas px-3 text-input font-sans text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                          />
                        </div>

                        <div className="rounded-xl border border-hairline bg-canvas-soft p-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-caption font-sans font-medium text-ink">
                              {t.scanner.expirySectionTitle}
                            </span>
                            <label className="flex items-center gap-1.5 text-caption font-sans text-ink-muted">
                              <input
                                type="checkbox"
                                checked={draft.dateUnknown}
                                onChange={(e) =>
                                  updateDraft(draft.id, {
                                    dateUnknown: e.target.checked,
                                    userVerifiedDate: e.target.checked
                                      ? false
                                      : draft.userVerifiedDate,
                                  })
                                }
                                className="rounded border-input accent-accent"
                              />
                              {t.scanner.cantReadDate}
                            </label>
                          </div>

                          {!draft.dateUnknown && (
                            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <select
                                value={draft.expiryPrecision}
                                aria-label={t.scanner.expirySectionTitle}
                                onChange={(e) =>
                                  updateDraft(draft.id, {
                                    expiryPrecision: e.target.value as ExpiryPrecision,
                                    userVerifiedDate: false,
                                  })
                                }
                                className="h-10 w-full rounded-md border border-input bg-canvas px-3 text-input font-sans text-ink focus:border-accent focus:outline-none"
                              >
                                <option value="day">{t.scanner.precisionDay}</option>
                                <option value="month">{t.scanner.precisionMonth}</option>
                              </select>

                              {draft.expiryPrecision === "day" ? (
                                <input
                                  type="date"
                                  aria-label={t.scanner.precisionDay}
                                  value={draft.dayInput}
                                  onChange={(e) =>
                                    updateDraft(draft.id, {
                                      dayInput: e.target.value,
                                      userVerifiedDate: false,
                                    })
                                  }
                                  className="h-10 w-full rounded-md border border-input bg-canvas px-3 text-input font-sans text-ink focus:border-accent focus:outline-none"
                                />
                              ) : (
                                <input
                                  type="month"
                                  aria-label={t.scanner.precisionMonth}
                                  value={draft.monthInput}
                                  onChange={(e) =>
                                    updateDraft(draft.id, {
                                      monthInput: e.target.value,
                                      userVerifiedDate: false,
                                    })
                                  }
                                  className="h-10 w-full rounded-md border border-input bg-canvas px-3 text-input font-sans text-ink focus:border-accent focus:outline-none"
                                />
                              )}
                            </div>
                          )}

                          {!draft.dateUnknown &&
                            draft.extraction &&
                            !draft.userVerifiedDate && (
                              <p className="mt-2 text-[11px] font-sans leading-relaxed text-accent">
                                {t.scanner.compareDateHint}
                              </p>
                            )}
                        </div>

                        {/* Progressive disclosure for optional fields */}
                        <div className="rounded-xl border border-hairline bg-canvas-soft">
                          <button
                            type="button"
                            onClick={() =>
                              updateDraft(draft.id, {
                                showMoreFields: !draft.showMoreFields,
                              })
                            }
                            className="flex w-full items-center justify-between px-3.5 py-2.5 text-caption font-sans font-medium text-ink-muted hover:text-ink"
                          >
                            <span>{t.scanner.moreDetailsToggle}</span>
                            {draft.showMoreFields ? (
                              <ChevronUp className="h-4 w-4 text-ink-subtle" />
                            ) : (
                              <ChevronDown className="h-4 w-4 text-ink-subtle" />
                            )}
                          </button>

                          {draft.showMoreFields && (
                            <div className="grid grid-cols-1 gap-3 border-t border-hairline p-3.5 sm:grid-cols-3">
                              <div>
                                <label className="block text-caption font-sans font-medium text-ink-muted">
                                  {t.scanner.categoryLabel}
                                </label>
                                <select
                                  value={draft.category}
                                  onChange={(e) =>
                                    updateDraft(draft.id, {
                                      category: e.target.value as MedicineCategory,
                                    })
                                  }
                                  className="mt-1 h-10 w-full rounded-md border border-input bg-canvas px-2.5 text-input font-sans text-ink focus:border-accent focus:outline-none"
                                >
                                  {CATEGORIES.map((c) => (
                                    <option key={c} value={c}>
                                      {t.categories[c]}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block text-caption font-sans font-medium text-ink-muted">
                                  {t.scanner.batchLabel}
                                </label>
                                <input
                                  type="text"
                                  value={draft.batchNumber}
                                  onChange={(e) =>
                                    updateDraft(draft.id, { batchNumber: e.target.value })
                                  }
                                  placeholder={t.scanner.batchPlaceholder}
                                  className="mt-1 h-10 w-full rounded-md border border-input bg-canvas px-2.5 text-input font-sans text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                                />
                              </div>
                              <div>
                                <label className="block text-caption font-sans font-medium text-ink-muted">
                                  {t.scanner.quantityLabel}
                                </label>
                                <input
                                  type="text"
                                  value={draft.quantity}
                                  onChange={(e) =>
                                    updateDraft(draft.id, { quantity: e.target.value })
                                  }
                                  placeholder={t.scanner.quantityPlaceholder}
                                  className="mt-1 h-10 w-full rounded-md border border-input bg-canvas px-2.5 text-input font-sans text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                                />
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3">
                          <div className="flex flex-wrap gap-4 text-caption font-sans text-ink-muted">
                            {!draft.dateUnknown && (
                              <label className="flex items-center gap-1.5 font-medium text-ink">
                                <input
                                  type="checkbox"
                                  checked={draft.userVerifiedDate}
                                  onChange={(e) =>
                                    updateDraft(draft.id, {
                                      userVerifiedDate: e.target.checked,
                                    })
                                  }
                                  className="rounded border-input accent-accent"
                                />
                                <span>{t.scanner.confirmDateCheckbox}</span>
                              </label>
                            )}
                            <label className="flex items-center gap-1.5">
                              <input
                                type="checkbox"
                                checked={draft.stockConfirmed}
                                onChange={(e) =>
                                  updateDraft(draft.id, {
                                    stockConfirmed: e.target.checked,
                                  })
                                }
                                className="rounded border-input accent-accent"
                              />
                              <span>{t.scanner.presentCheckbox}</span>
                            </label>
                          </div>

                          <button
                            type="button"
                            disabled={!draft.name.trim()}
                            onClick={() => saveSingleDraft(draft)}
                            className="inline-flex h-[38px] items-center gap-1.5 rounded-pill bg-primary px-4 text-button font-sans text-on-primary transition hover:opacity-90 disabled:opacity-50"
                          >
                            <Save className="h-3.5 w-3.5" />
                            <span>{t.scanner.saveMedicine}</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <SafetyDisclaimer compact />
    </div>
  );
}
