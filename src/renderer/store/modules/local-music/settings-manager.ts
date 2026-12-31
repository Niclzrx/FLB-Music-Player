import { sendMessageToNode } from '@/renderer/utils';
import { FolderInfoType, SettingsType } from '@/types';
import { LanguageType } from '@/renderer/i18n';
import Vue from 'vue';

/**
 * The language of the app. It lives in its own reactive object because the
 * settings object is replaced when the settings are restored, the components
 * that show a translated text would not be updated otherwise.
 */
export const currentLanguage = Vue.observable({ value: 'en' as LanguageType });

interface SettingPayloadType {
  property: string;
  newValue: any;
}
const state = {
  settings: {
    includeVideo: false,
    desktopNotifications: true,
    videoSupport: false,
    defaultTab: 'Tracks',
    theme: 'Fancy',
    accentColor: 'accent_blue',
    accentMode: 'preset',
    accentWheelColor: '#4db6ac',
    wallpaperMotion: false,
    volume: 1,
    volumeBoost: false,
    scannedFolders: [],
    enableEqualizer: false,
    language: 'en',
    wallpaperMode: 'dynamic',
    wallpaperImage: '',
    wallpaperKind: 'image',
    lightMode: false,
    equalizerBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    equalizerPreset: 'Normal',
    reverbMix: 0,
    reverbDecay: 1.5,
    spatialSound: false,
  }
};
const mutations = {
  setSettingValue (state: any, payload: SettingPayloadType) {
    // Vue.set is needed for the settings that were not part of the file yet
    Vue.set(state.settings, payload.property, payload.newValue);
    if (payload.property === 'language') {
      currentLanguage.value = payload.newValue;
    }
    sendMessageToNode('updateSettings', state.settings);
  },
  restoreSettings (state: any, payload: SettingsType & { dynamicAccentColor?: boolean }) {
    // dynamicAccentColor was replaced by accentMode: settings files saved by
    // older versions only store the boolean, so the mode is derived from it
    // before the merge and the obsolete key is dropped so it never gets
    // written back to the file
    const migrated = { ...payload };
    if (!migrated.accentMode) {
      migrated.accentMode = migrated.dynamicAccentColor ? 'album' : 'preset';
    }
    delete migrated.dynamicAccentColor;
    // the settings of an older version do not have every option, the missing
    // ones (accentWheelColor, wallpaperMotion, ...) keep their default value
    state.settings = { ...state.settings, ...migrated };
    currentLanguage.value = state.settings.language || 'en';
  },
  setScannedFolders (state: any, payload: Array<FolderInfoType>) {
    Vue.set(state.settings, 'scannedFolders', payload);
  }
};

export default {
  state,
  mutations
};
