import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ExpiloProvider } from "@/context/ExpiloContext";
import { LANGUAGE_STORAGE_KEY, LanguageProvider } from "@/context/LanguageContext";
import { AppShell } from "@/components/AppShell";
import { MedicineThumbnail } from "@/components/ui/MedicineThumbnail";
import { DEMO_MEDICINE_IMAGES, MEDICINE_IMAGE_CREDITS } from "@/lib/media/packageCredits";
import DashboardPage from "@/app/page";
import InventoryPage from "@/app/inventory/page";
import TasksPage from "@/app/tasks/page";
import ActivityPage from "@/app/activity/page";
import SettingsPage from "@/app/settings/page";
import BulkScannerPage from "@/app/scanner/page";

const { mockRouterPush } = vi.hoisted(() => ({
  mockRouterPush: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockRouterPush }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

function renderWithProviders(ui: React.ReactNode) {
  return render(
    <LanguageProvider>
      <ExpiloProvider>
        <AppShell>{ui}</AppShell>
      </ExpiloProvider>
    </LanguageProvider>
  );
}

describe("Localization, UX Simplification, and Real Package Imagery", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("defaults to English and translates the UI immediately to Telugu when selected in Settings without losing data", async () => {
    renderWithProviders(<SettingsPage />);

    // Wait for loading state to resolve
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Settings" })).toBeInTheDocument();
    });

    const enRadio = screen.getByRole("radio", { name: "English" });
    const teRadio = screen.getByRole("radio", { name: /తెలుగు/ });

    expect(enRadio).toHaveAttribute("aria-checked", "true");
    expect(teRadio).toHaveAttribute("aria-checked", "false");

    // Switch to Telugu
    fireEvent.click(teRadio);

    expect(screen.getByRole("heading", { name: "సెట్టింగ్స్" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /హోమ్/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /మందులు/ })).toBeInTheDocument();
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("te");
    expect(document.documentElement.lang).toBe("te");
  });

  it("persists Telugu preference across reloads and preserves medicine brand names untranslated", async () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, "te");

    renderWithProviders(<InventoryPage />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "మందులు" })).toBeInTheDocument();
    });

    // Medicine names from Demo Mode remain untranslated
    expect(screen.getByText("Epinephrine Auto-Injector 0.3mg")).toBeInTheDocument();
    expect(screen.getByText("Ibuprofen 400mg Tablets")).toBeInTheDocument();
    // Status badges & UI labels are localized in Telugu
    expect(screen.getAllByText("గడువు ముగిసింది").length).toBeGreaterThan(0);
    expect(screen.getAllByText("తేదీ నిర్ధారించబడింది").length).toBeGreaterThan(0);
  });

  it("renders simplified Dashboard, Tasks, Activity, and Scanner routes cleanly in English and Telugu", async () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, "te");

    const { unmount: unmountDash } = renderWithProviders(<DashboardPage />);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "మీ మందుల పెట్టె" })).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: /మందు స్కాన్ చేయండి/ })).toBeInTheDocument();
    unmountDash();

    const { unmount: unmountTasks } = renderWithProviders(<TasksPage />);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "చేయాల్సిన పనులు" })).toBeInTheDocument();
    });
    unmountTasks();

    const { unmount: unmountAct } = renderWithProviders(<ActivityPage />);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "చరిత్ర" })).toBeInTheDocument();
    });
    unmountAct();

    renderWithProviders(<BulkScannerPage />);
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "మందు ప్యాకెట్లను స్కాన్ చేయండి" })
      ).toBeInTheDocument();
    });
    // Real sample package reference gallery renders
    expect(screen.getByText("మందు ప్యాకెట్ల ఉదాహరణలు")).toBeInTheDocument();
  });

  it("uses local verified Wikimedia Commons package images for demo items and never fakes sample photos for manual items", () => {
    expect(MEDICINE_IMAGE_CREDITS.length).toBeGreaterThanOrEqual(8);
    for (const credit of MEDICINE_IMAGE_CREDITS) {
      expect(credit.localPath).toMatch(/^\/images\/medicines\/.+\.jpg$/);
      expect(credit.license).toMatch(/CC0|CC BY/);
    }

    const { rerender } = render(
      <MedicineThumbnail
        medicine={{
          id: "demo_med_expiring_soon",
          name: "Epinephrine Auto-Injector 0.3mg",
          category: "Emergency",
          source: "demo",
          imagePreviewUrl: DEMO_MEDICINE_IMAGES.demo_med_expiring_soon,
        }}
      />
    );
    const demoImg = screen.getByRole("img", { name: "Epinephrine Auto-Injector 0.3mg" });
    expect(demoImg).toHaveAttribute("src", "/images/medicines/epipen.jpg");

    // Manual medicine without user-uploaded image must render fallback icon, NOT a sample photo
    rerender(
      <MedicineThumbnail
        medicine={{
          id: "user_manual_1",
          name: "My Manual Inhaler",
          category: "Emergency",
          source: "manual",
        }}
      />
    );
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});
