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

## 12. Security regression and final validation

### Rezultati

Nad končno kodo je uspelo **213 ciljnih testov**. API 200, dashboard 5, Node SDK 6 in statični Docker konfiguraciji 2. Integracije avtorizacije, MCP in obračunavanja so tekle na namenski lokalni PostgreSQL bazi. Uspeli so tudi API build, dashboard `tsc --noEmit` in validacija self-host Compose s sintetičnimi vrednostmi. Dashboard obrazec in server action zdaj obdelata generično potrditev obnovitve. Prejšnji razvojni prikaz reset povezave je odstranjen skupaj z njenim vračanjem iz API-ja. Dostava prek e-pošte ostaja kanal obnove.

### Primerjava pred in po

Izhodišče je `3dcb6794`. Lokalne meritve z Node 24.10.0 in PostgreSQL 16 uporabljajo kopijo sintetične baze performance audita, enak projekt in sejo ter zamrznjen čas za relativne filtre. Merilnik po ogrevanju požene 100 skupin po štiri sočasna avtenticirana Fastify branja (events, Overview, bootstrap in session context). Uporabljeni so trije sveži procesi na različico, v vrstnem redu A B B A A B. Tabela prikazuje mediane posameznih krogov.

| Metrika | Pred | Po |
|---|---:|---:|
| p50 | 12,28 ms | 11,11 ms |
| p95 | 44,81 ms | 44,26 ms |
| p99 | 47,58 ms | 46,96 ms |
| Prepustnost | 92,4 zahtev/s | 93,3 zahtev/s |
| CPU API na 400 zahtev | 1.096,8 ms | 1.093,7 ms |
| RSS API po krogu | 196,8 MiB | 197,3 MiB |
| Neuspešne zahteve | 0 / 1.200 | 0 / 1.200 |

Zgoščena vrednost začetnih štirih odzivov je identična v vseh šestih krogih. Meritev na pregledanih branjih ne kaže regresije. CPU in RSS se nanašata na proces API. DB štetje stavkov, sistemska obremenitev, dolg mešani ingest in dejanski HTTP promet v tej primerjavi niso bili ponovno merjeni. Rezultat ni ocena zmogljivosti mešanega prometa. PII regresija pri osvežitvi izvede enake DB klice in ohranja obstoječi TTL. Ostali popravki vplivajo na obnovo gesla, glavo ene Next poti ali pripravo in zagon slik.

Za ponovitev zgradi API v obeh revizijah, iz performance fixture pripravi kopijo baze z imenom `telemetry_security_perf` ter obema tekoma podaj isti fixture JSON s polji `project`, `organization` in `session`. Merilnik na tej lokalni testni bazi posodobi veljavnost sintetične seje.

```sh
NODE_ENV=test DATABASE_URL=postgresql://telemetry@127.0.0.1:56427/telemetry_security_perf \
  SECURITY_BENCH_NOW_MS=1797101826556 \
  node --expose-gc scripts/security-read-benchmark.mjs <api-dist> <fixture.json>
```

### Register

| ID | Resnost | Status | Komponenta in ugotovitev |
|---|---|---|---|
| A-01 | Informational | Evidentirano | Trust model edgea in namestitve |
| A-02 | High | Odpravljeno | Poverilnica za obnovitev gesla v javnem razvojnem odgovoru API |
| A-03 | Low | Potencialno | Časovna razlika pri zahtevi za obnovitev računa |
| A-04 | Informational | Preverjen vzorec | Izolacija branja in deduplikacije dashboarda |
| A-05 | High | Odpravljeno v konfiguraciji | Lokalne dotenv datoteke v Docker build kontekstu |
| A-06 | Informational | Preverjen vzorec | SQL interpolacija in omejitve API vhodov |
| A-07 | Medium | Odprto | Omejitev zahtev velja na proces |
| A-08 | Medium | Potencialno | SDK čakanje pri dolgotrajnem izpadu transporta |
| A-09 | Medium | Delno odpravljeno | PII politika ob neuspelem branju in zapisu, ki vseeno uspe |
| A-10 | Informational | Preverjen vzorec | Pripenjanje DNS in omejitve webhookov |
| A-11 | Medium | Potencialno | Egress v nestandardno usmerjenih omrežjih |
| A-12 | Medium | Odprto | Deduplikacija Stripe je pogojna |
| A-13 | Low | Utrjeno | Referrer politika strani za obnovo gesla |
| A-14 | Medium | Utrjeno v Dockerfile | Privzeti uporabnik API runnerja |
| A-15 | Medium | Odprta verifikacija | Supply chain, advisoryji, SDK paketi in konfiguracija namestitve |

V pregledanem obsegu ni bila potrjena ugotovitev Critical. Audit ne daje celovite atestacije ASVS ali popolne pokritosti vseh 12 področij. Tabele faz ločujejo neposredno preizkušene kontrole od odprtih preverjanj.

### Production readiness

- [x] Odpravi vračanje reset poverilnice iz API-ja in odstrani njen prikaz v dashboardu.
- [x] Preveri ciljne invariantne rezultate branja, izolacijo tenantov, MCP scope, Stripe claim in obnašanje SDK flush.
- [x] Preveri izločitev lokalnih dotenv datotek in unprivilegiran API runner v konfiguraciji.
- [ ] Z delujočim Docker pogonom zgradi hosted API, hosted dashboard in self-host dashboard. Preveri dejanski kontekst, sloje, UID in zagon API-ja, dashboarda ter opcijskih workerjev.
- [ ] V izoliranem stagingu preveri egress, proxy trust, skupno omejitev zahtev in dejanske varnostne glave.
- [ ] Dopolni matriko poti, vlog, izvozov in tokov brisanja. Odloči o obnašanju ingesta, kadar PII politika ni dosegljiva.
- [ ] Preveri idempotentnost vseh Stripe handlerjev in pokritost deduplikacije z izklopljeno affiliate zastavico.
- [ ] Preglej aktualne advisories, SBOM, namestitvene privilegije in pakete SDK.
- [ ] Ponovi vzdrževan mešani ingest/read/worker test, če je zahtevana celovita ponovna potrditev zmogljivosti.

Spremembe so lokalne na `audit/security`. Produkcijska pripravljenost ostaja nepotrjena zaradi odprtih nalog.

### Hardening 1 — A-09. Ingest zavrne manjkajoč, neveljaven ali nedosegljiv veljaven projektni pravilnik s 503 in Retry-After 5. Izrecno shranjen null še pomeni privzeti pravilnik. Po izteku TTL in lokalni invalidaciji ni rezervnega pravilnika. 10 ciljnih testov vključuje sočasni odgovor, okrevanje, izolacijo in invalidacijo. Obstoječi Core SDK odziv zabeleži brez avtomatskega ponavljanja. Med replikami ostaja veljavno dosedanje največ 60-sekundno okno svežine predpomnilnika.

### Hardening 2 — A-04. Popis 125 literalnih registracij in matrika glavnih pravic sta v docs/SECURITY_AUTHORIZATION_MATRIX.md. 43 Postgres integracijskih testov je pokrilo RBAC, bralni scope, MCP in ingest. Popolna dinamična pokritost vseh celic in življenjskega cikla izvozov ostaja odprta.

### Hardening 3 — A-12. Vsaka podpisana dostava najprej pridobi obstoječi PostgreSQL claim, tudi ob izključenih affiliates. Sočasna dostava ima 409 in Retry-After. 18 testov, vključno s ponovnimi, sočasnimi in neuspešnimi dostavami. Pregledani so checkout, subscription update/delete, invoice, refund in tri dispute vrste. Zunanja obvestila in claim se ne zaključijo v skupni transakciji. Zamujeni dogodki različnih ID-jev in zunanji stranski učinki med zrušitvijo ostajajo odprti.

### Hardening 4 — A-07. Splošni Fastify in ingest limiter sta procesna. Namenski MCP že uporablja skupne atomske PostgreSQL buckete za token in organizacijo. Hosted Railway in self-host Compose nimata skupnega splošnega ingress limiterja v pregledani konfiguraciji. PostgreSQL je skupen, vendar bi SQL zapis za vsako zahtevo povečal obremenitev baze pred zavrnitvijo in oslabil izolacijo od ingest dela. Kandidat je obstoječi zaupni ingress s skupnim limiterjem in preverjeno izvorno identiteto ali že razpoložljiva skupna shramba. Konfiguracija ni uvedena. Meritev vpliva novega limiterja ostaja odprta, dokler ni na voljo izoliran ingress ali večreplikni staging. Lokalna in hosted združljivost se ohranita.

### Hardening 5 — A-08. Core omejuje čakalne batche na 32 in čakajoče dogodke na 1000, aktivne batche na 4 in neposredne zahteve na 16. Fetch dobi 15-sekundni abort. Presežek se zavrne z omejeno pogostim opozorilom, brez avtomatskega retryja. Sočasni flush klici uporabljajo skupno čakanje. 29 testov, vključno s 10.000 dogodki in napakami ob blokiranem transportu. Custom fetch mora upoštevati AbortSignal za okrevanje, zasedeni sloti se sicer ne sprostijo.

### Hardening 6 — A-15. Produkcijski pnpm audit je šel z 28 na 3 opozorila, s Critical 1 na 0. Nadgrajeni so Fastify 5.12.9, Next 15.5.29 ter prizadete tranzitivne odvisnosti, ki imajo združljiv popravek. Preostali so Zod 3 (High), Prisma config deepmerge-ts 7 (High) in glob 7 znotraj React Native tooling (Moderate). Zahtevajo pregled sprememb major in aktualne poti dosegljivosti. V SECURITY_SBOM.cdx.json je CycloneDX inventar 1136 zaklenjenih paketov, brez slik in grafov izvajanja. Odstranjene so premične GitHub Actions reference in migracijski workflow ima contents: read. Lokalni pack dry-run petih SDK-jev ni pokazal dotenv ali ključev po imenih; Vite plugin v tem delovnem drevesu nima zgrajenega dist. Noben paket ni bil objavljen. Viri: https://github.com/fastify/fastify/security/advisories in ponovljivi pnpm audit --prod.

### Hardening 7 — A-03/A-11/A-13. Pri 50 parih sintetičnih reset zahtev brez poštnega ponudnika je bila mediana 0,79 ms za obstoječ račun in 0,35 ms za manjkajoč račun ob identičnem odgovoru. Tveganje časovnega razlikovanja ostaja. A-16 Medium potrjeno in odpravljeno: nepriklopljen razvojni mailer je pred popravkom izpisal reset poverilnico in naslov v log. Odgovor in kanal e-pošte ostajata ohranjena. Dodani so osnovni dashboard CSP, varna serializacija JSON-LD in integracijski dokaz, da vse štiri ingest poti ob neveljavni politiki ne zapišejo ali obračunajo telemetrije. Egress, proxy trust in retention so preverjeni z lokalnimi regresijami. Gostovana topologija in celoten življenjski cikel izvozov in izbrisov ostajata odprta.

### Hardening 8 — 230 različnih ciljnih regresij je uspelo, API build, dashboard TypeScript, ciljni lint in lokalne HTTP glave so preverjeni. Dva kroga 150 zahtev/s po 120 s sta vsak uspešno zaključila 18.000 zahtev, zapisala in obračunala 99.000 dogodkov ter dostavila 825 webhookov. p95 95,34 → 94,75 ms. Docker Desktop in privzeta vtičnica sta nedosegljiva, zato Linux slike, UID in plasti ostajajo nepreverjeni. Rezultati in preostali kriteriji so v SECURITY_HARDENING.md.
