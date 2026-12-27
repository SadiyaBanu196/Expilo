"use client";

import React, { useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  FlaskConical,
  Globe,
  Lock,
  RotateCcw,
  Save,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { useExpilo } from "@/context/ExpiloContext";
import { useLanguage } from "@/context/LanguageContext";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { SafetyDisclaimer } from "@/components/ui/SafetyDisclaimer";
import { MEDICINE_IMAGE_CREDITS } from "@/lib/media/packageCredits";
import { buildSettingsFromDraft } from "@/lib/settings/validate";

export default function SettingsPage() {
  const {
    mode,
    state,
    storageEngine,
    storageError,
    simulatedClockOffsetHours,
    switchMode,
    updateSettings,
    resetDemo,
    clearUserInventory,
    advanceSimulatedClock,
    resetSimulatedClock,
  } = useExpilo();
  const { locale, setLocale, t } = useLanguage();

  const [warningDays, setWarningDays] = useState(state.settings.warningWindowDays);
  const [urgentDays, setUrgentDays] = useState(state.settings.urgentWindowDays);
  const [stockStaleDays, setStockStaleDays] = useState(state.settings.stockStaleDays);
  const [cooldownHours, setCooldownHours] = useState(state.settings.reminderCooldownHours);
  const [snoozeHours, setSnoozeHours] = useState(state.settings.snoozeDefaultHours);
  const [maxEscalation, setMaxEscalation] = useState(state.settings.maxEscalationLevel);

  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  useEffect(() => {
    setWarningDays(state.settings.warningWindowDays);
    setUrgentDays(state.settings.urgentWindowDays);
    setStockStaleDays(state.settings.stockStaleDays);
    setCooldownHours(state.settings.reminderCooldownHours);
    setSnoozeHours(state.settings.snoozeDefaultHours);
    setMaxEscalation(state.settings.maxEscalationLevel);
  }, [state.settings]);

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const { settings, error } = buildSettingsFromDraft({
      warningWindowDays: warningDays,
      urgentWindowDays: urgentDays,
      stockStaleDays,
      snoozeDefaultHours: snoozeHours,
      reminderCooldownHours: cooldownHours,
      maxEscalationLevel: maxEscalation,
    });
    if (error || !settings) {
      setFormError(t.settings.urgentGtWarningError);
      setSavedBanner(false);
      return;
    }
    setFormError(null);
    updateSettings(settings);
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 3000);
  };

  const handleExportLocalJson = () => {
    const payload = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        workspaceMode: mode,
        ...state,
      },
      null,
      2
    );
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `expilo-${mode}-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const storageMessage =
    storageEngine === "memory"
      ? t.settings.storageMemoryNote
      : storageEngine === "localstorage"
      ? t.settings.storageLocalNote
      : t.settings.storageDeviceNote;

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-hairline bg-canvas p-6">
        <span className="text-eyebrow font-mono text-accent">{t.nav.settings}</span>
        <h1 className="mt-1.5 text-heading-lg font-sans text-ink">
          {t.settings.title}
        </h1>
        <p className="mt-1 text-body-sm font-sans text-ink-muted">
          {t.settings.subtitle}
        </p>
      </div>

      {/* Language Selector */}
      <section className="rounded-xl border border-hairline bg-canvas p-6">
        <div className="flex items-center gap-2 border-b border-hairline pb-3">
          <Globe className="h-4 w-4 text-accent" />
          <h2 className="text-title font-sans text-ink">
            {t.settings.languageSectionTitle}
          </h2>
        </div>
        <p className="mt-3 text-body-sm font-sans text-ink-muted">
          {t.settings.languageSectionDesc}
        </p>

        <div
          role="radiogroup"
          aria-label={t.settings.languageSectionTitle}
          className="mt-4 flex flex-wrap gap-3"
        >
          <button
            type="button"
            role="radio"
            aria-checked={locale === "en"}
            onClick={() => setLocale("en")}
            className={`h-[38px] rounded-pill px-5 text-button font-sans transition ${
              locale === "en"
                ? "bg-primary text-on-primary"
                : "bg-surface-muted text-ink hover:bg-surface-chip"
            }`}
          >
            {t.settings.languageEnglish}
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={locale === "te"}
            onClick={() => setLocale("te")}
            className={`h-[38px] rounded-pill px-5 text-button font-sans transition ${
              locale === "te"
                ? "bg-primary text-on-primary"
                : "bg-surface-muted text-ink hover:bg-surface-chip"
            }`}
          >
            {t.settings.languageTelugu}
          </button>
        </div>
        <p className="mt-3 text-caption font-sans text-ink-subtle">
          {t.settings.languageSavedNote}
        </p>
      </section>

      {/* Expiry & Reminder Preferences */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-xl border border-hairline bg-canvas p-6"
      >
        <h2 className="border-b border-hairline pb-3 text-title font-sans text-ink">
          {t.settings.thresholdsTitle}
        </h2>

        {savedBanner && (
          <div className="mt-4 rounded-xl border border-accent-line bg-accent-wash px-4 py-2.5 text-caption font-sans font-medium text-ink">
            {t.settings.thresholdsSaved}
          </div>
        )}
        {formError && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-accent-line bg-accent-wash px-4 py-2.5 text-caption font-sans font-medium text-accent"
          >
            {formError}
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-form-label font-sans text-ink-muted">
              {t.settings.warningDaysLabel}
            </label>
            <input
              type="number"
              min={1}
              max={180}
              value={warningDays}
              onChange={(e) => setWarningDays(Number(e.target.value))}
              className="mt-1.5 h-10 w-full rounded-md border border-input bg-canvas px-3 text-input font-sans text-ink focus:border-accent focus:outline-none"
            />
            <p className="mt-1 text-caption font-sans text-ink-subtle">
              {t.settings.warningDaysHelp}
            </p>
          </div>

          <div>
            <label className="block text-form-label font-sans text-ink-muted">
              {t.settings.urgentDaysLabel}
            </label>
            <input
              type="number"
              min={1}
              max={60}
              value={urgentDays}
              onChange={(e) => setUrgentDays(Number(e.target.value))}
              className="mt-1.5 h-10 w-full rounded-md border border-input bg-canvas px-3 text-input font-sans text-ink focus:border-accent focus:outline-none"
            />
            <p className="mt-1 text-caption font-sans text-ink-subtle">
              {t.settings.urgentDaysHelp}
            </p>
          </div>

          <div>
            <label className="block text-form-label font-sans text-ink-muted">
              {t.settings.stockCheckDaysLabel}
            </label>
            <input
              type="number"
              min={7}
              max={365}
              value={stockStaleDays}
              onChange={(e) => setStockStaleDays(Number(e.target.value))}
              className="mt-1.5 h-10 w-full rounded-md border border-input bg-canvas px-3 text-input font-sans text-ink focus:border-accent focus:outline-none"
            />
            <p className="mt-1 text-caption font-sans text-ink-subtle">
              {t.settings.stockCheckDaysHelp}
            </p>
          </div>

          <div>
            <label className="block text-form-label font-sans text-ink-muted">
              {t.settings.snoozeHoursLabel}
            </label>
            <input
              type="number"
              min={1}
              max={168}
              value={snoozeHours}
              onChange={(e) => setSnoozeHours(Number(e.target.value))}
              className="mt-1.5 h-10 w-full rounded-md border border-input bg-canvas px-3 text-input font-sans text-ink focus:border-accent focus:outline-none"
            />
            <p className="mt-1 text-caption font-sans text-ink-subtle">
              {t.settings.snoozeHoursHelp}
            </p>
          </div>
        </div>

        {/* Progressive disclosure for advanced reminder tuning */}
        <div className="mt-4 rounded-xl border border-hairline bg-canvas-soft">
          <button
            type="button"
            onClick={() => setAdvancedOpen((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-3 text-caption font-sans font-medium text-ink-muted hover:text-ink"
          >
            <span>{t.settings.advancedThresholdsToggle}</span>
            {advancedOpen ? (
              <ChevronUp className="h-4 w-4 text-ink-subtle" />
            ) : (
              <ChevronDown className="h-4 w-4 text-ink-subtle" />
            )}
          </button>

          {advancedOpen && (
            <div className="grid grid-cols-1 gap-4 border-t border-hairline p-4 sm:grid-cols-2">
              <div>
                <label className="block text-form-label font-sans text-ink-muted">
                  {t.settings.cooldownHoursLabel}
                </label>
                <input
                  type="number"
                  min={1}
                  max={72}
                  value={cooldownHours}
                  onChange={(e) => setCooldownHours(Number(e.target.value))}
                  className="mt-1.5 h-10 w-full rounded-md border border-input bg-canvas px-3 text-input font-sans text-ink focus:border-accent focus:outline-none"
                />
                <p className="mt-1 text-caption font-sans text-ink-subtle">
                  {t.settings.cooldownHoursHelp}
                </p>
              </div>

              <div>
                <label className="block text-form-label font-sans text-ink-muted">
                  {t.settings.maxRemindersLabel}
                </label>
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={maxEscalation}
                  onChange={(e) => setMaxEscalation(Number(e.target.value))}
                  className="mt-1.5 h-10 w-full rounded-md border border-input bg-canvas px-3 text-input font-sans text-ink focus:border-accent focus:outline-none"
                />
                <p className="mt-1 text-caption font-sans text-ink-subtle">
                  {t.settings.maxRemindersHelp}
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="submit"
            className="inline-flex h-[38px] items-center gap-1.5 rounded-pill bg-primary px-5 text-button font-sans text-on-primary transition hover:opacity-90"
          >
            <Save className="h-4 w-4" />
            {t.settings.saveThresholds}
          </button>
        </div>
      </form>

      {/* Workspace Data & Export */}
      <section className="rounded-xl border border-hairline bg-canvas p-6">
        <div className="flex items-center gap-2 border-b border-hairline pb-3">
          <Lock className="h-4 w-4 text-accent" />
          <h2 className="text-title font-sans text-ink">
            {t.settings.workspaceSectionTitle}
          </h2>
        </div>

        <div className="mt-4 space-y-2 text-body-sm font-sans text-ink-muted">
          <p>{t.settings.workspaceSectionDesc}</p>
          <p className="text-caption font-sans text-ink-subtle">{storageMessage}</p>
          {storageError && (
            <p className="rounded-lg border border-accent-line bg-accent-wash p-3 text-caption font-sans text-ink">
              {storageError}
            </p>
          )}
        </div>

        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void switchMode(mode === "demo" ? "workspace" : "demo")}
            className="inline-flex h-[38px] items-center gap-1.5 rounded-pill bg-surface-muted px-4 text-button font-sans text-ink transition hover:bg-surface-chip"
          >
            <FlaskConical className="h-4 w-4 text-accent" />
            {mode === "demo" ? t.settings.switchToCabinet : t.settings.switchToDemo}
          </button>

          <button
            type="button"
            onClick={handleExportLocalJson}
            className="inline-flex h-[38px] items-center gap-1.5 rounded-pill border border-hairline bg-canvas px-4 text-button font-sans text-ink transition hover:bg-surface-nav-pill"
          >
            <Download className="h-4 w-4" />
            {t.settings.exportJson}
          </button>

          <button
            type="button"
            onClick={() => setConfirmClearOpen(true)}
            className="inline-flex h-[38px] items-center gap-1.5 rounded-pill border border-accent-line bg-accent-wash px-4 text-button font-sans text-accent transition hover:bg-accent hover:text-on-primary"
          >
            <Trash2 className="h-4 w-4" />
            {t.settings.deletePrivateData}
          </button>
        </div>

        <p className="mt-3 text-caption font-sans text-ink-subtle">
          {t.settings.exportHelp}
        </p>
      </section>

      {/* Demo Tools (Clock simulation & reset tucked neatly here) */}
      <section
        id="demo-tools"
        className="rounded-xl border border-hairline bg-canvas p-6"
      >
        <div className="flex items-center gap-2 border-b border-hairline pb-3">
          <FlaskConical className="h-4 w-4 text-accent" />
          <h2 className="text-title font-sans text-ink">
            {t.settings.demoToolsTitle}
          </h2>
        </div>
        <p className="mt-3 text-body-sm font-sans text-ink-muted">
          {t.settings.demoToolsDesc}
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          {mode === "demo" && (
            <>
              <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-accent-line bg-accent-wash px-3.5 text-caption font-mono text-ink">
                <Clock className="h-3.5 w-3.5 text-accent" />
                {t.settings.testClockLabel}{" "}
                {simulatedClockOffsetHours === 0
                  ? t.settings.testClockLive
                  : `+${simulatedClockOffsetHours}h`}
              </span>
              <button
                type="button"
                onClick={() => advanceSimulatedClock(24)}
                className="h-8 rounded-pill border border-hairline bg-canvas px-3.5 text-button-sm font-sans text-ink transition hover:border-accent-line hover:text-accent"
              >
                {t.settings.advanceClock24h}
              </button>
              {simulatedClockOffsetHours > 0 && (
                <button
                  type="button"
                  onClick={resetSimulatedClock}
                  className="h-8 rounded-pill bg-surface-muted px-3.5 text-button-sm font-sans text-ink transition hover:bg-surface-chip"
                >
                  {t.settings.resetClock}
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => setConfirmResetOpen(true)}
            className="inline-flex h-8 items-center gap-1.5 rounded-pill border border-accent-line bg-accent-tint px-4 text-button-sm font-sans text-accent transition hover:bg-accent hover:text-on-primary"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {t.settings.resetDemoBtn}
          </button>
        </div>
      </section>

      {/* Safety Boundaries */}
      <section className="rounded-xl border border-hairline bg-canvas p-6">
        <div className="flex items-center gap-2 border-b border-hairline pb-3">
          <ShieldAlert className="h-4 w-4 text-accent" />
          <h2 className="text-title font-sans text-ink">
            {t.settings.safetySectionTitle}
          </h2>
        </div>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-body-sm font-sans leading-relaxed text-ink-muted">
          {t.settings.safetyBullets.map((bullet, idx) => (
            <li key={idx}>{bullet}</li>
          ))}
        </ul>
      </section>

      {/* Sample Image Attribution & Licenses */}
      <section className="rounded-xl border border-hairline bg-canvas p-6">
        <h2 className="border-b border-hairline pb-3 text-title font-sans text-ink">
          {t.settings.creditsSectionTitle}
        </h2>
        <p className="mt-3 text-caption font-sans leading-relaxed text-ink-muted">
          {t.settings.creditsSectionDesc}
        </p>
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {MEDICINE_IMAGE_CREDITS.map((credit) => (
            <div
              key={credit.id}
              className="flex items-center justify-between gap-2 rounded-sm border border-hairline bg-canvas-soft px-3.5 py-2.5 text-caption"
            >
              <div className="min-w-0">
                <p className="truncate font-sans font-medium text-ink">
                  {credit.title}
                </p>
                <p className="text-[11px] font-sans text-ink-subtle">
                  {t.settings.creditAuthorLabel}: {credit.author} &middot;{" "}
                  {t.settings.creditLicenseLabel}:{" "}
                  <a
                    href={credit.licenseUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="gitbook-text-link"
                  >
                    {credit.license}
                  </a>
                </p>
              </div>
              <a
                href={credit.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="shrink-0 rounded-sm p-1.5 text-ink-subtle transition hover:bg-canvas hover:text-accent"
                aria-label={credit.title}
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          ))}
        </div>
      </section>

      <SafetyDisclaimer />

      <ConfirmDialog
        open={confirmResetOpen}
        title={t.settings.resetDialogTitle}
        description={t.settings.resetDialogDesc}
        confirmLabel={t.settings.resetDialogConfirm}
        onConfirm={() => {
          void resetDemo();
          setConfirmResetOpen(false);
        }}
        onCancel={() => setConfirmResetOpen(false)}
      />

      <ConfirmDialog
        open={confirmClearOpen}
        title={t.settings.clearDialogTitle}
        description={t.settings.clearDialogDesc}
        confirmLabel={t.settings.clearDialogConfirm}
        tone="danger"
        onConfirm={() => {
          void clearUserInventory();
          setConfirmClearOpen(false);
        }}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
}
