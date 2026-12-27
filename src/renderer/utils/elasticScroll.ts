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
// A sideways drag only turns into a page change past this distance (or a
// quarter of the screen), so a short flick leaves the page where it was.
const SWIPE_MIN_DISTANCE = 60;
const SWIPE_MIN_RATIO = 0.28;

let activeEl: HTMLElement | null = null;
let pull = 0;
let settleTimer: number | null = null;
let touchStartX = 0;
let touchStartY = 0;
let touchAxis: "none" | "x" | "y" = "none";
// Gestures that start on an element marked with [data-drag-lock]
// (notifications, pull-to-close handles) belong to that element only.
let touchLocked = false;
// Sideways swipe being reported to the page track, and whether the gesture is
// refused altogether because it belongs to an inner horizontal scroller.
let swipeActive = false;
let swipeBlocked = false;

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

/**
 * An inner element that scrolls sideways (the tab strip, a carousel) owns the
 * horizontal gesture: the page must not slide along with it.
 */
function findHorizontallyScrollable(target: EventTarget | null): HTMLElement | null {
  let el = target as HTMLElement | null;
  while (el && el !== document.body) {
    const style = window.getComputedStyle(el);
    if (
      (style.overflowX === "auto" || style.overflowX === "scroll") &&
      el.scrollWidth > el.clientWidth + 1
    ) {
      return el;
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
  swipeActive = false;
  swipeBlocked = false;
  const target = e.target as HTMLElement | null;
  touchLocked = !!(
    target &&
    typeof target.closest === "function" &&
    target.closest("[data-drag-lock]")
  );
  // The pages next to the current one are built now, while the finger is still
  // down, so the first sideways drag only has to move them instead of waiting
  // for a tab to mount halfway through the gesture.
  if (!touchLocked && mainTabContext()) {
    dispatchSwipe("flb-tab-drag-start", {});
  }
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

  if (touchAxis === "x") {
    // The page track follows the finger for as long as the gesture lasts, so
    // letting go only has to decide whether the new page stays.
    if (!swipeActive && !swipeBlocked && !canSwipePages(e.target)) {
      swipeBlocked = true;
    }
    if (!swipeActive && !swipeBlocked) {
      swipeActive = true;
    }
    if (swipeActive) dispatchSwipe("flb-tab-drag", { dx });
    return;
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
  if (touchAxis === "x" && swipeActive) {
    const touch = e.changedTouches[0];
    const dx = touch ? touch.clientX - touchStartX : 0;
    const width = window.innerWidth || document.documentElement.clientWidth;
    const direction: 1 | -1 = dx < 0 ? 1 : -1;
    const context = mainTabContext();
    const hasTarget = !!context && !!MAIN_TABS[context.index + direction];
    const commit =
      hasTarget &&
      (Math.abs(dx) >= SWIPE_MIN_DISTANCE ||
        Math.abs(dx) >= width * SWIPE_MIN_RATIO);
    // The track settles first and the page changes right after. Both happen
    // inside this same task, so Vue paints them as one movement instead of
    // springing back to the old page and only then sliding forward.
    dispatchSwipe("flb-tab-drag-end", { dx, commit });
    if (commit && context) switchMainTab(context, direction);
  }
  touchAxis = "none";
  swipeActive = false;
  swipeBlocked = false;
  if (activeEl) settle(activeEl);
}

/** The gesture was interrupted: the page goes back to where it was. */
function onTouchCancel() {
  if (swipeActive) dispatchSwipe("flb-tab-drag-end", { dx: 0, commit: false });
  touchAxis = "none";
  swipeActive = false;
  swipeBlocked = false;
  if (activeEl) settle(activeEl);
}

function dispatchSwipe(
  type: "flb-tab-drag-start" | "flb-tab-drag" | "flb-tab-drag-end",
  detail: Record<string, unknown>
) {
  window.dispatchEvent(new CustomEvent(type, { detail }));
}

export const MAIN_TABS = [
  { name: "Home", path: "/" },
  { name: "Tracks", path: "/Tracks" },
  { name: "Recents", path: "/Recents" },
  { name: "Playlists", path: "/Playlists" },
  { name: "Artists", path: "/Artists" },
  { name: "Albums", path: "/Albums" },
  { name: "Folders", path: "/Folders" },
];

interface MainTabContext {
  vm: any;
  /** Position of the page that is on screen right now, from the route. */
  index: number;
}

/**
 * The app instance and the tab being shown, or null when a sideways drag must
 * not move anything: the settings panel, another section (party, Meld, ...) or
 * a route that is not one of the main tabs.
 */
function mainTabContext(): MainTabContext | null {
  const app = document.getElementById("app");
  const vm: any = app && (app as any).__vue__;
  if (!vm || !vm.$store || !vm.$router) return null;
  const ui = vm.$store.state.UIController.UIProperties;
  if (ui.showSettings || ui.currentPage !== "My Music") return null;
  const path = (vm.$route && vm.$route.path ? vm.$route.path : "").toLowerCase();
  const index = MAIN_TABS.findIndex((tab) => tab.path.toLowerCase() === path);
  if (index === -1) return null;
  return { vm, index };
}

/**
 * Whether this sideways drag is allowed to move the page: there has to be a
 * neighbour to go to, and the gesture must not have started inside something
 * that scrolls sideways on its own (the tab strip, a carousel).
 */
function canSwipePages(target: EventTarget | null): boolean {
  const context = mainTabContext();
  if (!context) return false;
  const { index } = context;
  if (!MAIN_TABS[index - 1] && !MAIN_TABS[index + 1]) return false;
  return !findHorizontallyScrollable(target);
}

function switchMainTab(context: MainTabContext, direction: 1 | -1) {
  const next = MAIN_TABS[context.index + direction];
  if (!next) return;
  context.vm.$router.push(next.path).catch(() => {});
  context.vm.$store.commit("UIcontrollerSetPropertyValue", {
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
  // Without this the track could be left mid-drag if the browser takes the
  // gesture away (a notification, an incoming call, ...).
  window.addEventListener("touchcancel", onTouchCancel, { passive: true });
}
