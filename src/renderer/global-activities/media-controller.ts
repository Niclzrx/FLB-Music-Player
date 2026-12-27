/**
 * Who answers the transport buttons right now.
 *
 * The Windows widgets (through the native SMTC helper), the Android media
 * notification and the system media session all send the same handful of
 * actions, and they have to reach whichever player is actually audible: the
 * local one most of the time, the YouTube player of Meld while a Meld track
 * is loaded. Instead of every sender knowing about every player, the local
 * player registers itself as the default answer and a view takes over simply
 * by returning false while it does not own the session.
 */

export type MediaAction =
  | "play"
  | "pause"
  | "toggle"
  | "next"
  | "previous"
  | "stop"
  | "seek";

/**
 * Returning false means "this is not mine, let the next handler answer";
 * anything else (including undefined) means the action was taken.
 */
export type MediaActionHandler = (
  action: MediaAction,
  position?: number
) => boolean | void;

let defaultHandler: MediaActionHandler | null = null;
let overrideHandler: MediaActionHandler | null = null;

/** The local player. It stays registered for the whole life of the app. */
export function setDefaultMediaActionHandler(
  handler: MediaActionHandler | null
): () => void {
  defaultHandler = handler;
  return () => {
    if (defaultHandler === handler) defaultHandler = null;
  };
}

/** A player that temporarily owns the session, Meld for instance. */
export function setMediaActionOverride(
  handler: MediaActionHandler | null
): () => void {
  overrideHandler = handler;
  return () => {
    if (overrideHandler === handler) overrideHandler = null;
  };
}

/** Hands an action to the player that owns the session. */
export function dispatchMediaAction(
  action: MediaAction,
  position?: number
): boolean {
  if (overrideHandler && overrideHandler(action, position) !== false) {
    return true;
  }
  if (defaultHandler) {
    defaultHandler(action, position);
    return true;
  }
  return false;
}
