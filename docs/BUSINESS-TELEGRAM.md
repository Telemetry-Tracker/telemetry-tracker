# Internal business Telegram

This is opt-in for the operator; it uses the existing ProjectWebhook, AlertEvent, delivery queue and alert-webhook-worker. No new service, table, client release, public route or dependency. Apply the additive migration before deploying the API and worker. Leave the feature off outside the intended internal instance. Do **not** configure a shared or customer-visible project/destination: aggregate owner metrics are stored in that project's alert history.

## Connect a private bot

1. Open [@BotFather](https://t.me/BotFather), run `/newbot`, then open the new bot and tap **Start** in your private chat. Use a dedicated bot, not an existing chatbot with a webhook.
2. Keep the token secret. To find the chat ID locally, use the Python command below. It asks for the token without echoing it, reads only the bot's own private `/start` chats, and prints only distinct numeric chat IDs. If more than one ID appears, restart with a private dedicated bot; do not guess the destination. Do not send the token or paste the Bot API URL into messages, support tickets or browser history.
3. Before allowing Telegram entry, provision the same stable `TELEGRAM_WEBHOOK_ENCRYPTION_KEY` (32 random bytes, hex) in Railway **API and existing alert-webhook-worker**. It is not the bot token. The full Telegram URL is encrypted at rest; the dashboard field and the saved endpoint display are masked. Put the **bot token only** in the Telegram destination form. Do not copy it into other service settings or the repository. Existing plaintext bot destinations, if any, must be re-saved after deployment before sending. Keep the key stable; loss of this key requires re-entering the URL.
4. In the **internal Tacko project**, open **Alerts → Delivery → Add destination → Telegram**. Enter the numeric chat ID, and the URL in the form `https://api.telegram.org/bot<TOKEN>/sendMessage`. Save and use **Test** to confirm the one private destination. Verify the project has only authorized internal members. Do not bind this destination to other alert rules.
5. **Immediate notifications:** in **Alerts → Custom rules**, choose **Event received**, select an application, pick a recorded event (or enter its exact name), optionally filter the environment, and select one or more Delivery destinations. Use a short rule label without personal information. No business environment variables are required for these rules.
6. The separate 21:00 digest uses the `BUSINESS_TELEGRAM` JSON on the existing **API and alert-webhook-worker**. Use the existing Tacko telemetry project and its server-only ingest key **record ID**, not a raw key or the public key prefix. Use the saved Telegram destination's ID. Add actual internal emails and domains in the deployment variables, never in the repo. Keep `digest` false until the destination is verified.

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
  "internalEmails": []
}
```

Digest receipt categories: Telemetry Tracker, Tacko, AI Chat Handoff, Handoff Folders, Smart Rescue, SeriesKeeper, Webhook Inbox & Replay, Owner Packets, Owner Packets for Jobber, School PO Desk, Acuity Package Balances, Square Session Bank, Collective Profit Check and PDF Splitter. Digest classifications do not configure or limit immediate alert rules. Native TT emits its signups and billing events; an explicit production `app_connected` event (one per project/app) is different from the first observed telemetry for that app, which the digest counts separately. Tacko source changes must be shipped for keyed checkout/payment and Smart Rescue signals. Event names on Tacko's existing Stripe endpoint must include `invoice.paid` and `customer.subscription.deleted` to see recurring billing signals; verify that configuration before launch. New subscriptions mean their first positive paid invoice, cancellations mean effective subscription end, not just an intent to cancel.

At 21:00 Europe/Ljubljana, the existing worker queues one digest for the preceding 21:00–21:00 window, including through daylight-saving changes. The worker catches up on the same evening, not earlier missed days. Empty native cohorts from established records can report 0. Unmeasured metrics are not reported as zero: Tacko page views are not individual visitors, payment event counts are not net revenue; available verified EUR/USD gross amounts are summed separately, before refunds and fees, unknown/unwired product events are not reconstructed. Internal test checkout markers and known TT owner emails/domains are excluded; unidentified traffic and origin-based extension telemetry cannot be perfectly classified. Smart Rescue first use is per verified account or signed browser identity; reconnecting or replacing a browser identity is not proof of a new person. Never send raw customer, Stripe, SDK identity, conversation, IP or email fields to Telegram.

The business outbox uses a stable, opaque dedupe key and commits together with the existing Telegram delivery row. The digest destination is excluded from default fan-out, but it can be selected explicitly in a dashboard rule. Telegram does not accept a client idempotency key, so ambiguous POST outcomes are not replayed (they can require inspection in Delivery); a definitive 429 can use the existing bounded retry. No historical instant notifications are replayed. Each received event queues at most one alert per destination, even if rules overlap. For SDK/request replays supply the same opaque 64-character hexadecimal `notification_key` for the same occurrence. With no stable key, two separately ingested records cannot be distinguished from two real events. A missing token, disabled setting or failing channel is not evidence that no business event happened. Roll back by removing the setting from API and worker and disabling only the dedicated destination. Do not expose the Telegram URL in logs.

## Rollout and existing product aggregates

- Deploy migration, then the TT API and worker, then Tacko. Keep `BUSINESS_TELEGRAM` absent during deployment and verify health. Before enabling the feature, set the same stable `BUSINESS_TELEGRAM_DEDUPE_SECRET` (32 random bytes, e.g. `openssl rand -hex 32`) on the API and worker. It is not the Telegram token. Do not rotate casually: prior dedupe keys depend on it. Run the existing Telegram **Test** in the project dashboard before enabling the event config; it sends one sample, not a real customer event.
- Unjica: use a dedicated LOGIN without inherited application roles, database CONNECT only and no raw table access. Set a password through the DB admin UI or psql `\password` (not a command argument or source file). Run `psql -X -v ON_ERROR_STOP=1 -v reader_role=... -v internal_emails=... -f docs/business-telegram/unjica.sql` as owner on the existing Unjica database. Set `internal_emails` to an approved comma-separated, lowercase list without spaces (empty string if none). Verify as that LOGIN that `SELECT business_digest.metrics(CURRENT_DATE)` succeeds and selecting from `subscribers` or `newsletter_sends` fails. Do not copy DB owner credentials. Store the dedicated TLS-verified URL with `sslmode=require` as `BUSINESS_UNJICA_READ_URL` on the existing worker. The count of sent editions is based on the newsletter ledger, not proof of delivery/open per recipient.
- Besedolov: keep PostgreSQL private. Deploy the companion backend PR with its existing-API aggregate route initially disabled. Set a separate random 32-byte lowercase hex secret as `BUSINESS_DIGEST_READ_TOKEN` on the existing Besedolov API and the same value as `BUSINESS_BESEDOLOV_READ_TOKEN` on the existing TT worker. The token can only read the current board's aggregate; it is not an administrator token. Optional `BUSINESS_DIGEST_INTERNAL_EMAILS` on Besedolov is a CSV of known test addresses. The report excludes system accounts and admins; guests with a valid word may count as active, but are never counted as account registrations.
- Missing/unreachable sources print “ni preverjenih podatkov” and never block the other project's section. To disable one source remove its variable and revoke only its dedicated credential. No customer data or real checkout is needed to test Telegram.

### Hosted Telemetry Tracker billing alerts

For immediate alerts from Telemetry Tracker's own billing, set
`NATIVE_BILLING_ALERT_PROJECT_ID` on the API to an operator-owned project.
Create separate existing **Event received** rules under that project for app
`Telemetry Tracker`, environment `production`, and events `checkout_started`
and `payment_succeeded`, with the producer-receipt requirement on and only the
chosen Telegram destination. These signals come from the hosted server's live
Stripe checkout and paid invoice handlers, not from web analytics. No daily
digest, new destination, new worker, or ingest key is required.
