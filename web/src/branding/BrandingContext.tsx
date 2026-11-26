import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import * as api from "../api/client";
import type { Branding } from "../types";

const FALLBACK: Branding = {
  companyName: "SistemaTickets",
  logoUrl: null,
  logoMime: null,
};

interface BrandingContextValue {
  branding: Branding;
  refreshBranding: () => Promise<void>;
}

const BrandingContext = createContext<BrandingContextValue | undefined>(undefined);

export function BrandingProvider({ children }: { children: ReactNode }) {
  const [branding, setBranding] = useState<Branding>(FALLBACK);

  const refreshBranding = useCallback(async () => {
    try {
      setBranding(await api.getBranding());
    } catch {
      // Branding is cosmetic; keep the fallback when the API is unreachable.
    }
  }, []);

  useEffect(() => {
    void refreshBranding();
  }, [refreshBranding]);

  useEffect(() => {
    document.title = branding.companyName;
    const link =
      document.querySelector<HTMLLinkElement>('link[rel="icon"]') ??
      document.head.appendChild(document.createElement("link"));
    link.rel = "icon";
    link.href = branding.logoUrl ?? "/favicon.svg";
    link.type = branding.logoUrl ? (branding.logoMime ?? "image/png") : "image/svg+xml";
  }, [branding]);

  const value = useMemo(() => ({ branding, refreshBranding }), [branding, refreshBranding]);
  return <BrandingContext.Provider value={value}>{children}</BrandingContext.Provider>;
}

export function useBranding(): BrandingContextValue {
  const context = useContext(BrandingContext);
  if (!context) throw new Error("useBranding must be used inside BrandingProvider");
  return context;
}
