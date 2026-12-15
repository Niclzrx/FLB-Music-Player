<template>
  <div
    :id="index"
    :class="[
      isCurrentlyPlaying ? 'playingTrack' : '',
      isSelected ? 'bulkSelected' : '',
      'TrackCard'
    ]"
    @contextmenu="showOptions($event)"
    @click="playTrack"
  >
    <div
      class="fxSelectBt"
      @click.stop="bulkSelectTrack($event)"
    />
    <div class="info">
      <img
        class="cover"
        :src="trackInfo.albumArt ? toFileUrl(trackInfo.albumArt) : defaultCover"
        alt=""
        loading="lazy"
      />
      <div class="textCol">
        <p class="trackTitle text-small-1">
          {{ trackInfo.defaultTitle }}
        </p>
        <p
          class="artist weight300 fade_to_8 text-small-1 linkText"
          :title="t('track.goToArtist')"
          @click.stop="goToArtist"
        >
          {{ trackInfo.defaultArtist }}
        </p>
      </div>
      <p
        class="album queue weight300 fade_to_8 text-small-1 linkText"
        :title="t('track.goToAlbum')"
        @click.stop="goToAlbum"
      >
        {{ trackInfo.album }}
      </p>
      <p class="duration weight300 fade_to_8 text-small-1">
        {{ trackInfo.formattedLength }}
      </p>
    </div>
  </div>
</template>
<script>
import { mapMutations, mapActions } from 'vuex';

export default {
  name: 'TrackCard',

  data() {
    return {
      track: null
    };
  },
  computed: {
    defaultCover() {
      return require('@img/flbdefault-cover.png');
    },
    isCurrentlyPlaying() {
      return (
        this.$store.state.PlaybackManger.playingTrackInfo.track
        && this.$store.state.PlaybackManger.playingTrackInfo.track.fileLocation
          === this.trackInfo.fileLocation
      );
    },
    isSelected() {
      return (
        this.$store.state.TrackSelector.selectedTracks.findIndex(
          track => track.fileLocation === this.trackInfo.fileLocation
        ) !== -1
      );
    }
  },
  methods: {
    ...mapMutations([
      'setPlayingTrack',
      'addToSelectedTracks',
      'UIcontrollerToggleProperty',
      'clearSelectedTracks',
      'selectGroup',
      'deSelectGroup'
    ]),
    ...mapActions(['findAndGoToArtist']),
    showOptions(e) {
      e.preventDefault();
      document.querySelector('#tabsArea').classList.remove('multiSelectMode');
      const cordinates = {
        x: e.clientX + 5,
        y: e.clientY
      };
      if (cordinates.y > 500) cordinates.y = 500;
      const trackOptions = document.querySelector('.trackOptions');
      trackOptions.style.height = `0px`;
      trackOptions.style.top = `${cordinates.y}px`;
      trackOptions.style.left = `${cordinates.x}px`;
      setTimeout(() => {
        trackOptions.style.height = `225px`;
      }, 100);
      this.clearSelectedTracks();
      this.addToSelectedTracks(this.trackInfo);
    },
    playTrack() {
      if (document.querySelector('audio')) {
        document.querySelector('audio').muted = false;
      }
      this.setPlayingTrack({ track: this.trackInfo, index: this.index });
    },
    goToArtist() {
      const artist = this.trackInfo.defaultArtist || this.trackInfo.artist;
      if (!artist || artist.toLowerCase() === 'unknown') return;
      this.clearSelectedTracks();
      this.deSelectGroup();
      document.querySelector('#Artists').click();
      this.findAndGoToArtist(artist);
    },
    goToAlbum() {
      const albumName = this.trackInfo.album;
      if (!albumName) return;
      const albums = this.$store.state.TabsManager.tabsData.albums || [];
      const album = albums.find(
        a => a.name === albumName
          && (!this.trackInfo.artist
            || a.artist === this.trackInfo.artist
            || a.tracks[0].artist === this.trackInfo.artist)
      ) || albums.find(a => a.name === albumName);
      if (!album) return;
      this.clearSelectedTracks();
      this.deSelectGroup();
      document.querySelector('#Albums').click();
      this.selectGroup(album);
    },
    bulkSelectTrack() {
      this.addToSelectedTracks(this.trackInfo);
    }
  },
  props: {
    // track: Object,
    // trackIndex: Number,
    // playlistIndex: Number,
    index: {
      // index of current item
      type: Number
    },
    trackInfo: {
      type: Object
    }
  }
};
</script>

<style lang="scss">
.multiSelectMode {
  .TrackCard {
    margin-left: 30px;
    .fxSelectBt {
      display: block;
    }
  }
  .TrackCard:hover {
    cursor: default;
    .cover {
      transform: scale(0.9) translate(0px, 0px);
      box-shadow: -4px 4px 15px rgba(0, 0, 0, 0.712);
    }
    .fxSelectBt {
      border: 2px solid#ffffff;
      cursor: pointer;
    }
  }
}
.bulkSelected {
  .fxSelectBt {
    border: 1px solid#ffffff !important;
    background: var(--accentColor) !important;
  }
}

.playingTrack {
  background: rgba(255, 255, 255, 0.137);
  border-radius: 20px;
  margin-top: 5px;
  border-bottom: none !important;
  position: relative;
  .album {
    margin-right: 15px;
  }
  &::before {
    // the cover now sits on the left edge; the accent bar would cover it
    display: none;
  }
  &::after {
    transform: translateY(-50%) scale(1) !important;
  }
}
.TrackCard {
  position: relative;
  border-bottom: 1px solid rgba(255, 255, 255, 0.356);
  color: white;
  cursor: pointer;
  padding-left: 0px;
  padding: 5px;
  transition: 0.2s ease;
  &::before {
    position: absolute;
    content: '';
    left: 5px;
    width: 20px;
    height: 70%;
    top: 50%;
    transform: translateY(-50%) scale(0);
    background: var(--accentColor);
    border-radius: 10px;
    transition: none;
  }
  &::after {
    position: absolute;
    content: '';
    right: 5px;
    width: 20px;
    height: 70%;
    top: 50%;
    transform: translateY(-50%) scale(0);
    background: var(--accentColor);
    border-radius: 10px;
    transition: none;
  }
  .fxSelectBt {
    position: absolute;
    top: 50%;
    left: -28px;
    transform: translateY(-50%);
    z-index: 4;
    background: rgba(0, 0, 0, 0.466);
    border: 1px solid rgba(255, 255, 255, 0.452);
    width: 20px;
    height: 20px;
    display: none;
  }
  .cover {
    width: 40px;
    height: 40px;
    object-fit: cover;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    transition: 0.2s ease;
    justify-self: center;
    align-self: center;
    flex-shrink: 0;
    background: rgba(0, 0, 0, 0.3);
  }
  .trackTitle {
    font-family: inherit;
    opacity: 1;
  }
  .textCol {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
    text-align: left;
    justify-content: center;
    align-items: stretch;
    // p { align-self: center } would center the lines horizontally inside this
    // column-flex; the text must hug the left, right next to the cover. It
    // hugs the text too, so only the words themselves are a click target.
    p {
      align-self: flex-start;
      max-width: 100%;
      text-align: left;
    }
  }
  .linkText {
    cursor: pointer;
    transition: color 0.15s ease, opacity 0.15s ease;
    border-radius: 4px;
  }
  // The album sits in its own grid cell: keep the box around the words only,
  // so clicking the empty part of the cell plays the track instead.
  .album.linkText {
    width: fit-content;
    max-width: 100%;
    justify-self: start;
  }
  .linkText:hover {
    // theme hue by default, the dynamic accent (music) overrides it
    color: var(--linkColor, var(--accentColor));
    opacity: 1 !important;
    text-decoration: underline;
  }

  p {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    align-self: center;
  }
  .info {
    width: 100%;
    display: grid;
    grid-template-columns: auto minmax(0, 3fr) minmax(0, 1fr) minmax(0, 0.5fr);
    gap: 8px;
    justify-content: center;
    align-items: center;
  }
  .delIcon {
    position: absolute;
    top: 50%;
    right: 0;
    background: crimson;
    width: 30px;
    padding: 5px;
    transform-origin: center;
    transform: translateX(50%) translateY(-50%) scale(0);
    border-radius: 50%;
    transition: 0.4s ease;
    cursor: pointer;
    z-index: 4;
    display: none;
  }
  .delIcon:hover {
    transform: translateX(50%) translateY(-50%) scale(1.2) !important;
  }
  .unQueueIcon {
    position: absolute;
    top: 50%;
    right: 0;
    background: crimson;
    width: 30px;
    padding: 5px;
    transform-origin: center;
    transform: translateX(50%) translateY(-50%) scale(0);
    border-radius: 50%;
    transition: 0.4s ease;
    cursor: pointer;
    z-index: 4;
  }
  .dateAdded {
    display: none;
  }
}
.TrackCard:hover {
  background: rgba(255, 255, 255, 0.144);
  .delIcon {
    transform: translateX(50%) translateY(-50%) scale(1);
  }
}
@media (max-width: 900px) {
  .TrackCard {
    .info {
      grid-template-columns: auto minmax(0, 1fr) auto;
      gap: 8px;
    }
    .album {
      display: none;
    }
    .cover {
      width: 44px;
      height: 44px;
      border-radius: 10px;
    }
    .artist {
      font-size: 0.68rem;
      opacity: 0.7;
    }
    .trackTitle {
      font-size: 0.88rem;
    }
    .duration {
      justify-self: end;
      padding-left: 4px;
    }
  }
}
</style>
