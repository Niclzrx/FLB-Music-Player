# 📋 Resumo do projeto

**O que é**
- Player de música **FLB Music Player by Niclzrx**, versão **2.6.0**.
- **Desktop:** Electron 13 + Vue 2 (Vuex + Vue Router) + Sass.
- **Mobile:** Capacitor 8 (mesma base web, build separado em `android/`).
- Repo: `github.com/Niclzrx/FLB-Music-Player` (branch `main`).

**Requisitos do PC**
- Node.js (com npm) — builds usam `NODE_OPTIONS=--openssl-legacy-provider`.
- Para APK: **JDK 21** (`C:\Program Files\Eclipse Adoptium\jdk-21...`) + Android SDK (`%LOCALAPPDATA%\Android\Sdk`).

**Comandos**
```powershell
npm install

# Desenvolvimento (app em modo dev)
npm start

# Build desktop (gera dist_electron\FLB Music Setup X.Y.Z.exe)
$env:NODE_OPTIONS="--openssl-legacy-provider"; npm run build

# Build APK Android (gera android\app\build\outputs\apk\debug\app-debug.apk)
$env:JAVA_HOME="C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot"
$env:Path="$env:JAVA_HOME\bin;$env:Path"
$env:ANDROID_HOME="$env:LOCALAPPDATA\Android\Sdk"
npm run android:apk
```
- APK sai **debug-signed** (ok para testar; Play Store exigiria keystore de release).
- Deletar instaladores antigos de `dist_electron` a cada release (manter só o atual).

**Estrutura principal**
- `src/main/` — processo main do Electron (settings, scan de música, IPC).
- `src/renderer/` — UI: `views/` (local-music, party, Meld), `components/root/` (track-card, settings, player, notifications), `store/` (Vuex: PlaybackManger, PartyManager, UIController...), `i18n/` (pt-BR/en), `utils/elasticScroll.ts` (gestos mobile: elástico + swipe de abas).
- `src/renderer/assets/styles/themer.scss` — temas (dark/light/nord/solarized/amoled/synthwave) + acentos `accent_0..9` + `--linkColor`.
- `android/` — projeto Capacitor; ícone só com o "F" (fundo transparente).

**Funcionalidades destaque**
- Biblioteca local (capas, metadados, busca online de capas/letras), Meld (descobrir/stream), **Modo Festa** em rede (host adiciona qualquer faixa, barra de transporte p/ host, convidado só assiste), Media Session, cor dinâmica pela capa (ColorThief), tema/acento configuráveis.
- Mobile: bottom nav, player compacto + tela cheia, gestos (swipe entre abas só nas páginas principais, arrastar notificação p/ dispensar, arrastar topo p/ baixo fecha Config e player, animação suave de troca de página).

**Fluxo de release**
1. Bump da versão em `package.json` (linha 2).
2. Build desktop + APK (comandos acima), renomear APK p/ `FLB Music <versão>.apk`.
3. `git add -A && git commit && git push origin main`.
4. Publicar release no GitHub (descrição curta em PT-BR).
