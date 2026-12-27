import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/AppShell";
import { SafetyDisclaimer } from "@/components/ui/SafetyDisclaimer";
import { MedicineStatusBadge } from "@/components/ui/StatusBadge";
import { createEmptyState } from "@/lib/demo/seedData";

const { mockExpilo } = vi.hoisted(() => ({
  mockExpilo: { current: null as unknown },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/context/ExpiloContext", () => ({
  useExpilo: () => mockExpilo.current,
}));

function setStorageEngine(storageEngine: "indexeddb" | "localstorage" | "memory") {
  mockExpilo.current = {
    mode: "workspace",
    state: createEmptyState(),
    loading: false,
    storageEngine,
    simulatedClockOffsetHours: 0,
    switchMode: vi.fn(),
    resetDemo: vi.fn(),
    markNotificationRead: vi.fn(),
    markAllNotificationsRead: vi.fn(),
    dismissNotification: vi.fn(),
    advanceSimulatedClock: vi.fn(),
    resetSimulatedClock: vi.fn(),
  };
}

describe("Safety & Status UI Components", () => {
  it("never renders 'Safe to Consume' for verified medicines", () => {
    const { container } = render(<MedicineStatusBadge status="date_verified" />);
    expect(container.textContent).toContain("Date Verified");
    expect(container.textContent).not.toMatch(/safe to consume/i);
  });

  it("renders safety disclaimer covering storage, pharmacist advice, and disposal guidance", () => {
    render(<SafetyDisclaimer />);
    expect(screen.getByRole("note", { name: /medicine safety disclaimer/i })).toBeInTheDocument();
    expect(screen.getByText(/improper storage/i)).toBeInTheDocument();
    expect(screen.getByText(/consult a pharmacist/i)).toBeInTheDocument();
    expect(screen.getByText(/local pharmacy take-back/i)).toBeInTheDocument();
  });

  it("shows a prominent alert when storage falls back to memory-only", () => {
    setStorageEngine("memory");
    render(
      <AppShell>
        <div>content</div>
      </AppShell>
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/changes are not being saved/i);
    expect(screen.getByRole("alert")).toHaveTextContent(/lost when you reload or close this tab/i);
  });

  it("shows a limited-storage notice for localStorage fallback", () => {
    setStorageEngine("localstorage");
    render(
      <AppShell>
        <div>content</div>
      </AppShell>
    );
    expect(screen.getByRole("status")).toHaveTextContent(/limited storage mode/i);
    expect(screen.getByRole("status")).toHaveTextContent(/localStorage/i);
  });

  it("does not show degraded storage banners when IndexedDB is active", () => {
    setStorageEngine("indexeddb");
    render(
      <AppShell>
        <div>content</div>
      </AppShell>
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
