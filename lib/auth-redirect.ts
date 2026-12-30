"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import type { Lang } from "./types";
import { useVault } from "./vault";

/**
 * Pages that need an unlocked account send the person to the full-page sign-in
 * screen instead of showing a sign-in prompt inside the app layout.
 * `guestOk` keeps signed-out visitors on the page (Home has a guest welcome).
 * Returns true while the redirect is pending, so the page can render nothing.
 */
export function useAuthRedirect(lang: Lang, next: string, guestOk = false): boolean {
  const vault = useVault();
  const router = useRouter();
  const go = vault.status === "locked" || (!guestOk && vault.status === "signedOut");
  useEffect(() => {
    if (go) router.replace(`/${lang}/account?next=${next}`);
  }, [go, lang, next, router]);
  return go;
}
