import { createHash, randomBytes } from 'crypto';
import * as http from 'http';
import * as https from 'https';
import { ipcMain, shell } from 'electron';

let accessToken = '';
let expiresAt = 0;
let loginPending = false;
const base64url = (value: Buffer) => value.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function jsonRequest(url: string, body?: string, token?: string): Promise<any> {
  return new Promise((resolve, reject) => {
    const headers: Record<string, string> = {};
    if (body) headers['Content-Type'] = 'application/x-www-form-urlencoded';
    if (token) headers.Authorization = `Bearer ${token}`;
    const req = https.request(url, { method: body ? 'POST' : 'GET', headers }, res => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          if (!res.statusCode || res.statusCode >= 400) reject(new Error('Google API request failed'));
          else resolve(parsed);
        } catch (error) { reject(error); }
      });
    });
    req.setTimeout(20000, () => req.destroy(new Error('Google API request timed out')));
    req.on('error', reject);
    req.end(body);
  });
}

function signedIn() { return !!accessToken && Date.now() < expiresAt; }

export function registerMeldGoogleAuth() {
  ipcMain.handle('meldGoogleStatus', () => signedIn());
  ipcMain.handle('meldGoogleLogout', () => { accessToken = ''; expiresAt = 0; });
  ipcMain.handle('meldGoogleLogin', async () => {
    const clientId = process.env.FLB_GOOGLE_CLIENT_ID;
    const clientSecret = process.env.FLB_GOOGLE_CLIENT_SECRET;
    if (!clientId) throw new Error('Configure o cliente OAuth do Google para usar o login.');
    if (loginPending) throw new Error('Login já em andamento.');
    loginPending = true;
    const verifier = base64url(randomBytes(32));
    const state = randomBytes(32).toString('hex');
    const challenge = base64url(createHash('sha256').update(verifier).digest());
    const server = http.createServer();
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
      });
      const address = server.address() as { port: number };
      const redirect = `http://127.0.0.1:${address.port}/callback`;
      const code = await new Promise<string>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Tempo de login esgotado.')), 180000);
        server.on('request', (req, res) => {
          const url = new URL(req.url || '/', redirect);
          if (url.pathname !== '/callback' || url.searchParams.get('state') !== state) {
            res.writeHead(400); res.end('Invalid request'); return;
          }
          clearTimeout(timeout);
          const result = url.searchParams.get('code');
          res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Você pode fechar esta página e voltar ao FLB Music.');
          if (result) resolve(result); else reject(new Error('Login cancelado.'));
        });
        const params = new URLSearchParams({ client_id: clientId, redirect_uri: redirect,
          response_type: 'code', scope: 'https://www.googleapis.com/auth/youtube.readonly',
          state, code_challenge: challenge, code_challenge_method: 'S256' });
        shell.openExternal(`https://accounts.google.com/o/oauth2/v2/auth?${params}`).catch(reject);
      });
      const params = new URLSearchParams({ client_id: clientId, code, redirect_uri: redirect,
        grant_type: 'authorization_code', code_verifier: verifier });
      if (clientSecret) params.set('client_secret', clientSecret);
      const result = await jsonRequest('https://oauth2.googleapis.com/token', params.toString());
      if (!result.access_token) throw new Error('O Google não retornou uma sessão válida.');
      accessToken = result.access_token;
      expiresAt = Date.now() + Number(result.expires_in || 3600) * 1000;
      return true;
    } finally {
      server.close();
      loginPending = false;
    }
  });
  ipcMain.handle('meldGoogleLibrary', async (_event, playlistId?: string) => {
    if (!signedIn()) throw new Error('Entre novamente na sua conta Google.');
    const params = new URLSearchParams({ part: 'snippet', maxResults: '50' });
    if (playlistId) params.set('playlistId', playlistId);
    else params.set('mine', 'true');
    const endpoint = playlistId ? 'playlistItems' : 'playlists';
    return jsonRequest(`https://www.googleapis.com/youtube/v3/${endpoint}?${params}`, undefined, accessToken);
  });
}
