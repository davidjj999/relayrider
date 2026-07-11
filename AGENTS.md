# RelayRider — Agent Context

## Project Overview

RelayRider is a webapp for evaluating Nostr relays. It runs entirely in the browser (no server-side code) and can be hosted on any static web server.

## Key Files

- `index.html` — HTML structure (1.9KB)
- `style.css` — All styles (7.5KB)
- `app.js` — All JavaScript (~44KB), ES module with imports from esm.sh
- `AGENTS.md` — This file
- `README.md` — User-facing documentation

## Architecture

- **Three files** served from a static HTTP server — no build step
- **Imports:** `nostr-tools@2.10.4` (generateSecretKey, getPublicKey, finalizeEvent, nip04, nip59)
- **No external dependencies** beyond the nostr-tools library from esm.sh CDN

## Core Features

### NIP-11 Report
- Fetches relay metadata via HTTP with `Accept: application/nostr+json`
- **8-second timeout** via `AbortController` for dead relays
- Direct fetch first (works for relays with CORS headers)
- Fallback: paste UI with curl command for relays without CORS
- Policy badges: payment, auth, write restrictions
- Supported NIPs displayed with plain-English labels
- Technical limits: message size, subscriptions, filter limits, PoW
- Fee schedules with payment URL links
- **Caveat warning** — relays don't always advertise features correctly
- **DM relay suitability** — evaluates inbox relay fitness (NIP-17, NIP-04, auth, limits)
- **Metadata relay suitability** — evaluates outbox/relay-list fitness (NIP-65, NIP-02, NIP-51, NIP-77)
- **Marmot/MLS suitability** — evaluates KeyPackage relay fitness (at bottom, most niche)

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
| Subscribe to notes (NIP-01) | REQ (kinds: [1]) | On |
| DM inbox relay list | 10050 | Off |
| Outbox relay list (NIP-65) | 10002 | Off |
| Follow list (NIP-02) | 3 | Off |
| Deletion request (NIP-09) | 5 | Off |
| List (NIP-51) | 30000 | Off |
| Long-form note (NIP-23) | 30023 | Off |
| Proof-of-work note (NIP-13) | 1 (with nonce) | Off |
| Marmot KeyPackage | 30443 | Off |
| Query KeyPackages | REQ (kinds: [30443]) | Off |

### NIP-42 AUTH
- Handles AUTH challenges in two places:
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

### Adjustable Delay
- Range slider (200ms–5000ms) sets the pause between tests
- Default 1500ms, adjustable live before running tests
- Helps avoid rate limiting on strict relays

## Key Data Flow

1. User enters relay URL → `handleFetchInfo()`
2. Fetches NIP-11 (with 8s timeout) → displays report with policy badges, NIP descriptions, limits, fees, suitability sections
3. User adjusts delay slider → selects tests → `runAllTests()`
4. Generates ephemeral keys → `connectToRelay()` (with AUTH handling)
5. Runs each test sequentially (using slider delay) → `sendAndCheckOK()` → `sendAndWait()`
6. Results displayed with timing and contextual guidance

## Important Code Paths

- `handleFetchInfo()` — Entry point for NIP-11 fetch
- `fetchNip11(url)` — Fetches NIP-11 with 8s AbortController timeout
- `renderNip11(data)` — Renders the full NIP-11 report with all suitability sections
- `sendAndWait(ws, msg, predicate, timeout)` — Core WebSocket message exchange with AUTH handling
- `sendAndCheckOK(ctx, event)` — Publishes event and checks for OK response
- `connectToRelay(url)` — WebSocket connection with NIP-42 AUTH support
- `closeConnection()` — Clean up WebSocket and reset status
- `runAllTests()` — Orchestrates test execution using `getTestDelay()` for pause
- `getTestDelay()` — Reads the slider value for the delay between tests
- `getErrorGuidance(msg)` — Maps error messages to contextual guidance
- `addResult()` / `updateResult()` — Test result DOM management

## NIP-42 AUTH Details

The AUTH flow:
1. Relay sends `["AUTH", "<challenge>"]`
2. App creates kind-22242 event with `[["relay", url], ["challenge", challenge]]` tags
3. Event is signed with `state.sk` (ephemeral key) via `finalizeEvent()`
4. App sends `["AUTH", <signed_event>]` back
5. Relay marks connection as authenticated

## Report Section Ordering

The NIP-11 report sections are ordered by relevance to a typical user:
1. Policy badges (payment, auth, write restrictions)
2. Software / Contact / Terms of Service
3. Supported NIPs with plain-English labels
4. Technical limits
5. Fees
6. **⚠️ Caveat** — NIP-11 data may be inaccurate
7. **DM relay suitability** (most commonly needed)
8. **Metadata relay suitability** (outbox model)
9. **Marmot/MLS suitability** (niche, at bottom)

## Known Caveats

- Some relays advertise `auth_required: false` in NIP-11 but actually enforce AUTH
- The CORS proxy `corsproxy.io` now requires a paid plan — removed in favor of paste fallback
- Marmot/MLS tests use minimal valid event shapes, not full protocol-compliant payloads
- Adjustable delay slider helps with rate limiting; some relays may still reject rapid requests