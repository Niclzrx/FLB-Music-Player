/**
 * Elastic overscroll (rubber band) + mobile swipe-to-change-tab.
 *
 * - When the user scrolls/drags past the top or bottom of a scrollable
 *   container, the content stretches a bit and springs back, so the UI never
 *   looks "stuck".
 * - On touch devices, a horizontal swipe on the main tabs area switches
 *   between the main sessions (Home, Tracks, Recents, ...).
 */

const MAX_PULL = 90; // max stretch in px
const RESISTANCE = 0.35;

let activeEl: HTMLElement | null = null;
let pull = 0;
let settleTimer: number | null = null;
let touchStartX = 0;
let touchStartY = 0;
let touchAxis: "none" | "x" | "y" = "none";
// Gestures that start on an element marked with [data-drag-lock]
// (notifications, pull-to-close handles) belong to that element only.
let touchLocked = false;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function findScrollable(target: EventTarget | null): HTMLElement | null {
  let el = target as HTMLElement | null;
  while (el && el !== document.body) {
    if (el.scrollHeight > el.clientHeight + 1) {
      const style = window.getComputedStyle(el);
      if (style.overflowY === "auto" || style.overflowY === "scroll") {
        return el;
      }
    }
    el = el.parentElement;
  }
  return null;
}

function applyPull(el: HTMLElement, value: number) {
  el.style.transform = value ? `translate3d(0, ${value}px, 0)` : "";
  el.style.willChange = value ? "transform" : "";
}

function settle(el: HTMLElement) {
  if (settleTimer) window.clearTimeout(settleTimer);
  settleTimer = window.setTimeout(() => {
    el.style.transition = "transform 0.45s cubic-bezier(0.22, 1.4, 0.36, 1)";
    applyPull(el, 0);
    pull = 0;
    window.setTimeout(() => {
      el.style.transition = "";
      el.style.willChange = "";
    }, 480);
    settleTimer = null;
  }, 80);
}

function onTouchStart(e: TouchEvent) {
  if (e.touches.length !== 1) return;
  touchStartX = e.touches[0].clientX;
  touchStartY = e.touches[0].clientY;
  touchAxis = "none";
  const target = e.target as HTMLElement | null;
  touchLocked = !!(
    target &&
    typeof target.closest === "function" &&
    target.closest("[data-drag-lock]")
  );
}

function onTouchMove(e: TouchEvent) {
  if (touchLocked || e.touches.length !== 1) return;
  const dx = e.touches[0].clientX - touchStartX;
  const dy = e.touches[0].clientY - touchStartY;

  if (touchAxis === "none") {
    if (Math.abs(dx) > 12 || Math.abs(dy) > 12) {
      touchAxis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    } else {
      return;
    }
  }

  if (touchAxis === "y") {
    const el = findScrollable(e.target);
    if (!el) return;
    const atTop = el.scrollTop <= 0;
    const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
    // Rubber band: keep dragging down past the bottom (or up past the top)
    // and the content stretches, showing there is nothing below.
    if ((atTop && dy > 0) || (atBottom && dy < 0)) {
      if (activeEl && activeEl !== el) applyPull(activeEl, 0);
      activeEl = el;
      if (settleTimer) {
        window.clearTimeout(settleTimer);
        settleTimer = null;
        el.style.transition = "";
      }
      // Finger keeps dragging past the boundary: content follows the finger
      // (down at top, up at bottom) with resistance, then springs back.
      pull = clamp(dy * RESISTANCE, -MAX_PULL, MAX_PULL);
      applyPull(el, pull);
    } else if (activeEl === el && pull !== 0) {
      settle(el);
    }
  }
}

function onTouchEnd(e: TouchEvent) {
  if (touchLocked) {
    touchLocked = false;
    touchAxis = "none";
    return;
  }
  // Horizontal swipe → switch main session (mobile).
  if (touchAxis === "x" && e.changedTouches.length === 1) {
    const dx = e.changedTouches[0].clientX - touchStartX;
    if (Math.abs(dx) > 60) {
      switchMainTab(dx < 0 ? 1 : -1);
    }
  }
  touchAxis = "none";
  if (activeEl) settle(activeEl);
}

const MAIN_TABS = [
  { name: "Home", path: "/" },
  { name: "Tracks", path: "/Tracks" },
  { name: "Recents", path: "/Recents" },
  { name: "Playlists", path: "/Playlists" },
  { name: "Artists", path: "/Artists" },
  { name: "Albums", path: "/Albums" },
  { name: "Folders", path: "/Folders" },
];

function switchMainTab(direction: 1 | -1) {
  const app = document.getElementById("app");
  const vm: any = app && (app as any).__vue__;
  if (!vm) return;
  const store = vm.$store;
  const router = vm.$router;
  if (!store || !router) return;

  // The swipe only navigates between the main music tabs. Anywhere else
  // (settings panel, party page, Meld, ...) a sideways drag must do nothing.
  const ui = store.state.UIController.UIProperties;
  if (ui.showSettings || ui.currentPage !== "My Music") return;
  const path = (vm.$route && vm.$route.path ? vm.$route.path : "").toLowerCase();
  if (!MAIN_TABS.some((tab) => tab.path.toLowerCase() === path)) return;

  const current = ui.currentMainTab;
  const index = MAIN_TABS.findIndex((tab) => tab.name === current);
  if (index === -1) return;
  const next = MAIN_TABS[index + direction];
  if (!next) return;

  // Lets the page area slide instead of hard-cutting to the new tab.
  window.dispatchEvent(new CustomEvent("flb-tab-slide", { detail: direction }));
  router.push(next.path).catch(() => {});
  store.commit("UIcontrollerSetPropertyValue", {
    property: "currentMainTab",
    newValue: next.name,
  });
}

let installed = false;

export function initElasticScroll() {
  if (installed) return;
  installed = true;
  // Touch only: the elastic pull must feel like a finger dragging the page,
  // not like a mouse wheel on desktop.
  window.addEventListener("touchstart", onTouchStart, { passive: true });
  window.addEventListener("touchmove", onTouchMove, { passive: true });
  window.addEventListener("touchend", onTouchEnd, { passive: true });
}
