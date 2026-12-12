// Media Session API type declarations
declare global {
  interface Navigator {
    mediaSession?: MediaSession;
  }
  interface MediaSession {
    setActionHandler(action: string, handler: () => void): void;
    metadata: MediaMetadata | null;
    playbackState: string;
  }
  interface MediaMetadata {
    title: string;
    artist: string;
    album: string;
    artwork: MediaImage[];
  }
  interface MediaImage {
    src: string;
    sizes: string;
    type: string;
  }
  interface MediaMetadataConstructor {
    new (init: MediaMetadataInit): MediaMetadata;
  }
  interface MediaMetadataInit {
    title?: string;
    artist?: string;
    album?: string;
    artwork?: MediaImage[];
  }
  declare var MediaMetadata: MediaMetadataConstructor;
}

export {}
