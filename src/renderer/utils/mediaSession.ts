/**
 * Media Session API - permite que o FLB apareça nos widgets de player
 * musical do sistema (lock screen, notificação, Android Media Style, etc).
 * Só é executado no renderer (navegador/Electron).
 */

export function initMediaSession() {
  const mediaSession = 'mediaSession' in navigator ? (navigator as any).mediaSession : null;
  if (!mediaSession) return null;

  const updateMetadata = (track: any) => {
    if (!track) return;

    const artwork: any[] = [];
    if (track.albumArt) {
      artwork.push({ src: track.albumArt, sizes: '512x512', type: 'image/*' });
      artwork.push({ src: track.albumArt, sizes: '256x256', type: 'image/*' });
    }

    mediaSession.metadata = new (window as any).MediaMetadata({
      title: track.defaultTitle || track.title || track.fileName || '',
      artist: track.defaultArtist || track.artist || 'Unknown Artist',
      album: track.album || '',
      artwork,
    });
  };

  mediaSession.setActionHandler('play', () => {
    const audio = document.querySelector('audio') as HTMLAudioElement | null;
    if (audio) {
      if (audio.paused) audio.play();
    }
    window.dispatchEvent(new CustomEvent('media-session-play'));
  });

  mediaSession.setActionHandler('pause', () => {
    const audio = document.querySelector('audio') as HTMLAudioElement | null;
    if (audio) {
      if (!audio.paused) audio.pause();
    }
    window.dispatchEvent(new CustomEvent('media-session-pause'));
  });

  mediaSession.setActionHandler('previoustrack', () => {
    window.dispatchEvent(new CustomEvent('media-session-prev'));
  });

  mediaSession.setActionHandler('nexttrack', () => {
    window.dispatchEvent(new CustomEvent('media-session-next'));
  });

  mediaSession.setActionHandler('stop', () => {
    const audio = document.querySelector('audio') as HTMLAudioElement | null;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    window.dispatchEvent(new CustomEvent('media-session-stop'));
  });

  return { updateMetadata };
}
