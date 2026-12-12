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

Poti so navedene relativno na prefix v registraciji Fastify. Podvojene metode ali poti so lahko registrirane pod več predponami. Popis zajema literalne registracije. Ob poti so statično zaznani neposredni klici varnostnih funkcij. Dedovane kontrole, pogojni klici in dinamično sestavljene poti zahtevajo pregled registracije.

### app.ts

- `GET /health` ([izvor](../apps/api/src/app.ts#L94))
- `GET /` ([izvor](../apps/api/src/app.ts#L98))

### routes/affiliate-enrollment.ts

- `GET /affiliate-enrollment` ([izvor](../apps/api/src/routes/affiliate-enrollment.ts#L15)) · `requireSessionUser`
- `POST /affiliate-enrollment` ([izvor](../apps/api/src/routes/affiliate-enrollment.ts#L26)) · `requireSessionUser`

### routes/affiliates-admin.ts

- `GET /meta/affiliates/access` ([izvor](../apps/api/src/routes/affiliates-admin.ts#L36)) · `requireAffiliateAdmin`
- `GET /meta/affiliates/applications` ([izvor](../apps/api/src/routes/affiliates-admin.ts#L42)) · `requireAffiliateAdmin`
- `GET /meta/affiliates` ([izvor](../apps/api/src/routes/affiliates-admin.ts#L56)) · `requireAffiliateAdmin`
- `POST /meta/affiliates` ([izvor](../apps/api/src/routes/affiliates-admin.ts#L63)) · `requireAffiliateAdmin`
- `GET /meta/affiliates/:affiliateId` ([izvor](../apps/api/src/routes/affiliates-admin.ts#L89)) · `requireAffiliateAdmin`
- `PATCH /meta/affiliates/:affiliateId` ([izvor](../apps/api/src/routes/affiliates-admin.ts#L104)) · `requireAffiliateAdmin`
- `POST /meta/affiliates/:affiliateId/payouts` ([izvor](../apps/api/src/routes/affiliates-admin.ts#L139)) · `requireAffiliateAdmin`
- `POST /meta/affiliates/organizations/:orgId/resolve-needs-attention` ([izvor](../apps/api/src/routes/affiliates-admin.ts#L206)) · `requireAffiliateAdmin`

### routes/api.ts

- `GET /overview` ([izvor](../apps/api/src/routes/api.ts#L190)) · `resolveReadProjectId`
- `GET /errors/summary` ([izvor](../apps/api/src/routes/api.ts#L673)) · `resolveReadProjectId`
- `GET /errors/analytics` ([izvor](../apps/api/src/routes/api.ts#L736)) · `resolveReadProjectId`
- `GET /errors` ([izvor](../apps/api/src/routes/api.ts#L801)) · `resolveReadProjectId`
- `PATCH /errors/:id` ([izvor](../apps/api/src/routes/api.ts#L967)) · `requireSessionUser`, `resolveReadProjectIdWithSession`, `getMembershipRoleForProject`, `canResolveErrors`
- `GET /errors/:id` ([izvor](../apps/api/src/routes/api.ts#L995)) · `resolveReadProjectId`
- `GET /events/summary` ([izvor](../apps/api/src/routes/api.ts#L1184)) · `resolveReadProjectId`
- `GET /events/analytics` ([izvor](../apps/api/src/routes/api.ts#L1245)) · `resolveReadProjectId`
- `GET /events` ([izvor](../apps/api/src/routes/api.ts#L1306)) · `resolveReadProjectId`
- `GET /events/:id` ([izvor](../apps/api/src/routes/api.ts#L1424)) · `resolveReadProjectId`
- `GET /performance/summary` ([izvor](../apps/api/src/routes/api.ts#L1435)) · `resolveReadProjectId`
- `GET /performance/slow-routes` ([izvor](../apps/api/src/routes/api.ts#L1489)) · `resolveReadProjectId`
- `GET /performance/slow-pages` ([izvor](../apps/api/src/routes/api.ts#L1544)) · `resolveReadProjectId`
- `GET /search` ([izvor](../apps/api/src/routes/api.ts#L1599)) · `resolveReadProjectId`
- `GET /releases/summary` ([izvor](../apps/api/src/routes/api.ts#L1673)) · `resolveReadProjectId`
- `GET /sessions/summary` ([izvor](../apps/api/src/routes/api.ts#L1719)) · `resolveReadProjectId`
- `GET /visits/summary` ([izvor](../apps/api/src/routes/api.ts#L1776)) · `resolveReadProjectId`
- `GET /sessions/analytics` ([izvor](../apps/api/src/routes/api.ts#L1807)) · `resolveReadProjectId`
- `GET /sessions` ([izvor](../apps/api/src/routes/api.ts#L1867)) · `resolveReadProjectId`
- `GET /sessions/:id` ([izvor](../apps/api/src/routes/api.ts#L1936)) · `resolveReadProjectId`
- `GET /filter-options` ([izvor](../apps/api/src/routes/api.ts#L1949)) · `resolveReadProjectId`
- `GET /apps` ([izvor](../apps/api/src/routes/api.ts#L2033)) · `resolveReadProjectId`
- `GET /apps/nav-summary` ([izvor](../apps/api/src/routes/api.ts#L2050)) · `resolveReadProjectId`

### routes/auth.ts

- `POST /auth/register` ([izvor](../apps/api/src/routes/auth.ts#L77))
- `POST /auth/login` ([izvor](../apps/api/src/routes/auth.ts#L318))
- `POST /auth/forgot-password` ([izvor](../apps/api/src/routes/auth.ts#L351))
- `POST /auth/reset-password` ([izvor](../apps/api/src/routes/auth.ts#L395))
- `POST /auth/logout` ([izvor](../apps/api/src/routes/auth.ts#L426))
- `GET /auth/me` ([izvor](../apps/api/src/routes/auth.ts#L434)) · `getSessionUser`
- `PATCH /auth/me` ([izvor](../apps/api/src/routes/auth.ts#L469)) · `getSessionUser`
- `POST /auth/me/avatar` ([izvor](../apps/api/src/routes/auth.ts#L520)) · `getSessionUser`
- `DELETE /auth/me/avatar` ([izvor](../apps/api/src/routes/auth.ts#L593)) · `getSessionUser`
- `GET /auth/avatars/:userId` ([izvor](../apps/api/src/routes/auth.ts#L639)) · `getSessionUser`, `canViewUserAvatar`
- `GET /auth/sessions` ([izvor](../apps/api/src/routes/auth.ts#L689)) · `getSessionUser`
- `DELETE /auth/sessions/others` ([izvor](../apps/api/src/routes/auth.ts#L720)) · `getSessionUser`
- `DELETE /auth/sessions/:sessionId` ([izvor](../apps/api/src/routes/auth.ts#L744)) · `getSessionUser`
- `POST /auth/change-password` ([izvor](../apps/api/src/routes/auth.ts#L775)) · `getSessionUser`

### routes/billing.ts

- `POST /meta/organizations/:orgId/billing/checkout` ([izvor](../apps/api/src/routes/billing.ts#L92)) · `requireSessionUser`, `getMembershipRoleForOrganization`, `canManageMembers`, `canWriteAffiliateTtMetadata`
- `POST /meta/organizations/:orgId/billing/portal` ([izvor](../apps/api/src/routes/billing.ts#L260)) · `requireSessionUser`, `getMembershipRoleForOrganization`, `canManageMembers`

### routes/brief.ts

- `POST /meta/brief/workspace` ([izvor](../apps/api/src/routes/brief.ts#L22)) · `requireSessionUser`
- `POST /meta/brief/ack` ([izvor](../apps/api/src/routes/brief.ts#L52)) · `requireSessionUser`, `getMembershipRoleForOrganization`

### routes/checkins.ts

- `GET /project/checkin-monitors` ([izvor](../apps/api/src/routes/checkins.ts#L72))
- `POST /project/checkin-monitors` ([izvor](../apps/api/src/routes/checkins.ts#L94))
- `GET /project/checkin-monitors/:id/checkins` ([izvor](../apps/api/src/routes/checkins.ts#L110))

### routes/contact.ts

- `POST /contact` ([izvor](../apps/api/src/routes/contact.ts#L98))

### routes/ingest.ts

- `POST /event` ([izvor](../apps/api/src/routes/ingest.ts#L287)) · `requireIngestProjectId`
- `POST /session` ([izvor](../apps/api/src/routes/ingest.ts#L296)) · `requireIngestProjectId`
- `POST /batch` ([izvor](../apps/api/src/routes/ingest.ts#L442)) · `requireIngestProjectId`
- `POST /error` ([izvor](../apps/api/src/routes/ingest.ts#L451)) · `requireIngestProjectId`

### routes/marketing.ts

- `POST /marketing/subscribe` ([izvor](../apps/api/src/routes/marketing.ts#L27))
- `POST /marketing/unsubscribe` ([izvor](../apps/api/src/routes/marketing.ts#L54))

### routes/mcp-tokens.ts

- `GET /project/agent-summary/:id` ([izvor](../apps/api/src/routes/mcp-tokens.ts#L28)) · `requireSessionUser`, `resolveReadProjectIdWithSession`
- `GET /project/agent-tokens` ([izvor](../apps/api/src/routes/mcp-tokens.ts#L35)) · `requireSessionUser`, `resolveReadProjectIdWithSession`, `getMembershipRoleForOrganization`, `canCreateApiKey`
- `POST /project/agent-tokens` ([izvor](../apps/api/src/routes/mcp-tokens.ts#L47)) · `requireSessionUser`, `resolveReadProjectIdWithSession`, `getMembershipRoleForOrganization`, `canCreateApiKey`
- `DELETE /project/agent-tokens/:id` ([izvor](../apps/api/src/routes/mcp-tokens.ts#L70)) · `requireSessionUser`, `resolveReadProjectIdWithSession`, `getMembershipRoleForOrganization`

### routes/mcp.ts

- `POST /mcp` ([izvor](../apps/api/src/routes/mcp.ts#L10)) · `authenticateMcp`

### routes/project-dashboard.ts

- `GET /meta/organizations` ([izvor](../apps/api/src/routes/project-dashboard.ts#L103)) · `getSessionUser`
- `POST /meta/organizations` ([izvor](../apps/api/src/routes/project-dashboard.ts#L112)) · `getSessionUser`
- `PATCH /meta/organizations/:orgId` ([izvor](../apps/api/src/routes/project-dashboard.ts#L181)) · `requireSessionUser`, `getMembershipRoleForOrganization`, `canArchiveOrganization`
- `GET /meta/dashboard-bootstrap` ([izvor](../apps/api/src/routes/project-dashboard.ts#L228)) · `getSessionUser`
- `GET /meta/workspace` ([izvor](../apps/api/src/routes/project-dashboard.ts#L241)) · `getSessionUser`, `resolveReadProjectIdWithSession`
- `GET /meta/nav-scope` ([izvor](../apps/api/src/routes/project-dashboard.ts#L271)) · `getSessionUser`, `resolveReadProjectIdWithSession`
- `GET /meta/projects` ([izvor](../apps/api/src/routes/project-dashboard.ts#L285)) · `getSessionUser`
- `GET /meta/projects/nav-summary` ([izvor](../apps/api/src/routes/project-dashboard.ts#L320)) · `getSessionUser`
- `POST /meta/projects` ([izvor](../apps/api/src/routes/project-dashboard.ts#L369)) · `getSessionUser`, `getMembershipRoleForOrganization`, `canCreateProject`
- `PATCH /meta/projects/:projectId` ([izvor](../apps/api/src/routes/project-dashboard.ts#L419)) · `requireSessionUser`, `getMembershipRoleForOrganization`, `canCreateProject`
- `POST /meta/organizations/:orgId/archive` ([izvor](../apps/api/src/routes/project-dashboard.ts#L552)) · `requireSessionUser`, `getMembershipRoleForOrganization`, `canArchiveOrganization`
- `POST /meta/projects/:projectId/archive` ([izvor](../apps/api/src/routes/project-dashboard.ts#L580)) · `requireSessionUser`, `getMembershipRoleForOrganization`, `canArchiveProject`
- `GET /meta/invites/preview` ([izvor](../apps/api/src/routes/project-dashboard.ts#L611))
- `POST /meta/organizations/:orgId/members` ([izvor](../apps/api/src/routes/project-dashboard.ts#L636)) · `getSessionUser`, `getMembershipRoleForOrganization`, `canManageMembers`
- `PATCH /meta/organizations/:orgId/members/:userId` ([izvor](../apps/api/src/routes/project-dashboard.ts#L791)) · `getSessionUser`, `getMembershipRoleForOrganization`, `canManageMembers`
- `GET /meta/organizations/:orgId/invites` ([izvor](../apps/api/src/routes/project-dashboard.ts#L860)) · `getSessionUser`, `getMembershipRoleForOrganization`, `canManageMembers`
- `DELETE /meta/organizations/:orgId/invites/:inviteId` ([izvor](../apps/api/src/routes/project-dashboard.ts#L886)) · `getSessionUser`, `getMembershipRoleForOrganization`, `canManageMembers`
- `DELETE /meta/organizations/:orgId/members/:userId` ([izvor](../apps/api/src/routes/project-dashboard.ts#L913)) · `getSessionUser`, `getMembershipRoleForOrganization`, `canManageMembers`
- `GET /meta/session-context` ([izvor](../apps/api/src/routes/project-dashboard.ts#L966)) · `getSessionUser`
- `GET /meta/notifications` ([izvor](../apps/api/src/routes/project-dashboard.ts#L978)) · `getSessionUser`
- `POST /meta/notifications/read` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1089)) · `requireSessionUser`
- `GET /meta/notification-preferences` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1169)) · `getSessionUser`
- `PATCH /meta/notification-preferences` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1183)) · `requireSessionUser`
- `GET /meta/dashboard-preferences` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1205)) · `getSessionUser`
- `PATCH /meta/dashboard-preferences` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1219)) · `requireSessionUser`
- `GET /meta/labs-preferences` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1236)) · `getSessionUser`
- `PATCH /meta/labs-preferences` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1250)) · `requireSessionUser`
- `GET /meta/organizations/:orgId/audit-log` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1267)) · `getSessionUser`
- `GET /meta/organizations/:orgId/integrations` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1308)) · `getSessionUser`
- `GET /meta/members` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1353)) · `getSessionUser`
- `GET /project/alert-settings` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1400)) · `resolveReadProjectId`
- `PATCH /project/alert-settings` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1408)) · `requireSessionUser`, `resolveReadProjectIdWithSession`, `getMembershipRoleForProject`, `canCreateApiKey`
- `GET /project/pii-scrub-settings` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1434)) · `resolveReadProjectId`
- `PATCH /project/pii-scrub-settings` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1449)) · `requireSessionUser`, `resolveReadProjectIdWithSession`, `getMembershipRoleForProject`, `canCreateApiKey`
- `GET /project/alert-events` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1493)) · `resolveReadProjectId`
- `GET /project/alert-event-options` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1515)) · `requireSessionUser`, `resolveReadProjectIdWithSession`, `getMembershipRoleForProject`, `canCreateApiKey`
- `GET /project/alert-rules` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1537)) · `resolveReadProjectId`
- `POST /project/alert-rules` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1545)) · `requireSessionUser`, `resolveReadProjectIdWithSession`, `getMembershipRoleForProject`, `canCreateApiKey`
- `PATCH /project/alert-rules/:ruleId` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1562)) · `requireSessionUser`, `resolveReadProjectIdWithSession`, `getMembershipRoleForProject`, `canCreateApiKey`
- `DELETE /project/alert-rules/:ruleId` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1580)) · `requireSessionUser`, `resolveReadProjectIdWithSession`, `getMembershipRoleForProject`, `canCreateApiKey`
- `GET /project/webhooks` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1598)) · `resolveReadProjectId`
- `GET /project/webhook-deliveries` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1606)) · `resolveReadProjectId`
- `POST /project/webhooks` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1626)) · `requireSessionUser`, `resolveReadProjectIdWithSession`, `getMembershipRoleForProject`, `canCreateApiKey`
- `PATCH /project/webhooks/:webhookId` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1662)) · `requireSessionUser`, `resolveReadProjectIdWithSession`, `getMembershipRoleForProject`, `canCreateApiKey`
- `DELETE /project/webhooks/:webhookId` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1703)) · `requireSessionUser`, `resolveReadProjectIdWithSession`, `getMembershipRoleForProject`, `canCreateApiKey`
- `POST /project/webhooks/:webhookId/test` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1721)) · `requireSessionUser`, `resolveReadProjectIdWithSession`, `getMembershipRoleForProject`, `canCreateApiKey`
- `GET /project/apps` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1742)) · `resolveReadProjectId`
- `POST /project/apps` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1749)) · `requireSessionUser`, `resolveReadProjectIdWithSession`, `getMembershipRoleForProject`, `canRegisterProjectApp`
- `GET /project/apps/:name` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1782)) · `resolveReadProjectId`
- `DELETE /project/apps/:name` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1797)) · `requireSessionUser`, `resolveReadProjectIdWithSession`, `getMembershipRoleForProject`, `canRegisterProjectApp`
- `GET /project/api-keys` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1816)) · `resolveReadProjectId`
- `POST /project/api-keys` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1849)) · `requireSessionUser`, `resolveReadProjectIdWithSession`, `getMembershipRoleForProject`, `canCreateApiKey`
- `POST /project/api-keys/:publicId/revoke` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1897)) · `requireSessionUser`, `resolveReadProjectIdWithSession`, `getMembershipRoleForProject`, `canRevokeApiKey`
- `POST /project/source-maps` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1927))
- `GET /project/source-maps` ([izvor](../apps/api/src/routes/project-dashboard.ts#L1952)) · `resolveReadProjectId`

### routes/signup-stats.ts

- `GET /api/signup-stats` ([izvor](../apps/api/src/routes/signup-stats.ts#L37))

### routes/stripe-webhook.ts

- `POST /webhooks/stripe` ([izvor](../apps/api/src/routes/stripe-webhook.ts#L80)) · `constructEvent`
