# ⚡ RelayRider — Nostr Relay Evaluator

A single-file webapp for evaluating Nostr relays. Check relay capabilities, test live functionality, and assess suitability for specific use cases — all from your browser.

## Features

### 🔍 NIP-11 Report
- Fetch relay metadata (name, description, software, admin contact)
- **Policy badges** — at-a-glance indicators for payment, auth, and write restrictions
- **Supported NIPs** — plain-English descriptions of what the relay supports
- **Technical limits** — message size, subscription limits, PoW requirements
- **Fee schedules** — admission, subscription, and publication fees with payment links
- **Marmot/MLS suitability** — evaluates the relay for KeyPackage relay use
- **DM relay suitability** — evaluates the relay as a direct message inbox

### 🧪 Live Test Suite
Run real WebSocket operations against the relay:

| Test | Description |
|------|-------------|
| ✅ Publish a note | Kind 1 — basic event publishing |
| ✅ Publish a reply | Kind 1 with reply tags |
| ✅ Publish a reaction | Kind 7 (reactions/likes) |
| 🔍 Search (NIP-50) | Check if the relay accepts search filters |
| 💬 Legacy DM (NIP-04) | Send an encrypted kind 4 message |
| 💬 Modern DM (NIP-17) | Send a gift-wrapped kind 1059 message |
| 📡 Event backfeed | Subscribe and receive events |
| 🔑 Marmot KeyPackage | Publish a kind 30443 KeyPackage event |
| 🔑 Query KeyPackages | Subscribe to kind 30443 by author |
| 📨 Inbox relay list | Publish a kind 10050 inbox relay list |

### 💡 Smart Error Guidance
When a test fails, the app explains **why** using the relay's NIP-11 data:
- Payment required → fee info + payment link
- Auth required → explains NIP-42 AUTH
- Blocked/restricted → terms of service + payment info
- Proof-of-work → NIP-13 explanation
- Rate-limited → retry suggestion

### 🔐 NIP-42 AUTH Support
Automatically handles relay authentication challenges. Works with both proactive AUTH (on connection) and reactive AUTH (in response to events).

## Usage

### Option 1: Host on any static server

```bash
python3 -m http.server 8080 --directory /path/to/relayrider
```

Then open http://localhost:8080 in your browser.

### Option 2: Open directly

Since it's a single HTML file, you can also open `index.html` directly in most browsers (though some features like `fetch()` may not work without a server).

## How to Read a Relay Report

1. Enter a relay URL (e.g., `wss://relay.damus.io`)
2. Click **Fetch Report**
3. Review the policy badges at the top:
   - ✓ Free to use / 🔒 Payment required
   - ✓ No auth needed / 🔑 Auth required
   - ✓ Open for writes / ✗ Writes restricted
4. Check the supported features
5. Review Marmot/MLS and DM suitability sections

## How to Run Tests

1. Select the tests you want to run
2. Click **Run Selected Tests**
3. Results appear with timing and explanatory guidance for failures

## Requirements

- A modern browser (Chrome, Firefox, Edge, Safari)
- A static HTTP server (or just open `index.html` directly)

## Technology

- **Single HTML file** — no build step, no dependencies to install
- **nostr-tools** (via esm.sh CDN) — Nostr cryptography and event handling
- **WebSocket API** — direct relay communication
- **Fetch API** — NIP-11 HTTP requests

## What is RelayRider Good For?

- **Evaluating relays** before connecting with your Nostr client
- **Finding DM inbox relays** — check if a relay supports NIP-17 and has AUTH protection
- **Finding KeyPackage relays** — check if a relay is suitable for Marmot/MLS group messaging
- **Debugging relay issues** — see exactly what error a relay returns
- **Comparing relays** — run the same tests across multiple relays