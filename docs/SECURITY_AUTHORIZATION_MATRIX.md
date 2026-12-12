# Matrika avtorizacije API

Pravila opisujejo pričakovani dostop. Posamična registracija in kombinacija vlog zahtevata svoj dinamični dokaz.

| Površina | Lastnik | Urednik | Gledalec | Tuj uporabnik | Dodatni pogoji |
|---|---|---|---|---|---|
| Projektno branje | da | da | da | zavrni | Aktivna organizacija in projekt. Ločena produkcijska pot CSV ni bila najdena. Legacy način ima ločeno politiko. |
| Projektne nastavitve in ključi | da | odvisno od operacije | samo dovoljeno branje | zavrni | Mutacije uporabljajo preverjanje vloge. |
| Arhiviranje organizacije ali projekta | da | zavrni | zavrni | zavrni | Zahteva se članstvo v ciljni organizaciji. |
| MCP branje | scope | scope | scope | zavrni | Omejen namenski token in aktiven projekt. Vloga se preverja pri upravljanju tokena. |
| Ingest | ključ | ključ | ključ | zavrni | Aktiven projekt, veljaven ključ in dovoljena aplikacija. |
| Affiliate administracija | ločena pravica | ločena pravica | ločena pravica | zavrni | Preverjanje grajeno na administratorski identiteti. |

## Popis registracij v izvorni kodi

Poti so navedene relativno na prefix v registraciji Fastify. Podvojene metode ali poti so lahko registrirane pod več predponami. Ta popis beleži literalne registracije, brez dinamično sestavljenih poti.

### app.ts

- `GET /health` ([izvor](../apps/api/src/app.ts#L94))
- `GET /` ([izvor](../apps/api/src/app.ts#L98))

### routes/affiliate-enrollment.ts

- `GET /affiliate-enrollment` ([izvor](../apps/api/src/routes/affiliate-enrollment.ts#L15))
- `POST /affiliate-enrollment` ([izvor](../apps/api/src/routes/affiliate-enrollment.ts#L26))

### routes/affiliates-admin.ts

- `GET /meta/affiliates/access` ([izvor](../apps/api/src/routes/affiliates-admin.ts#L36))
- `GET /meta/affiliates/applications` ([izvor](../apps/api/src/routes/affiliates-admin.ts#L42))
- `GET /meta/affiliates` ([izvor](../apps/api/src/routes/affiliates-admin.ts#L56))
- `POST /meta/affiliates` ([izvor](../apps/api/src/routes/affiliates-admin.ts#L63))
- `GET /meta/affiliates/:affiliateId` ([izvor](../apps/api/src/routes/affiliates-admin.ts#L89))
- `PATCH /meta/affiliates/:affiliateId` ([izvor](../apps/api/src/routes/affiliates-admin.ts#L104))
- `POST /meta/affiliates/:affiliateId/payouts` ([izvor](../apps/api/src/routes/affiliates-admin.ts#L139))
- `POST /meta/affiliates/organizations/:orgId/resolve-needs-attention` ([izvor](../apps/api/src/routes/affiliates-admin.ts#L206))

### routes/api.ts

- `GET /overview` ([izvor](../apps/api/src/routes/api.ts#L190))
- `GET /errors/summary` ([izvor](../apps/api/src/routes/api.ts#L673))
- `GET /errors/analytics` ([izvor](../apps/api/src/routes/api.ts#L736))
- `GET /errors` ([izvor](../apps/api/src/routes/api.ts#L801))
- `PATCH /errors/:id` ([izvor](../apps/api/src/routes/api.ts#L967))
- `GET /errors/:id` ([izvor](../apps/api/src/routes/api.ts#L995))
- `GET /events/summary` ([izvor](../apps/api/src/routes/api.ts#L1184))
- `GET /events/analytics` ([izvor](../apps/api/src/routes/api.ts#L1245))
- `GET /events` ([izvor](../apps/api/src/routes/api.ts#L1306))
- `GET /events/:id` ([izvor](../apps/api/src/routes/api.ts#L1424))
- `GET /performance/summary` ([izvor](../apps/api/src/routes/api.ts#L1435))
- `GET /performance/slow-routes` ([izvor](../apps/api/src/routes/api.ts#L1489))
- `GET /performance/slow-pages` ([izvor](../apps/api/src/routes/api.ts#L1544))
- `GET /search` ([izvor](../apps/api/src/routes/api.ts#L1599))
- `GET /releases/summary` ([izvor](../apps/api/src/routes/api.ts#L1673))
- `GET /sessions/summary` ([izvor](../apps/api/src/routes/api.ts#L1719))
- `GET /visits/summary` ([izvor](../apps/api/src/routes/api.ts#L1776))
- `GET /sessions/analytics` ([izvor](../apps/api/src/routes/api.ts#L1807))
- `GET /sessions` ([izvor](../apps/api/src/routes/api.ts#L1867))
- `GET /sessions/:id` ([izvor](../apps/api/src/routes/api.ts#L1936))
- `GET /filter-options` ([izvor](../apps/api/src/routes/api.ts#L1949))
- `GET /apps` ([izvor](../apps/api/src/routes/api.ts#L2033))
- `GET /apps/nav-summary` ([izvor](../apps/api/src/routes/api.ts#L2050))

### routes/auth.ts

- `POST /auth/register` ([izvor](../apps/api/src/routes/auth.ts#L77))
- `POST /auth/login` ([izvor](../apps/api/src/routes/auth.ts#L318))
- `POST /auth/forgot-password` ([izvor](../apps/api/src/routes/auth.ts#L351))
- `POST /auth/reset-password` ([izvor](../apps/api/src/routes/auth.ts#L395))
- `POST /auth/logout` ([izvor](../apps/api/src/routes/auth.ts#L426))
- `GET /auth/me` ([izvor](../apps/api/src/routes/auth.ts#L434))
- `PATCH /auth/me` ([izvor](../apps/api/src/routes/auth.ts#L469))
- `POST /auth/me/avatar` ([izvor](../apps/api/src/routes/auth.ts#L520))
- `DELETE /auth/me/avatar` ([izvor](../apps/api/src/routes/auth.ts#L593))
- `GET /auth/avatars/:userId` ([izvor](../apps/api/src/routes/auth.ts#L639))
- `GET /auth/sessions` ([izvor](../apps/api/src/routes/auth.ts#L689))
- `DELETE /auth/sessions/others` ([izvor](../apps/api/src/routes/auth.ts#L720))
- `DELETE /auth/sessions/:sessionId` ([izvor](../apps/api/src/routes/auth.ts#L744))
- `POST /auth/change-password` ([izvor](../apps/api/src/routes/auth.ts#L775))

### routes/billing.ts

- `POST /meta/organizations/:orgId/billing/checkout` ([izvor](../apps/api/src/routes/billing.ts#L92))
- `POST /meta/organizations/:orgId/billing/portal` ([izvor](../apps/api/src/routes/billing.ts#L260))

### routes/brief.ts

- `POST /meta/brief/workspace` ([izvor](../apps/api/src/routes/brief.ts#L22))
- `POST /meta/brief/ack` ([izvor](../apps/api/src/routes/brief.ts#L52))

### routes/checkins.ts

- `GET /project/checkin-monitors` ([izvor](../apps/api/src/routes/checkins.ts#L72))
- `POST /project/checkin-monitors` ([izvor](../apps/api/src/routes/checkins.ts#L94))
- `GET /project/checkin-monitors/:id/checkins` ([izvor](../apps/api/src/routes/checkins.ts#L110))

### routes/contact.ts

- `POST /contact` ([izvor](../apps/api/src/routes/contact.ts#L98))

### routes/ingest.ts

- `POST /event` ([izvor](../apps/api/src/routes/ingest.ts#L287))
- `POST /session` ([izvor](../apps/api/src/routes/ingest.ts#L296))
- `POST /batch` ([izvor](../apps/api/src/routes/ingest.ts#L442))
- `POST /error` ([izvor](../apps/api/src/routes/ingest.ts#L451))

### routes/marketing.ts

- `POST /marketing/subscribe` ([izvor](../apps/api/src/routes/marketing.ts#L27))
- `POST /marketing/unsubscribe` ([izvor](../apps/api/src/routes/marketing.ts#L54))

### routes/mcp-tokens.ts

- `GET /project/agent-summary/:id` ([izvor](../apps/api/src/routes/mcp-tokens.ts#L28))
- `GET /project/agent-tokens` ([izvor](../apps/api/src/routes/mcp-tokens.ts#L35))
- `POST /project/agent-tokens` ([izvor](../apps/api/src/routes/mcp-tokens.ts#L47))
- `DELETE /project/agent-tokens/:id` ([izvor](../apps/api/src/routes/mcp-tokens.ts#L70))

### routes/mcp.ts

- `POST /mcp` ([izvor](../apps/api/src/routes/mcp.ts#L10))

### routes/project-dashboard.ts

- `GET /meta/organizations` ([izvor](../apps/api/src/routes/project-dashboard.ts#L103))
- `POST /meta/organizations` ([izvor](../apps/api/src/routes/project-dashboard.ts#L112))
- `PATCH /meta/organizations/:orgId` ([izvor](../apps/api/src/routes/project-dashboard.ts#L181))
- `GET /meta/dashboard-bootstrap` ([izvor](../apps/api/src/routes/project-dashboard.ts#L228))
- `GET /meta/workspace` ([izvor](../apps/api/src/routes/project-dashboard.ts#L241))
- `GET /meta/nav-scope` ([izvor](../apps/api/src/routes/project-dashboard.ts#L271))
- `GET /meta/projects` ([izvor](../apps/api/src/routes/project-dashboard.ts#L285))
- `GET /meta/projects/nav-summary` ([izvor](../apps/api/src/routes/project-dashboard.ts#L320))
- `POST /meta/projects` ([izvor](../apps/api/src/routes/project-dashboard.ts#L369))
- `PATCH /meta/projects/:projectId` ([izvor](../apps/api/src/routes/project-dashboard.ts#L419))
- `POST /meta/organizations/:orgId/archive` ([izvor](../apps/api/src/routes/project-dashboard.ts#L552))
- `POST /meta/projects/:projectId/archive` ([izvor](../apps/api/src/routes/project-dashboard.ts#L580))
- `GET /meta/invites/preview` ([izvor](../apps/api/src/routes/project-dashboard.ts#L611))
- `POST /meta/organizations/:orgId/members` ([izvor](../apps/api/src/routes/project-dashboard.ts#L636))
- `PATCH /meta/organizations/:orgId/members/:userId` ([izvor](../apps/api/src/routes/project-dashboard.ts#L791))
- `GET /meta/organizations/:orgId/invites` ([izvor](../apps/api/src/routes/project-dashboard.ts#L860))
- `DELETE /meta/organizations/:orgId/invites/:inviteId` ([izvor](../apps/api/src/routes/project-dashboard.ts#L886))
- `DELETE /meta/organizations/:orgId/members/:userId` ([izvor](../apps/api/src/routes/project-dashboard.ts#L913))
- `GET /meta/session-context` ([izvor](../apps/api/src/routes/project-dashboard.ts#L966))
- `GET /meta/notifications` ([izvor](../apps/api/src/routes/project-dashboard.ts#L978))
- `POST /meta/notifications/read` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1089))
- `GET /meta/notification-preferences` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1169))
- `PATCH /meta/notification-preferences` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1183))
- `GET /meta/dashboard-preferences` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1205))
- `PATCH /meta/dashboard-preferences` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1219))
- `GET /meta/labs-preferences` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1236))
- `PATCH /meta/labs-preferences` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1250))
- `GET /meta/organizations/:orgId/audit-log` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1267))
- `GET /meta/organizations/:orgId/integrations` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1308))
- `GET /meta/members` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1353))
- `GET /project/alert-settings` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1400))
- `PATCH /project/alert-settings` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1408))
- `GET /project/pii-scrub-settings` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1434))
- `PATCH /project/pii-scrub-settings` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1449))
- `GET /project/alert-events` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1493))
- `GET /project/alert-event-options` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1515))
- `GET /project/alert-rules` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1537))
- `POST /project/alert-rules` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1545))
- `PATCH /project/alert-rules/:ruleId` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1562))
- `DELETE /project/alert-rules/:ruleId` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1580))
- `GET /project/webhooks` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1598))
- `GET /project/webhook-deliveries` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1606))
- `POST /project/webhooks` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1626))
- `PATCH /project/webhooks/:webhookId` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1662))
- `DELETE /project/webhooks/:webhookId` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1703))
- `POST /project/webhooks/:webhookId/test` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1721))
- `GET /project/apps` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1742))
- `POST /project/apps` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1749))
- `GET /project/apps/:name` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1782))
- `DELETE /project/apps/:name` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1797))
- `GET /project/api-keys` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1816))
- `POST /project/api-keys` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1849))
- `POST /project/api-keys/:publicId/revoke` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1897))
- `POST /project/source-maps` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1927))
- `GET /project/source-maps` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1952))

### routes/signup-stats.ts

- `GET /api/signup-stats` ([izvor](../apps/api/src/routes/signup-stats.ts#L37))

### routes/stripe-webhook.ts

- `POST /webhooks/stripe` ([izvor](../apps/api/src/routes/stripe-webhook.ts#L80))
