import { useEffect, type RefObject } from "react";

/**
 * Telemóvel: o painel do assistente ocupa só a área visível (visualViewport),
 * para o cabeçalho e o campo de escrita ficarem sempre à vista com o teclado aberto.
 */
export function useAssistantSheet(ref: RefObject<HTMLElement>, open: boolean) {
  // Prende a página por trás: sem isto o teclado empurra-a e o cabeçalho sai do ecrã.
  useEffect(() => {
    if (!open || !window.matchMedia("(max-width: 639px)").matches) return;
    const { style } = document.body;
    const prev = { position: style.position, top: style.top, width: style.width };
    const y = window.scrollY;
    style.position = "fixed";
    style.top = `${-y}px`;
    style.width = "100%";
    return () => {
      Object.assign(style, prev);
      window.scrollTo(0, y);
    };
  }, [open]);

  useEffect(() => {
    const el = ref.current;
    const vv = window.visualViewport;
    if (!open || !el || !vv) return;
    const timers = new Set<number>();

    function sync() {
      if (!el || !vv) return;
      el.style.setProperty("--assistente-vvh", `${vv.height}px`);
      // O painel já cabe acima do teclado: desfaz o empurrão do navegador (excepto com zoom).
      // No iPhone o empurrão pode vir em offsetTop ou no scroll da página.
      const pushed = vv.offsetTop > 0 || (document.body.style.position === "fixed" && window.scrollY > 0);
      if (pushed && vv.scale <= 1.01) window.scrollTo(0, 0);
      el.style.setProperty("--assistente-vv-top", `${Math.max(0, vv.offsetTop)}px`);
    }

    // O iOS só dá as medidas finais quando a animação do teclado acaba.
    function onFocus() {
      for (const ms of [120, 350, 700]) {
        const id = window.setTimeout(() => {
          timers.delete(id);
          sync();
        }, ms);
        timers.add(id);
      }
    }

    // Foca sem deixar o Safari rolar a página até ao campo.
    function onTouchEnd(e: TouchEvent) {
      const t = e.target;
      if (!(t instanceof HTMLInputElement) || !t.classList.contains("assistente-composer-input")) return;
      if (t.disabled || document.activeElement === t || !e.cancelable) return;
      e.preventDefault();
      t.focus({ preventScroll: true });
    }

    sync();
    el.addEventListener("touchend", onTouchEnd);
    vv.addEventListener("resize", sync);
    vv.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);
    el.addEventListener("focusin", onFocus);
    el.addEventListener("focusout", onFocus);
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      el.removeEventListener("touchend", onTouchEnd);
      vv.removeEventListener("resize", sync);
      vv.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
      el.removeEventListener("focusin", onFocus);
      el.removeEventListener("focusout", onFocus);
      el.style.removeProperty("--assistente-vv-top");
      el.style.removeProperty("--assistente-vvh");
    };
  }, [ref, open]);
}
