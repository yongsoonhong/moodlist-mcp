// Google sign-in for a desktop app: loopback redirect + PKCE.
import crypto from 'node:crypto';
import http from 'node:http';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const SCOPE = 'https://www.googleapis.com/auth/youtube';

export function parseClient(json) {
  if (json?.web) throw new Error('This is a "Web application" credential. Create one of type "Desktop app" instead.');
  const c = json?.installed;
  if (!c?.client_id || !c?.client_secret) throw new Error('This is not a Google OAuth "Desktop app" credential file.');
  return { client_id: c.client_id, client_secret: c.client_secret };
}

async function tokenRequest(params, fetchFn) {
  const res = await fetchFn(TOKEN_URL, { method: 'POST', body: new URLSearchParams(params) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(`Google sign-in failed: ${body.error_description || body.error || res.status}`);
    err.code = body.error;
    throw err;
  }
  return body;
}

export class Auth {
  constructor(store, fetchFn = fetch) {
    this.store = store;
    this.fetch = fetchFn;
  }

  client() {
    const json = this.store.read('client_secret.json');
    if (!json) throw new Error('No Google credential yet. Run: moodlist-mcp setup <downloaded client_secret file>');
    return parseClient(json);
  }

  status() {
    if (!this.store.read('client_secret.json')) return 'needs_setup';
    return this.store.read('token.json') ? 'signed_in' : 'needs_login';
  }

  save(token, now = Date.now()) {
    const old = this.store.read('token.json', {});
    const saved = {
      access_token: token.access_token,
      refresh_token: token.refresh_token ?? old.refresh_token,
      expires_at: now + token.expires_in * 1000,
    };
    this.store.write('token.json', saved);
    return saved;
  }

  async accessToken({ force = false } = {}) {
    const token = this.store.read('token.json');
    if (!token) throw new Error('Not signed in. Run: moodlist-mcp login');
    if (!force && token.expires_at - Date.now() > 60_000) return token.access_token;
    try {
      const fresh = await tokenRequest(
        { ...this.client(), grant_type: 'refresh_token', refresh_token: token.refresh_token },
        this.fetch,
      );
      return this.save(fresh).access_token;
    } catch (err) {
      if (err.code === 'invalid_grant') {
        this.store.forget(); // YouTube policy: drop stored data once access is gone.
        throw new Error('The Google sign-in expired or was revoked. Run: moodlist-mcp login');
      }
      throw err;
    }
  }

  // Always deletes local data. Returns false if Google could not be told to revoke access.
  async logout() {
    const token = this.store.read('token.json');
    this.store.forget();
    if (!token) return true;
    try {
      const body = new URLSearchParams({ token: token.refresh_token ?? token.access_token });
      const res = await this.fetch(REVOKE_URL, { method: 'POST', body });
      return res.ok || (await res.json()).error === 'invalid_token';
    } catch {
      return false;
    }
  }

  // onUrl receives the address the user must open.
  async login(onUrl, { timeoutMs = 30 * 60_000 } = {}) {
    const client = this.client();
    const verifier = crypto.randomBytes(48).toString('base64url');
    const state = crypto.randomBytes(24).toString('base64url');
    const server = http.createServer();
    await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));
    const redirect_uri = `http://127.0.0.1:${server.address().port}`;
    let timer;
    try {
      const code = new Promise((ok, fail) => {
        timer = setTimeout(() => fail(new Error('Sign-in timed out.')), timeoutMs);
        server.on('request', (req, res) => {
          const q = new URL(req.url, redirect_uri).searchParams;
          const ours = q.get('state') === state && (q.has('code') || q.has('error'));
          res.writeHead(ours ? 200 : 404, { 'content-type': 'text/plain; charset=utf-8', connection: 'close' });
          if (!ours) return res.end('Not found');
          if (q.has('error')) {
            res.end('Sign-in was cancelled. You can close this tab.');
            return fail(new Error(`Sign-in was not completed: ${q.get('error')}`));
          }
          res.end('Moodlist received the sign-in. You can close this tab. / 登录信息已收到，可以关闭此页。');
          ok(q.get('code'));
        });
      });
      const url = new URL(AUTH_URL);
      url.search = new URLSearchParams({
        client_id: client.client_id,
        redirect_uri,
        response_type: 'code',
        scope: SCOPE,
        state,
        code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256',
        access_type: 'offline',
        prompt: 'consent',
      });
      onUrl(url.href);
      const token = await tokenRequest(
        { ...client, code: await code, code_verifier: verifier, grant_type: 'authorization_code', redirect_uri },
        this.fetch,
      );
      this.save(token);
    } finally {
      clearTimeout(timer);
      server.close();
    }
  }
}
