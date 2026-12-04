import { registerSW } from "virtual:pwa-register";

export type PwaUpdateHandler = (reload: () => void) => void;

/** Regista o service worker. Chama `onNeedRefresh` quando há build novo. */
export function setupPwa(onNeedRefresh?: PwaUpdateHandler) {
  if (typeof window === "undefined") return;

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      onNeedRefresh?.(() => {
        void updateSW(true);
      });
    },
    onOfflineReady() {
      /* shell em cache — silencioso */
    },
  });
}
