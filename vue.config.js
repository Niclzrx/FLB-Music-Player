const path = require('path');
const WebpackBar = require('webpackbar');

// Electron 13 ships Node 14, which refuses to start when NODE_OPTIONS carries
// --openssl-legacy-provider (newer Node needs it for the webpack build). The
// flag is only read when a process starts, so the build keeps it and the app
// is spawned without it.
if (process.env.NODE_OPTIONS) {
  const remaining = process.env.NODE_OPTIONS.split(/\s+/).filter(
    (flag) => flag !== '--openssl-legacy-provider'
  ).join(' ').trim();
  if (remaining) process.env.NODE_OPTIONS = remaining;
  else delete process.env.NODE_OPTIONS;
}

const mainDir = (...args) => path.join(__dirname, 'src', 'main', ...args);
const rendererDir = (...args) =>
  path.join(__dirname, 'src', 'renderer', ...args);

module.exports = {
  devServer: {
    progress: false
  },
  configureWebpack: {
    resolve: {
      alias: {
        '@vue': rendererDir('components'),
        '@img': rendererDir('assets', 'images'),
        '@icon': rendererDir('assets', 'icons'),
        '@scss': rendererDir('assets', 'styles'),
        '@fonts': rendererDir('assets', 'fonts')
      }
    },
    externals: {
      // jimp is only used to convert the few cover arts the browser cannot
      // display, keeping it external avoids bloating the main bundle
      jimp: 'commonjs jimp'
    },
    plugins: [
      new WebpackBar({
        name: 'Building FLB Music Player',
        color: '#0389ff'
      })
    ]
  },
  pluginOptions: {
    electronBuilder: {
      nodeIntegration: true,
      // Drives the running app from the outside while testing the Windows
      // widgets: chrome://inspect or a CDP client on this port.
      mainProcessArgs: ["--remote-debugging-port=9333"],
      builderOptions: {
        productName: 'FLB Music',
        appId: 'com.flb.flbmusic',
        productName: 'FLB Music',
        copyright: 'MIT',
        // The native helper that publishes FLB to the Windows media widgets.
        // It lives outside app.asar because it has to be executed.
        extraResources: [
          {
            from: 'resources/win/smtc-bridge.exe',
            to: 'smtc-bridge.exe'
          }
        ],
        publish: [
          {
            provider: 'github',
            owner: 'FLB-Music',
            repo: 'FLB-Music-Player'
          }
        ],
        snap: {
          title: 'FLB Music',
          summary: 'A Beautiful and Feature Rich Music Player',
          grade: 'stable'
        }
      }
    }
  }
};
