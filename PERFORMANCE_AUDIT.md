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

### Prvotni poskus meritev

**Okolje.** Apple M5 Pro, arm64, 15 logičnih jeder, 24 GiB RAM. Node 24.10.0, pnpm 9.15.9, Fastify 5.12.8, Prisma 6.19.3 in svež lokalni PostgreSQL 16.9 z 61 migracijami. Sintetični seed ima eno organizacijo BUSINESS, štiri projekte, 44.000 dogodkov in 4.400 sej v 30 dneh ter 50 skupin napak s 1.000 pojavitvami. Merjeni projekt vsebuje 35.000 zgodovinskih dogodkov in 3.500 sej, tri aplikacije, osem oznak release, dva environmenta ter mešanico ogledov, zahtev, web vitals in custom dogodkov. Analitiko PostgreSQL smo osvežili z `ANALYZE`. Instant pravila, zunanji kanali in Sentry med meritvijo niso bili konfigurirani.

**Postopek.** `pnpm install --frozen-lockfile`, `pnpm --filter api build` in `prisma migrate deploy` z lokalnim `DATABASE_URL`. Skripta je zagnala zgrajeni `createApp()` na loopback z `NODE_ENV=test` (logger izklopljen, testne omejitve) in `HEALTH_CHECK_DATABASE=true`. Bralne poti so uporabljale veljavno sintetično sejo in identifikator projekta, ingest pa veljaven projektni API ključ. Za vsak scenarij v vsakem krogu je odjemalec Node `fetch` opravil 10 zaporednih ogrevalnih zahtev, nato meril štiri sočasne odjemalce od začetka zahteve do prebranega telesa. p50/p95/p99 so nearest-rank percentili po krogu. Krogi so potekali zaporedno na isti bazi. Branja v drugem krogu so vključevala tudi zapise iz prvega.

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

### Zaključek odprtih nalog faze 1

**Časovni pas releasov.** Prisma v surovi poizvedbi veže `Date` kot `timestamptz`. PostgreSQL je zato v `COALESCE` vrednost iz UTC stolpca `timestamp without time zone` interpretiral v časovnem pasu seje. Neposredna reprodukcija na PostgreSQL 16.9 v `Europe/Ljubljana` je za isti vhod dala `12:00Z` iz stolpca in `10:00Z` po implicitni pretvorbi. Enaka kombinacija tipov je vplivala tudi na primerjave s časovnim oknom. Poizvedba zdaj pretvori samo parametre mej v UTC `timestamp`, tako pri primerjavi kot pri `COALESCE`. Oblika odgovora in podatkovna shema ostajata enaki. Razširjeni integracijski test preveri `firstSeenAt`, `lastSeenAt` in KPI-je na vključujočih mejah okna. Pred popravkom je v `Europe/Ljubljana` uspel v 3/4 primerih. Po popravku so uspeli 4/4 v vsakem od `UTC` in `Europe/Ljubljana`, tako v bazi kot v procesu Node. Uspešnih je tudi 14/14 enotskih testov povzetka in API build.

**Disk in dashboard.** Prvotni build je izpisal `ENOSPC`. Ob nadaljevanju je bila na istem disku na voljo večja rezerva, približno 16 GiB. `pnpm --filter dashboard build` je z Next.js 15.5.28 uspešno končal prebuild lint, optimizirano kompilacijo, preverjanje tipov in generiranje strani. Kompilacija je trajala 30,9 s, generiranih je bilo 65 strani. Build je uporabljal lokalni URL za API in izključeno Next telemetrijo. Nextov izpis *First Load JS* je 177 kB skupnih chunkov, 349 kB za overview, 350 kB za events, 210 kB za notifications in 206 kB za releases. To so številke iz produkcijskega builda. Brskalniške meritve ostajajo v fazi 4. Po končanih meritvah smo odstranili samo regenerabilni predpomnilnik auditnega builda (1,2 GiB) in ustavljeno sintetično PostgreSQL instanco (331 MiB). Build in merilni dnevniki so ostali na voljo.

**Prekinitev tretjega kroga.** Zadnja izpisana meritev je bila health ob 10:21:33. Dnevniki macOS med 10:21:45 in 10:21:50 kažejo `ENOSPC` na istem volumnu ter kritično obvestilo APFS o prostoru. PostgreSQL je pred tem med večjim seedanjem na istem volumnu potrdil `ENOSPC` pri razširitvi tabele in pisanju WAL. Kritično pomanjkanje prostora je najverjetnejši vzrok prekinitve. Prvotni merilni proces je pustil prazno datoteko stderr, zato konkretne operacije, ki je sprožila izhod, ni bilo mogoče potrditi. Ponovitev z zadostnim prostorom beleži začetek vsakega scenarija, časovno omeji posamezne zahteve na 15 s ter izpiše krog, scenarij, fazo in napako ob neuspehu.

### Ponovljivi baseline

Za vsak neodvisni zagon uporabi svežo lokalno PostgreSQL 16 bazo `telemetry_audit_baseline` s časovnim pasom UTC in uporabi [merilno skripto](scripts/performance-baseline.mjs). Naslednji primer predpostavlja, da so orodja PostgreSQL 16 na `PATH` in da je port 56427 prost. Za primerjave uporabi enake pogoje, vključujoč prosto kapaciteto diska, in zaganjaj meritev ločeno od buildov ter workerjev.

```sh
pnpm install --frozen-lockfile
pnpm --filter api build
audit_dir=$(mktemp -d /tmp/tt-baseline.XXXXXXXX)
TZ=UTC initdb -D "$audit_dir/pg" -U telemetry -A trust
pg_ctl -D "$audit_dir/pg" -l "$audit_dir/postgres.log" \
  -o "-h 127.0.0.1 -p 56427 -k $audit_dir" -w start
createdb -h 127.0.0.1 -p 56427 -U telemetry telemetry_audit_baseline
audit_url=postgresql://telemetry@127.0.0.1:56427/telemetry_audit_baseline
psql "$audit_url" -v ON_ERROR_STOP=1 -c "ALTER DATABASE telemetry_audit_baseline SET TimeZone TO 'UTC';"
DATABASE_URL="$audit_url" pnpm --filter api exec prisma migrate deploy
env -i PATH="$PATH" HOME="$HOME" TZ=UTC NODE_ENV=test HEALTH_CHECK_DATABASE=true \
  DATABASE_URL="$audit_url" node --trace-exit scripts/performance-baseline.mjs \
  > "$audit_dir/results.jsonl" 2> "$audit_dir/progress.log"
pg_ctl -D "$audit_dir/pg" -m fast -w stop
```

Dva neodvisna zagona s svežim seedom sta zaključila po tri kroge, skupaj **5.400 merjenih zahtev**. V vsakem zagonu je bilo **6.930 novih zapisov in 6.930 obračunskih enot**, vključno z ogrevanjem. Razponi spodaj so minimum in maksimum rezultatov posameznih krogov.

| Scenarij | p50 (ms) | p95 (ms) | p99 (ms) | Zahtev/s |
|---|---:|---:|---:|---:|
| Health z DB | 0,46–0,92 | 0,74–2,31 | 0,87–5,49 | 3428,5–8070,1 |
| Events, 7 dni | 52,08–65,50 | 57,26–73,35 | 60,58–82,53 | 59,9–76,0 |
| Overview, 7 dni | 23,94–29,30 | 28,35–33,25 | 33,72–39,25 | 134,8–160,1 |
| Ingest, en dogodek | 6,51–9,38 | 9,00–11,55 | 10,33–12,53 | 418,4–589,6 |
| Ingest, batch po 10 | 9,31–13,55 | 11,02–17,40 | 11,42–19,95 | 287,0–418,0 |

To je lokalni baseline pri štirih sočasnih zahtevah. Zaradi drugačnega stanja diska razlika proti prvotnemu poskusu ni meritev učinka popravka. Maksimalni stabilni throughput in infrastrukturni stroški ostajajo odprti. Faza 2 še ni bila začeta.

### Prednostni vrstni red za fazo 2

1. Profiliraj SQL za `/api/events?range=7d` in `/api/overview?range=7d`. Zabeleži število in čas poizvedb na zahtevo, načrte z `EXPLAIN (ANALYZE, BUFFERS)`, delež časa za auth in scope ter uporabo obstoječih indeksov. Ponovi pri večji kardinalnosti in nespremenjenem seedu med primerjavami.
2. Preštej prazne SQL claime, transakcije in povezave webhook in Brief workerja. Primerjaj idle porabo in p95 enqueue → claim pri privzetem intervalu in morebitnem backoffu. Preveri tudi connect polling, dashboard requeste in periodične healthchecke. Backoff je smiseln ob merljivem padcu DB dela in sprejemljivem zamiku obvestil.
3. Izmeri budget povezav po procesu in pri več replikah za API, workerje ter cron. Za vsak poseg v pooling primerjaj čakanje na povezavo, zasedenost in latenco ter preveri interaktivne transakcije. Indeks ali spremembo intervalov uvedi po potrditvi ozkega grla.
