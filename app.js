
// ─── Imports ────────────────────────────────────────────────────────
import {
  generateSecretKey,
  getPublicKey,
  finalizeEvent,
  nip04,
  nip59,
} from 'https://esm.sh/nostr-tools@2.10.4';

// ─── Constants ──────────────────────────────────────────────────────
// Free CORS proxies are unreliable and often break.
// The app falls back to a paste option if direct fetch fails.
const RESPONSE_TIMEOUT = 8000;    // ms to wait for relay response
const TEST_DELAY = 1500;          // ms between tests (avoids rate limiting) — adjustable via slider
const CONNECT_TIMEOUT = 5000;     // ms for WebSocket connection


// ─── NIP Descriptions (user-facing) ─────────────────────────────────
const SIGNIFICANT_NIPS = new Set([
  1, 2, 4, 5, 7, 9, 14, 17, 19, 23, 24, 25, 28, 30, 36, 38, 40, 42, 46, 47,
  50, 51, 52, 53, 54, 56, 57, 58, 65, 71, 72, 75, 77, 78, 84, 89, 92, 96, 98, 99,
]);

const NIP_LABELS = {
  1:  'Basic event publishing and subscription',
  2:  'Follow list (kind 3 contact list)',
  4:  'Encrypted direct messages (legacy, kind 4)',
  5:  'NIP-05 verified DNS identifiers',
  7:  'Reactions / likes (kind 7)',
  9:  'Event deletion requests (kind 5)',
  13: 'Proof-of-work (NIP-13, kind 1 with PoW tag)',
  14: 'Subject tags for conversation threading',
  17: 'Gift-wrapped encrypted messages (modern DM, kind 1059)',
  19: 'Human-readable identifiers (npub, note, nprofile…)',
  23: 'Long-form content (kind 30023, NIP‑23)',
  24: 'Lightning Network tips / zaps (kind 9735)',
  25: 'Reactions (formal event kind 7 spec)',
  28: 'Public chat channels (kinds 40–44)',
  30: 'Custom emoji reactions',
  36: 'Sensitive content / NSFW labeling',
  38: 'User statuses (kind 30315)',
  40: 'Expiring events',
  42: 'Relay authentication (AUTH)',
  46: 'Nostr Connect (remote signing / bunker)',
  47: 'Nostr Wallet Connect (NWC)',
  50: 'Search filter support',
  51: 'Lists (mute, pin, bookmarks; kinds 30000–30003)',
  52: 'Calendar events (kinds 31922–31923)',
  53: 'Live activities / streaming (kind 30311)',
  54: 'Wiki-style content (kind 30818)',
  56: 'Reporting events (kinds 1984–1985)',
  57: 'Lightning zaps (kind 9735 receipts)',
  58: 'User badges (kinds 30008–30009)',
  65: 'Relay list metadata (kind 10002)',
  71: 'Video events (kind 34235)',
  72: 'Moderated communities (kind 34550)',
  75: 'Zap goals / fundraising (kind 9041)',
  77: 'Negentropy / event set reconciliation',
  78: 'Application-specific data (kind 30078)',
  84: 'Highlights (kind 9802)',
  89: 'Recommended application handlers',
  92: 'Media attachments (imeta tag)',
  96: 'File uploads / media hosting',
  98: 'OpenTimestamps attestations (kind 1040)',
  99: 'Classified listings (kind 30403)',
};

// ─── Test Definitions ───────────────────────────────────────────────
const TESTS = [
  {
    id: 'publish_note',
    label: 'Publish a note (kind 1)',
    defaultOn: true,
    async run(ctx) {
      const ev = makeEvent(ctx, 1, 'Hello from Nostr Relay Evaluator! ' + randomTag(), []);
      await sendAndCheckOK(ctx, ev);
      ctx.lastEvent = ev;
    },
  },
  {
    id: 'publish_reply',
    label: 'Publish a reply (kind 1 with reply tags)',
    defaultOn: true,
    async run(ctx) {
      // Use the note from the previous test as the parent, or a dummy
      const parent = ctx.lastEvent || makeEvent(ctx, 1, 'dummy', []);
      const ev = makeEvent(ctx, 1, 'This is a reply from the evaluator. ' + randomTag(), [
        ['e', parent.id, ctx.relayUrl, 'reply'],
        ['p', parent.pubkey],
      ]);
      await sendAndCheckOK(ctx, ev);
    },
  },
  {
    id: 'publish_reaction',
    label: 'Publish a reaction (kind 7)',
    defaultOn: false,
    async run(ctx) {
      const target = ctx.lastEvent || makeEvent(ctx, 1, 'dummy', []);
      const ev = makeEvent(ctx, 7, '+', [
        ['e', target.id],
        ['p', target.pubkey],
      ]);
      await sendAndCheckOK(ctx, ev);
    },
  },
  {
    id: 'search',
    label: 'Search (NIP‑50)',
    defaultOn: false,
    async run(ctx) {
      const subId = 'eval-search-' + Math.random().toString(36).slice(2, 8);
      const msg = JSON.stringify(['REQ', subId, { search: 'nostr', limit: 1 }]);
      const resp = await sendAndWait(ctx.ws, msg, (data) => {
        const [type, id] = data;
        return (type === 'EOSE' && id === subId) ||
               (type === 'CLOSED' && id === subId);
      }, RESPONSE_TIMEOUT);
      if (resp[0] === 'CLOSED') {
        throw new Error('Relay rejected search filter: ' + (resp[2] || 'no reason given'));
      }
      // received EOSE → search supported
    },
  },
  {
    id: 'legacy_dm',
    label: 'Send a legacy DM (NIP‑04, kind 4)',
    defaultOn: false,
    async run(ctx) {
      const msg = 'Secret relay test message from evaluator.';
      const ciphertext = await nip04.encrypt(ctx.sk, ctx.recipientPk, msg);
      const ev = makeEvent(ctx, 4, ciphertext, [
        ['p', ctx.recipientPk],
      ]);
      await sendAndCheckOK(ctx, ev);
    },
  },
  {
    id: 'modern_dm',
    label: 'Send a modern DM (NIP‑17, kind 1059)',
    defaultOn: false,
    async run(ctx) {
      // nip59.wrapEvent creates a kind-14 rumor, seals it, then gift-wraps it
      // Returns a fully-signed kind-1059 event ready to publish
      // API: wrapEvent(rumorContent, senderPrivateKey, recipientPubkey)
      // The rumor content must include kind (14 = private DM) for serialization
      const wrap = nip59.wrapEvent(
        { kind: 14, content: 'Hello from evaluator!' },
        ctx.sk,
        ctx.recipientPk
      );
      await sendAndCheckOK(ctx, wrap);
    },
  },
  {
    id: 'backfeed',
    label: 'Subscribe to notes (NIP‑01)',
    defaultOn: true,
    async run(ctx) {
      const subId = 'eval-backfeed-' + Math.random().toString(36).slice(2, 8);
      const msg = JSON.stringify(['REQ', subId, { kinds: [1], limit: 1 }]);
      const resp = await sendAndWait(ctx.ws, msg, (data) => {
        const [type, id] = data;
        return (type === 'EVENT' && id === subId) ||
               (type === 'EOSE' && id === subId) ||
               (type === 'CLOSED' && id === subId);
      }, RESPONSE_TIMEOUT);
      if (resp[0] === 'CLOSED') {
        throw new Error('Relay rejected subscription: ' + (resp[2] || 'no reason given'));
      }
      // EVENT or EOSE → basic subscription works
    },
  },
  {
    id: 'marmot_inbox_list',
    label: 'Publish DM inbox relay list (kind 10050, NIP‑17)',
    defaultOn: false,
    async run(ctx) {
      // Kind 10050 is the NIP-17 DM inbox relay list, reused by Marmot
      // for welcome delivery. Tests if the relay accepts it.
      const ev = makeEvent(ctx, 10050, '', [
        ['relay', ctx.relayUrl],
      ]);
      await sendAndCheckOK(ctx, ev);
    },
  },
  {
    id: 'publish_relay_list',
    label: 'Publish outbox relay list (kind 10002, NIP‑65)',
    defaultOn: false,
    async run(ctx) {
      // Kind 10002 is the NIP-65 relay list used for the outbox model.
      // Every Nostr client publishes this to tell others which relays to use.
      const ev = makeEvent(ctx, 10002, '', [
        ['r', ctx.relayUrl, 'write'],
      ]);
      await sendAndCheckOK(ctx, ev);
    },
  },
  {
    id: 'publish_contact_list',
    label: 'Publish follow list (kind 3, NIP‑02)',
    defaultOn: false,
    async run(ctx) {
      // Kind 3 is the NIP-02 contact list (follow list).
      // Includes the recipient pubkey as a p-tag to make it realistic.
      const ev = makeEvent(ctx, 3, '', [
        ['p', ctx.recipientPk, ctx.relayUrl],
      ]);
      await sendAndCheckOK(ctx, ev);
    },
  },
  {
    id: 'publish_deletion',
    label: 'Publish deletion request (kind 5, NIP‑09)',
    defaultOn: false,
    async run(ctx) {
      // Kind 5 is a deletion request. We use a dummy event id to reference.
      // This tests if the relay accepts event deletion requests.
      const dummyId = '0000000000000000000000000000000000000000000000000000000000000000';
      const ev = makeEvent(ctx, 5, 'Test deletion request from evaluator', [
        ['e', dummyId],
      ]);
      await sendAndCheckOK(ctx, ev);
    },
  },
  {
    id: 'publish_list',
    label: 'Publish a list (kind 30000, NIP‑51)',
    defaultOn: false,
    async run(ctx) {
      // Kind 30000 is a parameterized replaceable event (NIP-33) used for
      // NIP-51 generic lists like mute lists, pin lists, bookmark lists, etc.
      const ev = makeEvent(ctx, 30000, '', [
        ['d', 'relay-eval-test'],
        ['p', ctx.recipientPk],
      ]);
      await sendAndCheckOK(ctx, ev);
    },
  },
  {
    id: 'publish_longform',
    label: 'Publish long-form note (kind 30023, NIP‑23)',
    defaultOn: false,
    async run(ctx) {
      // Kind 30023 is a parameterized replaceable event for long-form content
      // like blog posts and articles. Uses a d tag for the identifier.
      const ev = makeEvent(ctx, 30023, '# Long-form Test\n\nThis is a test of NIP-23 long-form content support.', [
        ['d', 'relay-eval-' + randomTag()],
        ['title', 'RelayRider Test Post'],
      ]);
      await sendAndCheckOK(ctx, ev);
    },
  },
  {
    id: 'publish_pow',
    label: 'Publish a note with proof-of-work (NIP‑13)',
    defaultOn: false,
    async run(ctx) {
      // Publish a kind-1 event with a nonce tag for proof-of-work.
      // The relay may require a minimum difficulty; we send a minimal PoW
      // attempt and let the relay decide.
      const ev = makeEvent(ctx, 1, 'PoW test from RelayRider ' + randomTag(), [
        ['nonce', '1', '1'],
      ]);
      await sendAndCheckOK(ctx, ev);
    },
  },
  {
    id: 'marmot_keypackage',
    label: 'Publish a Marmot KeyPackage (kind 30443)',
    defaultOn: false,
    async run(ctx) {
      // Kind 30443 is an addressable/replaceable event used by the Marmot protocol.
      // We publish a minimal valid KeyPackage-shaped event to verify the relay accepts it.
      const dTag = randomTag() + randomTag(); // 12-char slot id
      const ev = makeEvent(ctx, 30443, '', [
        ['d', dTag],
        ['mls_protocol_version', '1.0'],
        ['i', 'aabbccdd' + randomTag() + randomTag()],
        ['mls_ciphersuite', '0x0001'],
        ['mls_extensions', '0x0006', '0xf2f1'],
        ['mls_proposals', '0x0001'],
        ['app_components', 'marmot.transport.nostr.routing.v1'],
      ]);
      await sendAndCheckOK(ctx, ev);
    },
  },
  {
    id: 'marmot_query_kp',
    label: 'Query KeyPackages by author (kind 30443)',
    defaultOn: false,
    async run(ctx) {
      // Test that the relay allows subscription queries for kind 30443 by author.
      // This is how other users discover your KeyPackages to invite you to groups.
      const subId = 'eval-marmot-kp-' + Math.random().toString(36).slice(2, 8);
      const msg = JSON.stringify(['REQ', subId, { kinds: [30443], authors: [ctx.pk], limit: 1 }]);
      const resp = await sendAndWait(ctx.ws, msg, (data) => {
        const [type, id] = data;
        return (type === 'EOSE' && id === subId) ||
               (type === 'EVENT' && id === subId) ||
               (type === 'CLOSED' && id === subId);
      }, RESPONSE_TIMEOUT);
      if (resp[0] === 'CLOSED') {
        throw new Error('Relay rejected subscription: ' + (resp[2] || 'no reason given'));
      }
    },
  },
];

// ─── State ──────────────────────────────────────────────────────────
const state = {
  relayUrl: '',
  nip11: null,
  ws: null,
  sk: null,
  pk: null,
  recipientSk: null,
  recipientPk: null,
  lastEvent: null,
  connected: false,
  running: false,
};

// ─── DOM refs ───────────────────────────────────────────────────────
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const urlInput       = $('#relay-url');
const fetchBtn       = $('#fetch-info');
const statusEl       = $('#connection-status');
const statusDot      = $('#status-dot');
const statusText     = $('#status-text');
const statusLatency  = $('#status-latency');
const reportSection  = $('#report-section');
const reportContent  = $('#report-content');
const testsSection   = $('#tests-section');
const testList       = $('#test-list');
const runBtn         = $('#run-tests');
const selectAllBtn   = $('#select-all');
const deselectAllBtn = $('#deselect-all');
const testCount      = $('#test-count');
const resultsSection = $('#results-section');
const resultsList    = $('#results-list');

// ─── Helpers ────────────────────────────────────────────────────────
function randomTag() { return Math.random().toString(36).slice(2, 8); }

function makeEvent(ctx, kind, content, tags) {
  const template = {
    kind,
    created_at: Math.floor(Date.now() / 1000),
    tags: tags || [],
    content,
  };
  return finalizeEvent(template, ctx.sk);
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function now() { return performance.now(); }

// ─── WebSocket helpers ──────────────────────────────────────────────
function sendAndWait(ws, msg, predicate, timeout) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.removeEventListener('message', handler);
      reject(new Error('No response from relay (timeout)'));
    }, timeout);
    const handler = (event) => {
      let data;
      try { data = JSON.parse(event.data); } catch { return; }
      // Handle NIP-42 AUTH challenges inline — respond and keep waiting
      if (Array.isArray(data) && data[0] === 'AUTH' && data[1] && state.sk) {
        const authEvent = finalizeEvent({
          kind: 22242,
          created_at: Math.floor(Date.now() / 1000),
          tags: [
            ['relay', state.relayUrl],
            ['challenge', data[1]],
          ],
          content: '',
        }, state.sk);
        ws.send(JSON.stringify(['AUTH', authEvent]));
        return;
      }
      if (predicate(data)) {
        clearTimeout(timer);
        ws.removeEventListener('message', handler);
        resolve(data);
      }
    };
    ws.addEventListener('message', handler);
    try { ws.send(msg); } catch (e) {
      clearTimeout(timer);
      ws.removeEventListener('message', handler);
      reject(new Error('Failed to send: ' + e.message));
    }
  });
}

function sendAndCheckOK(ctx, event) {
  const msg = JSON.stringify(['EVENT', event]);
  return sendAndWait(ctx.ws, msg, (data) => {
    return Array.isArray(data) && data[0] === 'OK' && data[1] === event.id;
  }, RESPONSE_TIMEOUT).then(resp => {
    if (resp[2] !== true) {
      throw new Error('Relay rejected event: ' + (resp[3] || 'no reason given'));
    }
  });
}

// ─── Connection Management ──────────────────────────────────────────
function setStatus(stateName, label, latency) {
  statusEl.classList.add('visible');
  const dots = { disconnected: 'disconnected', connecting: 'connecting', connected: 'connected', error: 'error' };
  statusDot.className = 'status-dot ' + (dots[stateName] || 'disconnected');
  statusText.textContent = label;
  statusLatency.textContent = latency ? `${latency}ms` : '';
}

function connectToRelay(url) {
  return new Promise((resolve, reject) => {
    if (state.ws) {
      closeConnection();
    }
    setStatus('connecting', 'Connecting…');
    const start = now();
    let resolved = false;

    const ws = new WebSocket(url);
    const timer = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        ws.close();
        reject(new Error('Connection timed out'));
      }
    }, CONNECT_TIMEOUT);

    ws.addEventListener('open', () => {
      if (resolved) return;
      // Wait briefly for an AUTH challenge before resolving
      const authTimer = setTimeout(() => {
        // No AUTH challenge received within 500ms — proceed without auth
        if (resolved) return;
        resolved = true;
        clearTimeout(timer);
        const latency = Math.round(now() - start);
        state.ws = ws;
        state.connected = true;
        setStatus('connected', 'Connected', latency);
        resolve(ws);
      }, 500);
      // Listen for AUTH challenge on the open connection
      const authHandler = (e) => {
        let data;
        try { data = JSON.parse(e.data); } catch { return; }
        if (!Array.isArray(data) || data[0] !== 'AUTH' || !data[1] || !state.sk) return;
        // Got an AUTH challenge — respond and then resolve
        ws.removeEventListener('message', authHandler);
        clearTimeout(authTimer);
        const authEvent = finalizeEvent({
          kind: 22242,
          created_at: Math.floor(Date.now() / 1000),
          tags: [
            ['relay', url],
            ['challenge', data[1]],
          ],
          content: '',
        }, state.sk);
        ws.send(JSON.stringify(['AUTH', authEvent]));
        // Wait a moment for the relay to process auth, then resolve
        setTimeout(() => {
          if (resolved) return;
          resolved = true;
          clearTimeout(timer);
          const latency = Math.round(now() - start);
          state.ws = ws;
          state.connected = true;
          setStatus('connected', 'Connected', latency);
          resolve(ws);
        }, 300);
      };
      ws.addEventListener('message', authHandler);
    });

    ws.addEventListener('error', () => {
      if (resolved) return;
      resolved = true;
      clearTimeout(timer);
      setStatus('error', 'Connection failed');
      reject(new Error('WebSocket connection error'));
    });

    ws.addEventListener('close', (e) => {
      state.connected = false;
      state.ws = null;
      if (!resolved) {
        resolved = true;
        clearTimeout(timer);
        setStatus('error', 'Connection closed unexpectedly');
        reject(new Error('Connection closed: ' + (e.reason || 'unknown')));
      } else {
        setStatus('disconnected', 'Disconnected');
      }
    });
  });
}

function closeConnection() {
  if (state.ws) {
    try { state.ws.close(); } catch { /* ignore */ }
    state.ws = null;
  }
  state.connected = false;
  setStatus('disconnected', 'Disconnected');
}

// ─── NIP-11 Fetching ────────────────────────────────────────────────
function relayUrlToHttp(url) {
  return url.replace(/^wss:\/\//, 'https://').replace(/^ws:\/\//, 'http://');
}

async function fetchNip11(relayUrl) {
  const httpUrl = relayUrlToHttp(relayUrl);
  const headers = { 'Accept': 'application/nostr+json' };

  // Try direct fetch first with a timeout for dead relays
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    const resp = await fetch(httpUrl, { headers, mode: 'cors', signal: controller.signal });
    clearTimeout(timeoutId);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return await resp.json();
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Direct fetch failed: relay did not respond (timeout)');
    }
    // Likely CORS or network error — throw so caller can offer fallback
    throw new Error('Direct fetch failed: ' + err.message);
  }
}

// CORS proxy fetching is removed — public proxies are unreliable.
// Falls back to manual paste below.

// ─── NIP-11 Rendering ───────────────────────────────────────────────
function renderNip11(data) {
  const parts = [];

  // Name / description
  if (data.name) parts.push(`<div class="report-item"><strong>${escHtml(data.name)}</strong></div>`);
  if (data.description) parts.push(`<div class="report-item" style="color:var(--text-muted);font-size:0.9rem">${escHtml(data.description)}</div>`);

  // Policy badges (prominent)
  const lim = data.limitation;
  if (lim) {
    const badges = [];
    if (lim.payment_required) {
      badges.push(`<span class="policy-badge policy-restricted" title="This relay requires payment">🔒 Payment required</span>`);
    } else {
      badges.push(`<span class="policy-badge policy-free" title="No payment required">✓ Free to use</span>`);
    }
    if (lim.auth_required) {
      badges.push(`<span class="policy-badge policy-restricted" title="NIP-42 AUTH required">🔑 Auth required</span>`);
    } else {
      badges.push(`<span class="policy-badge policy-open" title="No authentication required">✓ No auth needed</span>`);
    }
    if (lim.restricted_writes) {
      badges.push(`<span class="policy-badge policy-restricted" title="Write access is restricted">✗ Writes restricted</span>`);
    } else {
      badges.push(`<span class="policy-badge policy-open" title="Open for writes">✓ Open for writes</span>`);
    }
    parts.push(`<div class="policy-row">${badges.join(' ')}</div>`);
  }

  // Software
  const sw = [];
  if (data.software) sw.push(`<a href="${escHtml(data.software)}" target="_blank" rel="noopener">${escHtml(data.software)}</a>`);
  if (data.version) sw.push(`v${escHtml(data.version)}`);
  if (sw.length) parts.push(`<div class="report-item label">Software: ${sw.join(' ')}</div>`);

  // Contact
  if (data.pubkey) parts.push(`<div class="report-item label">Admin pubkey: <code style="font-size:0.8rem">${escHtml(data.pubkey)}</code></div>`);
  if (data.contact) parts.push(`<div class="report-item label">Contact: ${escHtml(data.contact)}</div>`);
  if (data.terms_of_service) {
    parts.push(`<div class="report-item label"><a href="${escHtml(data.terms_of_service)}" target="_blank" rel="noopener">Terms of Service</a></div>`);
  }

  // Supported NIPs
  const nips = data.supported_nips;
  if (nips && nips.length) {
    const significant = nips.filter(n => SIGNIFICANT_NIPS.has(n)).sort((a, b) => a - b);
    const obscure = nips.filter(n => !SIGNIFICANT_NIPS.has(n)).sort((a, b) => a - b);

    parts.push(`<div class="report-item label" style="margin-top:8px">Supported features:</div>`);
    if (significant.length) {
      significant.forEach(n => {
        const label = NIP_LABELS[n] || `NIP-${n}`;
        parts.push(`<span class="report-feature" title="NIP-${n}: ${escHtml(label)}">${escHtml(label)}</span>`);
      });
    }
    if (obscure.length) {
      const links = obscure.map(n => {
        const padded = String(n).padStart(2, '0');
        const url = `https://github.com/nostr-protocol/nips/blob/master/${padded}.md`;
        return `<a href="${url}" target="_blank" rel="noopener" style="color:var(--text-muted)">NIP-${n}</a>`;
      }).join(', ');
      parts.push(`<div class="report-item label" style="margin-top:6px">Other technical features: ${links}</div>`);
    }
    if (!significant.length && !obscure.length) {
      parts.push(`<div class="report-item label">None advertised</div>`);
    }
  } else {
    parts.push(`<div class="report-item label">No NIPs advertised</div>`);
  }

  // Limitations (technical limits only, policy badges are at top)
  if (lim) {
    const hasTechLimits = lim.max_content_length != null || lim.max_message_length != null ||
      lim.max_subscriptions != null || lim.max_limit != null ||
      (lim.min_pow_difficulty != null && lim.min_pow_difficulty > 0) ||
      lim.created_at_lower_limit != null;
    if (hasTechLimits) {
      parts.push(`<div class="report-item label" style="margin-top:8px">Technical limits:</div>`);
      if (lim.max_content_length != null) parts.push(`<div class="report-limitation">• Max content length: <strong>${lim.max_content_length.toLocaleString()}</strong> characters</div>`);
      if (lim.max_message_length != null) parts.push(`<div class="report-limitation">• Max message size: <strong>${lim.max_message_length.toLocaleString()}</strong> bytes</div>`);
      if (lim.max_subscriptions != null) parts.push(`<div class="report-limitation">• Max subscriptions: <strong>${lim.max_subscriptions}</strong></div>`);
      if (lim.max_limit != null) parts.push(`<div class="report-limitation">• Max events per filter: <strong>${lim.max_limit}</strong></div>`);
      if (lim.min_pow_difficulty != null && lim.min_pow_difficulty > 0) parts.push(`<div class="report-limitation">• Requires proof-of-work: <strong>${lim.min_pow_difficulty}</strong> bits</div>`);
      if (lim.created_at_lower_limit != null) parts.push(`<div class="report-limitation">• Earliest accepted event date: <strong>${formatTimestamp(lim.created_at_lower_limit)}</strong></div>`);
    }
  }

  // Fees
  const fees = data.fees;
  if (fees) {
    parts.push(`<div class="report-item label" style="margin-top:8px">Fees:</div>`);
    if (fees.admission && fees.admission.length) {
      fees.admission.forEach(f => {
        parts.push(`<div class="report-limitation">• Admission: <strong>${formatFee(f)}</strong></div>`);
      });
    }
    if (fees.subscription && fees.subscription.length) {
      fees.subscription.forEach(f => {
        const period = f.period ? ` / ${formatDuration(f.period)}` : '';
        parts.push(`<div class="report-limitation">• Subscription: <strong>${formatFee(f)}</strong>${period}</div>`);
      });
    }
    if (fees.publication && fees.publication.length) {
      fees.publication.forEach(f => {
        const kinds = f.kinds ? ` (kind${f.kinds.length > 1 ? 's' : ''} ${f.kinds.join(', ')})` : '';
        parts.push(`<div class="report-limitation">• Publication: <strong>${formatFee(f)}</strong>${kinds}</div>`);
      });
    }
    if (data.payments_url) {
      parts.push(`<div class="report-limitation" style="margin-top:4px">🔗 <a href="${escHtml(data.payments_url)}" target="_blank" rel="noopener">Payments page</a></div>`);
    }
  } else if (data.payments_url) {
    parts.push(`<div class="report-item label" style="margin-top:8px">Fees:</div>`);
    parts.push(`<div class="report-limitation">🔗 <a href="${escHtml(data.payments_url)}" target="_blank" rel="noopener">Payments page</a></div>`);
  }

  // Caveat notice — NIP-11 data is not always accurate
  parts.push(`<div class="report-caveat">
    <strong>⚠️ Important:</strong> Relays don't always advertise their features correctly in NIP-11.
    A relay may support a feature even if it's not listed here, or claim support for something it doesn't actually implement.
    <strong>Use the tests below to verify what this relay actually supports.</strong>
  </div>`);

  // DM relay suitability
  const supportedNips = data.supported_nips || [];
  parts.push(`<div class="report-item label" style="margin-top:8px">DM relay suitability:</div>`);
  const dmChecks = [];
  if (supportedNips.includes(17)) {
    dmChecks.push(`<span style="color:var(--success)">✓ Supports NIP-17 gift-wrapped DMs</span> — modern private messaging`);
  } else {
    dmChecks.push(`<span style="color:var(--text-muted)">— NIP-17 gift-wrapped DMs not advertised</span>`);
  }
  if (supportedNips.includes(4)) {
    dmChecks.push(`<span style="color:var(--success)">✓ Supports NIP-04 legacy DMs</span> — kind 4 encrypted messages`);
  } else {
    dmChecks.push(`<span style="color:var(--text-muted)">— NIP-04 legacy DMs not advertised</span>`);
  }
  // NIP-44 and NIP-59 are client-side protocols; they work automatically
  // when NIP-17 is supported (the relay just relays kind-1059 events).
  if (supportedNips.includes(17) && !supportedNips.includes(44)) {
    dmChecks.push(`<span style="color:var(--text-muted)">— NIP-44 encryption implied by NIP-17</span>`);
  }
  if (lim) {
    if (lim.payment_required) {
      dmChecks.push(`<span style="color:var(--warning)">⚠ Payment required</span> — may block incoming DMs`);
    } else {
      dmChecks.push(`<span style="color:var(--success)">✓ Free to use</span> — DMs can be sent freely`);
    }
    if (lim.auth_required) {
      dmChecks.push(`<span style="color:var(--success)">✓ AUTH required</span> — protects your inbox from being read by others`);
    } else {
      dmChecks.push(`<span style="color:var(--text-muted)">— No AUTH required</span> — anyone can query your DMs (metadata exposed)`);
    }
    if (lim.restricted_writes) {
      dmChecks.push(`<span style="color:var(--warning)">⚠ Writes restricted</span> — may reject outgoing DMs`);
    } else {
      dmChecks.push(`<span style="color:var(--success)">✓ Open for writes</span> — outgoing DMs accepted`);
    }
    if (lim.max_message_length != null && lim.max_message_length < 50000) {
      dmChecks.push(`<span style="color:var(--warning)">⚠ Small message limit (${lim.max_message_length.toLocaleString()} bytes)</span> — gift-wrapped DMs can be large`);
    } else if (lim.max_message_length != null) {
      dmChecks.push(`<span style="color:var(--success)">✓ Good message limit (${lim.max_message_length.toLocaleString()} bytes)</span>`);
    } else {
      dmChecks.push(`<span style="color:var(--text-muted)">? Message limit not advertised</span>`);
    }
    if (lim.max_subscriptions != null && lim.max_subscriptions < 20) {
      dmChecks.push(`<span style="color:var(--warning)">⚠ Low subscription limit (${lim.max_subscriptions})</span> — DM clients subscribe to many relays`);
    } else if (lim.max_subscriptions != null) {
      dmChecks.push(`<span style="color:var(--success)">✓ Good subscription limit (${lim.max_subscriptions})</span>`);
    }
  }
  dmChecks.forEach(item => parts.push(`<div class="report-limitation">• ${item}</div>`));

  // Metadata relay suitability
  parts.push(`<div class="report-item label" style="margin-top:8px">Metadata relay suitability:</div>`);
  const metaChecks = [];
  if (supportedNips.includes(65)) {
    metaChecks.push(`<span style="color:var(--success)">✓ Supports NIP-65 relay list</span> — kind 10002 outbox model`);
  } else {
    metaChecks.push(`<span style="color:var(--text-muted)">— NIP-65 relay list not advertised</span>`);
  }
  if (supportedNips.includes(2)) {
    metaChecks.push(`<span style="color:var(--success)">✓ Supports NIP-02 follow list</span> — kind 3 follows`);
  } else {
    metaChecks.push(`<span style="color:var(--text-muted)">— NIP-02 follow list not advertised</span>`);
  }
  if (supportedNips.includes(51)) {
    metaChecks.push(`<span style="color:var(--success)">✓ Supports NIP-51 lists</span> — mute, pin, bookmarks, etc.`);
  } else {
    metaChecks.push(`<span style="color:var(--text-muted)">— NIP-51 lists not advertised</span>`);
  }
  if (supportedNips.includes(77)) {
    metaChecks.push(`<span style="color:var(--success)">✓ Supports NIP-77 negentropy</span> — efficient event set reconciliation`);
  } else {
    metaChecks.push(`<span style="color:var(--text-muted)">— NIP-77 negentropy not advertised</span>`);
  }
  if (lim) {
    if (lim.payment_required) {
      metaChecks.push(`<span style="color:var(--warning)">⚠ Payment required</span> — metadata should be freely publishable`);
    } else {
      metaChecks.push(`<span style="color:var(--success)">✓ Free to use</span> — metadata events accepted`);
    }
    if (lim.auth_required) {
      metaChecks.push(`<span style="color:var(--warning)">⚠ AUTH required</span> — may block metadata discovery`);
    } else {
      metaChecks.push(`<span style="color:var(--success)">✓ No AUTH needed</span> — metadata publicly queryable`);
    }
    if (lim.restricted_writes) {
      metaChecks.push(`<span style="color:var(--warning)">⚠ Writes restricted</span> — may reject metadata updates`);
    } else {
      metaChecks.push(`<span style="color:var(--success)">✓ Open for writes</span> — metadata updates accepted`);
    }
    if (lim.max_limit != null && lim.max_limit < 100) {
      metaChecks.push(`<span style="color:var(--warning)">⚠ Low filter limit (${lim.max_limit})</span> — metadata queries may be truncated`);
    } else if (lim.max_limit != null) {
      metaChecks.push(`<span style="color:var(--success)">✓ Good filter limit (${lim.max_limit})</span>`);
    }
  }
  metaChecks.forEach(item => parts.push(`<div class="report-limitation">• ${item}</div>`));

  // Marmot / MLS KeyPackage relay suitability
  parts.push(`<div class="report-item label" style="margin-top:8px">Marmot / MLS suitability:</div>`);
  const marmotChecks = [];
  if (lim) {
    if (lim.payment_required) {
      marmotChecks.push(`<span style="color:var(--warning)">⚠ Requires payment</span> — KeyPackages should be publicly fetchable`);
    } else {
      marmotChecks.push(`<span style="color:var(--success)">✓ Free to access</span> — good for public KeyPackages`);
    }
    if (lim.auth_required) {
      marmotChecks.push(`<span style="color:var(--warning)">⚠ Requires AUTH</span> — may block KeyPackage discovery`);
    } else {
      marmotChecks.push(`<span style="color:var(--success)">✓ No AUTH needed</span> — anyone can query KeyPackages`);
    }
    if (lim.restricted_writes) {
      marmotChecks.push(`<span style="color:var(--warning)">⚠ Writes restricted</span> — may reject KeyPackage events`);
    } else {
      marmotChecks.push(`<span style="color:var(--success)">✓ Open for writes</span> — KeyPackage events accepted`);
    }
    if (lim.max_message_length != null && lim.max_message_length < 100000) {
      marmotChecks.push(`<span style="color:var(--warning)">⚠ Small message limit (${lim.max_message_length.toLocaleString()} bytes)</span> — MLS KeyPackages can be large`);
    } else if (lim.max_message_length != null) {
      marmotChecks.push(`<span style="color:var(--success)">✓ Good message limit (${lim.max_message_length.toLocaleString()} bytes)</span>`);
    } else {
      marmotChecks.push(`<span style="color:var(--text-muted)">? Message limit not advertised</span>`);
    }
    if (data.supported_nips && data.supported_nips.includes(40)) {
      marmotChecks.push(`<span style="color:var(--success)">✓ Supports NIP-40 expiring events</span> — MLS group messages can use expiration`);
    } else {
      marmotChecks.push(`<span style="color:var(--text-muted)">— NIP-40 expiring events not advertised</span>`);
    }
  } else {
    marmotChecks.push(`<span style="color:var(--text-muted)">No limitation data to evaluate</span>`);
  }
  marmotChecks.forEach(item => parts.push(`<div class="report-limitation">• ${item}</div>`));

  reportContent.innerHTML = parts.join('\n');
}

function escHtml(s) {
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

function formatFee(f) {
  const amt = f.amount / 1000;
  const unit = f.unit === 'msats' ? 'sats' : f.unit;
  return `${amt.toLocaleString()} ${unit}`;
}

function formatDuration(secs) {
  const days = Math.floor(secs / 86400);
  if (days >= 30) return `${Math.round(days / 30)} months`;
  if (days >= 7) return `${Math.round(days / 7)} weeks`;
  if (days) return `${days} days`;
  const hrs = Math.floor(secs / 3600);
  if (hrs) return `${hrs} hours`;
  return `${secs}s`;
}

function formatTimestamp(secs) {
  return new Date(secs * 1000).toLocaleDateString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric',
  });
}

// ─── Test Rendering ─────────────────────────────────────────────────
function renderTestList() {
  testList.innerHTML = '';
  TESTS.forEach((t, i) => {
    const div = document.createElement('div');
    div.className = 'test-item';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.id = 'test-' + t.id;
    cb.checked = t.defaultOn;
    cb.dataset.index = i;
    const label = document.createElement('label');
    label.htmlFor = 'test-' + t.id;
    label.textContent = t.label;
    div.appendChild(cb);
    div.appendChild(label);
    testList.appendChild(div);
    cb.addEventListener('change', updateTestCount);
  });
  updateTestCount();
}

function getSelectedTests() {
  const checks = testList.querySelectorAll('input[type="checkbox"]:checked');
  return Array.from(checks).map(cb => TESTS[parseInt(cb.dataset.index)]);
}

function updateTestCount() {
  const count = getSelectedTests().length;
  testCount.textContent = `${count} test${count !== 1 ? 's' : ''} selected`;
  runBtn.disabled = count === 0;
}

// ─── Running Tests ──────────────────────────────────────────────────
function getTestDelay() {
  const slider = $('#delay-slider');
  if (slider) return parseInt(slider.value) || TEST_DELAY;
  return TEST_DELAY;
}

async function runAllTests() {
  if (state.running) return;
  state.running = true;
  runBtn.disabled = true;
  fetchBtn.disabled = true;

  const selected = getSelectedTests();
  resultsList.innerHTML = '';
  resultsSection.classList.add('visible');
  resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });

  // Generate ephemeral keys
  state.sk = generateSecretKey();
  state.pk = getPublicKey(state.sk);
  state.recipientSk = generateSecretKey();
  state.recipientPk = getPublicKey(state.recipientSk);
  state.lastEvent = null;

  const ctx = {
    relayUrl: state.relayUrl,
    sk: state.sk,
    pk: state.pk,
    recipientSk: state.recipientSk,
    recipientPk: state.recipientPk,
    ws: null,
    lastEvent: null,
  };

  // Connect to relay
  try {
    const ws = await connectToRelay(state.relayUrl);
    ctx.ws = ws;
  } catch (err) {
    // Show connection failure for all tests
    selected.forEach(t => addResult(t.id, t.label, 'failure', 'Connection failed: ' + err.message, 0));
    state.running = false;
    runBtn.disabled = false;
    fetchBtn.disabled = false;
    return;
  }

  // Run each test
  for (const test of selected) {
    if (state.ws === null || state.ws.readyState !== WebSocket.OPEN) {
      addResult(test.id, test.label, 'failure', 'Connection lost', 0);
      continue;
    }
    const start = now();
    const row = addResult(test.id, test.label, 'running', 'Running…', 0);
    try {
      await test.run(ctx);
      ctx.lastEvent = ctx.lastEvent || null; // carry forward
      const elapsed = Math.round(now() - start);
      updateResult(row, 'success', 'Accepted', elapsed);
    } catch (err) {
      const elapsed = Math.round(now() - start);
      const msg = err.message || 'Unknown error';
      updateResult(row, 'failure', msg, elapsed);
    }
    // Also update the state-level lastEvent from ctx
    state.lastEvent = ctx.lastEvent;
    // Delay between tests
    await sleep(getTestDelay());
  }

  state.running = false;
  runBtn.disabled = false;
  fetchBtn.disabled = false;
}

function addResult(id, label, status, detail, elapsed) {
  const div = document.createElement('div');
  div.className = 'result-item ' + status;
  div.dataset.testId = id;
  const iconMap = { running: '⏳', success: '✓', failure: '✗', skipped: '–' };
  div.innerHTML = `
    <span class="result-icon">${iconMap[status] || '?'}</span>
    <div class="result-body">
      <div class="result-title">${escHtml(label)}</div>
      <div class="result-detail">${escHtml(detail)}</div>
    </div>
    <span class="result-timing">${elapsed ? elapsed + 'ms' : ''}</span>
  `;
  resultsList.appendChild(div);
  return div;
}

function getErrorGuidance(msg) {
  const m = msg.toLowerCase();
  const nip11 = state.nip11;
  if (m.includes('payment') || m.includes('paid') || m.includes('pay to')) {
    let guide = '💳 This relay requires payment.';
    if (nip11?.payments_url) {
      guide += ` <a href="${escHtml(nip11.payments_url)}" target="_blank" rel="noopener" style="color:var(--info)">Visit payments page</a>.`;
    }
    if (nip11?.fees?.admission?.length) {
      guide += ` Admission fee: ${nip11.fees.admission.map(f => formatFee(f)).join(', ')}.`;
    }
    if (nip11?.fees?.subscription?.length) {
      const subs = nip11.fees.subscription.map(f => {
        const p = f.period ? ` / ${formatDuration(f.period)}` : '';
        return `${formatFee(f)}${p}`;
      }).join(', ');
      guide += ` Subscription: ${subs}.`;
    }
    return guide;
  }
  if (m.includes('auth') || m.includes('authentication') || m.includes('nip-42')) {
    // Auth could be a gate for payment — check if the relay also requires payment
    if (nip11?.limitation?.payment_required) {
      let guide = '💳 This relay requires payment. The relay uses NIP-42 AUTH to verify who has paid, but the NIP-11 incorrectly reports auth as optional.';
      if (nip11?.payments_url) {
        guide += ` <a href="${escHtml(nip11.payments_url)}" target="_blank" rel="noopener" style="color:var(--info)">Pay here</a>.`;
      }
      if (nip11?.fees?.admission?.length) {
        guide += ` Fee: ${nip11.fees.admission.map(f => formatFee(f)).join(', ')}.`;
      }
      return guide;
    }
    return '🔑 This relay requires NIP-42 authentication. Use a Nostr client signed in with your nsec to connect.';
  }
  if (m.includes('restricted')) {
    let guide = '⛔ This relay restricts writes.';
    if (nip11?.limitation?.payment_required) {
      guide += ' It requires payment. This may be why your event was rejected.';
      if (nip11?.payments_url) {
        guide += ` <a href="${escHtml(nip11.payments_url)}" target="_blank" rel="noopener" style="color:var(--info)">Pay here</a>.`;
      }
    } else if (nip11?.terms_of_service) {
      guide += ` See <a href="${escHtml(nip11.terms_of_service)}" target="_blank" rel="noopener" style="color:var(--info)">terms of service</a>.`;
    }
    return guide;
  }
  if (m.includes('blocked') || m.includes('banned') || m.includes('not allow') || m.includes('not acceptable')) {
    let guide = '⛔ The relay rejected your event.';
    if (nip11?.terms_of_service) {
      guide += ` See <a href="${escHtml(nip11.terms_of_service)}" target="_blank" rel="noopener" style="color:var(--info)">terms of service</a>.`;
    }
    if (nip11?.limitation?.payment_required && nip11?.payments_url) {
      guide += ` This relay requires payment — <a href="${escHtml(nip11.payments_url)}" target="_blank" rel="noopener" style="color:var(--info)">pay here</a>.`;
    }
    return guide;
  }
  if (m.includes('pow') || m.includes('proof of work') || m.includes('difficulty')) {
    return '⛏️ This relay requires proof-of-work (NIP-13). Enable the PoW option or use a different relay.';
  }
  if (m.includes('rate') || m.includes('limit') || m.includes('too fast')) {
    return '⏳ Relay is rate-limiting you. Wait a moment before trying again.';
  }
  return '';
}

function updateResult(row, status, detail, elapsed) {
  row.className = 'result-item ' + status;
  const iconMap = { running: '⏳', success: '✓', failure: '✗', skipped: '–' };
  row.querySelector('.result-icon').textContent = iconMap[status] || '?';
  const detailEl = row.querySelector('.result-detail');
  detailEl.textContent = detail;
  // Append guidance for failures
  if (status === 'failure') {
    const existing = row.querySelector('.result-guidance');
    if (existing) existing.remove();
    const guide = getErrorGuidance(detail);
    if (guide) {
      const guideEl = document.createElement('div');
      guideEl.className = 'result-guidance';
      guideEl.innerHTML = guide;
      row.querySelector('.result-body').appendChild(guideEl);
    }
  }
  row.querySelector('.result-timing').textContent = elapsed ? elapsed + 'ms' : '';
}

// ─── Fetch Info Flow ────────────────────────────────────────────────
async function handleFetchInfo() {
  let url = urlInput.value.trim();
  if (!url) return;
  if (!url.startsWith('ws://') && !url.startsWith('wss://')) {
    url = 'wss://' + url;
    urlInput.value = url;
  }
  state.relayUrl = url;

  // Reset UI
  reportSection.classList.remove('visible');
  testsSection.classList.remove('visible');
  resultsSection.classList.remove('visible');
  resultsList.innerHTML = '';
  closeConnection();
  fetchBtn.disabled = true;
  fetchBtn.textContent = 'Fetching…';

  // Show loading
  reportSection.classList.add('visible');
  reportContent.innerHTML = `<div class="report-loading">Fetching relay information…</div>`;

  let nip11 = null;

  try {
    nip11 = await fetchNip11(url);
  } catch (directErr) {
    // Direct fetch failed (CORS/network) — show fallback paste UI
    reportContent.innerHTML = `
      <div class="report-warning" style="color:var(--warning);padding:8px 0">
        ⚠ Direct fetch failed — the relay likely lacks CORS headers.
      </div>
      <div class="report-fallback">
        <p style="margin-bottom:8px;color:var(--text-muted);font-size:0.9rem">
          You can still run tests below. To view the NIP-11 report,
          run this command in your terminal and paste the result:
        </p>
        <code style="display:block;background:var(--bg);padding:8px 12px;border-radius:6px;margin-bottom:8px;font-size:0.85rem">
          curl -H "Accept: application/nostr+json" ${escHtml(relayUrlToHttp(url))}
        </code>
        <textarea id="nip11-paste" placeholder="Or paste NIP-11 JSON here…" style="width:100%;min-height:80px;background:var(--bg);border:1px solid var(--border);border-radius:var(--radius);color:var(--text);padding:8px 12px;font-family:inherit;font-size:0.85rem"></textarea>
        <button class="btn btn-primary btn-sm" id="apply-paste-btn" style="margin-top:8px">Apply pasted JSON</button>
      </div>
    `;
    document.getElementById('apply-paste-btn')?.addEventListener('click', () => {
      const text = document.getElementById('nip11-paste')?.value;
      if (!text) return;
      try {
        nip11 = JSON.parse(text);
        renderNip11(nip11);
        state.nip11 = nip11;
        showTests();
      } catch {
        reportContent.innerHTML += `<div class="report-error" style="color:var(--error);padding:8px 0">Invalid JSON. Please check and try again.</div>`;
      }
    });
    fetchBtn.disabled = false;
    fetchBtn.textContent = 'Fetch Report';
    // Show tests even without NIP-11 data
    showTests();
    return;
  }

  // Success — render
  state.nip11 = nip11;
  renderNip11(nip11);
  showTests();
  fetchBtn.disabled = false;
  fetchBtn.textContent = 'Fetch Report';
}

function showTests() {
  testsSection.classList.add('visible');
  updateTestCount();
}

// ─── Event Handlers ─────────────────────────────────────────────────
fetchBtn.addEventListener('click', handleFetchInfo);
urlInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') handleFetchInfo(); });

runBtn.addEventListener('click', runAllTests);

selectAllBtn.addEventListener('click', () => {
  testList.querySelectorAll('input[type="checkbox"]').forEach(cb => cb.checked = true);
  updateTestCount();
});
deselectAllBtn.addEventListener('click', () => {
  testList.querySelectorAll('input[type="checkbox"]').forEach(cb => cb.checked = false);
  updateTestCount();
});

// ─── Init ───────────────────────────────────────────────────────────
// Wire up the delay slider to update the display
const delaySlider = $('#delay-slider');
const delayValue = $('#delay-value');
if (delaySlider && delayValue) {
  delaySlider.addEventListener('input', () => {
    delayValue.textContent = delaySlider.value;
  });
}

renderTestList();

// Focus input and highlight existing text
urlInput.focus();
urlInput.setSelectionRange(urlInput.value.length, urlInput.value.length);

console.log('⚡ Nostr Relay Evaluator loaded');
