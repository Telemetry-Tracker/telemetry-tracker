# Telemetry Tracker — performance audit

Cilj je zmanjšati latenco, porabo virov in infrastrukturne stroške ter izboljšati stabilnost in skalabilnost. Ohranimo javne pogodbe API-ja in SDK-jev, večnajemniško izolacijo, pravila obračunavanja, dostavo obvestil in združljivost z obstoječimi podatki.

## Načrt 11 faz

| Faza | Obseg in merilo |
|---|---|
| 1. Architecture & Baseline | Pregled dokumentacije in kode, zemljevid tokov, lokalne izhodiščne meritve ter zapis omejitev. |
| 2. Database & Polling | PostgreSQL, Prisma, ponavljajoče se poizvedbe, N+1, obstoječi indeksi, povezave in pooling. Zabeleži klice/operacijo, načrte s `EXPLAIN (ANALYZE, BUFFERS)`, povezave, idle klice/minuto in zamik od enqueue do claim. |
| 3. Event Ingestion & Database Writes | Profiliraj sprejem, validacijo, PII scrubbing, batching, transakcije, meter in outbox. Primerjaj posamezne dogodke in batche z vklopljenimi in izklopljenimi pravili obvestil. Preveri vrstice, obračunske enote in dostave. |
| 4. Frontend Performance | Produkcijski build in brskalniška sled za overview, events in notifications. Izmeri JS po poti, TTFB, LCP, število zahtev in renderjev, cold/warm navigation ter učinek morebitnega lazy loadinga. |
| 5. Algorithms & Data Processing | Profiliraj agregacije, paginacijo, filtriranje in iskanje pri naraščajoči kardinalnosti, vključno s povzetki in digestom. Preveri enake rezultate, čas in vršno porabo pomnilnika. |
| 6. Memory & Resource Management | Ločeno meri heap, RSS, CPU, event-loop lag in aktivne povezave pri API-ju, dashboardu, SDK-jih in workerjih. Pri ponovitvah preveri rast čakalnih vrst, cache, časovnike in naročnine. |
| 7. Concurrency & Request Optimization | Izmeri podvojene klice, deduplikacijo in tekmovanje pri sočasnih zahtevah med dashboardom, API-jem, SDK-ji in workerji. Preveri izolacijo tenantov ter pravilnost kvot in lease ob več procesih. |
| 8. Dead Code & Dependencies | Preveri vstopne točke, javne SDK izvoze, runtime importe, CI, Docker in opcijske procese. Odstranitev upraviči z izmerjenim učinkom na velikost, build, zagon ali vire. |
| 9. Data Integrity & Reliability | S sintetičnimi napakami preveri delne zapise, izgubo, replay, idempotency, retries in odpoved workerja. Primerjaj sprejete, zapisane, obračunane in dostavljene dogodke. |
| 10. Load & Regression Testing | Stopnjuj in vzdržuj sintetično mešano breme z lokalnimi nadomestki za ponudnike. Izmeri p50/p95/p99, napake, čakalne vrste in vire. Maksimalni stabilni throughput določi z vnaprej zapisanimi kriteriji in stabilnim časovnim oknom. |
| 11. Async & Parallel Execution | Profiliraj zaporedne korake, blokirajoče operacije, background jobs in omejeno paralelizacijo. Izmeri kritično pot, obremenitev DB in zamik opravil ter preveri vrstni red in backpressure. |

Za vsako zaključeno fazo zapišemo ugotovitve, spremembe, meritve in tveganja. Pred in po posegu uporabimo isti seed, stanje baze, konfiguracijo, okolje, obremenitev, ogrevanje in število ponovitev. Primerjamo razpršenost meritev in opravimo ciljne regresijske teste. Optimizacijo uvedemo ob ponovljivi koristi in ohranjenih pogodbah. Vse meritve so lokalne, brez produkcijskega prometa in brez objave.

## Faza 1 — Architecture & Baseline

### Obseg in izhodišče

Veja `audit/performance`, ločeno delovno drevo iz lokalno razpoložljivega `origin/develop` pri `29bb0e5f` (API 1.22.41). Lokalni `develop` je zaostajal 50 commitov in vseboval nedokončane spremembe. Audit uporablja svežo namestitev iz lockfila in sintetične podatke.

Pregled temelji na [arhitekturi](docs/ARCHITECTURE.md), [Railway nastavitvah](docs/RAILWAY.md), [self-hosted Compose](selfhost/docker-compose.yml), [operativnem monitoringu](docs/MONITORING.md), [brief workerju](docs/BRIEF-ASYNC.md), [alert rules](docs/ALERT-RULES.md), [webhookih](docs/ALERT-WEBHOOKS.md), [Telegram digestu](docs/BUSINESS-TELEGRAM.md) in pripadajoči kodi. Naslovni povzetek arhitekture za API še omenja Railpack. Railway navodila za aktualno konfiguracijo določajo Dockerfile in frozen pnpm lockfile.

### Tokovi in že izvedene optimizacije

| Sklop | Dejansko stanje in iztočnica za meritve |
|---|---|
| SDK in ingest | Core deli transport z Next/Node/React Native integracijami. Vite plugin je build-time pot. Core pri omogočenem batchingu uporablja privzeti prag 10 dogodkov in interval 5 s. Fastify validira zahteve, preveri API ključ in scope, entitlement in kvote. Batch enkrat naloži PII nastavitve in instant bindings, nato čaka zapis vsakega dogodka posebej. Session ingest že uporablja atomski `ON CONFLICT`. Transakcijska pot za instant alerts poveže zapis dogodka z outboxom. |
| PostgreSQL | API uporablja en primerek Prisma Client na proces. Vsak zagnani worker ima lasten proces in povezave. Dejansko število povezav in produkcijske pool nastavitve niso predmet lokalnega pregleda. Za `Event` že obstajajo indeksi za časovno okno, ime, sejo in release. `Session` ima sestavljene indekse za identiteto in first-seen. Migrations in obstoječi dashboard query integration test so izhodišče za fazo 2. |
| Dashboard | Next App Router uporablja strežniške zahteve s `no-store` ter React `cache()` na ravni render zahteve za workspace, navigacijo, bootstrap in session context. Preverjanje povezave aplikacije ima 4-sekundni interval v aktivnem koraku. Dokumentacija Brief opisuje 15-sekundni MVP polling, dejanski aktivni klic in njegovo frekvenco je treba potrditi na delujoči poti. |
| Workerji in obvestila | Retention uporablja batch po projektih. Scheduled alert evaluation je dokumentiran na 5 min. Webhook in Brief worker privzeto spita 1 s ob prazni vrsti. Webhook claim že uporablja transakcijo, lease in `FOR UPDATE SKIP LOCKED`. Telegram digest je opcijski na istem workerju z minutnim preverjanjem in dedupe logiko. Instant alerts, inbox, e-pošta in outbox imajo različne kritične poti. |
| Hosted in self-hosted | Railway opisuje ločene procese API, dashboard, cron in opcijske workerje. Self-hosted Compose deklarira PostgreSQL 16, API in dashboard ter evaluator v profilu `jobs`. Brief in webhook worker v tem Compose nista deklarirana. Self-hosted API in dashboard že uporabljata 60-sekundne healthchecke po startu. Dejanska poraba, topologija in računi hosted okolja niso bili odčitani. |

### Meritve

**Okolje.** Apple M5 Pro, arm64, 15 logičnih jeder, 24 GiB RAM. Node 24.10.0, pnpm 9.15.9, Fastify 5.12.8, Prisma 6.19.3 in svež lokalni PostgreSQL 16.9 z 61 migracijami. Sintetični seed ima eno organizacijo BUSINESS, štiri projekte, 44.000 dogodkov in 4.400 sej v 30 dneh ter 50 skupin napak s 1.000 pojavitvami. Merjeni projekt vsebuje 35.000 zgodovinskih dogodkov in 3.500 sej, tri aplikacije, osem oznak release, dva environmenta ter mešanico ogledov, zahtev, web vitals in custom dogodkov. Analitiko PostgreSQL smo osvežili z `ANALYZE`. Instant pravila, zunanji kanali in Sentry med meritvijo niso bili konfigurirani.

**Postopek.** `pnpm install --frozen-lockfile`, `pnpm --filter api build` in `prisma migrate deploy` z lokalnim `DATABASE_URL`. Skripta je zagnala zgrajeni `createApp()` na loopback z `NODE_ENV=test` (logger izklopljen, testne omejitve) in `HEALTH_CHECK_DATABASE=true`. Berljive poti so uporabljale veljavno sintetično sejo in identifikator projekta, ingest pa veljaven projektni API ključ. Za vsak scenarij v vsakem krogu je odjemalec Node `fetch` opravil 10 zaporednih ogrevalnih zahtev, nato meril štiri sočasne odjemalce od začetka zahteve do prebranega telesa. p50/p95/p99 so nearest-rank percentili po krogu. Krogi so potekali zaporedno na isti bazi. Branja v drugem krogu so vključevala tudi zapise iz prvega.

| Scenarij | Zahtev/krog | Krog 1 p50 / p95 / p99 (ms) | Krog 2 p50 / p95 / p99 (ms) | Zahtev/s, krog 1 / 2 |
|---|---:|---:|---:|---:|
| `GET /health` z DB | 200 | 1,53 / 3,20 / 9,53 | 0,96 / 1,57 / 1,84 | 2.038,0 / 3.945,8 |
| `GET /api/events?range=7d` | 200 | 90,28 / 99,18 / 103,37 | 110,31 / 135,20 / 148,95 | 44,0 / 35,1 |
| `GET /api/overview?range=7d` | 100 | 56,88 / 77,56 / 113,54 | 48,52 / 63,13 / 74,31 | 68,8 / 81,3 |
| `POST /ingest/event` | 200 | 16,18 / 21,31 / 24,60 | 16,55 / 20,87 / 23,66 | 235,0 / 232,7 |
| `POST /ingest/batch`, 10 dogodkov | 200 | 19,01 / 21,75 / 24,37 | 25,89 / 140,81 / 160,14 | 206,9 / 100,9 |

V dveh končanih krogih je bilo 1.800 merjenih zahtev s pričakovanimi statusi. Batch je v teh kratkih vzorcih dosegel 2.069 in 1.009 dogodkov/s. Po obeh krogih je bilo v bazi 4.620 novih dogodkov in 4.620 obračunskih enot, vključno z ogrevanjem. Tretji krog je zaključil samo health scenarij (p95 15,73 ms) in se končal z izhodno kodo 1 brez zajete diagnostične napake. Zaradi razpršenosti in kratkih vzorcev so to orientacijske številke. Stabilna kapaciteta in stroški ostajajo odprti.

**Prazne vrste.** Zgrajena webhook in Brief workerja sta na lokalni bazi s praznima vrstama v 16-sekundnem zagonu vsak poročala o 16 idle iteracijah. Povprečni interval med prvo in zadnjo zabeleženo iteracijo je bil 1,016 s za webhook in 1,010 s za Brief, kar ustreza približno 59 iteracijam/min na repliko posameznega workerja. SQL ukazi na iteracijo, poraba in zamik dostave pod bremenom ostajajo za fazo 2.

**SDK.** Uspešen build vseh petih paketov (`pnpm --filter './packages/**' -r build`). Obstoječi `pnpm sdk:sizes` je za Core, Next in Node izpisal naslednje seštevke JS datotek. React Native in Vite plugin sta izmerjena neposredno iz `dist` s privzetim `node:zlib` gzipom. Bajti so seštevki ločeno komprimiranih datotek. Končni browser bundle z odvisnostmi zahteva ločeno meritev.

| Paket | Raw (B) | Gzip (B) | Minified + gzip (B) |
|---|---:|---:|---:|
| Core | 36.636 | 11.596 | 6.509 |
| Next | 10.042 | 3.647 | 1.693 |
| Node | 14.234 | 4.981 | 2.629 |
| React Native | 2.031 | 828 | — |
| Vite plugin | 7.375 | 2.493 | — |

### Spremembe in tveganja

Faza 1 je dokumentacijska. Koda, konfiguracija repozitorija, odvisnosti in schema produkta so brez sprememb. API in SDK buildi so uspeli. Produkcijski build dashboarda se je ustavil z `ENOSPC`. Zaradi iste omejitve prostora smo začetni, večji poskus seedanja zamenjali s 44.000 dogodki. Velikost dashboard JS, brskalniške metrike, pomnilnik in integracije z zunanjimi ponudniki ostajajo odprti. Loopback na enem računalniku z izklopljenim logiranjem pokriva lokalno izvajanje. Hosted RTT, omejitve kontejnerjev, produkcijsko razmerje endpointov in dejanski strošek potrebujejo svoje podatke.

Ciljni `dashboard-query-perf.integration.test.ts` je pri časovnem pasu PostgreSQL `Europe/Ljubljana` uspel v 3/4 primerih. Test zgodovinskega releasea je vrnil `firstSeenAt` ob 10:00Z namesto pričakovanih 12:00Z. Ponovitev z UTC samo v procesu Node je imela enak rezultat. Po nastavitvi UTC tudi na izolirani testni bazi so uspeli vsi 4 testi. Časovni pas DB je zato treba določiti pri primerjavah. Občutljivost release povzetka ostaja odprto vprašanje združljivosti za self-hosted.

### Prednostni vrstni red za fazo 2

1. Profiliraj SQL za `/api/events?range=7d` in `/api/overview?range=7d`. Zabeleži število in čas poizvedb na zahtevo, načrte z `EXPLAIN (ANALYZE, BUFFERS)`, delež časa za auth in scope ter uporabo obstoječih indeksov. Ponovi pri večji kardinalnosti in nespremenjenem seedu med primerjavami.
2. Preštej prazne SQL claime, transakcije in povezave webhook in Brief workerja. Primerjaj idle porabo in p95 enqueue → claim pri privzetem intervalu in morebitnem backoffu. Preveri tudi connect polling, dashboard requeste in periodične healthchecke. Backoff je smiseln ob merljivem padcu DB dela in sprejemljivem zamiku obvestil.
3. Izmeri budget povezav po procesu in pri več replikah za API, workerje ter cron. Za vsak poseg v pooling primerjaj čakanje na povezavo, zasedenost in latenco ter preveri interaktivne transakcije. Indeks ali spremembo intervalov uvedi po potrditvi ozkega grla.
