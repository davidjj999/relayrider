# RelayRider — Agent Context

## Project Overview

RelayRider is a single-file HTML webapp for evaluating Nostr relays. It runs entirely in the browser (no server-side code needed) and can be hosted on any static web server.

## Key Files

- `index.html` — HTML structure (1.9KB)
- `style.css` — All styles (7KB)
- `app.js` — All JavaScript (40KB), ES module with imports from esm.sh
- `AGENTS.md` — This file
- `README.md` — User-facing documentation

## Architecture

- **Single HTML file** with embedded `<script type="module">` using ES module imports from esm.sh CDN
- **No build step** — serves directly from any static HTTP server
- **Imports:** `nostr-tools@2.10.4` (generateSecretKey, getPublicKey, finalizeEvent, nip04, nip59)

## Core Features

### NIP-11 Report
- Fetches relay metadata via HTTP with `Accept: application/nostr+json`
- Direct fetch first (works for relays with CORS headers like `relay.damus.io`)
- Fallback: paste UI with curl command for relays without CORS
- Policy badges: payment, auth, write restrictions
- Technical limits display
- Fee schedules with payment URL links
- **Marmot/MLS suitability** section evaluating KeyPackage relay fitness
- **DM relay suitability** section evaluating inbox relay fitness

### Test Suite
WebSocket-based tests that connect to the relay and run live operations:

| Test | Kind | Default |
|------|------|---------|
| Publish a note | 1 | On |
| Publish a reply | 1 (with tags) | On |
| Publish a reaction | 7 | Off |
| Search (NIP-50) | REQ with search filter | Off |
| Legacy DM (NIP-04) | 4 | Off |
| Modern DM (NIP-17) | 1059 | Off |
| Event backfeed | REQ (kinds: [1]) | On |
| Marmot KeyPackage | 30443 | Off |
| Query KeyPackages | REQ (kinds: [30443]) | Off |
| Inbox relay list | 10050 | Off |

### NIP-42 AUTH
- Handles NIP-42 AUTH challenges in two places:
  1. On connection open (proactive AUTH from relay)
  2. Inline in `sendAndWait` (reactive AUTH when relay responds to events)
- Uses ephemeral key (`state.sk`) for AUTH signing
- Responds with `["AUTH", <kind-22242-event>]`

### Smart Error Guidance
When a test fails, the app cross-references the error message with NIP-11 data to provide contextual help:
- Payment errors → fee info + payment URL
- Auth errors → NIP-42 explanation + payment info if applicable
- Blocked/restricted → terms of service + payment links
- PoW/difficulty → NIP-13 explanation
- Rate-limited → retry suggestion

## Key Data Flow

1. User enters relay URL → `handleFetchInfo()`
2. Fetches NIP-11 → displays report with policy badges, NIP descriptions, limits, fees, Marmot/DM suitability
3. User selects tests → `runAllTests()`
4. Generates ephemeral keys → `connectToRelay()` (with AUTH handling)
5. Runs each test sequentially → `sendAndCheckOK()` → `sendAndWait()`
6. Results displayed with timing and contextual guidance

## Important Code Paths

- `sendAndWait(ws, msg, predicate, timeout)` — Core WebSocket message exchange with AUTH handling
- `sendAndCheckOK(ctx, event)` — Publishes event and checks for OK response
- `connectToRelay(url)` — WebSocket connection with NIP-42 AUTH support
- `getErrorGuidance(msg)` — Maps error messages to contextual guidance
- `renderNip11(data)` — Renders the full NIP-11 report with all sections

## NIP-42 AUTH Details

The AUTH flow:
1. Relay sends `["AUTH", "<challenge>"]`
2. App creates kind-22242 event with `[["relay", url], ["challenge", challenge]]` tags
3. Event is signed with `state.sk` (ephemeral key) via `finalizeEvent()`
4. App sends `["AUTH", <signed_event>]` back
5. Relay marks connection as authenticated

## Known Caveats

- Some relays advertise `auth_required: false` in NIP-11 but actually enforce AUTH (e.g., nostr.wine uses AUTH as a payment gate)
- The CORS proxy `corsproxy.io` now requires a paid plan — removed in favor of paste fallback
- Marmot/MLS tests use minimal valid event shapes, not full protocol-compliant payloads