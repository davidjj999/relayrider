# ⚡ RelayRider — Nostr Relay Evaluator

A webapp for evaluating Nostr relays. Check relay capabilities, test live functionality, and assess suitability for specific use cases — all from your browser.

## Features

### 🔍 NIP-11 Report
- Fetch relay metadata (name, description, software, admin contact)
- **8-second timeout** — doesn't hang on dead relays
- **Policy badges** — at-a-glance indicators for payment, auth, and write restrictions
- **Supported NIPs** — plain-English descriptions of what the relay advertises
- **Technical limits** — message size, subscription limits, PoW requirements
- **Fee schedules** — admission, subscription, and publication fees with payment links
- **DM relay suitability** — evaluates the relay as a direct message inbox
- **Metadata relay suitability** — evaluates the relay for outbox model and relay lists
- **Marmot/MLS suitability** — evaluates the relay for KeyPackage relay use
- **⚠️ NIP-11 accuracy warning** — relays don't always advertise features correctly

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
| 📡 Subscribe to notes (NIP-01) | Open a subscription and receive events |
| 📨 DM inbox relay list | Publish a kind 10050 inbox relay list |
| 📨 Outbox relay list (NIP-65) | Publish a kind 10002 relay list |
| 👥 Follow list (NIP-02) | Publish a kind 3 contact list |
| 🗑️ Deletion request (NIP-09) | Publish a kind 5 deletion request |
| 📋 List (NIP-51) | Publish a kind 30000 parameterized list |
| 📝 Long-form note (NIP-23) | Publish a kind 30023 blog post |
| ⛏️ Proof-of-work note (NIP-13) | Publish a kind 1 with nonce tag |
| 🔑 Marmot KeyPackage | Publish a kind 30443 KeyPackage event |
| 🔑 Query KeyPackages | Subscribe to kind 30443 by author |

### ⏱ Adjustable Test Delay
- Range slider from **200ms to 5000ms**
- Default **1500ms** — increase for rate-limited relays, decrease for fast local relays
- Set it before running tests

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

Host on any static server:

```bash
python3 -m http.server 8080 --directory /path/to/relayrider
```

Then open http://localhost:8080 in your browser.

## How to Read a Relay Report

1. Enter a relay URL (e.g., `wss://relay.damus.io`)
2. Click **Fetch Report**
3. Review the policy badges at the top
4. Check the supported features
5. Review the DM, Metadata, and Marmot/MLS suitability sections

## How to Run Tests

1. Adjust the delay slider if needed (slower relays may need more delay)
2. Select the tests you want to run
3. Click **Run Selected Tests**
4. Results appear with timing and explanatory guidance for failures

## Requirements

- A modern browser (Chrome, Firefox, Edge, Safari)
- A static HTTP server (or just open `index.html` directly)

## Technology

- **Three static files** — no build step, no dependencies to install
- **nostr-tools** (via esm.sh CDN) — Nostr cryptography and event handling
- **WebSocket API** — direct relay communication
- **Fetch API** — NIP-11 HTTP requests with AbortController timeout

## What is RelayRider Good For?

- **Evaluating relays** before connecting with your Nostr client
- **Finding DM inbox relays** — check if a relay supports NIP-17 and has AUTH protection
- **Finding KeyPackage relays** — check if a relay is suitable for Marmot/MLS group messaging
- **Finding metadata relays** — check if a relay supports the outbox model (NIP-65)
- **Debugging relay issues** — see exactly what error a relay returns
- **Comparing relays** — run the same tests across multiple relays

## Tip Jar

If you find this tool useful: ⚡ `trosso19@getalby.com`