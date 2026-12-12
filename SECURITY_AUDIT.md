# Telemetry Tracker — security audit

Izhodišče je `audit/performance@3dcb6794`. Pregled se izvaja v ločenem delovnem drevesu `audit/security`, na lokalnih sintetičnih podatkih. Referenčni okviri so [OWASP ASVS 5.0](https://owasp.org/projects/asvs), [OWASP Top 10 2025](https://top10.owasp.org/2025/0x00_2025-Introduction/) in [OWASP API Security Top 10 2023](https://owasp.org/projects/api-security-project). Poročilo beleži preverjene kontrole in omejitve pokritosti.

## Načrt

1. Security Architecture & Threat Modeling
2. Authentication & Session Security
3. Authorization & Multi-tenant Isolation
4. API Keys & Secrets Management
5. API Security & Input Validation
6. Rate Limiting & Resource Exhaustion
7. PII & Data Protection
8. Webhooks & External Integrations
9. Billing & Business Logic Security
10. Frontend Security
11. Dependencies, SDK, MCP & Infrastructure
12. Security Regression & Final Validation

Resnost je ocenjena po vplivu in predpogojih kot Critical, High, Medium, Low ali Informational. Statusi ločijo potrjeno vedenje, potencialna tveganja, odpravljene napake in nepreverjene kontrole.

## 1. Arhitektura in model groženj

Pregled temelji na [performance auditu](PERFORMANCE_AUDIT.md), [arhitekturi](docs/ARCHITECTURE.md), [RBAC](docs/RBAC.md), [Railway](docs/RAILWAY.md) in registraciji Fastify v `apps/api/src/app.ts`.

| Meja | Identiteta in podatki | Kontrola in preostala površina |
|---|---|---|
| Brskalnik → Next → Fastify | Opaque seja, aktivna organizacija/projekt, RSC in server actions | HttpOnly piškotek in API preverjanje članstva. Headerji, query in izbor projekta so nezaupljivi. Deduplikacija mora vključiti identiteto. |
| SDK → ingest | Projektni API ključ, dogodki, napake, seje, source maps | Zgoščeni ključ, omejitev aplikacije, ločena pravica source-map, planske kvote in PII scrubbing. |
| Integracije → API | Stripe podpis, check-in token, MCP Bearer | Ločene poti, preverjanje poverilnice in scope. Javne poti imajo ločene omejitve. |
| API/worker → PostgreSQL | Projektna telemetrija, članstvo, obračun in outbox | Aplikacijsko filtriranje, transakcije in lease. DB poverilnice so privilegirane. |
| Worker → ponudnik | Uporabniško določene destinacije, e-pošta, Telegram, AI | Omejitve egressa in lease. Dostava prek omrežja ima dvoumne izide. |
| Build/CI → runner | Lockfile, SDK, migracije in runtime env | Ločeni build in runner. Hosted nastavitve in dejanske Linux slike zahtevajo ločeno potrditev. |

**A-01 · Informational · evidentirano.** Način namestitve in model zaupanja v edge vplivata na interpretacijo odjemalčevega IP-ja in omejitve prometa. Self-host konfiguracija izrecno nastavlja `TRUST_RAILWAY_EDGE=false`. Stanje dejanske hosted konfiguracije ostaja odprto. Primerjalno izhodišče performance audita je 190 zahtev/s pod lokalnim mešanim bremenom.

## 2. Authentication and session security

**A-02 · High · odpravljeno.** V `routes/auth.ts` je javni endpoint za obnovitev gesla pri konfiguriranem dashboard originu in `NODE_ENV` zunaj production vrnil veljavno reset poverilnico v telesu odgovora. Pri dosegljivi napačno konfigurirani namestitvi je bil možen prevzem znanega računa brez njegovega poštnega predala. Odgovor po popravku vedno ohrani generično potrditev. Enkratna poverilnica ostane v e-pošti, baza prejme zgoščeno vrednost. Lokalna regresija uporablja lažni mailer in sintetični račun. Dve testni datoteki, trije uspešni testi.

**A-03 · Low · potencialno.** Veja za obstoječ račun v obnovitvi opravi dodatne DB zapise in pošiljanje e-pošte. Razlika časov odgovorov bi lahko razkrila obstoj računov. Časovnega kanala v tej fazi nismo merili. Pred spremembo preveriti porazdelitve v izoliranem okolju. Pregled sej je potrdil opaque identifikatorje, strežniški potek in preklic sej pri ponastavitvi gesla.

## 3. Authorization and tenant isolation

**A-04 · Informational · preverjeno.** `read-project-request.ts` z omejeno parametrizirano poizvedbo preveri članstvo in obseg projekta. Arhiviranje ima ločeno vejo. Lokalna DB regresija faze 11 potrdi dovoljeno skupino, zavrnjen tuj projekt, neusklajena headerja, arhivirano organizacijo in ohranjen fallback. Dashboard deduplikacija obsega sejo, organizacijo in projekt. Osem testov v treh datotekah je uspelo.

Popis Fastify vključuje ločene družine za auth, dashboard/exports, project management, ingest, check-ins, affiliate/admin, billing in MCP. Pokritost rezultatov se nanaša na preizkušene poti. Matrika vseh poti × vlog × stanj članstva, predvsem izvozov in administrativnih kombinacij, ostaja odprta validacija.

## 4. API keys and secrets

**A-05 · High · odpravljeno v konfiguraciji.** V skupnem Docker kontekstu je `.dockerignore` že izločal `.env`, datoteke `.env.local` in `.env.production` pa so lahko vstopile v kontekst in široke `COPY apps/…` korake. Predpogoj je lokalna datoteka z občutljivimi vrednostmi. Vpliv vključuje CI builder in predpomnilnik plasti. Dodano pravilo za vse `.env.*` lokacije. Sintetična statična regresija konfiguracije je uspela. Dejanski kontekst in plasti ostajajo odprti zaradi nedosegljivega Docker pogona.

`api-key-auth.ts` uporablja zgoščevanje in primerjavo s konstantnim časom, preveri preklic in vrne omejitve aplikacije ter source-map. Ciljni testi za source-map avtorizacijo so uspeli. Sprememba vpliva na build kontekst, runtime pot je nespremenjena.

## 5. API input validation

**A-06 · Informational · preverjeno na pregledanih poteh.** V runtime kodi API ni neposrednih klicev `$queryRawUnsafe` ali `$executeRawUnsafe`. Pregled sestavljalcev za Overview, errors, events, sessions in performance je ločil interne SQL vzdevke v `Prisma.raw` od vrednosti filtrov v parametriziranih predlogah. Fastify ima privzeti body limit in lokalne izjeme za avatar, source maps in MCP. Ciljni testi za razčlenjevanje errors/events/global search so uspeli v skupini 51 testov skupaj s source-map avtorizacijo. Celovita matrika nestandardnih JSON teles za vse poti ostaja izven izvedenih dinamičnih preverjanj.

## 6. Rate limits and resource exhaustion

**A-07 · Medium · potrjena omejitev zasnove, odprto.** Fastify limiter in projektni RPS bucket (`app.ts`, `ingest-project-rps.ts`) sta vezana na proces. Pri več replikah in brez skupne omejitve na edgeu lahko skupni promet preseže nastavljen limit na eni instanci. DB obračunske kvote so ločena kontrola. Pred večrepliknim rolloutom potrditi skupno omejitev in zaupanje v posredniške IP headerje.

**A-08 · Medium · potencialno, odprto.** Ugotovitev faze 6 performance audita o kopičenju čakajočih obljub SDK ostaja pomembna pri dolgotrajnem izpadu transporta. Faza 7 že omejuje obravnavano sočasnost. Izpad z različnimi uporabniškimi transporti in runtime okolji ostaja odprto preverjanje. Preverjanje limiterja in IP ključa je uspešno prestalo 16 testov v štirih datotekah.

## 7. PII and data protection

**A-09 · Medium · delno odpravljeno.** Ob napaki pri osvežitvi PII nastavitev je ingest prešel na privzeta pravila, ki ne vključujejo projektnih deny ključev ali opcijskega odstranjevanja e-pošte iz seje. Če se zapis kljub napaki pri branju izvede, je mogoča hramba podatka, ki ga lastnik projekta pričakuje odstranjenega. Uporabljena je že prebrana politika istega projekta, kadar je še na voljo pri začetku osvežitve. TTL, čiščenje, invalidacija in število DB klicev so ohranjeni. Regresija pred spremembo 1 neuspešna, po spremembi 9/9 uspešnih, vključno s sočasno invalidacijo in izolacijo projektov. Scenarij uporablja lažno napako DB.

Hladen zagon, eksplicitna invalidacija ali predhodno izpraznjen predpomnilnik še vedno uporabljajo privzeta pravila ob nedosegljivem branju. Popolna odprava zahteva dogovor o zavrnitvi ali odložitvi zapisa. Lokalni pregled izbrisov, izvozov in logov nima popolne matrike življenjskega cikla za vse vrste podatkov.

## 8. Webhooks and external integrations

**A-10 · Informational · preverjeno.** `alert-webhook-dispatch.ts` omeji DNS in HTTPS, zavrne interno ciljno omrežje, pripne preverjeni naslov za povezavo in zavrne preusmeritve. Telegram ima ločeno redakcijo skrivnosti. 59 lokalnih testov v treh datotekah je uspelo. Testi uporabijo sintetične naslove, vbrizgan DNS oziroma transport in preverjanje oblike payloadov.

**A-11 · Medium · potencialno, odprto.** Aplikacijski filter nima vpogleda v usmerjevalne tabele in nestandardna zasebna omrežja posamezne namestitve. Privzete cloud egress politike in dejanske integracije s ponudniki ostajajo nepreverjene. Priporočena je neodvisna omejitev egressa ter tehnična potrditev v stagingu.

## 9. Billing and business logic

**A-12 · Medium · potrjena pogojna kontrola, odprto.** Stripe endpoint v `stripe-webhook.ts` preveri podpis na surovem telesu pred obdelavo. Skupni DB claim in deduplikacija se izvajata le z vključenim `AFFILIATES_ENABLED`. Pri izklopljeni zastavici se ponovljena veljavna dostava posreduje handlerju. Poslovna škoda je odvisna od idempotentnosti posameznega handlerja in ni bila potrjena. Pred odklopom kontrole od affiliate zastavice potrditi obstoječe učinke in recovery handlerjev. Podpisane sintetične dostave, sočasni claim, ponovni prevzem, plan enforcement in route limiter so skupaj prestali 18 testov v štirih datotekah na izoliranem PostgreSQL.

## 10. Frontend security

**A-13 · Low · utrjeno.** Stran `/reset-password` sprejema občutljiv token v URL-ju. Brez eksplicitne politike je od uporabniškega agenta in cilja odvisno, ali bo URL posredovan prek Refererja, zlasti pri zahtevah z istim originom. Dodan je ciljni `Referrer-Policy: no-referrer`. En test Next konfiguracije in osem obstoječih API testov za CORS in security headers je uspelo. Kontrola ne dodaja omrežnih zahtev.

Sejni piškotek uporablja SameSite, mutacije dashboarda uporabljajo server actions, API pa Bearer avtentikacijo. Odprta ostajata pregled efektivne CSP v brskalniku na hosted in sistematična validacija vseh preusmeritev oziroma prikazov nezaupanja vrednih podatkov.

## 11. Dependencies SDK MCP and infrastructure

**A-14 · Medium · utrjeno v Dockerfile.** API runner ni deklariral uporabnika in je pri običajnem zagonu hosted slike lahko tekel kot root. Self-host compose je že nastavljal `node`. Runner zdaj izrecno uporabi `USER node`; aplikacijske datoteke ostanejo v lasti root in namenjene branju. Dve statični Docker regresiji in `docker compose config --quiet` s sintetičnimi vrednostmi sta uspeli. Dejanski Linux build, UID in zagoni API-ja, dashboarda in workerjev so nepreverjeni zaradi nedostopnega pogona.

**A-15 · Medium · odprta verifikacija.** Lokalno sta pregledana frozen lockfile in CI/CodeQL; nekatere GitHub Actions reference uporabljajo premakljive major tage. Celoten pregled aktivnih advisoryjev, SBOM in sken končnih slik ostanejo odprti. Objavljeni SDK tarballi in dejanske Railway nastavitve niso bili preverjeni. 32 MCP testov v treh datotekah je uspelo, vključno z lokalnim PostgreSQL. MCP uporablja ločeno zgoščeno poverilnico in preverjanje obsega projekta.
