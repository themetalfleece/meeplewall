/**
 * Stops the router's own announcer from speaking, which may name the page the visitor left
 * (`TitleKeeper`). It makes its element as the app starts and offers no way to turn it off, so the
 * element stops being a live region. With no such element there is nothing to stop.
 */
export function silenceRouterAnnouncer(): void {
  const announcer = document.querySelector("next-route-announcer")?.shadowRoot
    ?.firstElementChild;
  announcer?.removeAttribute("role");
  announcer?.setAttribute("aria-live", "off");
}
