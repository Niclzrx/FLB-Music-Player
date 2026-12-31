<template>
  <div class="image_searcher blurred_bg blur20 widget">
    <div class="widget_header">
      <h1 class="widget_title">{{ t('imageSearch.title') }}</h1>
      <base-button
        icon="x"
        extra-class="widget_close shrink_icon circle shrink8"
        :small="true"
        @click.native="UIcontrollerToggleProperty('showImageSearcher')"
      />
    </div>
    <div class="centerContents">
      <input
        v-model="query"
        type="text"
        class="inputElem mb10 w-90"
        placeholder="Search"
        @keyup.enter="searchImage"
      />
      <base-button
        :active="true"
        :block="true"
        :text="t('imageSearch.search')"
        @click.native="searchImage"
      />
    </div>
    <div v-if="searching" class="loadingArea">
      <div class="loadingIndicator" />
    </div>
    <div class="image_results scroll_y">
      <button
        v-for="cover in imageResults"
        :key="cover.url"
        type="button"
        class="image_result"
        :aria-label="cover.title || t('tagEditor.chooseCover')"
        @click="selectImage(cover.url)"
      >
        <img :src="cover.url" alt="" />
      </button>
    </div>
  </div>
</template>

<script>
import { mapMutations } from "vuex";
import { sendMessageToNode } from "@/renderer/utils";

export default {
  name: "ImageSearch",

  data() {
    return {
      query: "",
      imageResults: [],
      searching: false,
      selectedImage: "",
    };
  },
  methods: {
    ...mapMutations(["UIcontrollerToggleProperty"]),
    async searchImage() {
      if (this.searching || !this.query.trim()) return;
      this.imageResults = [];
      this.searching = true;
      try {
        const response = await fetch(`https://flb-server.onrender.com/search-image?query=${encodeURIComponent(this.query.trim())}`);
        if (!response.ok) throw new Error(`Image search failed: ${response.status}`);
        this.imageResults = (await response.json()).slice(0, 10);
      } catch (error) {
        console.error("Image search failed", error);
      } finally {
        this.searching = false;
      }
    },
    selectImage(url) {
      this.selectedImage = url;
      sendMessageToNode("imageSearcherChoice", this.selectedImage);
    },
  },
};
</script>

<style lang="scss">
.image_searcher {
  z-index: 51;
  right: 300px;
  border: 1px solid rgba(255, 255, 255, 0.315);
  .widget_header {
    margin-bottom: 10px;
  }
  .image_results {
    max-width: 100%;
    max-height: 430px;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    padding: 4px;
    margin-top: 10px;
    .image_result {
      width: 100%;
      aspect-ratio: 1;
      border: 1px solid var(--borderColor);
      border-radius: 12px;
      padding: 0;
      overflow: hidden;
      background: var(--appBackground);
      cursor: pointer;
      &:focus-visible { outline: 2px solid var(--accentColor); }
    }
    img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
      border-radius: inherit;
    }
  }
}
@media (max-width: 700px), (hover: none) and (pointer: coarse) {
  #app .image_searcher {
    box-sizing: border-box;
    top: max(12px, env(safe-area-inset-top));
    bottom: max(12px, env(safe-area-inset-bottom));
    left: 12px;
    right: 12px;
    width: auto;
    overflow-y: auto;
    background: var(--appBackground);
  }
  #app .image_searcher .image_results { max-height: none; overflow: visible; }
}
</style>
