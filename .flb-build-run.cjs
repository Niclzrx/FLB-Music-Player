const path = require('path');
const builder = require('electron-builder');
const options = require('./vue.config').pluginOptions.electronBuilder.builderOptions;
builder.build({ publish: 'never', config: {
  ...options, directories: { output: 'dist_electron', app: 'dist_electron/bundled' },
  files: ['**'], extends: null, electronDist: path.resolve('node_modules/electron/dist'),
} }).catch(error => { console.error(error); process.exitCode = 1; });
