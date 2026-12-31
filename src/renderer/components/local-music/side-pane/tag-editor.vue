<template>
  <div class="TagEditor widget blurred_bg blur10">
    <div class="widget_header">
      <h1 class="widget_title">{{ t('tagEditor.title') }}</h1>
      <base-button
        icon="x"
        extra-class="widget_close shrink_icon circle shrink8"
        :small="true"
        @click.native="UIcontrollerToggleProperty('showTagEditor')"
      />
    </div>
    <div class="trackTags">
      <div class="tag flex-col center-a">
        <img
          id="coverArtTag"
          :src="
            selectedCoverUrl
              ? selectedCoverUrl
              : targetTrack.albumArt
                ? toFileUrl(targetTrack.albumArt)
                : defaultCover
          "
          @click.native="toggleCoverPicker"
        />
        <p v-if="!targetTrack.albumArt && !selectedCoverUrl" style="margin-top: 10px">
          {{ t('tagEditor.noAlbumArt') }}
        </p>
        <div class="grid2 gap10">
          <base-button :text="t('tagEditor.importPicture')" @click.native="importCover" />
          <base-button
            :text="t('tagEditor.searchOnline')"
            @click.native="searchOnlineCovers"
          />
        </div>

        <!-- Pré-visualização das capas encontradas online -->
        <div v-if="coverOptions.length" class="cover-options">
          <p class="cover-options-title">{{ t('tagEditor.chooseCover') }}</p>
          <div class="cover-options-list">
            <div
              v-for="(opt, idx) in coverOptions"
              :key="opt.url || idx"
              class="cover-option"
              :class="{ selected: selectedCoverIdx === idx }"
              role="button"
              tabindex="0"
              :aria-pressed="selectedCoverIdx === idx ? 'true' : 'false'"
              @click="selectCoverOption(idx, opt.url)"
              @keydown.enter.prevent="selectCoverOption(idx, opt.url)"
              @keydown.space.prevent="selectCoverOption(idx, opt.url)"
            >
              <img :src="opt.url" class="cover-option-thumb" alt="" />
              <div class="cover-option-info">
                <p class="cover-option-title">{{ opt.title || 'unknown' }}</p>
                <p class="cover-option-artist">{{ opt.artist || 'unknown' }}</p>
                <p class="cover-option-album">{{ opt.album || 'unknown' }}</p>
              </div>
              <base-icon
                v-if="selectedCoverIdx === idx"
                icon="check"
                class="cover-option-check"
              />
            </div>
          </div>
        </div>
      </div>
      <div class="tag bg1">
        <div class="flex-col gap10">
          <p>{{ t('tagEditor.titleLabel') }}</p>
          <p
            style="
              white-space: nowrap;
              text-overflow: ellipsis;
              max-height: 2ch;
              overflow: hidden;
            "
            class="text-small-1"
          >
            {{ targetTrack.title || 'unknown' }}
          </p>
        </div>
        <input
          id="titleTag"
          v-model="newTitle"
          :placeholder="t('tagEditor.newTitle')"
          class="inputElem"
        />
      </div>
      <div class="tag bg1">
        <div class="flex-col gap10">
          <p>{{ t('tagEditor.artistLabel') }}</p>
          <p class="text-small-1">
            {{ targetTrack.artist || 'unknown' }}
          </p>
        </div>
        <input
          id="artistTag"
          v-model="newArtist"
          :placeholder="t('tagEditor.newArtist')"
          class="inputElem"
        />
      </div>
      <div class="tag bg1">
        <div class="flex-col gap10">
          <p>{{ t('tagEditor.albumLabel') }}</p>
          <p class="text-small-1">
            {{ targetTrack.album }}
          </p>
        </div>
        <input
          id="albumTag"
          v-model="newAlbum"
          :placeholder="t('tagEditor.newAlbum')"
          class="inputElem"
        />
      </div>
    </div>
    <base-button
      :active="true"
      :block="true"
      :text="t('tagEditor.saveChanges')"
      @click.native="saveChanges"
    />
  </div>
</template>

<script>
import { ipcRenderer } from '@/platform/ipc';
import { mapMutations } from 'vuex';
import { toFileUrl } from '@/renderer/utils';

const defaultCover = require('@img/flbdefault-cover.png');

export default {
  name: 'TagEditor',

  data() {
    return {
      defaultCover,
      possibleAlbumArt: [],
      selectedCover: '',
      selectedCoverUrl: '',
      selectedCoverIdx: -1,
      isOnline: false,
      newTitle: '',
      newAlbum: '',
      newArtist: '',
      newAlbumArt: '',
      importedAlbumArt: '',
      urlAlbumArt: '',
      downloadedAlbumArt: '',
      query: '',
      cover: '',
      searchAlbumArt: false,
      searching: false,
      coverOptions: [],
      searchingCovers: false,
    };
  },
  computed: {
    playingTrack() {
      return this.$store.state.PlaybackManger.playingTrackInfo.track;
    }
  },
  methods: {
    ...mapMutations(['UIcontrollerToggleProperty', 'pushNotification']),
    importCover() {
      ipcRenderer.send('importCoverArt');
    },
    toggleCoverPicker() {
      // Se já tem opções, fecha; se não, busca
      if (this.coverOptions.length) {
        this.coverOptions = [];
        this.selectedCoverIdx = -1;
        this.selectedCoverUrl = '';
      } else {
        this.searchOnlineCovers();
      }
    },
    async searchOnlineCovers() {
      if (!this.targetTrack) return;
      this.searchingCovers = true;
      try {
        const options = await ipcRenderer.invoke('searchCoverOptions', this.targetTrack);
        this.coverOptions = options || [];
        if (this.coverOptions.length > 0) {
          this.selectCoverOption(0, this.coverOptions[0].url);
        }
      } catch (error) {
        console.error('Error searching covers:', error);
        this.pushNotification({
          title: this.t('tagEditor.searchError'),
          subTitle: this.t('tagEditor.searchErrorHint'),
          type: 'danger',
        });
      } finally {
        this.searchingCovers = false;
      }
    },
    selectCoverOption(idx, url) {
      this.selectedCoverIdx = idx;
      this.selectedCoverUrl = url;
      document.querySelector('#coverArtTag').src = url;
    },
    saveChanges() {
      const newAlbumArt = document.querySelector('#coverArtTag');
      let newAlbumArtSrc;
      if (newAlbumArt) {
        newAlbumArtSrc = this.importedAlbumArt;
        localStorage.setItem('importedAlbumArt', newAlbumArtSrc);
      }
      if (newAlbumArt.src.includes('http')) {
        newAlbumArtSrc = this.selectedCoverUrl || this.urlAlbumArt;
      }
      if (newAlbumArt.src && !newAlbumArt.src.includes('http') && !newAlbumArt.src.includes('file://')) {
        // Usar a URL selecionada da capa online
        newAlbumArtSrc = this.selectedCoverUrl;
      }
      console.log(newAlbumArtSrc);
      const tags = {};
      if (this.newTitle) {
        tags.title = this.newTitle;
      }
      if (this.newArtist) {
        tags.artist = this.newArtist;
      }
      if (this.newAlbum) {
        tags.album = this.newAlbum;
      }
      if (newAlbumArtSrc && this.targetTrack.albumArt !== newAlbumArtSrc) {
        tags.APIC = newAlbumArtSrc;
      }
      const data = {
        track: this.targetTrack,
        tagChanges: tags
      };
      if (Object.keys(data.tagChanges).length !== 0) {
        this.$emit('changedTags', data);
        ipcRenderer.send('updateTags', data);
      }
      this.UIcontrollerToggleProperty('showTagEditor');
    }
  },
  created() {
    // Tag editing is supported for all taggable formats (music-metadata reads
    // them all). Writing is done via NodeID3 for mp3 and in-app only for
    // other containers.
  },
  mounted() {
    ipcRenderer.on('importedCoverArt', (e, payload) => {
      document.querySelector('#coverArtTag').src = toFileUrl(payload);
      this.importedAlbumArt = payload;
      this.selectedCoverUrl = '';
      this.selectedCoverIdx = -1;
      this.coverOptions = [];
    });
    ipcRenderer.on('urlImage', (e, payload) => {
      document.querySelector('#coverArtTag').src = payload;
      this.urlAlbumArt = payload;
      this.selectedCoverUrl = '';
      this.selectedCoverIdx = -1;
      this.coverOptions = [];
    });
    window.addEventListener('online', () => {
      this.isOnline = true;
    });
    window.addEventListener('offline', () => {
      this.isOnline = false;
    });
  },
  props: {
    targetTrack: Object
  }
};
</script>

<style lang="scss">
.TagEditor {
  position: fixed;
  border-radius: 20px;
  z-index: 50;
  width: 320px;
  color: white;

  p {
    font-family: inherit;
    margin-bottom: 5px;
  }
  #coverArtTag {
    width: 112px;
    height: 112px;
    margin: 0 auto 8px auto;
    border-radius: 12px;
    object-fit: cover;
    cursor: pointer;
    border: 2px solid rgba(255,255,255,0.2);
    display: block;
  }
  #coverArtTag:hover {
    border-color: var(--accentColor);
  }
  .tag {
    padding: 10px;
    margin-bottom: 5px;
    border-radius: 15px;
    input {
      width: 95%;
    }
  }
  .cover-options {
    margin-top: 10px;
    padding: 8px;
    background: rgba(255,255,255,0.05);
    border-radius: 12px;
  }
  .cover-options-title {
    font-size: 0.75rem;
    margin-bottom: 6px;
    opacity: 0.8;
  }
  .cover-options-list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    max-height: 300px;
    overflow-y: auto;
    padding: 3px;
  }
  .cover-option {
    position: relative;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 5px;
    padding: 6px;
    border-radius: 12px;
    cursor: pointer;
    border: 1px solid transparent;
    transition: all 0.2s ease;
  }
  .cover-option:hover {
    background: rgba(255,255,255,0.08);
    border-color: rgba(255,255,255,0.2);
  }
  .cover-option.selected {
    background: rgba(128, 128, 128, 0.18);
    border-color: var(--accentColor);
  }
  .cover-option:focus-visible {
    outline: 2px solid var(--accentColor);
    outline-offset: 1px;
  }
  .cover-option-thumb {
    width: 100%;
    height: auto;
    aspect-ratio: 1;
    border-radius: 8px;
    object-fit: cover;
    flex-shrink: 0;
  }
  .cover-option-info {
    flex: 1;
    min-width: 0;
  }
  .cover-option-title {
    font-size: 0.75rem;
    margin: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .cover-option-artist {
    font-size: 0.65rem;
    margin: 1px 0;
    opacity: 0.7;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .cover-option-album {
    font-size: 0.65rem;
    margin: 0;
    opacity: 0.6;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .cover-option-check {
    position: absolute;
    top: 10px;
    right: 10px;
    background: var(--appBackground);
    border-radius: 50%;
    width: 20px;
    height: 20px;
    flex-shrink: 0;
  }
  .bt {
    padding: 5px;
    margin-bottom: 10px;
    padding-top: 8px;
    width: 100%;
    text-align: center;
    border-radius: 20px;
    font-size: 1.2em;
    font-family: inherit;
    transition: 0.2s ease;
    background: rgba(255, 255, 255, 0.055);
    cursor: pointer;
  }
  p:hover {
    border-radius: 12px;
  }
}

@media (max-width: 700px), (hover: none) and (pointer: coarse) {
  #app .TagEditor {
    box-sizing: border-box;
    top: max(12px, env(safe-area-inset-top));
    bottom: max(12px, env(safe-area-inset-bottom));
    left: 12px;
    right: 12px;
    width: auto;
    overflow-y: auto;
    overscroll-behavior: contain;
    background: var(--appBackground);
    padding: 16px;
  }
  #app .TagEditor .cover-options-list {
    max-height: none;
    overflow: visible;
  }
}

</style>
