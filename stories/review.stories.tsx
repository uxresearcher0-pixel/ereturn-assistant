import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ReviewView } from "@/components/app/review-view";
import * as C from "@/lib/crypto";
import type { Snapshot } from "@/lib/review";
import { withApp } from "./providers";

const meta: Meta = { title: "App/Client review page", decorators: [withApp], parameters: { layout: "fullscreen" } };
export default meta;

/** Serves an encrypted synthetic draft the way the server would, and puts its key in the #fragment. */
function serve(state: "open" | "answered" | "missing") {
  return async () => {
    const key = C.newDataKey();
    const snap: Snapshot = { v: 1, name: "Test Taxpayer One", tin: "123412341234", ay: "2026-2027", answers: {}, sentAt: "2026-12-28T10:00:00Z" };
    const enc = await C.encryptJson(key, snap);
    const real = window.fetch;
    window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/review")) {
        if (state === "missing") return new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
        return new Response(JSON.stringify({ ...enc, expiresAt: "2099-01-11T10:00:00Z", decision: state === "answered" ? "approved" : null, decidedAt: state === "answered" ? "2026-12-29T09:00:00Z" : null }));
      }
      if (url.endsWith("/api/review/decide")) return new Response(JSON.stringify({ ok: true }));
      return real(input, init);
    }) as typeof fetch;
    history.replaceState(null, "", `${location.pathname}${location.search}#t=${C.randomToken()}&k=${C.b64.to(key)}`);
    return () => {
      window.fetch = real;
      history.replaceState(null, "", location.pathname + location.search);
    };
  };
}

export const Open: StoryObj = { beforeEach: serve("open"), render: (_a, { globals }) => <ReviewView lang={globals.lang} /> };
export const Bangla: StoryObj = { beforeEach: serve("open"), render: () => <ReviewView lang="bn" />, globals: { lang: "bn" } };
export const AlreadyAnswered: StoryObj = { beforeEach: serve("answered"), render: (_a, { globals }) => <ReviewView lang={globals.lang} /> };
export const LinkNotWorking: StoryObj = { beforeEach: serve("missing"), render: (_a, { globals }) => <ReviewView lang={globals.lang} /> };
