"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Bell,
  Camera,
  Check,
  FlaskConical,
  Home,
  ListTodo,
  Lock,
  Menu,
  Package,
  RotateCcw,
  Settings,
  Shield,
  X,
} from "lucide-react";
import { useExpilo } from "@/context/ExpiloContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  formatLocalizedDateTime,
  getLocalizedNotificationCopy,
  interpolate,
} from "@/lib/i18n";
import { UrgencyBadge } from "@/components/ui/StatusBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    mode,
    state,
    loading,
    storageEngine,
    classifications,
    switchMode,
    resetDemo,
    markNotificationRead,
    markAllNotificationsRead,
    dismissNotification,
  } = useExpilo();
  const { locale, t } = useLanguage();

  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const navItems = useMemo(
    () => [
      { href: "/", label: t.nav.home, icon: Home },
      { href: "/scanner", label: t.nav.scan, icon: Camera },
      { href: "/inventory", label: t.nav.medicines, icon: Package },
      { href: "/tasks", label: t.nav.tasks, icon: ListTodo },
      { href: "/activity", label: t.nav.activity, icon: Activity },
      { href: "/settings", label: t.nav.settings, icon: Settings },
    ],
    [t]
  );

  const centerNavItems = useMemo(
    () => navItems.filter((item) => item.href !== "/scanner"),
    [navItems]
  );
  const taskById = useMemo(
    () => new Map(state.tasks.map((task) => [task.id, task])),
    [state.tasks]
  );
  const medById = useMemo(
    () => new Map(state.medicines.map((med) => [med.id, med])),
    [state.medicines]
  );

  const visibleNotifications = state.notifications.filter((n) => {
    if (n.dismissedAt) return false;
    if (!n.taskId) return true;
    const linkedTask = taskById.get(n.taskId);
    if (!linkedTask) return true;
    return (
      linkedTask.status !== "completed" &&
      linkedTask.status !== "dismissed" &&
      linkedTask.status !== "snoozed"
    );
  });
  const unreadCount = visibleNotifications.filter((n) => !n.readAt).length;
  const unresolvedTaskCount = state.tasks.filter(
    (tItem) => tItem.status !== "completed" && tItem.status !== "dismissed"
  ).length;

  const taskLinkForNotification = (taskId: string | undefined): string | null => {
    if (!taskId) return null;
    const linkedTask = taskById.get(taskId);
    if (!linkedTask) return null;
    const tab =
      linkedTask.status === "snoozed"
        ? "snoozed"
        : linkedTask.status === "completed"
        ? "completed"
        : linkedTask.status === "dismissed"
        ? "dismissed"
        : "active";
    return `/tasks?tab=${tab}`;
  };

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      {/* Floating GitBook-style Top Nav Bar */}
      <header className="sticky top-0 z-30 pt-3">
        <div className="mx-auto max-w-[1176px] px-4 sm:px-6 lg:px-8">
          <div className="flex min-h-[48px] items-center justify-between gap-2 rounded-sm border border-hairline bg-canvas/90 px-4 py-2 shadow-[0_1px_5px_rgba(0,0,0,0.05)] backdrop-blur-md">
            {/* Brand Logo */}
            <Link href="/" className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm bg-primary text-on-primary">
                <Shield className="h-4 w-4" />
              </div>
              <div className="flex min-w-0 items-baseline gap-2.5">
                <span className="text-title font-sans font-medium tracking-tight text-ink">
                  {t.meta.appName}
                </span>
                <span className="hidden text-caption font-mono text-ink-subtle xl:inline">
                  {t.meta.tagline}
                </span>
              </div>
            </Link>

            {/* Centered Navigation Links (Desktop) */}
            <nav
              aria-label="Primary"
              className="hidden items-center gap-1 md:flex"
            >
              {centerNavItems.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-1.5 rounded-xs px-2.5 py-1 text-nav-link font-sans transition ${
                      active
                        ? "bg-surface-nav-pill font-medium text-ink"
                        : "text-ink-muted hover:bg-surface-nav-pill hover:text-ink"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="whitespace-nowrap">{item.label}</span>
                    {item.href === "/tasks" && unresolvedTaskCount > 0 && (
                      <span className="ml-0.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-medium leading-none text-on-primary">
                        {unresolvedTaskCount}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>

            {/* Right-side Actions: Mode Switcher, Notifications, Primary Scan Pill, Mobile Toggle */}
            <div className="flex shrink-0 items-center gap-1.5">
              {/* Demo / My Cabinet Switcher */}
              <div className="hidden items-center gap-1 sm:flex">
                <button
                  type="button"
                  onClick={() =>
                    void switchMode(mode === "demo" ? "workspace" : "demo")
                  }
                  className="inline-flex h-8 items-center gap-1.5 rounded-pill bg-surface-nav-pill px-3.5 text-button-sm font-sans text-ink-subtle transition hover:bg-surface-muted hover:text-ink"
                  title={mode === "demo" ? t.shell.myCabinet : t.shell.demoMode}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      mode === "demo" ? "bg-accent" : "bg-primary"
                    }`}
                  />
                  <span>
                    {mode === "demo" ? t.shell.demoMode : t.shell.myCabinet}
                  </span>
                </button>

                {mode === "demo" && (
                  <button
                    type="button"
                    onClick={() => setConfirmResetOpen(true)}
                    title={t.shell.resetDemoTitle}
                    aria-label={t.shell.resetDemo}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-pill text-ink-subtle transition hover:bg-surface-nav-pill hover:text-ink"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Notifications Bell */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((prev) => !prev)}
                  aria-label={
                    notifOpen
                      ? t.shell.closeNotifications
                      : t.shell.openNotifications
                  }
                  aria-expanded={notifOpen}
                  className="relative inline-flex h-8 items-center gap-1 rounded-pill px-2.5 text-button-sm font-sans text-ink-subtle transition hover:bg-surface-nav-pill hover:text-ink"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-medium leading-none text-on-primary">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-hairline bg-canvas p-4 shadow-[0_4px_12px_rgba(0,0,0,0.15)] sm:w-96">
                    <div className="flex items-center justify-between border-b border-hairline pb-2.5">
                      <div>
                        <span className="block text-eyebrow font-mono text-accent">
                          {interpolate(t.shell.unreadCount, {
                            count: unreadCount,
                          })}
                        </span>
                        <h3 className="mt-0.5 text-sm font-sans font-medium text-ink">
                          {t.shell.notificationsTitle}
                        </h3>
                      </div>
                      <div className="flex items-center gap-2">
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={markAllNotificationsRead}
                            className="inline-flex items-center gap-1 text-caption font-sans text-ink hover:text-accent"
                          >
                            <Check className="h-3 w-3" />
                            {t.shell.markAllRead}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setNotifOpen(false)}
                          aria-label={t.shell.closeNotifications}
                          className="rounded-xs p-1 text-ink-subtle hover:bg-surface-nav-pill hover:text-ink"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 max-h-80 space-y-2 overflow-y-auto">
                      {visibleNotifications.length === 0 ? (
                        <p className="py-6 text-center text-body-sm font-sans text-ink-subtle">
                          {t.shell.noNotifications}
                        </p>
                      ) : (
                        visibleNotifications.map((n) => {
                          const linkedMed = n.medicineId
                            ? medById.get(n.medicineId)
                            : undefined;
                          const linkedCls = n.medicineId
                            ? classifications.get(n.medicineId)
                            : undefined;
                          const copy = getLocalizedNotificationCopy(
                            n,
                            linkedMed,
                            linkedCls,
                            t,
                            locale
                          );
                          const taskHref = taskLinkForNotification(n.taskId);

                          return (
                            <div
                              key={n.id}
                              className={`rounded-lg border p-3 transition ${
                                n.readAt
                                  ? "border-hairline bg-canvas-soft"
                                  : "border-accent-line bg-accent-wash"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <UrgencyBadge urgency={n.urgency} />
                                <span className="text-[11px] font-mono text-ink-subtle">
                                  {formatLocalizedDateTime(n.createdAt, locale)}
                                </span>
                              </div>
                              <p className="mt-1.5 text-body-sm font-sans font-medium text-ink">
                                {copy.title}
                              </p>
                              <p className="mt-0.5 text-caption font-sans text-ink-muted">
                                {copy.message}
                              </p>
                              <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
                                {taskHref && (
                                  <Link
                                    href={taskHref}
                                    onClick={() => {
                                      markNotificationRead(n.id);
                                      setNotifOpen(false);
                                    }}
                                    className="gitbook-text-link text-caption font-sans font-medium"
                                  >
                                    {t.shell.openTask}
                                  </Link>
                                )}
                                {!n.readAt && (
                                  <button
                                    type="button"
                                    onClick={() => markNotificationRead(n.id)}
                                    className="text-caption font-sans text-ink-subtle hover:text-ink"
                                  >
                                    {t.shell.markRead}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => dismissNotification(n.id)}
                                  className="text-caption font-sans text-ink-subtle hover:text-accent"
                                >
                                  {t.shell.dismiss}
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Primary CTA Pill */}
              <Link
                href="/scanner"
                className="hidden h-8 shrink-0 items-center gap-1.5 rounded-pill bg-primary px-4 text-button-sm font-sans text-on-primary transition hover:opacity-90 sm:inline-flex"
              >
                <Camera className="h-3.5 w-3.5 shrink-0" />
                <span>{t.nav.scan}</span>
              </Link>

              {/* Mobile Menu Toggle */}
              <button
                type="button"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                aria-label={mobileMenuOpen ? t.shell.closeMenu : t.shell.openMenu}
                aria-expanded={mobileMenuOpen}
                className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-ink transition hover:bg-surface-nav-pill md:hidden"
              >
                {mobileMenuOpen ? (
                  <X className="h-4 w-4" />
                ) : (
                  <Menu className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {/* Mobile Drawer (only mounted when open so DOM stays clean) */}
          {mobileMenuOpen && (
            <div className="mt-2 rounded-xl border border-hairline bg-canvas p-3 shadow-[0_4px_12px_rgba(0,0,0,0.15)] md:hidden">
              <div className="flex flex-col gap-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active =
                    item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex items-center justify-between rounded-sm px-3 py-2 text-body-sm font-sans transition ${
                        active
                          ? "bg-primary text-on-primary"
                          : "text-ink-muted hover:bg-surface-nav-pill hover:text-ink"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </span>
                      {item.href === "/tasks" && unresolvedTaskCount > 0 && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            active
                              ? "bg-white/20 text-on-primary"
                              : "bg-accent text-on-primary"
                          }`}
                        >
                          {unresolvedTaskCount}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-hairline pt-3">
                <button
                  type="button"
                  onClick={() => {
                    void switchMode(mode === "demo" ? "workspace" : "demo");
                    setMobileMenuOpen(false);
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-pill bg-surface-nav-pill px-3.5 text-button-sm font-sans text-ink"
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      mode === "demo" ? "bg-accent" : "bg-primary"
                    }`}
                  />
                  <span>{mode === "demo" ? t.shell.demoMode : t.shell.myCabinet}</span>
                </button>
                {mode === "demo" && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setConfirmResetOpen(true);
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-pill border border-hairline px-3 text-button-sm font-sans text-ink-muted"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>{t.shell.resetDemo}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Calm Demo Notice Strip */}
        {mode === "demo" && (
          <div className="mx-auto mt-2 max-w-[1176px] px-4 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-accent-line bg-accent-wash px-4 py-2 text-caption font-sans text-ink">
              <div className="flex items-center gap-2">
                <FlaskConical className="h-3.5 w-3.5 shrink-0 text-accent" />
                <span>{t.shell.demoBannerText}</span>
              </div>
              <Link
                href="/settings#demo-tools"
                className="gitbook-text-link text-caption font-medium"
              >
                {t.shell.demoBannerLink}
              </Link>
            </div>
          </div>
        )}

        {/* Degraded Storage Warnings */}
        {storageEngine === "memory" && (
          <div role="alert" className="mx-auto mt-2 max-w-[1176px] px-4 sm:px-6 lg:px-8">
            <div className="rounded-sm border border-accent-line bg-accent-wash px-4 py-2 text-caption font-sans text-ink">
              <strong>{t.shell.storageMemoryAlertTitle}</strong>{" "}
              {t.shell.storageMemoryAlertBody}{" "}
              <Link href="/settings" className="gitbook-text-link font-medium">
                {t.shell.settingsLink}
              </Link>
            </div>
          </div>
        )}
        {storageEngine === "localstorage" && (
          <div role="status" className="mx-auto mt-2 max-w-[1176px] px-4 sm:px-6 lg:px-8">
            <div className="rounded-sm border border-accent-line bg-accent-wash px-4 py-2 text-caption font-sans text-ink">
              <strong>{t.shell.storageLocalAlertTitle}</strong> &mdash;{" "}
              {t.shell.storageLocalAlertBody}{" "}
              <Link href="/settings" className="gitbook-text-link font-medium">
                {t.shell.settingsLink}
              </Link>
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-[1160px] flex-1 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        {loading ? (
          <div className="flex h-64 items-center justify-center rounded-xl border border-hairline bg-canvas">
            <div className="text-center">
              <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              <p className="mt-3 text-body-sm font-sans text-ink-muted">
                {t.shell.loadingCabinet}
              </p>
            </div>
          </div>
        ) : (
          children
        )}
      </main>

      {/* Quiet Off-White GitBook Footer */}
      <footer className="mt-12 border-t border-hairline bg-canvas-soft">
        <div className="mx-auto max-w-[1160px] px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-start gap-8 md:grid-cols-12">
            <div className="md:col-span-7">
              <div className="flex items-center gap-2.5">
                <div className="flex h-7 w-7 items-center justify-center rounded-sm bg-primary text-on-primary">
                  <Shield className="h-3.5 w-3.5" />
                </div>
                <span className="text-title font-sans text-ink">{t.meta.appName}</span>
              </div>
              <p className="mt-2 max-w-md text-body-sm font-sans text-ink-muted">
                {t.meta.tagline}
              </p>
              <p className="mt-3 max-w-lg text-caption font-sans leading-relaxed text-ink-subtle">
                {t.safety.compactBody}
              </p>
            </div>

            <div className="md:col-span-5">
              <div className="rounded-lg bg-promo-tint p-4">
                <div className="flex items-center gap-2 text-body-sm font-sans font-medium text-ink">
                  <Lock className="h-4 w-4 shrink-0 text-accent" />
                  <span>{t.shell.privacyNoteTitle}</span>
                </div>
                <p className="mt-1.5 text-caption font-sans leading-relaxed text-ink-muted">
                  {t.shell.privacyNoteBody}
                </p>
              </div>
            </div>
          </div>
        </div>
      </footer>

      <ConfirmDialog
        open={confirmResetOpen}
        title={t.shell.resetDialogTitle}
        description={t.shell.resetDialogDescription}
        confirmLabel={t.shell.resetDialogConfirm}
        onConfirm={() => {
          void resetDemo();
          setConfirmResetOpen(false);
        }}
        onCancel={() => setConfirmResetOpen(false)}
      />
    </div>
  );
}
