"use client";

import { useEffect, useRef } from "react";
import type { ThemeConfig } from "@/lib/types";

export interface LiveSessionInfo {
  user: {
    id: string;
    email: string;
    displayName: string | null;
    emailVerified: boolean;
  } | null;
  accessToken: string | null;
}

interface Props {
  projectKey: string;
  themeOverride?: Partial<ThemeConfig>;
  view?: "signin" | "signup" | "otp" | "reset";
  onSessionChange?: (session: LiveSessionInfo) => void;
  onClientReady?: (client: unknown) => void;
}

type MountHandle = ReturnType<ReturnType<Window["LeafAuth"]["init"]>["mount"]>;

let sdkScriptPromise: Promise<void> | null = null;

function loadLeafAuthScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.LeafAuth) return Promise.resolve();
  if (!sdkScriptPromise) {
    sdkScriptPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-leafauth-sdk="true"]');
      if (existing) {
        existing.addEventListener("load", () => resolve());
        existing.addEventListener("error", () => reject(new Error("Failed to load LeafAuth SDK")));
        return;
      }
      const script = document.createElement("script");
      script.src = "/v1/leafauth.js";
      script.async = true;
      script.setAttribute("data-leafauth-sdk", "true");
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Failed to load LeafAuth SDK"));
      document.head.appendChild(script);
    });
  }
  return sdkScriptPromise;
}

export function LeafAuthWidgetPreview({
  projectKey,
  themeOverride,
  view = "signin",
  onSessionChange,
  onClientReady,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<MountHandle | null>(null);

  const onSessionRef = useRef(onSessionChange);
  onSessionRef.current = onSessionChange;
  const onClientRef = useRef(onClientReady);
  onClientRef.current = onClientReady;
  const themeRef = useRef(themeOverride);
  themeRef.current = themeOverride;

  useEffect(() => {
    let active = true;
    let unsub: (() => void) | null = null;

    loadLeafAuthScript().then(() => {
      if (!active || !containerRef.current || !window.LeafAuth) return;
      const client = window.LeafAuth.init({
        projectKey,
        baseUrl: window.location.origin,
        theme: themeRef.current,
      });
      onClientRef.current?.(client);

      unsub = client.onAuthStateChange((state) => {
        onSessionRef.current?.({
          user: state.user,
          accessToken: state.accessToken,
        });
      });

      handleRef.current = client.mount(containerRef.current, {
        view,
        theme: themeRef.current,
      });
    });

    return () => {
      active = false;
      unsub?.();
      handleRef.current?.unmount();
      handleRef.current = null;
    };
  }, [projectKey, view]);

  useEffect(() => {
    if (handleRef.current && themeOverride) {
      handleRef.current.setTheme(themeOverride);
    }
  }, [themeOverride]);

  return <div ref={containerRef} style={{ width: "100%" }} />;
}
