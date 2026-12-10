# Internal business Telegram

This is opt-in for the operator; it uses the existing ProjectWebhook, AlertEvent, delivery queue and alert-webhook-worker. No new service, table, client release, public route or dependency. Apply the additive migration before deploying the API and worker. Leave the feature off outside the intended internal instance. Do **not** configure a shared or customer-visible project/destination: aggregate owner metrics are stored in that project's alert history.

## Connect a private bot

1. Open [@BotFather](https://t.me/BotFather), run `/newbot`, then open the new bot and tap **Start** in your private chat. Use a dedicated bot, not an existing chatbot with a webhook.
2. Keep the token secret. To find the chat ID locally, use the Python command below. It asks for the token without echoing it, reads only the bot's own private `/start` chats, and prints only distinct numeric chat IDs. If more than one ID appears, restart with a private dedicated bot; do not guess the destination. Do not send the token or paste the Bot API URL into messages, support tickets or browser history.
3. In the **internal Tacko project**, open **Alerts → Delivery → Add destination → Telegram**. Enter the numeric chat ID, and the URL in the form `https://api.telegram.org/bot<TOKEN>/sendMessage`. Save and use **Test** to confirm the one private destination. Verify the project has only authorized internal members. Do not bind this destination to other alert rules.
4. Configure the identical `BUSINESS_TELEGRAM` JSON on the existing **API and alert-webhook-worker**. Use the existing Tacko telemetry project and its server-only ingest key **record ID**, not a raw key or the public key prefix. Use the saved Telegram destination's ID. Add actual internal emails and domains in the deployment variables, never in the repo. Keep `digest` false until the destination is verified. Per-app event choices are configured here; no dashboard-wide settings UI.

```bash
python3 - <<'PY'
import getpass, json, re, urllib.request
token = getpass.getpass("Telegram token: ").strip()
if not re.fullmatch(r"[0-9]+:[A-Za-z0-9_-]+", token):
    raise SystemExit("Invalid token format.")
try:
    with urllib.request.urlopen(f"https://api.telegram.org/bot{token}/getUpdates?allowed_updates=%5B%22message%22%5D", timeout=10) as r:
        obj = json.load(r)
except Exception:
    raise SystemExit("Bot API request failed; check the token or whether the bot already uses a webhook.") from None
ids = set()
for update in obj.get("result", []):
    msg = update.get("message", {})
    chat = msg.get("chat", {})
    if chat.get("type") == "private" and msg.get("text", "").startswith("/start"):
        ids.add(chat["id"])
for chat_id in sorted(ids):
    print(chat_id)
if not ids:
    print("No private /start found; tap Start in the bot and try again.")
PY
```

```json
{
  "projectId": "<uuid>",
  "webhookId": "<uuid>",
  "tackoKeyId": "<uuid>",
  "tackoApp": "Tacko",
  "digest": true,
  "internalDomains": ["example.test"],
  "internalEmails": [],
  "events": [
    {"app": "Telemetry Tracker", "kinds": ["registration", "app_connected", "payment_succeeded", "subscription_started", "subscription_canceled"]},
    {"app": "AI Chat Handoff", "kinds": ["extension_installed", "first_successful_use", "checkout_started", "payment_succeeded"]},
    {"app": "Smart Rescue", "kinds": ["smart_rescue_first_use", "payment_succeeded"]},
    {"app": "SeriesKeeper", "kinds": ["checkout_started", "payment_succeeded"]}
  ]
}
```

Supported product names: Telemetry Tracker, Tacko, AI Chat Handoff, Handoff Folders, Smart Rescue, SeriesKeeper, Webhook Inbox & Replay, Owner Packets, Owner Packets for Jobber, School PO Desk, Acuity Package Balances, Square Session Bank, Collective Profit Check and PDF Splitter. Selecting a product does not create data where there is no verified producer. Native TT emits its signups and billing events; an explicit production `app_connected` event (one per project/app) is different from the first observed telemetry for that app, which the digest counts separately. Tacko source changes must be shipped for keyed checkout/payment and Smart Rescue signals. Event names on Tacko's existing Stripe endpoint must include `invoice.paid` and `customer.subscription.deleted` to see recurring billing signals; verify that configuration before launch. New subscriptions mean their first positive paid invoice, cancellations mean effective subscription end, not just an intent to cancel.

At 21:00 Europe/Ljubljana, the existing worker queues one digest for the preceding 21:00–21:00 window, including through daylight-saving changes. The worker catches up on the same evening, not earlier missed days. Empty native cohorts from established records can report 0. Unmeasured metrics are not reported as zero: Tacko page views are not individual visitors, payment event counts are not net revenue; available verified EUR/USD gross amounts are summed separately, before refunds and fees, unknown/unwired product events are not reconstructed. Internal test checkout markers and known TT owner emails/domains are excluded; unidentified traffic and origin-based extension telemetry cannot be perfectly classified. Smart Rescue first use is per verified account or signed browser identity; reconnecting or replacing a browser identity is not proof of a new person. Never send raw customer, Stripe, SDK identity, conversation, IP or email fields to Telegram.

The business outbox uses a stable, opaque dedupe key and commits together with the existing Telegram delivery row. The business destination is excluded from automatic fan-out of ordinary alerts. Telegram does not accept a client idempotency key, so ambiguous POST outcomes are not replayed (they can require inspection in Delivery); a definitive 429 can use the existing bounded retry. No historical instant notifications are replayed. A missing token, disabled setting or failing channel is not evidence that no business event happened. Roll back by removing the setting from API and worker and disabling only the dedicated destination. Do not expose the Telegram URL in logs.

## Rollout and existing product aggregates

- Deploy migration, then the TT API and worker, then Tacko. Keep `BUSINESS_TELEGRAM` absent during deployment and verify health. Before enabling the feature, set the same stable `BUSINESS_TELEGRAM_DEDUPE_SECRET` (32 random bytes, e.g. `openssl rand -hex 32`) on the API and worker. It is not the Telegram token. Do not rotate casually: prior dedupe keys depend on it. Run the existing Telegram **Test** in the project dashboard before enabling the event config; it sends one sample, not a real customer event.
- Optional Unjica and Besedolov metrics read **only** the existing respective production database via a dedicated reporting login and a fixed aggregate SQL function. No new hosting/job and no use of full DB/admin credentials on the TT worker. Provision each LOGIN with no inherited application roles, database CONNECT only and no raw table access. Set a password through the DB admin UI or psql `\password` (not a command argument or source file).
- In each **existing** source DB, as its authorized owner, run `psql -X -v ON_ERROR_STOP=1 -v reader_role=... -v internal_emails=... -f docs/business-telegram/<project>.sql`. Set `internal_emails` to an approved comma-separated, lowercase list without spaces (empty string if none). The function pins its own filter; the read-only credential must not be able to change it. Before configuring the worker, verify as that login that `SELECT business_digest.metrics(CURRENT_DATE)` succeeds and selecting from `subscribers`, `newsletter_sends`, `users`, or gameplay tables is denied as applicable. Check existing grants (including PUBLIC) and do not widen them. Use a project-only login, never an owner, Supabase service-role token or a browser session.
- Add the two *optional*, TLS-required readonly PostgreSQL URLs to the **existing worker only**, as `BUSINESS_UNJICA_READ_URL` and `BUSINESS_BESEDOLOV_READ_URL` with `sslmode=require`. URLs must connect to the database that actually serves the live project. Unjica reports subscribers and editions marked sent, not recipient-level delivery or opens. Besedolov reports actual players with at least one accepted word on today's board at collection time, total found words, and non-guest registrations; admin and system players are excluded, plus the configured internal emails. The latter counts accounts, not visitors or installs. A missing credential/source/field prints “ni preverjenih podatkov” for that project and does not block the rest of the digest.
- To disable a reporting source remove its variable and revoke/drop only the dedicated function/role after the worker no longer needs it. Never replay a live Checkout to test Telegram or send production subscriber/player data in a test.
