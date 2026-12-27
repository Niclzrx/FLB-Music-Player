import { TrackType } from '@/types';
import { isMobileApp, ipcRenderer } from '@/platform/ipc';
import { updateMobileMediaNotification } from '@/platform/mobile-ipc';

/**
 * The Windows widgets (Rainmeter, notch overlays, the media flyout, the media
 * keys) read the System Media Transport Controls, which this Electron version
 * cannot publish properly. The main process runs a small native helper for
 * that, and this is the renderer half: it pushes the track, the cover and the
 * position to it, and receives the transport buttons back.
 */

/**
 * Sources that do not play through an <audio> element (the YouTube iframe of
 * Meld) carry their own clock, so they hand it over here instead of leaving
 * the resync to read a position that would be stale by the time it arrives.
 */
export interface MediaInfoContext {
  position?: number;
  duration?: number;
  /** Read the live position, called again on every resync. */
  readPosition?: () => { position: number; duration: number };
}

/**
 * Whether the <audio> element is already playing the given track. The element
 * keeps the previous file for a moment after a new track is set, and its clock
 * would then push the wrong position to the widgets.
 */
function audioMatchesTrack(trackInfo?: TrackType | null): boolean {
  if (!trackInfo) return false;
  const location = trackInfo.fileLocation || '';
  // Streams and sources without an address cannot be compared.
  if (!location) return true;
  const audio = document.querySelector('audio') as HTMLAudioElement | null;
  if (!audio) return false;
  let src = audio.currentSrc || audio.src || '';
  if (!src) return false;
  try {
    src = decodeURIComponent(src);
  } catch (error) {
    // Keep the raw address when it is not a valid encoded one.
  }
  const normalize = (value: string) => value.replace(/\\/g, '/').toLowerCase();
  return normalize(src).indexOf(normalize(location)) !== -1;
}

/** Position and duration of whatever is playing right now. */
function playbackPosition(
  context?: MediaInfoContext,
  trackInfo?: TrackType | null
): {
  position: number;
  duration: number;
} {
  if (context && typeof context.readPosition === 'function') {
    try {
      const read = context.readPosition();
      if (read && Number.isFinite(read.position)) {
        return { position: read.position, duration: Number(read.duration) || 0 };
      }
    } catch (error) {
      // The source went away between two ticks; fall through to its last
      // known position.
    }
  }
  if (
    context &&
    (Number.isFinite(context.position) || Number.isFinite(context.duration))
  ) {
    return {
      position: Number(context.position) || 0,
      duration: Number(context.duration) || 0,
    };
  }
  const audio = document.querySelector('audio') as HTMLAudioElement | null;
  if (!audio || !audioMatchesTrack(trackInfo)) {
    return { position: 0, duration: 0 };
  }
  const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
  return { position: audio.currentTime || 0, duration };
}

function pushToWindowsWidgets(
  trackInfo: TrackType | null,
  playing: boolean,
  context?: MediaInfoContext
): void {
  if (isMobileApp) return;
  try {
    if (!trackInfo) {
      ipcRenderer.send('smtcClear');
      return;
    }
    const { position, duration } = playbackPosition(context, trackInfo);
    // The element has no duration yet the moment a new track is set, so the
    // length of the track itself fills in until it can be read from there.
    const trackDuration = Number(trackInfo.duration) || 0;
    ipcRenderer.send('smtcUpdate', {
      title: trackInfo.defaultTitle || trackInfo.title || '',
      artist: trackInfo.defaultArtist || trackInfo.artist || '',
      album: trackInfo.album || '',
      artwork: trackInfo.albumArt || '',
      position,
      duration: duration || trackDuration,
      playing,
    });
  } catch (error) {
    // No main process listening (plain browser): nothing to publish to.
  }
}

/**
 * The helper advances the position on its own while playing, so it only needs
 * a fresh value when the track, the play state or the seek changes. The slow
 * resync keeps its clock from drifting away from the real playback.
 */
let resyncTimer: ReturnType<typeof setInterval> | null = null;
let lastTrack: TrackType | null = null;
let lastPlaying = false;
let lastContext: MediaInfoContext | null = null;

function startResync(): void {
  if (resyncTimer || isMobileApp) return;
  resyncTimer = setInterval(() => {
    if (lastPlaying && lastTrack) {
      pushToWindowsWidgets(lastTrack, true, lastContext || undefined);
    }
  }, 10000);
}

let hookedAudio: HTMLMediaElement | null = null;
function hookSeekEvents(): void {
  if (isMobileApp) return;
  const audio = document.querySelector('audio');
  // The pane is mounted and destroyed with the track, so the element is
  // watched again whenever a new one takes its place.
  if (!audio || audio === hookedAudio) return;
  if (hookedAudio) hookedAudio.removeEventListener('seeked', pushCurrentToWindowsWidgets);
  hookedAudio = audio;
  // A seek made in the app has to reach the Windows seek bar.
  audio.addEventListener('seeked', pushCurrentToWindowsWidgets);
}

function pushCurrentToWindowsWidgets(): void {
  if (lastTrack) pushToWindowsWidgets(lastTrack, lastPlaying, lastContext || undefined);
}

export function updateMediaInfo (
  trackInfo: TrackType | null,
  playing = true,
  context?: MediaInfoContext
) {
  lastTrack = trackInfo;
  lastPlaying = !!playing;
  lastContext = context || null;
  pushToWindowsWidgets(trackInfo, playing, context);
  startResync();
  hookSeekEvents();

  if (!trackInfo) {
    // Nothing is playing: the Android notification has to go away too.
    if (isMobileApp) updateMobileMediaNotification(null, false);
    return;
  }
  const window_ = window as any;
  if (window_.navigator.mediaSession && window_.MediaMetadata) {
    const cover = trackInfo.albumArt || '';
    const artwork = /^(data:image\/|https?:\/\/|blob:)/i.test(cover)
      ? [{ src: cover, sizes: '512x512', type: cover.startsWith('data:image/png') ? 'image/png' : 'image/jpeg' }]
      : undefined;
    window_.navigator.mediaSession.metadata = new window_.MediaMetadata({
      title: trackInfo.defaultTitle,
      artist: trackInfo.defaultArtist,
      album: trackInfo.album,
      artwork
    }) as any;
    try {
      window_.navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
    } catch (error) {
      // Older WebViews expose the metadata but not the playback state.
    }
  }
  if (isMobileApp) updateMobileMediaNotification(trackInfo, playing, context);
}
