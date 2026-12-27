// ABOUTME: Renders the hosted crossposter setup and manual publishing controls.
// ABOUTME: Preserves existing opt-in and provider isolation guarantees.
import { captionDraftScript } from './caption-drafts'
import { Hono } from 'hono'
import { parseYouTubePrivacyStatus } from '../config'
import { getProviderSummaries } from '../platforms/registry'
import type { Env } from '../types'

export const health = new Hono<{ Bindings: Env }>()

function htmlResponse(body: string): Response {
  return new Response(body, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'public, max-age=60',
    },
  })
}

function platformName(platform: string): string {
  switch (platform) {
    case 'instagram':
      return 'Instagram'
    case 'tiktok':
      return 'TikTok'
    case 'x':
      return 'X'
    case 'youtube':
      return 'YouTube'
    case 'snapchat':
      return 'Snapchat'
    default:
      return platform
  }
}

export function renderHome(env: Env): string {
  const platforms = getProviderSummaries(env)
  const readyCount = platforms.filter((platform) => platform.enabled).length
  const platformData = JSON.stringify(platforms).replaceAll('<', '\\u003c')
  const platformRows = platforms
    .map(
      (platform) => `
        <li class="platform-row" data-provider-status="${platform.platform}">
          <span class="platform-mark" aria-hidden="true"></span>
          <span>
            <strong>${platformName(platform.platform)}</strong>
            <small>${platform.enabled ? 'Configured for opt-in publishing' : platform.platform === 'snapchat' ? 'Public Profile publishing requires approved app access' : 'Waiting on provider keys'}</small>
          </span>
          <span class="status ${platform.enabled ? 'ready' : 'waiting'}">${platform.enabled ? 'Configured' : 'Soon'}</span>
        </li>
      `,
    )
    .join('')

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Divine Crossposter</title>
    <meta name="description" content="Opt-in crossposting for Divine creators.">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@700;800&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
    <style>
      :root {
        color-scheme: light;
        --green: #27C58B;
        --dark: #07241B;
        --light: #D0FBCB;
        --paper: #F9F7F6;
        --yellow: #FFF140;
        --pink: #FF7FAF;
        --blue: #34BBF1;
        --ink-soft: rgba(7, 36, 27, 0.72);
        --line: rgba(7, 36, 27, 0.16);
      }

      * { box-sizing: border-box; }

      [hidden] { display: none !important; }

      body {
        margin: 0;
        font-family: Inter, system-ui, sans-serif;
        background: var(--paper);
        color: var(--dark);
      }

      .page {
        min-height: 100vh;
        display: grid;
        grid-template-rows: auto 1fr auto;
      }

      header,
      main,
      footer {
        width: min(1120px, calc(100% - 40px));
        margin: 0 auto;
      }

      header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 24px;
        padding: 28px 0 18px;
      }

      .brand-lockup {
        display: inline-flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
      }

      .brand-app-logo {
        display: block;
        width: 56px;
        height: 56px;
        flex: 0 0 auto;
        object-fit: contain;
      }

      .brand-wordmark {
        display: block;
        width: 142px;
        height: auto;
        flex: 0 1 auto;
      }

      .service-name {
        font-size: 17px;
        font-weight: 700;
        white-space: nowrap;
      }

      .pill {
        display: inline-flex;
        align-items: center;
        min-height: 34px;
        padding: 7px 12px;
        border: 1px solid var(--line);
        border-radius: 999px;
        color: var(--ink-soft);
        font-size: 14px;
        font-weight: 700;
        white-space: nowrap;
      }

      main {
        display: grid;
        grid-template-columns: minmax(0, 1.08fr) minmax(320px, 0.72fr);
        gap: 40px;
        align-items: center;
        padding: 28px 0 42px;
      }

      .hero h1 {
        margin: 0;
        max-width: 720px;
        font-family: "Bricolage Grotesque", Inter, sans-serif;
        font-size: clamp(52px, 8vw, 116px);
        line-height: 0.9;
        font-weight: 800;
        letter-spacing: 0;
      }

      .hero p {
        max-width: 620px;
        margin: 28px 0 0;
        font-size: clamp(18px, 2vw, 24px);
        line-height: 1.35;
        color: var(--ink-soft);
      }

      .actions {
        display: flex;
        flex-wrap: wrap;
        gap: 12px;
        margin-top: 34px;
      }

      .button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-height: 48px;
        padding: 0 18px;
        border: 2px solid var(--dark);
        border-radius: 8px;
        color: var(--dark);
        font-weight: 800;
        text-decoration: none;
      }

      button.button {
        cursor: pointer;
        font: inherit;
      }

      button.button:disabled {
        cursor: not-allowed;
        opacity: 0.55;
      }

      .button.primary {
        background: var(--green);
      }

      .button.secondary {
        background: transparent;
      }

      .panel {
        border: 2px solid var(--dark);
        border-radius: 8px;
        background: #fff;
        box-shadow: 10px 10px 0 var(--dark);
        overflow: hidden;
      }

      .flow {
        grid-column: 1 / -1;
        display: grid;
        grid-template-columns: minmax(0, 0.9fr) minmax(320px, 1.1fr);
        gap: 28px;
        align-items: start;
      }

      .flow-column {
        display: flex;
        flex-direction: column;
        gap: 28px;
        min-width: 0;
      }

      .connect-row.video-row {
        grid-template-columns: auto minmax(0, 1fr) auto;
        text-align: left;
      }

      .video-thumb {
        width: 54px;
        height: 96px;
        object-fit: cover;
        border-radius: 8px;
        flex: none;
        background: #e8e6e1;
      }

      .flow-section {
        border-top: 1px solid var(--line);
        padding: 22px;
      }

      .flow-section h2,
      .flow-section h3 {
        margin: 0;
        font-family: "Bricolage Grotesque", Inter, sans-serif;
        letter-spacing: 0;
      }

      .flow-section h2 {
        font-size: 36px;
        line-height: 1;
      }

      .flow-section h3 {
        font-size: 22px;
      }

      .flow-section p {
        margin: 10px 0 0;
        color: var(--ink-soft);
        line-height: 1.45;
      }

      .status-box {
        display: none;
        margin-top: 14px;
        padding: 12px;
        border: 1px solid var(--line);
        border-radius: 8px;
        color: var(--dark);
        background: rgba(208, 251, 203, 0.46);
        overflow-wrap: anywhere;
      }

      .account-box {
        display: none;
        align-items: center;
        gap: 12px;
        margin-top: 14px;
        padding: 12px 14px;
        border: 2px solid var(--dark);
        border-radius: 8px;
        background: #fff;
      }

      .account-box img {
        width: 44px;
        height: 44px;
        flex: 0 0 auto;
        border: 2px solid var(--dark);
        border-radius: 50%;
        object-fit: cover;
        background: var(--light);
      }

      .account-box strong {
        display: block;
        font-size: 17px;
      }

      .account-box small {
        display: block;
        margin-top: 2px;
        color: var(--ink-soft);
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 12px;
        overflow-wrap: anywhere;
      }

      body.signed-in .hero-marketing,
      body.signed-in .rails-panel {
        display: none;
      }

      body.signed-in main {
        grid-template-columns: 1fr;
        align-items: start;
        padding-top: 12px;
      }

      .connect-list {
        display: grid;
        gap: 12px;
        margin-top: 16px;
      }

      .connect-row {
        display: grid;
        grid-template-columns: 1fr auto;
        gap: 14px;
        align-items: center;
        border: 1px solid var(--line);
        border-radius: 8px;
        padding: 14px;
      }

      .connect-row strong,
      .connect-row small {
        display: block;
      }

      .connect-row small {
        margin-top: 4px;
        color: var(--ink-soft);
      }

      .mini-button {
        min-height: 38px;
        padding: 0 12px;
        border: 2px solid var(--dark);
        border-radius: 8px;
        background: var(--light);
        color: var(--dark);
        font-weight: 800;
        cursor: pointer;
      }

      .mini-button:disabled {
        cursor: not-allowed;
        opacity: 0.55;
      }

      .preference-list {
        display: grid;
        gap: 12px;
        margin-top: 16px;
      }

      .preference-row {
        display: grid;
        grid-template-columns: 1fr minmax(150px, auto);
        gap: 14px;
        align-items: center;
        border: 1px solid var(--line);
        border-radius: 8px;
        padding: 14px;
      }

      .preference-row strong,
      .preference-row small {
        display: block;
      }

      .preference-row small {
        margin-top: 4px;
        color: var(--ink-soft);
      }

      select {
        min-height: 38px;
        border: 2px solid var(--dark);
        border-radius: 8px;
        background: #fff;
        color: var(--dark);
        font: inherit;
        font-weight: 700;
        padding: 0 10px;
      }

      .panel-head {
        display: flex;
        justify-content: space-between;
        gap: 20px;
        padding: 22px;
        background: var(--light);
        border-bottom: 2px solid var(--dark);
      }

      .panel-head strong {
        display: block;
        font-size: 18px;
      }

      .panel-head small {
        display: block;
        margin-top: 4px;
        color: var(--ink-soft);
        font-weight: 600;
      }

      .count {
        min-width: 64px;
        height: 64px;
        display: grid;
        place-items: center;
        border: 2px solid var(--dark);
        border-radius: 8px;
        background: var(--yellow);
        font-family: "Bricolage Grotesque", Inter, sans-serif;
        font-size: 28px;
        font-weight: 800;
      }

      .platforms {
        list-style: none;
        margin: 0;
        padding: 0;
      }

      .platform-row {
        display: grid;
        grid-template-columns: 16px 1fr auto;
        gap: 14px;
        align-items: center;
        padding: 18px 22px;
        border-bottom: 1px solid var(--line);
      }

      .platform-row:last-child { border-bottom: 0; }

      .platform-mark {
        width: 14px;
        height: 14px;
        border: 2px solid var(--dark);
        border-radius: 50%;
        background: var(--pink);
      }

      .platform-row:nth-child(2) .platform-mark { background: var(--blue); }
      .platform-row:nth-child(3) .platform-mark { background: var(--yellow); }
      .platform-row:nth-child(4) .platform-mark { background: var(--green); }

      .platform-row strong,
      .platform-row small {
        display: block;
      }

      .platform-row small {
        margin-top: 3px;
        color: var(--ink-soft);
      }

      .status {
        padding: 6px 10px;
        border: 1px solid var(--line);
        border-radius: 999px;
        font-size: 13px;
        font-weight: 800;
      }

      .status.ready {
        background: var(--light);
      }

      .status.waiting {
        background: rgba(7, 36, 27, 0.06);
        color: var(--ink-soft);
      }

      footer {
        display: flex;
        justify-content: space-between;
        gap: 18px;
        padding: 18px 0 28px;
        color: var(--ink-soft);
        font-size: 14px;
      }

      footer a {
        color: var(--dark);
        font-weight: 800;
      }

      @media (max-width: 860px) {
        header {
          align-items: flex-start;
          flex-direction: column;
        }

        main {
          grid-template-columns: 1fr;
          gap: 30px;
          padding-top: 18px;
        }

        .panel {
          box-shadow: 6px 6px 0 var(--dark);
        }

        .flow {
          grid-template-columns: 1fr;
        }


        .connect-row,
        .preference-row {
          grid-template-columns: 1fr;
        }

        footer {
          flex-direction: column;
        }
      }

      @media (max-width: 440px) {
        .brand-lockup { gap: 9px; }
        .brand-app-logo { width: 48px; height: 48px; }
        .brand-wordmark { width: 118px; }
        .service-name { font-size: 15px; }
      }
    </style>
  </head>
  <body>
    <div class="page">
      <header>
        <div class="brand-lockup">
          <img
            class="brand-app-logo"
            src="https://about.divine.video/wp-content/uploads/2026/01/diVine-3D-512.webp"
            alt=""
          >
          <img
            class="brand-wordmark"
            src="https://about.divine.video/wp-content/uploads/2025/11/Divine-Logo-Green.svg"
            alt="Divine"
          >
          <span class="service-name">Crossposter</span>
        </div>
        <div class="pill">Opt-in only. No surprise posts.</div>
      </header>

      <main>
        <section class="hero" aria-labelledby="headline">
          <div class="hero-marketing">
            <h1 id="headline">Send your loops farther.</h1>
            <p>
              Crossposter lets Divine creators choose where their original videos travel next:
              Reels, TikTok, X, YouTube, and Snapchat. You connect the account. You choose manual or automatic.
            </p>
          </div>
          <div class="actions" aria-label="Service links">
            <button class="button primary" id="login-button" type="button">Login with Divine</button>
            <a class="button secondary" href="/platforms">Provider status</a>
          </div>
          <div class="account-box" id="account-box">
            <img id="account-avatar" alt="" hidden>
            <span>
              <strong id="account-name"></strong>
              <small id="account-npub"></small>
            </span>
          </div>
          <div class="status-box" id="ui-status" role="status"></div>
        </section>

        <aside class="panel rails-panel" aria-label="Crossposting provider readiness">
          <div class="panel-head">
            <span>
              <strong>Publishing rails</strong>
              <small>${readyCount} of ${platforms.length} providers configured</small>
            </span>
            <span class="count">${readyCount}/${platforms.length}</span>
          </div>
          <ul class="platforms">
            ${platformRows}
          </ul>
        </aside>

        <section class="flow" aria-label="Crossposting setup">
          <div class="panel">
            <div class="flow-section">
              <h2>Set it up from here.</h2>
              <p>
                Sign in with your Divine/Nostr account, connect a publishing account,
                then choose manual or automatic crossposting. Nothing posts until you say so.
              </p>
            </div>
            <div class="flow-section">
              <h3>1. Sign in</h3>
              <p>We use login.divine.video so the same Nostr key works here, web, and mobile.</p>
              <div class="actions">
                <button class="button primary" id="login-button-secondary" type="button">Login with Divine</button>
                <button class="button secondary" id="logout-button" type="button" hidden>Log out</button>
              </div>
            </div>
            <div class="flow-section">
              <h3>2. Connect a platform</h3>
              <p>Connect the account you want to crosspost to. Anything not ready yet says so.</p>
              <div class="connect-list" id="connect-list"></div>
            </div>
          </div>

          <div class="flow-column">
            <div class="panel">
              <div class="flow-section">
                <h2>Crossposting settings.</h2>
                <p>Per platform: Off posts nothing, Manual lets you send each video yourself, Automatic sends every future Divine video for you.</p>
                <div class="preference-list" id="preference-list"></div>
              </div>
            </div>

            <div class="panel">
              <div class="flow-section">
                <h2>Share a recent video.</h2>
                <p>Review a Reel or TikTok to save a caption on this browser. Select Post when you’re ready to share.</p>
                <div class="connect-list" id="video-list"></div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer>
        <span>No slop. All human. Crossposting starts only after you opt in.</span>
        <span><a href="/health">Health</a> / <a href="/platforms">Platforms</a></span>
      </footer>
    </div>
    <script id="platform-data" type="application/json">${platformData}</script>
    <script>
      const KEYCAST_BASE = 'https://login.divine.video';
      const KEYCAST_CLIENT_ID = 'Divine Crossposter';
      const KEYCAST_SCOPE = 'policy:social';
      const SESSION_KEY = 'divine_crossposter_keycast_session_v1';
      const PKCE_KEY = 'divine_crossposter_pkce_v1';
      const STATE_KEY = 'divine_crossposter_state_v1';
      const RETURN_KEY = 'divine_crossposter_return_v1';
      const PROFILE_RELAYS = ['wss://relay.divine.video', 'wss://purplepag.es', 'wss://relay.damus.io'];
      const platforms = JSON.parse(document.getElementById('platform-data').textContent || '[]');
      let session = loadSession();
      let pubkey = null;
      let profile = null;
      let connections = [];
      let providerObservations = {};
      let preferences = [];
      let instagramVideoDestinations = {};
      let youtubeVideoPrivacies = {};
      let snapchatVideoDestinations = {};
      let preferenceSaves = Promise.resolve();
      let accountLoaded = false;

      function $(id) {
        return document.getElementById(id);
      }

      function setStatus(message, type = 'ok') {
        const el = $('ui-status');
        if (!el) return;
        el.style.display = 'block';
        el.textContent = message;
        el.style.background = type === 'error' ? 'rgba(255,127,175,0.18)' : 'rgba(208,251,203,0.46)';
        el.style.borderColor = type === 'error' ? 'rgba(255,127,175,0.55)' : 'rgba(39,197,139,0.45)';
      }

      function connectionFailureMessage(platform, reason) {
        if (reason === 'provider_denied') return platformName(platform) + ' authorization was canceled or denied.';
        if (reason === 'callback_failed') return platformName(platform) + ' did not finish sign-in. Start a new connection.';
        if (reason === 'token_exchange_failed') return platformName(platform) + ' could not finish connecting. Contact support with the reference below.';
        if (reason === 'account_lookup_failed') return platformName(platform) + ' authorized, but the account could not be loaded. Contact support with the reference below.';
        if (reason === 'storage_failed') return platformName(platform) + ' authorized, but we could not save the connection. Try again.';
        return 'Platform connection failed. Try again when you are ready.';
      }

      function renderAuthControls() {
        const signedIn = !!session;
        document.body.classList.toggle('signed-in', signedIn);
        for (const id of ['login-button', 'login-button-secondary']) {
          $(id)?.toggleAttribute('hidden', signedIn);
        }
        $('logout-button').toggleAttribute('hidden', !signedIn);
      }

      const BECH32_CHARS = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';

      function bech32Polymod(values) {
        const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
        let chk = 1;
        for (const value of values) {
          const top = chk >> 25;
          chk = ((chk & 0x1ffffff) << 5) ^ value;
          for (let i = 0; i < 5; i++) {
            if ((top >> i) & 1) chk ^= GEN[i];
          }
        }
        return chk;
      }

      function npubEncode(hexPubkey) {
        const bytes = [];
        for (let i = 0; i < hexPubkey.length; i += 2) bytes.push(parseInt(hexPubkey.slice(i, i + 2), 16));
        const words = [];
        let acc = 0;
        let bits = 0;
        for (const byte of bytes) {
          acc = (acc << 8) | byte;
          bits += 8;
          while (bits >= 5) {
            bits -= 5;
            words.push((acc >> bits) & 31);
          }
        }
        if (bits > 0) words.push((acc << (5 - bits)) & 31);
        const hrp = 'npub';
        const expanded = [];
        for (const char of hrp) expanded.push(char.charCodeAt(0) >> 5);
        expanded.push(0);
        for (const char of hrp) expanded.push(char.charCodeAt(0) & 31);
        const poly = bech32Polymod(expanded.concat(words, [0, 0, 0, 0, 0, 0])) ^ 1;
        const checksum = [];
        for (let i = 0; i < 6; i++) checksum.push((poly >> (5 * (5 - i))) & 31);
        let out = hrp + '1';
        for (const word of words.concat(checksum)) out += BECH32_CHARS[word];
        return out;
      }

      function fetchProfile(hexPubkey) {
        return new Promise((resolve) => {
          let best = null;
          let openSockets = 0;
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            resolve(best);
          };
          const timer = setTimeout(finish, 4000);
          for (const relayUrl of PROFILE_RELAYS) {
            let ws;
            try {
              ws = new WebSocket(relayUrl);
            } catch {
              continue;
            }
            openSockets++;
            ws.onopen = () => {
              ws.send(JSON.stringify(['REQ', 'profile', { kinds: [0], authors: [hexPubkey], limit: 1 }]));
            };
            ws.onmessage = (msgEvent) => {
              try {
                const msg = JSON.parse(msgEvent.data);
                if (msg[0] === 'EVENT' && msg[2] && msg[2].kind === 0) {
                  if (!best || msg[2].created_at > best.created_at) best = msg[2];
                }
                if (msg[0] === 'EOSE') ws.close();
              } catch {}
            };
            ws.onerror = () => {
              try { ws.close(); } catch {}
            };
            ws.onclose = () => {
              openSockets--;
              if (openSockets <= 0) {
                clearTimeout(timer);
                finish();
              }
            };
          }
          if (openSockets === 0) {
            clearTimeout(timer);
            finish();
          }
        });
      }

      function renderAccount() {
        const box = $('account-box');
        if (!box) return;
        if (!session || !pubkey) {
          box.style.display = 'none';
          return;
        }
        box.style.display = 'flex';
        const npub = npubEncode(pubkey);
        const shortNpub = npub.slice(0, 12) + '\\u2026' + npub.slice(-6);
        const name = profile?.display_name || profile?.name || '';
        $('account-name').textContent = name ? 'Signed in as ' + name : 'Signed in as ' + shortNpub;
        const npubEl = $('account-npub');
        npubEl.textContent = shortNpub;
        npubEl.title = npub;
        const avatar = $('account-avatar');
        const picture = typeof profile?.picture === 'string' && /^https?:\\/\\//.test(profile.picture) ? profile.picture : '';
        avatar.toggleAttribute('hidden', !picture);
        if (picture) avatar.src = picture;
      }

      function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, (char) => ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;',
        }[char]));
      }

      function bytesToBase64Url(bytes) {
        let binary = '';
        for (const byte of bytes) binary += String.fromCharCode(byte);
        return btoa(binary).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/g, '');
      }

      function randomBase64Url(size) {
        const bytes = new Uint8Array(size);
        crypto.getRandomValues(bytes);
        return bytesToBase64Url(bytes);
      }

      async function sha256Base64Url(text) {
        const data = new TextEncoder().encode(text);
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
        return bytesToBase64Url(digest);
      }

      async function createPkce() {
        const verifier = randomBase64Url(32);
        const challenge = await sha256Base64Url(verifier);
        return { verifier, challenge };
      }

      function normalizeSession(raw) {
        if (!raw || typeof raw !== 'object') return null;
        const accessToken = raw.accessToken || raw.access_token || '';
        if (!accessToken) return null;
        return {
          accessToken,
          refreshToken: raw.refreshToken || raw.refresh_token || '',
          expiresAt: raw.expiresAt || (raw.expires_in ? Date.now() + Number(raw.expires_in) * 1000 : null),
          authorizationHandle: raw.authorizationHandle || raw.authorization_handle || '',
        };
      }

      function loadSession() {
        try {
          return normalizeSession(JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'));
        } catch {
          return null;
        }
      }

      function saveSession(nextSession) {
        session = nextSession;
        localStorage.setItem(SESSION_KEY, JSON.stringify(nextSession));
        renderAuthControls();
      }

      function clearSession() {
        session = null;
        pubkey = null;
        profile = null;
        connections = [];
        preferences = [];
        instagramVideoDestinations = {};
        youtubeVideoPrivacies = {};
        snapchatVideoDestinations = {};
        accountLoaded = false;
        localStorage.removeItem(SESSION_KEY);
        renderAuthControls();
        renderAccount();
        renderConnectRows();
        renderPreferenceRows();
      }

      function clearRejectedSession(response) {
        if (response.status !== 401 && response.status !== 403) return false;
        clearSession();
        return true;
      }

      function isExpired(nextSession) {
        return !!nextSession?.expiresAt && Date.now() >= Number(nextSession.expiresAt);
      }

      async function tokenRequest(body) {
        const resp = await fetch(KEYCAST_BASE + '/api/oauth/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(data.error_description || data.error || 'login.divine.video did not finish sign-in.');
        return data;
      }

      async function getValidSession() {
        let nextSession = session || loadSession();
        if (!nextSession) return null;
        if (isExpired(nextSession)) {
          clearSession();
          return null;
        }
        return nextSession;
      }

      async function api(path, init = {}) {
        const active = await getValidSession();
        if (!active?.accessToken) throw new Error('Login with Divine first.');
        const headers = new Headers(init.headers || {});
        headers.set('Authorization', 'Bearer ' + active.accessToken);
        if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
        const resp = await fetch(path, { ...init, headers });
        const data = await resp.json().catch(() => ({}));
        if (data.error?.code !== 'needs_reauth') clearRejectedSession(resp);
        if (!resp.ok) throw new Error(data.error?.message || data.error?.code || 'Request failed.');
        return data;
      }

      async function keycastPublicKey() {
        const active = await getValidSession();
        if (!active?.accessToken) throw new Error('Login with Divine first.');
        const resp = await fetch(KEYCAST_BASE + '/api/nostr', {
          method: 'POST',
          headers: {
            'Authorization': 'Bearer ' + active.accessToken,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ method: 'get_public_key', params: [] }),
        });
        clearRejectedSession(resp);
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || typeof data.result !== 'string') throw new Error(data.error || 'Could not read your Divine key.');
        return data.result.toLowerCase();
      }

      async function startLogin() {
        const pkce = await createPkce();
        const state = randomBase64Url(24);
        sessionStorage.setItem(PKCE_KEY, JSON.stringify(pkce));
        sessionStorage.setItem(STATE_KEY, state);
        sessionStorage.setItem(RETURN_KEY, window.location.pathname);
        const url = new URL(KEYCAST_BASE + '/api/oauth/authorize');
        url.searchParams.set('client_id', KEYCAST_CLIENT_ID);
        url.searchParams.set('redirect_uri', window.location.origin + window.location.pathname);
        url.searchParams.set('scope', KEYCAST_SCOPE);
        url.searchParams.set('code_challenge', pkce.challenge);
        url.searchParams.set('code_challenge_method', 'S256');
        url.searchParams.set('state', state);
        if (session?.authorizationHandle) url.searchParams.set('authorization_handle', session.authorizationHandle);
        window.location.href = url.toString();
      }

      async function handleLoginCallback() {
        const params = new URLSearchParams(window.location.search);
        const code = params.get('code');
        const error = params.get('error');
        if (!code && !error) return false;
        try {
          if (error) throw new Error(params.get('error_description') || error);
          const expectedState = sessionStorage.getItem(STATE_KEY);
          if (!expectedState || expectedState !== params.get('state')) throw new Error('Login state did not match.');
          const pkce = JSON.parse(sessionStorage.getItem(PKCE_KEY) || 'null');
          if (!pkce?.verifier) throw new Error('Missing login verifier. Start again.');
          const tokenData = await tokenRequest({
            grant_type: 'authorization_code',
            code,
            client_id: KEYCAST_CLIENT_ID,
            redirect_uri: window.location.origin + window.location.pathname,
            code_verifier: pkce.verifier,
          });
          const nextSession = normalizeSession(tokenData);
          if (!nextSession) throw new Error('login.divine.video returned an unusable session.');
          saveSession(nextSession);
          setStatus('Signed in with Divine.');
        } catch (err) {
          clearSession();
          setStatus(err.message || 'Could not finish Divine login.', 'error');
        } finally {
          sessionStorage.removeItem(PKCE_KEY);
          sessionStorage.removeItem(STATE_KEY);
          sessionStorage.removeItem(RETURN_KEY);
          params.delete('code');
          params.delete('state');
          params.delete('error');
          params.delete('error_description');
          window.history.replaceState({}, '', window.location.pathname + (params.toString() ? '?' + params.toString() : ''));
        }
        return true;
      }

      function selectedYouTubeConnection() {
        return connections.filter((item) => item.platform === 'youtube' && item.status === 'connected')
          .sort((a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt)[0];
      }

      function renderConnectRows() {
        const list = $('connect-list');
        if (!list) return;
        list.innerHTML = platforms.map((platform) => {
          const connection = platform.platform === 'youtube' ? selectedYouTubeConnection() : connections.find((item) => item.platform === platform.platform && item.status === 'connected');
          const disabled = !session || !platform.enabled || !!connection;
          const reconnect = connections.some((item) => item.platform === platform.platform && item.status === 'needs_reauth');
          const observation = providerObservations[platform.platform];
          const trouble = observation?.connection === 'degraded' || observation?.publishing === 'degraded';
          const label = connection ? 'Connected' : platform.enabled ? (reconnect ? 'Reconnect' : 'Connect') : 'Waiting';
          const accountLabel = connection
            ? (connection.externalAccountName || 'Connected account')
            : platform.enabled
              ? (reconnect ? 'Sign in again to resume publishing.' : 'Ready when you are.')
              : platform.platform === 'snapchat' ? 'Public Profile publishing requires approved app access.' : 'Provider keys are not configured yet.';
          return '<div class="connect-row">' +
            '<span><strong>' + escapeHtml(platformName(platform.platform)) + '</strong><small>' +
            escapeHtml(accountLabel + (trouble ? ' Provider is having trouble; connecting or publishing may fail.' : '')) +
            '</small></span>' +
            '<button class="mini-button" data-connect="' + escapeHtml(platform.platform) + '" ' + (disabled ? 'disabled' : '') + '>' + escapeHtml(label) + '</button>' +
            (connection && platform.platform === 'snapchat' ? '<button class="mini-button" data-snapchat-profile="' + escapeHtml(connection.id) + '">' + (connection.snapchatProfileConfirmed ? 'Change public profile' : 'Confirm public profile') + '</button>' : '') +
          '</div>';
        }).join('');
      }

      function instagramVideoDestination(videoId) {
        return instagramVideoDestinations[videoId] || preferences.find((item) => item.platform === 'instagram')?.instagramDestination || '';
      }

      function instagramDestinationLabel(value) {
        return { story: 'Story', reel: 'Reel', reel_feed: 'Reel + feed' }[value] || 'Existing Reel setting';
      }

      function instagramDestinationSelect(value, attributes, disabled) {
        const choices = [['story', 'Story'], ['reel', 'Reel'], ['reel_feed', 'Reel + feed']];
        return '<select aria-label="Instagram destination" ' + attributes + (disabled ? ' disabled' : '') + '>' +
          (!value ? '<option value="" selected disabled>Existing Reel setting</option>' : '') +
          choices.map(([key, label]) => '<option value="' + key + '" ' + (value === key ? 'selected' : '') + '>' + label + '</option>').join('') + '</select>';
      }

      function snapchatVideoDestination(videoId) {
        return snapchatVideoDestinations[videoId] || preferences.find((item) => item.platform === 'snapchat')?.snapchatDestination || 'spotlight';
      }

      function snapchatDestinationSelect(value, attributes, disabled) {
        return '<select aria-label="Snapchat destination" ' + attributes + (disabled ? ' disabled' : '') + '>' +
          [['spotlight', 'Spotlight'], ['story', 'Public Story']].map(([key, label]) => '<option value="' + key + '" ' + (value === key ? 'selected' : '') + '>' + label + '</option>').join('') + '</select>';
      }

      function youtubeVideoPrivacy(videoId) {
        return youtubeVideoPrivacies[videoId] || preferences.find((item) => item.platform === 'youtube')?.youtubePrivacyStatus || '${parseYouTubePrivacyStatus(env.YOUTUBE_DEFAULT_PRIVACY_STATUS)}';
      }

      function youtubePrivacySelect(value, attributes, disabled) {
        const choices = [['private', 'Private'], ['unlisted', 'Unlisted'], ['public', 'Public']];
        return '<select aria-label="YouTube visibility" ' + attributes + (disabled ? ' disabled' : '') + '>' +
          choices.map(([key, label]) => '<option value="' + key + '" ' + (value === key ? 'selected' : '') + '>' + label + '</option>').join('') + '</select>';
      }

      function renderPreferenceRows() {
        const list = $('preference-list');
        if (!list) return;
        if (!session) {
          list.innerHTML = '<div class="connect-row"><span><strong>Sign in to get started</strong><small>Your per-platform settings live here once you sign in.</small></span></div>';
          return;
        }
        if (!accountLoaded) {
          list.innerHTML = '<div class="connect-row"><span><strong>Loading…</strong><small>Fetching your crossposting settings.</small></span></div>';
          return;
        }
        list.innerHTML = platforms.map((platform) => {
          const pref = preferences.find((item) => item.platform === platform.platform);
          const connection = platform.platform === 'youtube' ? selectedYouTubeConnection() : connections.find((item) => item.platform === platform.platform && item.status === 'connected');
          const current = platform.supportsAutomatic === false && pref?.mode === 'automatic' ? 'disabled' : pref?.mode || 'disabled';
          const disabled = !connection || (platform.platform === 'snapchat' && !connection.snapchatProfileConfirmed);
          return '<div class="preference-row">' +
            '<span><strong>' + escapeHtml(platformName(platform.platform)) + '</strong><small>' +
            (connection ? (platform.supportsAutomatic === false ? 'Confirm each video before posting to TikTok.' : 'How should new Divine videos reach this platform?') : 'Connect this platform first to turn on crossposting.') +
            '</small></span>' +
            '<select data-preference="' + escapeHtml(platform.platform) + '" ' + (disabled ? 'disabled' : '') + '>' +
              '<option value="disabled" ' + (current === 'disabled' ? 'selected' : '') + '>Off</option>' +
              '<option value="manual" ' + (current === 'manual' ? 'selected' : '') + '>Manual</option>' +
              (platform.supportsAutomatic === false ? '' : '<option value="automatic" ' + (current === 'automatic' ? 'selected' : '') + '>Automatic</option>') +
            '</select>' +
            (platform.platform === 'snapchat' ? '<span style="grid-column: 1 / -1"><label>Default destination ' + snapchatDestinationSelect(pref?.snapchatDestination || 'spotlight', 'data-snapchat-default="true"', disabled) + '</label><small>Public profiles only. Spotlight uses the first 160 characters of your Divine text and a source link; Snapchat decides profile placement. Public Stories last 24 hours and carry a source link, without text overlays. Portrait MP4 required, at least 540×960, 6–60 seconds for Spotlight or 5–60 seconds for Story, up to 16 MiB.</small></span>' : '') +
            (platform.platform === 'youtube' ? '<span style="grid-column: 1 / -1"><label>Default visibility ' +
              youtubePrivacySelect(pref?.youtubePrivacyStatus || '${parseYouTubePrivacyStatus(env.YOUTUBE_DEFAULT_PRIVACY_STATUS)}', 'data-youtube-default="true"', disabled) + '</label>' +
              '<small>Private is visible only to you. Unlisted can be viewed with a link. Public is visible to everyone. YouTube decides whether a video is a Short.</small></span>' : '') +
            (platform.platform === 'instagram' ? '<span style="grid-column: 1 / -1"><label>Default destination ' +
              instagramDestinationSelect(pref?.instagramDestination, 'data-instagram-default="true"', false) + '</label>' +
              '<small>Professional Instagram account required (Creator or Business). Stories expire after 24 hours, without the caption or a link sticker. Story videos must be 3–60 seconds and at most 100 MB. Reel + feed also shares your Reel to the feed.</small></span>' : '') +
          '</div>';
        }).join('');
      }

      function platformName(platform) {
        if (platform === 'instagram') return 'Instagram';
        if (platform === 'tiktok') return 'TikTok';
        if (platform === 'x') return 'X';
        if (platform === 'youtube') return 'YouTube';
        if (platform === 'snapchat') return 'Snapchat';
        return platform;
      }

      async function refreshAccount() {
        session = await getValidSession();
        renderAuthControls();
        if (!session) {
          renderAccount();
          renderConnectRows();
          renderPreferenceRows();
          renderVideoRows();
          return;
        }
        pubkey = await keycastPublicKey();
        renderAccount();
        fetchProfile(pubkey).then((event) => {
          if (!event) return;
          try {
            profile = JSON.parse(event.content);
          } catch {
            return;
          }
          renderAccount();
        });
        const [connectionData, preferenceData] = await Promise.all([
          api('/connections'),
          api('/preferences'),
        ]);
        accountLoaded = true;
        connections = connectionData.connections || [];
        // Previews select one active account per platform. Match getActiveConnectionForPlatform
        // so a Resume button and its preview always refer to the same draft.
        for (const platform of ['instagram', 'tiktok']) {
          const active = connections.filter(item => item.platform === platform && item.status === 'connected')
            .sort((a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt)[0];
          connections = connections.filter(item => item.platform !== platform || item.status !== 'connected' || item === active);
        }
        preferences = preferenceData.preferences || [];
        renderConnectRows();
        renderPreferenceRows();
        loadVideos().catch(() => undefined);
      }

      const FUNNELCAKE_BASE = 'https://api.divine.video';
      let videos = [];
      const videoJobs = {};
      const videoPolls = {};

      async function loadVideos() {
        if (!pubkey) return;
        try {
          const resp = await fetch(FUNNELCAKE_BASE + '/api/v2/users/' + encodeURIComponent(pubkey) + '/videos?limit=10');
          const data = await resp.json().catch(() => ({}));
          videos = Array.isArray(data.data) ? data.data : [];
        } catch {
          videos = [];
        }
        renderVideoRows();
        videos.forEach((video) => pollJobs(video.id, { once: true }));
      }

      function jobLabel(job) {
        if (job.status === 'posted') {
          const linkLabel = job.platform === 'instagram' && job.instagramDestination
            ? (job.instagramDestination === 'story' ? 'View Story' : 'View Reel')
            : 'View post';
          const link = job.externalPostUrl
            ? ' <a href="' + escapeHtml(job.externalPostUrl) + '" target="_blank" rel="noopener">' + linkLabel + '</a>'
            : '';
          if (job.platform === 'youtube') {
            const privacy = job.youtubePrivacyStatus || '${parseYouTubePrivacyStatus(env.YOUTUBE_DEFAULT_PRIVACY_STATUS)}';
            const description = privacy === 'public' ? 'Published publicly to YouTube' : privacy === 'unlisted' ? 'Uploaded unlisted to YouTube' : 'Uploaded privately to YouTube';
            return description + '.' + link;
          }
          if (job.platform === 'snapchat') return 'Posted to Snapchat ' + (job.snapchatDestination === 'story' ? 'public Story' : 'Spotlight') + '.' + link;
          return 'Posted to ' + escapeHtml(platformName(job.platform)) + '.' + link;
        }
        if (job.platform === 'snapchat' && job.status === 'processing') return 'Snapchat is processing the ' + (job.snapchatDestination === 'story' ? 'public Story; waiting for readback.' : 'Spotlight; waiting for LIVE approval.');
        if (job.platform === 'tiktok' && job.status === 'processing') return 'TikTok is processing the video. This may take a few minutes…';
        if (job.platform === 'youtube' && job.status === 'processing') return 'YouTube is processing the upload…';
        if (job.status === 'failed') {
          if (job.errorCode === 'provider_payment_required') {
            return job.platform === 'x'
              ? 'The X developer app is out of API credits. Contact Divine support to resolve this.'
              : escapeHtml(platformName(job.platform)) + ' requires a billing update. Contact Divine support to resolve this.';
          }
          return escapeHtml(platformName(job.platform)) + ' failed: ' + escapeHtml(job.errorMessage || job.errorCode || 'unknown error');
        }
        if (job.status === 'needs_reauth') {
          return escapeHtml(platformName(job.platform)) + ' needs you to reconnect the account.';
        }
        if (job.status === 'skipped') {
          return escapeHtml(platformName(job.platform)) + ' skipped (job expired).';
        }
        return 'Sending to ' + escapeHtml(platformName(job.platform)) + '… (' + escapeHtml(job.status) + ')';
      }

      function renderVideoRows() {
        const list = $('video-list');
        if (!list) return;
        if (!session) {
          list.innerHTML = '<div class="connect-row"><span><strong>Sign in to get started</strong><small>Your recent Divine videos show up here.</small></span></div>';
          return;
        }
        const youtubeConnection = selectedYouTubeConnection();
        const connected = connections.filter((item) => item.status === 'connected' && platforms.some(provider => provider.platform === item.platform && provider.enabled) && (item.platform !== 'snapchat' || item.snapchatProfileConfirmed) && (item.platform !== 'youtube' || item.id === youtubeConnection?.id));
        if (accountLoaded && connected.length === 0) {
          list.innerHTML = '<div class="connect-row"><span><strong>Connect a platform first</strong><small>Once a platform is connected you can post any video from here.</small></span></div>';
          return;
        }
        if (videos.length === 0) {
          list.innerHTML = '<div class="connect-row"><span><strong>No videos yet</strong><small>Publish a video on Divine and it appears here.</small></span></div>';
          return;
        }
        list.innerHTML = videos.map((video) => {
          const title = video.title || 'Untitled video';
          const when = video.created_at ? new Date(video.created_at * 1000).toLocaleDateString() : '';
          const jobs = videoJobs[video.id] || [];
          const statusLine = jobs.length
            ? '<small>' + jobs.map((job) => jobLabel(job) + (job.platform === 'instagram' ? ' (' + instagramDestinationLabel(job.instagramDestination) + ')' : '')).join(' ') + '</small>'
            : '';
          const buttons = connected.map((connection) => {
            const existing = jobs.find((job) => job.platform === connection.platform && job.externalAccountId === connection.externalAccountId);
            const busy = existing && ['queued', 'uploading', 'processing', 'dispatching'].includes(existing.status);
            const posted = existing?.status === 'posted';
            let selector = '';
            if (connection.platform === 'instagram') {
              selector = instagramDestinationSelect(existing ? existing.instagramDestination : instagramVideoDestination(video.id),
                'data-instagram-video="' + escapeHtml(video.id) + '"', !!existing) + ' ';
            }
            if (connection.platform === 'snapchat') {
              selector = snapchatDestinationSelect(existing ? existing.snapchatDestination : snapchatVideoDestination(video.id), 'data-snapchat-video="' + escapeHtml(video.id) + '"', !!existing) + ' ';
            }
            if (connection.platform === 'youtube') {
              selector = youtubePrivacySelect(existing ? (existing.youtubePrivacyStatus || '${parseYouTubePrivacyStatus(env.YOUTUBE_DEFAULT_PRIVACY_STATUS)}') : youtubeVideoPrivacy(video.id),
                'data-youtube-video="' + escapeHtml(video.id) + '"', !!existing) + ' ';
            }
            const review = connection.platform === 'tiktok' || (connection.platform === 'instagram' && (existing ? existing.instagramDestination : instagramVideoDestination(video.id)) !== 'story');
            const action = review ? (hasCaptionDraft(video.id, connection) ? 'Resume caption for ' : 'Review for ') : 'Post to ';
            return selector + '<button class="mini-button" data-crosspost-video="' + escapeHtml(video.id) + '" data-crosspost-platform="' + escapeHtml(connection.platform) + '" ' + (review ? 'data-review="true" ' : '') + (busy || posted || (existing && review) ? 'disabled' : '') + '>' +
              (busy ? 'Sending…' : posted ? 'Posted to ' + escapeHtml(platformName(connection.platform)) : existing && review ? 'Already submitted' : action + escapeHtml(platformName(connection.platform))) + '</button>';
          }).join(' ');
          const thumb = typeof video.thumbnail === 'string' && video.thumbnail.startsWith('https://')
            ? '<img class="video-thumb" src="' + escapeHtml(video.thumbnail) + '" alt="" loading="lazy">'
            : '';
          return '<div class="connect-row' + (thumb ? ' video-row' : '') + '">' +
            thumb +
            '<span><strong>' + escapeHtml(title) + '</strong><small>' + escapeHtml(when) + '</small>' + statusLine + '</span>' +
            '<span>' + buttons + '</span>' +
          '</div>';
        }).join('');
      }

      async function pollJobs(videoId, options = {}) {
        try {
          const data = await api('/videos/' + videoId + '/crossposts');
          videoJobs[videoId] = data.jobs || [];
          renderVideoRows();
        } catch {
          return;
        }
        if (options.once) return;
        const active = (videoJobs[videoId] || []).some((job) =>
          job.status === 'queued' || job.status === 'uploading' || job.status === 'processing' || job.status === 'dispatching');
        clearTimeout(videoPolls[videoId]);
        if (active) {
          videoPolls[videoId] = setTimeout(() => pollJobs(videoId), 5000);
        }
      }

      ${captionDraftScript}
      function tiktokFormOptions(form, data) {
        const value = (name) => form.querySelector('[name="' + name + '"]');
        const info = data.creatorInfo;
        const privacyLevel = value('privacyLevel').value;
        const allowComment = value('allowComment').checked;
        const allowDuet = value('allowDuet').checked;
        const allowStitch = value('allowStitch').checked;
        const commercialContent = value('commercialContent').checked;
        const brandOrganic = commercialContent && value('brandOrganic').checked;
        const brandContent = commercialContent && value('brandContent').checked;
        const caption = value('confirmedCaption').value;
        if (!info.privacy_level_options.includes(privacyLevel) || !value('musicUsageConfirmed').checked || caption.length > 2200 ||
          (allowComment && info.comment_disabled) || (allowDuet && info.duet_disabled) || (allowStitch && info.stitch_disabled) ||
          (commercialContent && !brandOrganic && !brandContent) || (brandContent && !['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS'].includes(privacyLevel))) return null;
        return { connectionId: data.connectionId, creatorInfo: info, privacyLevel, allowComment, allowDuet, allowStitch,
          commercialContent, brandOrganic, brandContent, confirmedCaption: caption, musicUsageConfirmed: true, brandedContentConfirmed: !!brandContent };
      }

      function tiktokConfirmationMarkup(data, preview) {
        const info = data.creatorInfo;
        const privacyNames = { SELF_ONLY: 'Only me', PUBLIC_TO_EVERYONE: 'Everyone', MUTUAL_FOLLOW_FRIENDS: 'Friends', FOLLOWER_OF_CREATOR: 'Followers' };
        return '<form style="display:grid;gap:14px;max-width:560px;color:inherit">' +
          '<h2>Post to TikTok</h2><p>Posting to ' + escapeHtml(info.creator_nickname) + ' (@' + escapeHtml(info.creator_username) + ')</p>' +
          '<video controls playsinline preload="metadata" style="width:100%;max-height:280px" src="' + escapeHtml(preview.mediaUrl) + '"></video>' +
          '<p>' + escapeHtml(preview.durationSeconds) + ' seconds. This account allows up to ' + escapeHtml(info.max_video_post_duration_sec) + ' seconds.</p>' +
          '<label>Caption <textarea name="confirmedCaption" rows="5" style="display:block;width:100%">' + escapeHtml(preview.caption) + '</textarea></label>' +
          '<small>You can edit or remove all text. Maximum 2200 characters.</small>' +
          '<label>Who can view this video? <select name="privacyLevel"><option value="">Choose privacy</option>' +
          info.privacy_level_options.map((privacy) => '<option value="' + escapeHtml(privacy) + '">' + escapeHtml(privacyNames[privacy] || privacy) + '</option>').join('') + '</select></label>' +
          ['Comment', 'Duet', 'Stitch'].map((interaction) => {
            const forbidden = info[interaction.toLowerCase() + '_disabled'];
            return '<label style="opacity:' + (forbidden ? '0.5' : '1') + '"><input type="checkbox" name="allow' + interaction + '" ' + (forbidden ? 'disabled' : '') + '> Allow ' + interaction + (forbidden ? ' (disabled in TikTok settings)' : '') + '</label>';
          }).join('') +
          '<label><input type="checkbox" name="commercialContent"> Disclose commercial content</label>' +
          '<fieldset data-disclosures hidden><legend>This content promotes</legend>' +
          '<label><input type="checkbox" name="brandOrganic"> Your brand</label> ' +
          '<label><input type="checkbox" name="brandContent"> Branded content</label>' +
          '<p data-disclosure-label></p><small>Branded content visibility cannot be set to private. Choose Everyone or Friends.</small></fieldset>' +
          '<label><input type="checkbox" name="musicUsageConfirmed"> <span data-consent></span></label>' +
          '<p>After posting, processing may take a few minutes before your video is visible on your profile.</p>' +
          '<small data-confirmation-help>Choose privacy and agree to the declaration to continue.</small>' +
          '<div><button type="button" data-cancel>Cancel</button> <button type="submit" disabled>Post to TikTok</button></div></form>';
      }

      async function confirmTikTok(videoId) {
        const owner = pubkey;
        const [data, preview] = await Promise.all([api('/connections/tiktok/creator-info'), api('/videos/' + videoId + '/tiktok-preview')]);
        const key = captionDraftKey(owner, videoId, draftAccount(owner, 'tiktok', data.connectionId));
        if (!Number.isFinite(preview.durationSeconds) || preview.durationSeconds <= 0 || preview.durationSeconds > data.creatorInfo.max_video_post_duration_sec) {
          throw new Error('This video exceeds the current TikTok duration limit.');
        }
        const dialog = document.createElement('dialog');
        dialog.style.cssText = 'max-width:620px;width:90%;max-height:90vh;overflow:auto;background:var(--surface,#fff);color:var(--text,#111);border-radius:16px;padding:24px';
        dialog.innerHTML = tiktokConfirmationMarkup(data, preview);
        document.body.appendChild(dialog);
        const form = dialog.querySelector('form');
        const field = (name) => form.querySelector('[name="' + name + '"]');
        const consent = form.querySelector('[data-consent]');
        const refresh = (event) => {
          const commercial = field('commercialContent').checked;
          const branded = commercial && field('brandContent').checked;
          if (event && ['commercialContent', 'brandOrganic', 'brandContent'].includes(event.target.name)) field('musicUsageConfirmed').checked = false;
          form.querySelector('[data-disclosures]').hidden = !commercial;
          field('brandContent').disabled = field('privacyLevel').value === 'SELF_ONLY';
          for (const option of field('privacyLevel').options) if (['SELF_ONLY', 'FOLLOWER_OF_CREATOR'].includes(option.value)) option.disabled = branded;
          form.querySelector('[data-disclosure-label]').textContent = branded ? "Your video will be labeled as 'Paid partnership'" : commercial && field('brandOrganic').checked ? "Your video will be labeled as 'Promotional content'" : '';
          consent.innerHTML = "By posting, you agree to TikTok's " + (branded ? '<a href="https://www.tiktok.com/legal/page/global/bc-policy/en" target="_blank" rel="noopener">Branded Content Policy</a> and ' : '') + '<a href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en" target="_blank" rel="noopener">Music Usage Confirmation</a>.';
          const valid = !!tiktokFormOptions(form, data);
          form.querySelector('[type="submit"]').disabled = !valid;
          form.querySelector('[data-confirmation-help]').textContent = valid ? 'Ready to send this video with these choices.' : commercial && !field('brandOrganic').checked && !field('brandContent').checked ? 'You need to indicate if your content promotes yourself, a third party, or both.' : 'Choose privacy, review your caption and agree to the declaration to continue.';
        };
        form.addEventListener('change', refresh);
        form.addEventListener('input', refresh);
        dialog.showModal();
        return new Promise((resolve) => {
          const finish = (value) => { dialog.close(); dialog.remove(); resolve(value); };
          const clearDraft = attachCaptionDraft(form, key, finish, refresh);
          dialog.addEventListener('cancel', (event) => { event.preventDefault(); finish(null); });
          form.querySelector('[data-cancel]').addEventListener('click', () => finish(null));
          form.addEventListener('submit', (event) => {
            event.preventDefault();
            const options = tiktokFormOptions(form, data);
            if (options) finish({ options, clearDraft });
          });
        });
      }

      function snapchatProfileMarkup(data) {
        return '<form><h2>Choose a Snapchat public profile</h2><p>This profile is used for Spotlight and public Stories. Changing it turns automatic posting off.</p><select name="profileId" required><option value="">Choose a public profile</option>' + data.profiles.map((profile) => '<option value="' + escapeHtml(profile.id) + '">' + escapeHtml(profile.name) + '</option>').join('') + '</select><p>Public Profile API access does not include private or friends Stories.</p><button type="button" data-cancel>Cancel</button> <button type="submit">Confirm public profile</button></form>';
      }

      async function selectSnapchatProfile(connectionId) {
        const data = await api('/connections/snapchat/' + encodeURIComponent(connectionId) + '/profiles').catch(async (error) => {
          await refreshAccount().catch(() => undefined);
          throw error;
        });
        const dialog = document.createElement('dialog');
        dialog.innerHTML = snapchatProfileMarkup(data);
        document.body.appendChild(dialog);
        const form = dialog.querySelector('form');
        dialog.showModal();
        const selected = await new Promise((resolve) => {
          const finish = (value) => { dialog.close(); dialog.remove(); resolve(value); };
          dialog.addEventListener('cancel', (event) => { event.preventDefault(); finish(null); });
          form.querySelector('[data-cancel]').addEventListener('click', () => finish(null));
          form.addEventListener('submit', (event) => { event.preventDefault(); const value = form.querySelector('[name="profileId"]').value; if (data.profiles.some(profile => profile.id === value)) finish(value); });
        });
        if (!selected) return;
        await api('/connections/snapchat/' + encodeURIComponent(connectionId) + '/profile', { method: 'POST', body: JSON.stringify({ profileId: selected, confirmed: true }) }).catch(async (error) => {
          await refreshAccount().catch(() => undefined);
          throw error;
        });
        await refreshAccount();
        setStatus('Snapchat public profile confirmed. Crossposting is manual until you choose automatic.');
      }

      async function triggerCrosspost(videoId, platform) {
        let snapchatProfile;
        let snapchatDestination;
        if (platform === 'snapchat') {
          const account = connections.find((item) => item.platform === 'snapchat' && item.status === 'connected');
          snapchatProfile = { connectionId: account?.id, profileId: account?.externalAccountId };
          snapchatDestination = snapchatVideoDestination(videoId);
          const destination = snapchatDestination;
          if (!window.confirm('Post this Divine video to ' + (account?.externalAccountName || 'your public profile') + ' as ' + (destination === 'story' ? 'a public Story? This shares a source link without text overlays.' : 'Spotlight? The first 160 characters of your Divine text and a source link are included. Snapchat must approve it before it is live.'))) { renderVideoRows(); return; }
        }
        const instagram = platform === 'instagram' && instagramVideoDestination(videoId) ? { instagramDestination: instagramVideoDestination(videoId) } : {};
        let review;
        if (platform === 'instagram' && instagram.instagramDestination !== 'story') {
          review = await confirmReel(videoId, instagram.instagramDestination);
          if (!review) { renderVideoRows(); return; }
          instagram.instagramReelOptions = review.options;
        }
        let tiktokPostOptions;
        if (platform === 'tiktok') {
          review = await confirmTikTok(videoId).catch(async (error) => {
            await refreshAccount().catch(() => undefined);
            throw error;
          });
          if (!review) { renderVideoRows(); return; }
          tiktokPostOptions = review.options;
        }
        let youtubeChannel;
        let youtubePrivacyStatus;
        if (platform === 'youtube') {
          const account = selectedYouTubeConnection();
          if (!account) throw new Error('Reload and confirm your YouTube channel before uploading.');
          youtubeChannel = { connectionId: account.id, channelId: account.externalAccountId };
          youtubePrivacyStatus = youtubeVideoPrivacy(videoId);
          if (!window.confirm('Upload this Divine video to ' + (account.externalAccountName || account.externalAccountId) + ' with ' + youtubePrivacyStatus + ' visibility?')) {
            renderVideoRows();
            return;
          }
        }
        const data = await api('/videos/' + videoId + '/crossposts', {
          method: 'POST',
          body: JSON.stringify({ platforms: [platform], ...(platform === 'snapchat' ? { snapchatProfile, snapchatDestination } : {}), ...(platform === 'tiktok' ? { tiktokPostOptions } : {}), ...(platform === 'youtube' ? { youtubeChannel, youtubePrivacyStatus } : {}), ...instagram }),
        }).catch(async (error) => {
          if (review || platform === 'snapchat' || platform === 'youtube') await refreshAccount().catch(() => undefined);
          throw error;
        });
        videoJobs[videoId] = data.jobs || [];
        renderVideoRows();
        const job = videoJobs[videoId].find(item => item.platform === platform);
        if (review && (!job || job.caption !== review.options.confirmedCaption || job.connectionId !== review.options.connectionId ||
            (platform === 'instagram' && (job.instagramDestination || null) !== (instagram.instagramDestination || null)) ||
            (platform === 'tiktok' && Object.keys(review.options).some(key => key !== 'creatorInfo' && job.tiktokPostOptions?.[key] !== review.options[key])))) {
          setStatus('Could not confirm these choices. Check the existing job for this video.', 'error');
        } else if (review && ['failed', 'skipped', 'needs_reauth'].includes(job.status)) {
          setStatus('This video already has a job. Check its status before trying again.', 'error');
        } else {
          setStatus('Crosspost to ' + platformName(platform) + ' started.');
          if (review) review.clearDraft();
        }
        clearTimeout(videoPolls[videoId]);
        videoPolls[videoId] = setTimeout(() => pollJobs(videoId), 5000);
      }

      async function connectPlatform(platform) {
        const data = await api('/connections/' + platform + '/start', {
          method: 'POST',
          body: JSON.stringify({ returnUrl: window.location.origin + '/' }),
        });
        window.location.href = data.authorizationUrl;
      }

      async function updatePreference(platform, mode, instagramDestination, youtubePrivacyStatus, snapchatDestination) {
        await api('/preferences/' + platform, {
          method: 'PUT',
          body: JSON.stringify({ mode, ...(snapchatDestination ? { snapchatDestination } : {}), ...(youtubePrivacyStatus ? { youtubePrivacyStatus } : {}), ...(instagramDestination ? { instagramDestination } : {}) }),
        });
        setStatus(platformName(platform) + ' crossposting set to ' + mode + '.');
        await refreshAccount();
      }

      document.addEventListener('click', async (event) => {
        const target = event.target;
        try {
          if (target?.id === 'login-button' || target?.id === 'login-button-secondary') {
            await startLogin();
          }
          if (target?.id === 'logout-button') {
            clearSession();
            setStatus('Logged out.');
            renderConnectRows();
            renderPreferenceRows();
            renderVideoRows();
          }
          if (target?.dataset?.snapchatProfile) { await selectSnapchatProfile(target.dataset.snapchatProfile); }
          if (target?.dataset?.connect) {
            await connectPlatform(target.dataset.connect);
          }
          if (target?.dataset?.crosspostVideo) {
            // Feedback before the round trip, not after it. The POST can take
            // seconds, and the button previously stayed enabled and unchanged
            // that whole time, which reads as "nothing happened" and invites a
            // second click. The server is idempotent per (video, platform), so
            // a double click never duplicated a post -- but the user could not
            // know that.
            if (target.disabled) return;
            target.disabled = true;
            const previousLabel = target.textContent;
            if (target.dataset.review) {
              if (target.dataset.crosspostPlatform === 'instagram' && instagramVideoDestination(target.dataset.crosspostVideo) === 'story') {
                renderVideoRows();
                return;
              }
              target.textContent = 'Loading preview…';
            } else {
              target.textContent = 'Sending...';
            }
            try {
              await triggerCrosspost(target.dataset.crosspostVideo, target.dataset.crosspostPlatform);
            } catch (err) {
              // renderVideoRows() replaces these buttons on success. On failure
              // it does not, so this one has to be usable again.
              target.disabled = false;
              target.textContent = previousLabel;
              throw err;
            }
          }
        } catch (err) {
          setStatus(err.message || 'Something broke. Try again.', 'error');
        }
      });

      document.addEventListener('change', async (event) => {
        const target = event.target;
        if (target?.dataset?.instagramVideo) {
          instagramVideoDestinations[target.dataset.instagramVideo] = target.value;
          renderVideoRows();
          return;
        }
        if (target?.dataset?.snapchatVideo) { snapchatVideoDestinations[target.dataset.snapchatVideo] = target.value; return; }
        if (target?.dataset?.youtubeVideo) {
          youtubeVideoPrivacies[target.dataset.youtubeVideo] = target.value;
          return;
        }
        if (!target?.dataset?.preference && !target?.dataset?.instagramDefault && !target?.dataset?.youtubeDefault && !target?.dataset?.snapchatDefault) return;
        const platform = target.dataset.snapchatDefault ? 'snapchat' : target.dataset.youtubeDefault ? 'youtube' : target.dataset.instagramDefault ? 'instagram' : target.dataset.preference;
        const value = target.value;
        // Saves run one at a time so a destination save reads the mode the previous save stored.
        preferenceSaves = preferenceSaves.then(async () => {
          try {
            if (target.dataset.snapchatDefault) {
              const mode = preferences.find((item) => item.platform === 'snapchat')?.mode || 'disabled';
              await updatePreference('snapchat', mode, undefined, undefined, value);
            } else if (target.dataset.youtubeDefault) {
              const mode = preferences.find((item) => item.platform === 'youtube')?.mode || 'disabled';
              await updatePreference('youtube', mode, undefined, value);
            } else if (target.dataset.instagramDefault) {
              const connected = connections.some((item) => item.platform === 'instagram' && item.status === 'connected');
              const mode = connected ? (preferences.find((item) => item.platform === 'instagram')?.mode || 'disabled') : 'disabled';
              await updatePreference('instagram', mode, value);
            } else {
              await updatePreference(platform, value);
            }
          } catch (err) {
            setStatus(err.message || 'Could not update crossposting setting.', 'error');
            await refreshAccount().catch(() => undefined);
          }
        });
        await preferenceSaves;
      });

      (async function boot() {
        renderAuthControls();
        renderConnectRows();
        renderPreferenceRows();
        fetch('/provider-health').then(response => { if (!response.ok) throw new Error(); return response.json(); }).then(data => {
          providerObservations = Object.fromEntries(data.platforms.map(provider => [provider.platform, provider]));
          renderConnectRows();
          for (const provider of data.platforms) {
            const row = document.querySelector('[data-provider-status="' + provider.platform + '"]');
            if (!row || !provider.enabled) continue;
            row.querySelector('small').textContent = 'Connection: ' + provider.connection + '. Publishing: ' + provider.publishing + '.';
            row.querySelector('.status').textContent = provider.connection === 'degraded' || provider.publishing === 'degraded' ? 'Having trouble' : 'Configured';
          }
        }).catch(() => { /* Configured is not a claim of observed health. */ });
        await handleLoginCallback();
        await refreshAccount().catch((err) => {
          if (session) setStatus(err.message || 'Could not load your crossposting setup.', 'error');
        });
        const params = new URLSearchParams(window.location.search);
        if (params.get('connection') === 'connected') {
          setStatus(platformName(params.get('platform')) + ' connected.');
        }
        if (params.get('connection') === 'failed') {
          setStatus(connectionFailureMessage(params.get('platform'), params.get('reason')) + (params.get('support') ? ' Support reference: ' + params.get('support') : ''), 'error');
        }
        if (params.has('connection')) {
          params.delete('connection');
          params.delete('platform');
          params.delete('reason');
          params.delete('support');
          window.history.replaceState({}, '', window.location.pathname + (params.toString() ? '?' + params.toString() : ''));
        }
      })();
    </script>
  </body>
</html>`
}

health.get('/', (c) => htmlResponse(renderHome(c.env)))
health.get('/health', (c) => c.json({ ok: true, service: 'divine-connections', release: c.env.RELEASE_SHA ?? 'unknown' }))
