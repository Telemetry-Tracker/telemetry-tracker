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

To je lokalni baseline pri štirih sočasnih zahtevah. Zaradi drugačnega stanja diska razlika proti prvotnemu poskusu ni meritev učinka popravka. Maksimalni stabilni throughput in infrastrukturni stroški ostajajo odprti.

### Prednostni vrstni red za fazo 2

1. Profiliraj SQL za `/api/events?range=7d` in `/api/overview?range=7d`. Zabeleži število in čas poizvedb na zahtevo, načrte z `EXPLAIN (ANALYZE, BUFFERS)`, delež časa za auth in scope ter uporabo obstoječih indeksov. Ponovi pri večji kardinalnosti in nespremenjenem seedu med primerjavami.
2. Preštej prazne SQL claime, transakcije in povezave webhook in Brief workerja. Primerjaj idle porabo in p95 enqueue → claim pri privzetem intervalu in morebitnem backoffu. Preveri tudi connect polling, dashboard requeste in periodične healthchecke. Backoff je smiseln ob merljivem padcu DB dela in sprejemljivem zamiku obvestil.
3. Izmeri budget povezav po procesu in pri več replikah za API, workerje ter cron. Za vsak poseg v pooling primerjaj čakanje na povezavo, zasedenost in latenco ter preveri interaktivne transakcije. Indeks ali spremembo intervalov uvedi po potrditvi ozkega grla.

## Faza 2 — Database & Polling

### SQL, indeksi in API

Ponovili smo [skripto faze 1](scripts/performance-baseline.mjs) s 44.000 začetnimi dogodki, štirimi sočasnimi zahtevami in tremi krogi na sveži lokalni bazi PostgreSQL 16.9 za vsako revizijo. Obe meritvi sta končali z 2.700 merjenimi zahtevami ter 6.930 zapisi in obračunskimi enotami. `pg_stat_statements` je štel SQL po endpointih, `auto_explain` pa zajel dejanske načrte z vrsticami in bufferji pri ločenih vzorčnih zahtevah. Profil pri večji kardinalnosti je uporabil isto bazo za obe reviziji in 254.650 dogodkov po petkratni razširitvi tabele `Event`.

- **Events.** Prejšnja pot je ločeno izračunala število skupin, skupno število dogodkov v oknu in vrstice strani. En stavek zdaj izračuna skupine enkrat in iz istega rezultata pridobi seštevke ter stran. Prazen rezultat in stran zunaj obsega ohranita pravilne seštevke. Profil je pokazal **9 → 7 SQL stavkov/zahtevo**, od tega so štirje kratki stavki avtentikacija in scope. Pri 254.650 dogodkih se je skupni SQL čas vzorca znižal z 223,62 na 184,84 ms, buffer hiti pa s 103.777 na 88.134. Pri manjšem seedu so hiti zrasli s 7.881 na 28.954 ob krajšem SQL času vzorca (87,26 → 47,35 ms). Na izbiro načrta vplivata kardinalnost in razmerje projekta do preostale tabele.
- **Overview.** Izmerjenih je 22 SQL stavkov/zahtevo. Glavni stroški so agregacije in časovne serije, ne zanka posameznih poizvedb po vsaki prikazani vrstici. Načrti so uporabili obstoječe indekse za projekt/čas, projekt/ime/čas in projekt/sejo/aplikacijo/čas. Pri širših pogojih je planer izbral sekvenčen pregled in pri nekaterih razvrščanjih začasne datoteke. Dodatni indeksi in globalne nastavitve pomnilnika v tej fazi niso imeli potrjenega razloga za spremembo.
- **Izoliran primerjalni test Events.** Zaporedje pred → po → po → pred na isti ogreti bazi, s fiksnim `metricsUntil`, 10 ogrevalnimi in 100 merjenimi zahtevami na ponovitev, sočasnost 4. p50 pred 68,04–69,88 ms, po 63,33–63,84 ms. **p95 pred 84,31–88,20 ms, po 70,31–73,44 ms**. p99 pred 92,34–101,20 ms, po 72,53–77,02 ms. Prepustnost 54,4–55,4 → 60,4–61,6 zahtev/s.

| Baseline faze 1, ponovljen v fazi 2 | p95 pred (ms) | p95 po (ms) |
|---|---:|---:|
| Health z DB | 2,58–3,10 | 1,20–1,58 |
| Events, 7 dni | 59,61–83,85 | 51,41–81,54 |
| Overview, 7 dni | 42,58–48,05 | 35,07–45,53 |
| Ingest, en dogodek | 15,23–22,46 | 11,84–13,60 |
| Ingest, batch po 10 | 19,14–31,47 | 14,80–20,89 |

Kontrolni health in ingest scenariji so med ločenima zagonoma nihali brez posega v njihove izvajalne poti. Učinek optimizacije Events zato ocenjujemo iz prepletenega testa na isti bazi in števila SQL stavkov.

### Polling, povezave in obvestila

Pri prevzemu Brief in webhook opravil sta `SELECT … FOR UPDATE SKIP LOCKED` in posodobitev zdaj del enega atomskega SQL stavka. Lease, vrstni red izbire, retry budget in izključitev testnih ter dvoumnih Telegram dostav so ohranjeni. Izrecna pretvorba UTC za surove parametre prepreči, da bi časovni pas seje premaknil upravičenost opravila ali konec leasea. Privzeti interval 1 s ostaja.

| Prazen worker, 12 s | Idle pred → po | SQL stavki pred → po | CPU procesa pred → po | Vršni RSS pred → po |
|---|---:|---:|---:|---:|
| Webhook | 12 → 12 | 76 → 52 | 0,13 → 0,12 s | 89,4 → 88,8 MiB |
| Brief | 12 → 12 | 38 → 14 | 0,12 → 0,09 s | 79,4 → 78,6 MiB |

Šteto je tudi delo ob zagonu in periodično čiščenje leaseov. Oba workerja sta imela eno odprto povezavo na proces. Vsaka prazna iteracija pri prevzemu prihrani `BEGIN` in `COMMIT`, približno 120 SQL ukazov/min/repliko pri enosekundnem intervalu. Kratka CPU in RSS vzorca vključujeta zagon. Porabo produkcijskih virov je treba presoditi na daljših časovnih oknih.

- **Dostava.** Pri tekmovanju dveh prevzemnikov za 50 zaporednih sintetičnih webhook opravil je bilo pred in po 50/50 uspešnih dostav, vsaka z enim obračunanim poskusom in enim klicem nadomestnega transporta. p95 od začetka prevzema po vpisu do klica transporta je bil 2,40 → 2,49 ms. Pri porazdeljenih 30 vpisih in enosekundnem pollingu je bilo uspešnih 30/30 na različico, p95 od začetka vpisa do klica transporta pa 980 → 957 ms. Simuliran transport je vrnil HTTP 204. Razlika pod intervalom pollinga in pri tem vzorcu ne vzpostavlja zanesljive spremembe latence dostave. Brief claim je pokrit s testi sočasnega prevzema, aktivnega leasea in ponovnega prevzema po izteku.
- **Pooling.** Dve API repliki, štirje sočasni overview odjemalci na repliko, 120 zahtev na ponovitev. `pg_stat_activity` na 30 ms je pri privzetem poolu pokazal do 62 odprtih in 20–23 aktivnih povezav skupaj. Z `connection_limit=4` je bilo največ 8 odprtih in 8 aktivnih. p50 se je premaknil s 55–56 na 76–85 ms, p95 s 102–106 na 107–122 ms. Privzeta konfiguracija je ostala. Za prilagoditev po namestitvi je treba upoštevati število API in worker replik, cron, druge odjemalce ter DB limit in preveriti dejansko mešano breme.
- **Dashboard polling.** Connect je ob počasnem API odgovoru lahko sprožil novo periodično zahtevo, medtem ko je bila prejšnja še odprta. En periodični tok ima zdaj največ eno odprto zahtevo. Test z navidezno uro na obeh različicah istega učinka je v 32 s pri zakasnitvi 9 s izmeril **9 → 3 klice** in **3 → 1** vršnih sočasnih periodičnih zahtev. Pri 100 ms je ostalo 9 klicev in vrh 1. Obstoječi 4-sekundni interval, 90-sekundni timeout in ročni gumb ostanejo na voljo.
- **Hosted, self-hosted in SDK.** Healthcheck in scheduler intervali so pregledani glede na konfiguracijo repozitorija. Meritve so lokalne. Niso bile uporabljene hosted nastavitve baz in poolov, produkcijski podatki ali zunanji kanali. Pogodbe SDK/API in nastavitve uvajanja so ohranjene.

### Regresije in tveganja

Ciljni API suite je uspel v obeh časovnih pasovih (`UTC`, `Europe/Ljubljana`), **66/66 testov v vsakem**. Pokriva seštevke in paginacijo Events, sočasni claim, nedospele in zakupljene vrste, ponovne poskuse in varovalke Telegram. API build, dashboard build in ciljni lint so uspešni. Pri zelo velikem projektu so še možni začasni SQL sorti in višje število buffer hitov pri nekaterih načrtih. Krajši polling ali manjši pool bi zahtevala ločen preizkus na reprezentativni hosted oziroma self-hosted topologiji. Faza 3 se ni začela.

## Faza 3 — Event Ingestion & Database Writes

### Profil in merilni pogoji

Lokalni PostgreSQL 16.9 z `pg_stat_statements`, Node 24.10.0, sveži sintetični projekti BUSINESS, veljavni projektni API ključi, privzeti PII scrub in dodaten projektni deny ključ. Enako Fastify okolje `NODE_ENV=test` za obe reviziji, loopback HTTP, štirje sočasni odjemalci, osem ogrevalnih zahtev na scenarij in 100 merjenih batch zahtev po 10 dogodkov oziroma 60 po 100. Primerjava je potekala v zaporedju pred → po → po → pred. Vsako ujemajoče se pravilo za meritve pošilja v en sintetični webhook. Workerji in zunanji kanali so izključeni, zato merimo do potrjenega outbox zapisa.

Ločen mikrovzorec s 3.000 ponovitvami za 100 dogodkov je dal povprečno **0,060 ms za JSON parse, 0,087 ms za Zod validacijo in 0,213 ms za PII scrubbing**. To so izolirani časi v procesu, brez omrežja, avtentikacije in podatkovne baze. SQL profil 60 batch zahtev po 100 je pokazal 6.000 posamičnih INSERT-ov v `Event`. Pri vklopljenem pravilu je bilo še po 6.000 zapisov v tabeli obvestil in outboxa ter 6.000 preverjanj webhooka. Že prisotno prednalaganje PII nastavitev in pravil je ostalo na ravni zahteve.

### Spremembe in merljive koristi

- **Dogodki, meter in outbox.** En množični zapis dogodkov v isti transakciji kot obvestila, outbox, prvi prejem in obračun. Pri instant pravilih PostgreSQL vrne le na novo vstavljena obvestila, tako da trajni outbox prejme samo te vrstice. Preverjanje omogočenih webhookov je združeno in omejeno na projekt. Vrstni red pridobivanja ključev za deduplikacijo je določen tudi pri prekrivajočih se batchih. Pošiljanje e-pošte ostane po potrditvi transakcije.
- **Pravilnost obračuna.** Pogojni upsert v isti transakciji ponovno uveljavi mejo mesečne kvote za `/ingest/event` in `/ingest/batch`. Mesec UTC je isti pri predhodnem preverjanju in vpisu. Napaka oziroma izguba tekme za kvoto razveljavi vse zapise zahteve. Posamezni event uporablja isto pot. V dodatnem primerjalnem vzorcu je bil p95 posameznega eventa 10,05 → 10,66 ms brez pravila in 11,59 → 11,67 ms s pravilom.
- **Notranji dogodki in poslovni digest.** Routing preveri izvirno oznako `internal` še pred učinki projektnega PII deny seznama. Ponovljena poslovna potrdila v enem batchu ostanejo samostojni dogodki, izračun Scrypt in zapis digest potrdila pa se zgodita le enkrat na ključ. V sintetičnem opt-in scenariju je imel vsak batch 100 kopij istega poslovnega potrdila. Trije merjeni batchi so trajali 2.453–2.539 ms pred in 33–36 ms po spremembi. Obe izvedbi sta zapisali 400 Event vrstic in štiri digest potrdila, vključno z ogrevanjem. Ta učinek pokriva ponovljena potrdila. Enako velik batch različnih poslovnih potrdil ima drugačen strošek.
- **SDK.** Konfiguracija Core `batchSize > 100` je lahko ustvarila zahtevo, ki jo je API zavrnil. SDK zdaj omeji največje število dogodkov na 100, brez sprememb javne oblike zahteve ali privzetega batcha. Regresija za 205 dogodkov z nastavitvijo 500 preveri pošiljanje 100 + 100 + 5, v izvirnem vrstnem redu.

Primerjava izolira spremembo množičnih zapisov. Spodaj sledi še ločen kontrolni preizkus spremembe preverjanja aplikacij.

| Pravilo | Dogodkov/batch | p95 pred → po (ms) | Dogodkov/s pred → po | SQL stavkov/zahtevo pred → po |
|---|---:|---|---|---|
| Izključeno | 10 | 11,9 → 8,7–9,2 | 4.838–4.915 → 5.390–5.947 | 29 → 20 |
| Izključeno | 100 | 45,1–46,6 → 16,5–19,5 | 10.420–11.359 → 28.363–32.473 | 119 → 20 |
| Vključeno | 10 | 18,4–19,4 → 10,6–11,3 | 2.451–2.627 → 4.529–4.687 | 79 → 23 |
| Vključeno | 100 | 118,8–150,1 → 25,9–41,2 | 3.782–3.859 → 14.526–18.216 | 619 → 23 |

SQL stavki so zaokroženi in vključujejo pripravo, avtentikacijo, `BEGIN/COMMIT` ter pomožne poizvedbe, ki se dokončajo po odgovoru. Za 60 zahtev po 100 s pravilom je CPU čas Node procesa z lokalnim odjemalcem padel s 4,23–4,28 s na 0,74–0,78 s. Skupni SQL execution time je bil pri tem scenariju 523–557 ms pred ter 340–720 ms po spremembi, največja variacija je bila v INSERT-u outboxa. Porabe CPU na DB in trajne produkcijske kapacitete iz tega vzorca ne sklepamo. Pri vsakem zagonu in vsaki nastavitvi pravila je bilo **7.880 dogodkov in 7.880 obračunskih enot** z ogrevanjem. Vklopljeno pravilo je imelo 7.880 novih obvestil in 7.880 outbox vrstic, izklopljeno pa nič.

**Preverjanje registracije aplikacij.** Po uvedbi množičnih zapisov je plansko preverjanje znanih app oznak še vedno pregledovalo `Event`, `Session` in `ErrorGroup`. Zdaj za registrirane oznake najprej uporabi `ProjectApp`, pri manjkajočih pa preveri obstoj zgodovinske telemetrije. Normalizacija starejših oznak s presledki in omejitev na projekt sta ohranjeni. Ponovitev v zaporedju bulk → končna različica → končna → bulk pri 60 batch zahtevah po 100 je brez pravil znižala čas SQL za preverjanje oznak s 47–48 ms na 0,47–0,61 ms, s pravili pa s 47–50 ms na 0,45–0,52 ms. Končni p95 je bil 17,9–21,3 ms brez pravil in 24,0–26,3 ms z njimi. HTTP variacija kontrolnih zagonov je večja od učinka tega posameznega SQL stavka, zato korist ocenjujemo po izmerjenem času poizvedbe.

**Napaka pri kvotnem obvestilu.** Regresija ob hkratnem izteku kvote in brisanju projekta je pokazala nezajeto zavrnitev iz ugnezdenega asinhronega pošiljanja. Pošiljanje zdaj teče znotraj obstoječega obravnavanja napak. Klici iz ingesta ga še vedno izvajajo zunaj odgovorne poti.

### Ponovitev, regresije in omejitve

Uporabi izolirano bazo in postopek faze 1, PostgreSQL ob zagonu dodaj `-c shared_preload_libraries=pg_stat_statements` in v testni bazi izvedi `CREATE EXTENSION pg_stat_statements`. [Merilni skripti](scripts/ingest-performance-baseline.mjs) podaj pot do zgrajenega API-ja stare oziroma nove revizije. Vsak zagon potrebuje `NODE_ENV=test`, lokalni `DATABASE_URL` z imenom baze `telemetry_audit_baseline` ter ločen JSONL izpis. Skripta po scenariju potrdi število dogodkov, enot, obvestil in vrstic v outboxu. Zunanje storitve v merilnem okolju ostanejo izključene.

Ciljni testi zajemajo PII deny ključe, projekt in app scope, veljavnost zahtev, replay z istim potrdilom obvestila ter tekmovanje dveh batchov za zadnji dve kvotni enoti. Tekmovalni test izsili, da sta obe zahtevi že opravili začetno preverjanje. Prejemnik odgovora 429 v bazi ne pusti dogodkov ali outboxa. Obstoječi zahtevki SDK brez ID-ja dogodka še vedno štejejo ponovljeno, uspešno oddano zahtevo kot ponoven surovi dogodek. `notification_key` ostaja ključ obvestila. Zagotovilo exactly-once po izgubljenem HTTP odgovoru bi zahtevalo poseben identifikator in protokol; samodejnih ponovitev zato nismo dodali. Session in error poti ohranjata ločen, obstoječi obračun. Za njune vzporedne zapise ta sprememba ne uvede transakcijskega preverjanja kvote. E-pošta in že obstoječe pomožne posodobitve ostajajo zunaj transakcije. Uspelo je 81 ciljnih API testov, 9 Core SDK testov, API build, build vseh petih SDK paketov in ciljni lint. Faza 4 se ni začela.

## Faza 4 — Frontend Performance

### Metoda

Ista lokalna baza in isti API iz zaključene faze 3 za oba builda Next.js 15.5.28. Sintetična avtenticirana seja je uporabljala enega od štirih projektov, 44.000 dogodkov, 4.400 sej, 50 skupin napak s 1.000 pojavitvami in 32 alertov. Overview in Events sta uporabljala `range=7d`. Notifications je prikazal 82 vrstic. Meritev v Chrome 158 headless prek CDP je uporabila 1.365 × 900, 4× omejitev CPU, 20 ms simulirane latence in 20 Mbit/s v obe smeri. Zunanji promet je bil blokiran, produkcijski Next build je tekel lokalno.

Po enem ogrevalnem obhodu za vsako različico smo opravili pet neposrednih nalaganj na stran z izklopljenim HTTP predpomnilnikom. CDP je zajel Navigation Timing, FCP/LCP, Resource Timing in števec layouta ter čas skript/glavne niti. JS ob `load` je vsota prenesenih komprimiranih teles skript, katerih zahteva se je začela do `loadEventEnd`. Skupno opazovanje se konča približno 1,6 s po `document.readyState=complete`. Ločen topel scenarij z vklopljenim predpomnilnikom je izmeril tri kroge Overview → Events → Notifications → Overview prek obstoječih povezav. Topla latenca meri od klika do novega naslova strani, s preverjanjem na približno 50 ms. Gre za lokalne laboratorijske vzorce.

### Meritve

| Stran | Next First Load JS | JS ob `load`, kB | TTFB, ms | FCP, ms | LCP, ms | Topla navigacija do naslova, ms |
|---|---:|---:|---:|---:|---:|---:|
| Overview | 349 → 351 kB | 408,9 → 411,2 | 20,8 → 20,9 | 240 → 232 | 504 → 480 | 438 → 380 |
| Events | 350 → 226 kB | 415,0 → 290,5 | 20,9 → 20,9 | 220 → 216 | 476 → 420 | 390 → 382 |
| Notifications | 210 → 211 kB | 280,2 → 280,4 | 20,8 → 21,0 | 212 → 212 | 392 → 392 | 376 → 381 |

| Stran | Zahteve brskalnika | Zahteve do API-ja | Čas skript, ms | Čas opravil glavne niti, ms | Layouti |
|---|---:|---:|---:|---:|---:|
| Overview | 63 → 64 | 9 → 9 | 692 → 529 | 1.324 → 1.087 | 191 → 147 |
| Events | 62 → 62 | 10 → 10 | 475 → 405 | 930 → 828 | 133 → 116 |
| Notifications | 54 → 54 | 7 → 7 | 216 → 202 | 430 → 427 | 6 → 6 |

Tabele prikazujejo mediane. TTFB časovno označuje začetek pretočnega HTML odgovora. Čas skript in layouti kažejo delo brskalnika. Topli vzorec in manjše razlike na Notifications ostajajo orientacijski. V prvotnem vzorcu Events je CDP zabeležil eno nedoločeno izjemo `Uncaught`. V končnem vzorcu se ni ponovila. API je v petih hladnih obhodih pri obeh različicah prejel 130 zahtev. Med drugim sta v Notifications ločena obstoječa klica za obvestila aktivnega projekta v predalu in za obvestila organizacije na strani.

### Spremembe in preverjanje

- **Events.** Modul analitičnih grafikonov se naloži, ko asinhroni rezultat analitike potrebuje prikaz. Obstoječa skeleton postavitev ostane med čakanjem. Brskalnik je pri tem scenariju do `load` prenesel 125 kB manj JS. Po končani analitiki je skupni JS v opazovalnem oknu znašal 427,2 → 424,4 kB. Prihranek je predvsem na začetni poti. Preverjeno je bilo eno nalaganje podatkov za analitiko, trije interaktivni grafi in devet iskric za skupine dogodkov.
- **Overview.** Sekcija Signals ohrani naslove in dimenzije grafov. Sekundarni grafi se prvič izrišejo ob približanju v območje 200 px od vidnega dela. Glavni interaktivni graf se izriše takoj. Ob začetnem nalaganju je bilo v vzorcu 15 → 6 Recharts SVG-jev. Brskalniški preizkus je v Signals zabeležil nič grafov pred pomikom in vse štiri po njem. Statične iskrice v Overview in Events uporabljajo lažji SVG z ravnimi odseki, istimi barvnimi tokeni, dostopnimi oznakami in vrzelmi pri manjkajočih podatkih. Odstranjeni so opazovalci velikosti in teme za vsako iskrico.
- **Notifications.** Polni lokalni časi za tooltipe ponovno uporabijo `Intl.DateTimeFormat`. Relativni časi vrstic v predalu se oblikujejo ob odprtju. Izoliran Chrome primerjalni test z 82 sintetičnimi časi je pri dveh ponovitvah na različico izmeril 6,23–6,40 → 0,18–1,40 ms na 82 absolutnih prikazov, z enakim besedilom. Na celotni strani LCP ostaja 392 ms. Preverjeni so badge `9+`, odpiranje in zapiranje z Escape, filter Alerts ter trajno označevanje 32 prikazanih obvestil po ponovnem nalaganju.
- **Regresije.** Produkcijska builda sta uspela z lintom in preverjanjem tipov. Štirje ciljni testni sklopi za iskrice, lokalne čase, razvrščanje obvestil in prazne grafe so uspešni v UTC ter Europe/Ljubljana, 9/9 testov v vsakem okolju. Prejšnji API, ingest in polling popravki ostajajo del izhodišča. Faza 5 se ni začela.

## Faza 5 — Algorithms & Data Processing

### Meritve

Lokalni PostgreSQL 16.9 v UTC, isti podatki in isti fiksni sedemdnevni časovni interval za obe različici. API je bil zgrajen z istim lockfilom in merjen prek Fastify `inject`. Sintetični seed prve faze še vedno omogoča kontrolo pri 35.000 dogodkih v glavnem projektu. Za večji primer smo dodali ločen projekt s 490.000 dogodki, 49.000 sejami, 700 skupinami napak, 14.000 pojavitvami napak, 300 dodatnimi imeni dogodkov ter normalnimi, praznimi in oznakami s presledki releasov. Izbrane kopije `$request` imajo tudi neveljavne in daljše čase. Za digest je dodanih 140.000 sintetičnih poslovnih potrdil v več časovnih oknih. Meritev digest konča pri zapisu v lokalni outbox.

Dva zagona na različico v zaporedju pred → po → po → pred, po ena ogrevalna in 12 merjenih zahtev na scenarij, sočasnost 2 (digest 1). p95 je nearest-rank in pri 12 zahtevah sovpada z maksimumom. Za filtriran Events smo zajeli tudi ločeno ponovitev s 24 zahtevami na različico. SQL stavki in začasni bloki so iz `pg_stat_statements`. Načrti z dejanskimi vrsticami in bufferji so zajeti ločeno z `auto_explain`. Node heap in RSS sta vzorčena med scenarijem po začetnem GC. RSS vključuje procesni allocator in knjižnice. PostgreSQL temp zapisi merijo razlitje na disk, poraba RAM-a posameznega DB backenda pa iz njih ni neposredno razvidna.

| Scenarij pri večjem seedu | p50 pred → po (ms) | p95 pred → po (ms) | SQL/zahtevo pred → po |
|---|---:|---:|---:|
| Overview, 7 dni | 312–315 → 252–254 | 354–369 → 263–266 | 22 → 20 |
| Events, filtriranje po lastnostih, stran 4 (24 zahtev) | 471 → 445 | 549 → 490 | 7 → 6 |
| Sessions, stran 45 | 37–38 → 7 | 39 → 8 | 7 → 6 |
| Poslovni digest | 30–31 → 21–23 | 54–100 → 31–33 | 16 → 15 |
| Global Search, iskanje po besedilu | 70 → 67 | 87 → 80–84 | 9 → 9 |
| Releases, povzetek | 72 → 72–73 | 90–354 → 89–90 | 5 → 5 |

Tabela prikazuje primerjavo po glavnih spremembah agregacij. Število SQL za digest vključuje odstranitev ustvarjenega sintetičnega digest zapisa in njegove dostave med vzorci. Pri Events je prvi krajši zagon dal razpon p95 475–477 → 470–576 ms. Daljši vzorec in ponovljiv padec temp zapisov podpirata optimizacijo. Za Global Search in Releases ni potrjenega pospeška v glavni primerjavi. Visok posamezen vzorec Releases ni dokaz izboljšanja.

- **Overview.** Navadno štetje aktivnih uporabnikov je združeno z event KPI-ji, release scope pa ohrani pripis identitete iz sej. `$request` enkrat dekodira trajanje v ozkem materializiranem naboru in nato izračuna skupne vrednosti ter koše. V profiliranem vzorcu je njun skupni SQL čas padel z okoli 267 na 68 ms na zahtevo. Zadnji dogodek za vsako ime zdaj izbere omejeno indeksno iskanje po projektu, imenu in času. Načrt je za osem imen opravil osem iskanj po enem najnovejšem dogodku. PostgreSQL temp zapisi na zahtevo so padli s 29,0–29,3 na 14,4 MiB. Vršni Node heap je bil 44,6 → 44,1 MiB, RSS 162–165 → 161–163 MiB.
- **Events in Sessions.** Events izračuna števce kot prej, metapodatke in ID za drilldown pa vzame iz iste najnovejše ujemajoče se vrstice po paginaciji. Izloči štiri urejene `array_agg` in dodatno poizvedbo. V 24-zahtevnem scenariju je temp zapis padel s 35,8 na 22,9 MiB na zahtevo, Node heap s 44,1 na 43,0 MiB in RSS s 159,1 na 158,8 MiB. Sessions združi štetje in največje trajanje v en pogled čez filtrirane seje. Zadnji dogodek poišče le za odprto sejo. V scenariju z zaprtimi sejami načrt tega podnačrta ni zagnal. Test z odprto sejo preveri pravilen maksimum tudi pri prazni strani.
- **Digest.** Število poslovnih signalov in zneski po valuti izhajajo iz enega branja evidence. Predagregacija po naslovu, aplikaciji in valuti omogoča sestavo dveh majhnih povzetkov iz istega rezultata. Besedilo in valuta sta se ujemala s prejšnjo različico. Meji okna ob 21.00 po slovenskem času, izločanje internih zadetkov in outbox ostajajo.
- **Manjši seed.** Pri kontrolnih 35.000 dogodkih v glavnem projektu je p95 za Overview padel s 34 na 27 ms, za Events je ostal 58 ms, za Sessions pa se je premaknil s 6 na 4 ms. Začasnih blokov v teh vzorcih ni bilo.

**Overview s filtrom release.** Filtri uporabijo izraz obstoječega indeksa `Event_project_id_release_key_created_at_idx`, tudi pri generičnem načrtu. V neposrednem `EXPLAIN (ANALYZE, BUFFERS)` je enakih 14.280 vrstic zahtevalo 25,2 → 2,8 ms in 15.297 → 1.890 podatkovnih bufferjev. V ločeni potrditvi s 24 zahtevami na ponovitev je p95 za celotni filtrirani Overview padel s 131 na 27–28 ms, število SQL stavkov pa s 24 na 23. Odgovori filtriranega Overview, Global Search in Releases so se ujemali. Ponovitev širokega besedilnega iskanja je pokazala p50 71 → 76–78 ms in p95 87 → 92–95 ms, zato zanj ne pripisujemo pohitritve.

### Pravilnost in odprte omejitve

Primerjava celotnih JSON odgovorov na istem seedu je bila za sedem scenarijev enaka. Pri fixture za seznam napak smo uporabili edinstvene vrednosti glavnega kriterija razvrščanja, saj je prejšnja paginacija pri izenačenih vrednostih vračala različne veljavne podnabore. Osmi scenarij, Overview s poznejšim primerjalnim oknom, je razkril obstoječo napako. Prejšnja zunanja meja je predpostavljala, da je primerjalno okno vedno pred glavnim, zato je del podatkov manjkal. Zdaj so zunanje meje dovolj široke, oba agregata pa ohranita lastne meje in prej izključujoči zgornji rob primerjalnega okna. Pri večjem seedu je neodvisni SQL potrdil 133.420 dogodkov in 13.342 sej v glavnem obdobju ter 117.880 dogodkov in 11.788 sej v primerjalnem. Ločena regresija preveri tudi pravilnost Apdex pri 300 in 1.200 ms, neveljavna trajanja ter pravilno KPI vrednost, ko je izris omejen na zadnjih 120 košev.

Uspešnih je 195 ciljnih testov in API build. Uporabljeni so lokalni sintetični podatki. Široko besedilno iskanje, agregatno razvrščanje globokih strani in celotni Release Health povzetek ostajajo potencialno dražji pri drugih razmerjih kardinalnosti. API pogodbe, nastavitve PostgreSQL v repozitoriju in produkcijsko okolje so ostali brez sprememb.

## Faza 6 — Memory & Resource Management

### Metodologija

Lokalno okolje macOS ARM64, Node 24.10.0, PostgreSQL 16.9 in sintetični seed s 44.000 dogodki, 4.400 sejami in štirimi projekti. Primerjava z vejo po fazi 5 je uporabila isti dashboard build, enak začetni obseg podatkov in isti razpored obremenitve. API je merjen kot proces Fastify prek lokalnega HTTP. Dashboard je strežniški proces Next.js za Overview, Events in Notifications. SDK Core in Node adapter tečeta v ločenih procesih. Webhook in Brief tečeta ločeno s produkcijskima funkcijama za prevzem in obdelavo dela ter enosekundnim premorom ob prazni vrsti. Webhook uporablja 75 ms lokalni nadomestek prejemnika s HTTP 204. Brief prevzame namerno pretečena opravila in konča pred zunanjim klicem. Profiliranje ne vključuje brskalniškega rendererja, React Native runtimea, zunanjih ponudnikov ali omrežnih razmer hosted okolja.

Vsak proces ima ogreto 8 s mirovanje, 14 s dela in 8 s okrevanja. API ostane zagnan ves približno triminutni obhod. Vzorčenje procesa je na sekundo, PostgreSQL po vlogah na 400 ms. Povezave glede na vlogo merimo z označenim `application_name`, TCP vire pa z Node števcem. Njuni enoti sta različni. Časovnik meritve uporablja `unref`. Dinamični deli zahtevajo odprto testno povezavo. Procesni obhod ima en zagon na različico, zato so drobne razlike orientacijske. Dashboard ima ločen par obhodov nad isto nespremenjeno bazo. S tem izločimo vpliv sintetičnih vnosov med skupnima obhodoma. Alert rules evaluator ima ločen par s 6 s mirovanja in šestimi zaporednimi pregledi brez ustreznih pravil v seedu. To meri osnovno delo procesa in povezavo. V self-hosted postavitvi običajni interval znaša pet minut.

### Ponovljiva izolirana primerjava

Dve ponovitvi na različico v zaporedju pred → po → pred → po. Osem valov po 20.000 različnih projektnih ključev z 61 s simuliranega časa med valovi, s prisilnim GC po vsakem valu. Probe pokliče produkcijski limiter in PII cache s sintetičnim branjem nastavitev brez SQL, da izmeri zadržane objekte neodvisno od driverja. Izmerjenih 20.000 check-in klicev v enem časovnem oknu vključuje 5.000 začetnih vnosov in 15.000 ponovitev. Podatki iz izoliranega testa prikazujejo lokalni strošek funkcij.

| Metrika | Pred | Po |
|---|---:|---:|
| Začetni heap po GC (MiB) | 4,5 | 4,5 |
| Heap po osmem valu in GC (MiB) | 73,7 | 4,8 |
| RSS po osmem valu (MiB) | 236 | 179–182 |
| p95 event-loop lag skozi test z valovi (ms) | 12,6–13,7 | 11,8–11,9 |
| CPU za 20.000 check-in klicev (ms) | 444–447 | 14–17 |
| Pretečeni čas check-in klicev (ms) | 429–431 | 8,7–10,3 |

- **Ingest.** Procesni token bucket čisti neaktivne projekte v največ enem prehodu na minuto pod prometom. Po eni minuti brez uporabe bi bil bucket že poln, zato izbrišemo le stanje, ki ga ni več treba hraniti. Zmanjšanje zadržanega heap-a po valovih je približno 69 MiB. RSS vključuje rezervacije allocatorja in po zaključku vala še vedno presega začetni RSS.
- **PII.** Nastavitve imajo isti 60-sekundni TTL in obstoječo invalidacijo ob spremembi. Ob prometu cache počisti tudi pretečene vnose za projekte, ki se ne vrnejo. Pri obeh različicah se TTL aktivnega ključa še vedno preveri ob branju. Prejšnja različica je po osmem valu še hranila prvi ključ.
- **Check-in.** Čiščenje celotnega zemljevida je največ enkrat na minuto. Pretečeni števci uporabljenih ključev se sproti obnovijo. Omejitvi 12 na monitor in 600 na projekt v fiksnem 60-sekundnem oknu ostajata veljavni. Vse tri spremembe čistijo ob prometu. Če proces povsem miruje, čiščenje počaka do naslednjega klica. Veliko število hkrati aktivnih projektov še vedno porabi sorazmeren pomnilnik.

### Procesne meritve pred → po

Heap, RSS in povezave so največje opažene vrednosti v oknu. CPU je mediana procesnega časa v milisekundah na sekundo. Za zakasnitev zanke je prikazana mediana sekundnih p95 z ločljivostjo 10 ms. Aktivne PG povezave so največje zaznano število backendov v stanju `active`, odprte vključujejo tudi neaktivne. Kratka opravila med odvzemi vzorcev lahko uidejo števcu.

| Proces | Okno | Heap MiB | RSS MiB | CPU ms/s | p95 lag ms | TCP | Aktivne/odprte PG |
|---|---|---:|---:|---:|---:|---:|---:|
| API | Mirovanje | 47,6 → 47,7 | 158,1 → 157,6 | 4,0 → 2,7 | 12,1 → 12,1 | 2 → 2 | 0/15 → 0/15 |
| API | Delo | 82,8 → 92,3 | 243,7 → 248,3 | 261,6 → 262,6 | 12,1 → 12,1 | 4 → 4 | 3/16 → 3/17 |
| Dashboard Next.js | Mirovanje | 146,2 → 146,2 | 409,7 → 407,0 | 2,7 → 3,0 | 12,1 → 12,1 | 1 → 1 | 0/0 → 0/0 |
| Dashboard Next.js | Delo | 219,3 → 199,9 | 473,3 → 457,6 | 278,7 → 279,0 | 12,5 → 12,6 | 11 → 16 | 0/0 → 0/0 |
| SDK Core | Mirovanje | 8,1 → 8,1 | 97,3 → 97,3 | 2,6 → 2,9 | 12,1 → 12,1 | 0 → 0 | 0/0 → 0/0 |
| SDK Core | Delo | 11,4 → 11,9 | 103,0 → 103,9 | 25,6 → 24,8 | 12,1 → 12,1 | 1 → 1 | 0/0 → 0/0 |
| SDK Node | Mirovanje | 8,3 → 8,3 | 98,0 → 98,2 | 2,7 → 3,1 | 12,1 → 12,1 | 0 → 0 | 0/0 → 0/0 |
| SDK Node | Delo | 11,8 → 11,8 | 104,5 → 104,6 | 24,4 → 23,5 | 12,1 → 12,1 | 1 → 1 | 0/0 → 0/0 |
| Webhook worker | Mirovanje | 11,7 → 11,7 | 84,9 → 84,9 | 5,8 → 6,4 | 12,1 → 12,1 | 0 → 0 | 0/1 → 0/1 |
| Webhook worker | Delo | 13,1 → 13,1 | 89,6 → 89,3 | 42,3 → 42,8 | 12,1 → 12,1 | 0 → 0 | 1/1 → 0/1 |
| Brief worker | Mirovanje | 11,5 → 11,5 | 83,6 → 83,9 | 4,3 → 4,5 | 12,1 → 12,1 | 0 → 0 | 0/1 → 0/1 |
| Brief worker | Delo | 19,0 → 17,0 | 101,9 → 102,2 | 3,7 → 3,7 | 12,1 → 12,1 | 0 → 0 | 3/5 → 4/5 |
| Alert rules evaluator | Mirovanje | 12,1 → 12,0 | 85,6 → 85,0 | 3,1 → 2,8 | 12,1 → 12,1 | 0 → 0 | 0/1 → 0/1 |
| Alert rules evaluator | Delo | 13,1 → 13,1 | 86,8 → 86,2 | 8,5 → 8,8 | 12,1 → 12,1 | 0 → 0 | 0/1 → 0/1 |

Med okrevanjem sta bila vrha heap/RSS v MiB pri API-ju 72,5/244,0 → 76,1/248,4, pri dashboardu 140,1/476,0 → 127,6/459,2, pri Core 11,2/98,2 → 11,2/95,0, pri Node 11,5/95,1 → 11,8/94,9, pri Webhook 13,3/89,6 → 13,3/89,3 in pri Brief 13,6/101,9 → 17,2/102,2. Celotni 186-sekundni obhod API-ja je imel vrh heap/RSS 95,2/254,9 → 103,9/264,2 MiB. Običajni kratek mešani promet torej ne pokaže zmanjšanja skupne procesne porabe API-ja. Merljiva korist velja za potrjeno zadrževanje stanja pri menjavanju najemnikov in strošek check-in limiterja.

### Čakalne vrste, obračunavanje in stroški

- API je pri enakem ritmu generatorja končal 496 → 494 zahtev, od tega je bilo v bazi 4.460 → 4.440 sintetičnih dogodkov iz paketov. Core je oddal 1.360 → 1.365 dogodkov, Node 1.365 → 1.365. Oba SDK-ja sta v vsakem zagonu zabeležila po 139 uspešnih HTTP odgovorov, nič zavrnitev, največ en klic v teku in največ devet dogodkov v medpomnilniku. Po `flush()` sta oba števca dosegla nič. Končni SQL pregled je potrdil vseh 7.170 pričakovanih dogodkov, dve novi SDK seji in 7.172 obračunskih enot.
- Webhook po obeh obhodih zabeleži 90 od 90 uspešnih dostav in nič čakajočih vrstic. Brief po obeh obhodih prestavi 100 od 100 namerno pretečenih opravil v `EXPIRED`, prav tako brez ostanka. Ločen preizkus Core je namerno ustavil transport za 2.000 dogodkov. Pri paketu desetih dogodkov je imel 200 nerešenih zahtev in največ devet dogodkov v medpomnilniku. Po sprostitvi transporta je `flush()` zaključil vse zahteve. V tem vzorcu je bil heap po GC 6,14 → 6,34 → 6,22 MiB. Velikost medpomnilnika ne omejuje števila zahtev v teku. Omejitev sočasnosti bi vplivala na sprejemanje in dostavo, zato rezultat služi kot opažanje.
- Dashboard odstrani končane zahteve iz predpomnilnika in ob odklopu čisti opazovalce. Časovnik Core za batching ne zadržuje procesa Node in se ob `shutdown()` odstrani. Workerja v mirovanju obdržita po eno povezavo. Večji pool se odpre šele pri sočasnih operacijah. Vzorčenje približno treh minut in izolirani pospešeni valovi pokrijejo različne vrste rasti stanja. Večurnega obnašanja vseh procesov in nasičenja čakalne vrste ta vzorec ne potrjuje.
- Za dolgožive replike je potencial prihranka manj zadržanega heap-a ob menjavanju aktivnih najemnikov in manj CPU dela pri gostem check-in prometu. Na običajni lokalni mešanici zahtev ni zaznanega padca CPU API-ja. Konfiguracija poola in intervali workerjev ostajajo iz prejšnjih faz. Lokalni obhod ne daje podlage za novo dimenzioniranje instanc ali finančno oceno hosted in self-hosted postavitev.

### Regresije

API build in 28 od 28 ciljnih API testov so uspešni, vključno s štirimi integracijskimi testi na lokalnem PostgreSQL. Pokrivajo iztek števcev, aktivne omejitve, izolacijo PII, atomski ingest, obračunsko mejo, prevzem opravil, retry in outbox. Uspešnih je tudi 24 testov SDK Core in 6 testov SDK Node. Spremembe so omejene na čiščenje procesnega stanja v API-ju. Produkcijske objave ni bilo.

## Faza 7 — Concurrency & Request Optimization

### Podvojena branja API-ja in dashboarda

Izhodišče je `8d29a851`. Meritve so lokalne na Node 24.10.0 in PostgreSQL 16.9 s sintetičnimi podatki. Vsak scenarij branja je imel ogrevanje in pet merjenih ponovitev na različico. Primerjava Events uporablja dejanske strežniške funkcije strani, isti lokalni API in iste vhodne filtre. Meri hkratno branje podatkov brez izrisa v brskalniku.

| Scenarij | Pred → po | Čas skupine, mediana pred → po |
|---|---:|---:|
| 128 hkratnih hladnih branj PII za isti projekt | 128 → 1 SQL poizvedba | 7,29 → 0,32 ms |
| 8 hkratnih nalaganj Events v isti seji in z istimi filtri | 24 → 3 HTTP klici | 74,0 → 42,4 ms |

- PII cache združi samo neodgovorjena branja istega projekta. Invalidacija ob spremembi odstrani tudi čakajoče branje iz zemljevida. Če stari odgovor prispe pozneje, pobere aktualne nastavitve in ne obnovi zastarelega vnosa. Obstoječi TTL in začasni fallback pri nedosegljivi bazi ostajata.
- Events ločeno souporabi identičen seznam, povzetek in možnosti filtrov. Ključ vsebuje celotno pot s parametri, sejo, projekt in organizacijo. Po končani zahtevi se ključ sprosti. Overview in oba navigacijska povzetka že združujejo branja. Njihovi ključi zdaj vključujejo tudi sejo in dejanski organizacijski kontekst. Kontrola je pri 32 hkratnih klicih iste seje še vedno izmerila en klic, različne seje pa prejmejo lastne odgovore tudi pri enakem projektu. Notifications uporablja dva različna obsega za predal in organizacijsko stran. Obstoječi klici za ta obsega so ostali ločeni.

### SDK, počasna povezava in backpressure

Tri izmenične ponovitve za vsako različico. Core uporablja paket desetih dogodkov in kontroliran `fetch`. Pri popolni ustavitvi je bilo oddanih 2.000 zaporedno označenih dogodkov, pri počasnem transportu pa 400 v enem sunku in 75 ms zakasnitve na odgovor.

| Metrika | Pred → po |
|---|---:|
| Paketi v teku ob ustavitvi | 200 → 4 |
| Dodatni heap po GC ob ustavitvi | 808–809 → 444–445 KiB |
| Dogodki, poslani natanko enkrat po sprostitvi | 2.000 → 2.000 |
| Vrh paketov v teku pri 75 ms zakasnitve | 40 → 4 |
| Čas do zaključka vseh 400 dogodkov, mediana | 78 → 771 ms |

Do štirje običajni paketi SDK Core tečejo vzporedno. Preostali počakajo v FIFO vrsti v že serializirani obliki z izvirnim ciljem in konfiguracijo, tudi prek `init()` ali `shutdown()`. `flush()` počaka na praznjenje in zaključek. `pendingEventCount()` šteje tudi pakete, ki še niso bili poslani. Ob HTTP zavrnitvi ali napaki transporta SDK izpiše opozorilo brez novega retryja. Deduplikacija istega objekta napake je vezana na konfiguracijo SDK, da menjava najemnika ne zatre prijave. Node uporablja isti Core.

Smisel omejitve je zmanjšanje sunkov na transport in API, s ceno daljšega praznjenja pri večjih sunkih. Med nedosegljivostjo se odvečno delo kopiči v pomnilniški vrsti. Trajne hrambe ali trde meje vrste brez zavračanja ni mogoče zagotoviti z obstoječim sinhronim `trackEvent()`. Brskalniški `keepalive` ob skrivanju strani lahko preseže omejitev štirih, da lahko poskusi poslati tudi čakajoče dogodke. Brskalniške omejitve velikosti `keepalive` in izguba procesa ostajajo omejitve. Izmerjena omejitev se nanaša na običajne event batch zahteve. Posamični ingest pri izključenem batchingu, session in error transport imajo prejšnje obnašanje.

### Sočasni zapis, najemniki in kvote

Dva ločena procesa Fastify sta nad istim lokalnim PostgreSQL sprejela 16 hkratnih HTTP zahtev na krog. Pet krogov na scenarij in različico, s svežim projektom in ogretim ingest ključem. Časi vključujejo tudi zavrnitve. Prikazane so mediane p50 in p95 posameznih krogov, kjer je p95 pri 16 zahtevah maksimum.

| Scenarij | Rezultat pred → po | p50 pred → po (ms) | p95 pred → po (ms) |
|---|---|---:|---:|
| Sočasni začetki iste seje | 1 vrstica, 6–15 obračunskih enot → 1 vrstica, 1 enota | 10,13 → 12,50 | 12,15 → 21,66 |
| 16 napak, ena preostala mesečna enota | 16 → 1 shranjena pojavitev in enota | 10,85 → 15,37 | 12,74 → 22,94 |
| Mešanica session, error in event, ena preostala mesečna enota | 11 → 1 porabljena enota | 9,59 → 9,81 | 11,83 → 15,52 |
| Nova imena aplikacij, eno preostalo mesto od petih | 10–17 → 5 registriranih imen | 7,73 → 12,54 | 9,86 → 16,75 |

- Za prvi zapis seje PostgreSQL serializira tekmece s ključem projekt, session ID in aplikacija. Po prevzemu ključavnice se obstoj seje znova preveri. Spremembe in zapiranje obstoječe seje še vedno ne porabijo enote, tudi pri polni kvoti. V scenariju ponovitve seje je vseh 16 zahtev še vedno uspešnih.
- Error ingest v isti transakciji zapiše skupino in pojavitev ter rezervira kvoto. Trk pri ustvarjanju skupine ne prekine transakcije. Števec skupine in mesečna poraba se razveljavita skupaj z zavrnjeno pojavitvijo. Neodvisne uspešne pojavitve z enakim fingerprintom ostanejo ločene. Ciljni test z enakim fingerprintom v dveh najemnikih potrdi ločene skupine, vrstice in obračun.
- Sprejem novega imena aplikacije se med ingestom in ročno registracijo odloči pod isto projektno ključavnico. Ponovni pregled in rezervacija mesta sta v isti transakciji kot zapis. Ob zavrnjeni mesečni kvoti se razveljavi tudi sprejem imena. Zaradi transakcij in zaklepanja se p95 pri tem namensko sočasnem vzorcu zviša. Mesečna kvota in število aplikacij sta preverjena med procesi. RPS token bucket ostaja omejitev na proces v hosted in self-hosted postavitvah.
- Batch dogodki še naprej hranijo vsak sprejeti zapis. Obstoječi receipt deduplicira obvestila. Primerjava enakega telesa ne zadošča za varno združevanje dveh dogodkov brez identifikatorja zahteve.

### Lease in regresije

V dveh ločenih delovnih procesih sta Webhook in Brief pred in po spremembah dosegla po en začetni prevzem in en ponovni prevzem po izteku. Guarded zaključevanje starega lastnika se je zavrnilo, novi lastnik pa je zaključil. Webhook pot in dosedanja obravnava dvoumnega izida dostave sta ohranjeni. Brief je prej lahko objavil rezultat, preden je preveril pravico do zaključka. Zdaj je zapis rezultata v isti transakciji kot zaključek lastnika. Ciljna testa potrdita en zapis pri veljavnem lastništvu in nič pri izgubljenem. Zunanji ponudniki v preizkusu niso bili klicani.

Uspešnih je 128 ciljnih testov, 79 API, 36 SDK Core, 6 SDK Node in 7 dashboard. Uspešni so tudi API build, SDK Core build in preverjanje tipov produkcijskih datotek dashboarda. Polni dashboard `tsc` poroča o napakah v nespremenjenih testnih datotekah zunaj faze. Nabor ne predstavlja večurnega testa dostave ali merjenja produkcijskega prometa. Produkcijske objave ni bilo.

## Faza 8 — Dead Code & Dependencies

### Dosegljivost in spremembe

Izhodišče je `00a3c339`. Pregled je povezal statične in literalne dinamične importe z vstopnimi točkami Next.js, izvozi SDK, npm skriptami, CI in produkcijskimi ukazi. Dodatno so pregledane reference po imenih in poteh, tudi v dokumentaciji in konfiguracijah. Odstranjene so štiri zasebne komponente dashboarda brez referenc (`BrandLogo`, `RangeTabs`, `ConditionalAppContext`, `DashboardLoadingShell`) ter neposredni odvisnosti `@flydotio/dockerfile` in `@radix-ui/react-label`. Prva je bila generator Dockerfileov, druga pa ni imela importov. Iz lockfila je odstranjenih 34 različic paketov, ki po tem niso več dosegljive iz nobenega workspace projekta. Ostale različice so enake.

- Zasebni produkcijski paket API-ja vsebuje prevedene datoteke `dist`, Prisma shemo z migracijami, sredstva in skripte. Prej je lokalna ponovitev Dockerfile ukaza pokazala tudi izvorno kodo s testi in drugo kopijo prevedenih datotek v `dist/dist`. `pnpm deploy --prod` zdaj prenese eno kopijo `dist`. Prisma Client se še vedno generira v končnem produkcijskem drevesu.
- Hosted in self-hosted dashboard builder kopirata le dashboard in SDK-ja Core ter Next. Self-hosted build po koncu v isti plasti odstrani regenerabilni webpack cache, kot je že počel hosted build. Cache ni del končnega standalone runnerja. Lokalni API `dist`, TypeScript build metadata in Git metapodatki so izločeni iz Docker konteksta.
- Izvozi, deklaracije in manifesti petih javnih SDK-jev, vključno s podpotjo `@telemetry-tracker/next/server`, so ohranjeni. Sentry zagonski vrstni red, dinamično nalaganje source map funkcij, hosted javni build argumenti ter retention, evaluator, webhook, Brief in vzdrževalni ukazi ostajajo. Self-hosted profil `jobs` je preverjen z razčlenitvijo Compose. CI konfiguracija ostaja enaka, saj njeni testi, migracije na testni bazi in preverjanje generiranih datotek še služijo aktivnim potem.

### Meritve pred → po

Lokalni macOS ARM64, Node 24.10.0, pnpm 9.15.9 in PostgreSQL 16.9. MB v tabeli pomeni 1.000.000 bajtov. Pri drevesih seštevek vsebuje navadne datoteke brez podvajanja vsebine prek simboličnih povezav. Časi namestitve in gradnje so orientacijski.

| Metrika | Pred → po |
|---|---:|
| Odvisnosti v svežem dashboard builderju (`node_modules/.pnpm`) | 821,32 → 813,24 MB |
| Sveža namestitev dashboard builderja iz lokalnega storea, dve ponovitvi | 4,11–4,33 → 3,91–4,17 s |
| Tracked vhodne datoteke za dashboard `COPY apps/packages` | 1.149 datotek / 6,93 MB → 631 datotek / 4,12 MB |
| Produkcijsko drevo API-ja s Prisma Clientom in odvisnostmi | 344,21 → 340,45 MB |
| Aplikacijske datoteke v produkcijskem drevesu API-ja brez `node_modules` | 887 datotek / 5,21 MB → 279 datotek / 1,44 MB |
| Dashboard standalone runner s statiko in sredstvi za hosted nastavitev | 142,19 → 142,19 MB |
| Vsi statični JS chunki skupaj, raw / posamezno gzip | 3.499.467 / 1.127.675 → 3.499.516 / 1.127.755 B |
| Skupni prvi JS dashboarda po poročilu Next.js | 178 → 178 kB |
| Hladen standalone build dashboarda, en zagon na različico | 36,7 → 38,9 s |
| API do uspešnega `/health` s preverjanjem DB in zagonsko migracijo | 577 → 582 ms |
| Dashboard standalone do konca odgovora `/login` | 316 → 314 ms |

Zagon je mediana petih izmeničnih ponovitev po ogrevanju. Zmanjšal se je obseg nameščenih odvisnosti, gradbenih vhodov in produkcijskega drevesa API-ja. Kratki vzorci ne kažejo zanesljive pohitritve gradnje ali zagona. CSS je enake velikosti, razlika vseh gzipanih JS datotek je 80 B. Lokalni webpack cache je po polni gradnji meril približno 1,16 GiB. Izbris ob koncu self-hosted gradnje zmanjša ohranjeni gradbeni sloj, končni runner pa cache-a že prej ni vseboval.

Lokalni `pnpm pack` je pred in po vrnil bajtno enake arhive. Core 17.249 B, Next 5.866 B, Node 7.425 B, React Native 2.410 B in Vite plugin 4.465 B. Enakost pokrije vse datoteke arhivov, tudi manifest in javne izvoze. Paketi niso bili objavljeni.

### Preverjanje in omejitve

Uspešnih je 162 ciljnih testov. Od tega 65 API testov, 19 dashboard testov, 61 SDK testov in 17 testov zaščit pri objavi. Uspešni so tudi lint celotnega repozitorija, API build, oba dashboard standalone builda, stroga namestitev z zamrznjenim lockfilom in parser self-hosted Compose. Oba dashboard builda sta uporabljala enako začasno izključitev testnih datotek pri TypeScript preverjanju zaradi obstoječih napak tipov iz faze 7. TypeScript konfiguracija v repozitoriju in CI ukazi so ostali enaki. Končni paket API-ja uspešno izpiše `--help` za retention, evaluator, webhook, Brief in PII backfill.

Docker Desktop se na lokalni vtičnici ni odzval. Velikosti Linux slik in časov Docker buildov zato ni bilo mogoče potrditi. Navedena sta lokalno pripravljeni drevesi, ki ju kopirata runnerja, in ločeno obseg vhodnih datotek. Lokalni preizkusi niso uporabili dejanske hosted infrastrukture. Produkcijske objave ni bilo.

## Faza 9 — Data Integrity & Reliability

### Napake pri zapisu, obračun in replay

Primerjava `71e27f1e` s popravki je tekla na lokalnem PostgreSQL 16.9 in Node 24.10.0. Vsak scenarij z napako ima tri neodvisne ponovitve na različico, razen petih krogov za ustvarjanje pravil. Za test sta imela dva sintetična najemnika ločena ključa, projekta in destinaciji. Začasna PostgreSQL triggerja sta napako omejila na izbrani projekt. Prejemnik webhooka in transport ponudnika sta simulirana lokalno.

| Scenarij na ponovitev | Pred → po |
|---|---|
| Napaka pri vstavljanju v outbox po vpisu dogodkov in obvestila | HTTP 500, nič obstojnih zapisov ali obračuna → enako |
| Napaka pri rezervaciji kvote po vpisu. Preverjeni batch, session in error | 3 × HTTP 500, nič obstojnih zapisov ali obračuna → enako |
| Replay istih paketov in istega ključa obvestila v dveh projektih | 16 sprejetih dogodkov, 16 vrstic, 16 enot, 2 outbox vrstici, 2 uspešni dostavi → enako |
| HTTP 204, nato enkratna napaka pri prvem zapisu uspeha dostave | 2 POST-a in prevzem po izteku → 1 POST in takojšen `SUCCESS` |
| Vbrizgani neskladen projekt destinacije ali obvestila | 2 neželeni pošiljanji → 0, obe vrstici `DEAD` |
| 60 sočasnih ustvarjanj pravil ob omejitvi 20 na projekt | 8 uspehov, 8 × 409, 44 × `P2034` → 10 uspehov, 50 × 409, 0 × `P2034` |

Po napakah pri outboxu ali rezervaciji kvote so se razveljavili tudi registracija nove aplikacije, oznaka prve telemetrije, skupine napak in pojavitve. V drugem projektu je med prvo napako vzporedni paket prejel HTTP 204. Replay po odpravi napake je zapisal 12 dogodkov in enot v prvem projektu ter 4 v drugem. PII ključ je bil odstranjen v obeh. Enak ključ obvestila je ustvaril po eno obvestilo na projekt. Za dve potrjeni dostavi so bili potrebni trije POST-i, ker je prejemnik pri enem prvem poskusu vrnil sintetični HTTP 503. Ponovitev je uporabila isti ID dostave. `notification_key` torej ščiti obvestila, medtem ko sprejeti replay surovih dogodkov ostane v analitiki in obračunu.

Pri sočasnem ustvarjanju pravil sta imela projekta po 19 od 20 pravil. Projektna transakcijska ključavnica je obdržala omejitev 20 in zagotovila, da sta v vseh petih krogih oba projekta dobila še po eno pravilo. Ostali klici so vrnili obstoječi 409. Mediana 12-klicnega vala je bila 4,21 → 7,91 ms, pri čemer prejšnja vrednost vključuje predčasne izhode zaradi konfliktov. Popravek ne dodaja ponavljanja transakcij.

### Dostava in lease

- Preizkus napake po HTTP 204 je enkrat zavrnil Prisma zapis s časovno omejenim lastništvom. Izjema je prej preskočila obstoječo rezervno pot in pustila vrstico v `PROCESSING`. Worker zdaj izvede obstoječo omejeno finalizacijo statusa tudi ob izjemi. Preverja še, da destinacija in obvestilo pripadata projektu vrste. Dodatnih HTTP retryjev ni.
- Po dejanskem `SIGKILL` procesa pred oddajo je drugi proces v treh krogih za Webhook in Brief pred iztekom leasea dobil prazen rezultat. Po izteku je prevzel po eno opravilo. Webhook je enkrat poslal in končal s števcem poskusov 1. Brief je končal z dvema prevzemoma. Zaključek starega lastnika se je zavrnil. Ločen preizkus faze 7 je po neuspešni validaciji že zapisovanega rezultata Brief pustil opravilo `PROCESSING` in nič rezultatov. Veljavni lastnik je nato uspešno shranil en rezultat. Izvajanje zunanjega AI ponudnika ni bilo vključeno.
- Pri trajnem sintetičnem HTTP 503 je generični webhook v obeh različicah prešel iz `FAILED` v `DEAD` po dveh pošiljanjih. Pred načrtovanim retryjem worker ni izvedel POST-a. Nejasno opravilo poslovnega Telegrama je po izteku končalo v `DEAD` brez ponovnega pošiljanja.
- Če generični webhook proces umre po zunanjem sprejemu in pred potrditvijo v bazi, sta oba builda poslala dva zahtevka z istim ID-jem dostave. Prejemnik lahko uporabi obstoječi `X-Telemetry-Delivery` za deduplikacijo. Popoln izpad baze po POST-u in trajna dostava e-pošte po commitu ostajata odprti meji. Lokalni preizkus ne potrjuje exactly-once dostave ali preživetja zastoja zunanjih storitev.

### SDK in regresije iz faz 3, 6 in 7

SDK Core in Node sta v treh ponovitvah na različico uporabljala pravi lokalni HTTP API. Ko je bil strežnik ustavljen, je vsak primer za 50 dogodkov sprožil pet zavrnjenih zahtev in pet opozoril. V bazi je bilo nič od 50 dogodkov in dodatnih enot. SDK ne hrani trajne offline vrste, zato se ti dogodki sami ne predvajajo. Po obnovitvi istega API-ja je kontrolirano zadrževanje transporta omejilo sočasnost na 4 pakete, 360 dogodkov pa je čakalo v vrsti. `flush()` je zaključil vseh 40 paketov in vseh 400 označenih dogodkov je bilo v bazi natanko enkrat. Obračun je bil 401 enota skupaj z začetno sejo. V obeh različicah so izidi enaki.

Regresije preverjajo atomske pakete in outbox iz faze 3, iztek stanja iz faze 6 ter izolacijo, mesečne kvote, lease in mejo paketov SDK iz faze 7. Kontrolni preizkus osmih valov po 20.000 projektnih ključev je po GC izmeril 4,83 → 4,82 MiB heap-a. Najstarejši PII vnos se je iztekel v obeh različicah. Skupni preizkus rollbacka, replaya in dostave je imel mediano 49 → 61 ms v treh ponovitvah. Umetne ure preskočijo čakanje na retry, zato vzorec služi primerjavi izidov in ne oceni produkcijske zakasnitve ali prepustnosti.

### Končna validacija

Uspešnih je 185 ciljnih testov, 143 API, 36 SDK Core in 6 SDK Node. Uspešna sta tudi API build in lint repozitorija. Produkcijske objave in objave SDK paketov ni bilo.

- Odpraviti obstoječe TypeScript napake v nespremenjenih testnih datotekah dashboarda in ponovno izvesti polni `tsc` ter običajni CI build brez začasnih izključitev testov.
- Z delujočim Docker pogonom zgraditi končne Linux slike hosted API-ja, hosted dashboarda in self-hosted dashboarda, preveriti njihovo velikost ter z lokalno sintetično bazo preveriti zagon in opcijske procese.

## Faza 10 — Load & Regression Testing

### Topologija, breme in merila

Izhodišče je `8889a6cf`. Lokalni macOS ARM64 ima 15 logičnih jeder in 24 GiB RAM-a. Na istem gostitelju tečejo generator, PostgreSQL 16.9, eden od vsakega procesa Fastify, Next.js standalone, webhook worker in Brief worker. Procesi aplikacije uporabljajo Node 24.10.0. Vsak vzdrževani tek se začne iz ločene kopije iste sintetične baze z 51.170 obstoječimi dogodki v štirih projektih, od katerih ima glavni največ zgodovine. Stopnje v prvem obhodu si delijo kopijo in se podatki med njimi seštevajo. Prisma uporablja lokalni privzeti pool. Globalna HTTP limiterja sta zvišana samo v lokalnih procesih zaradi enega izvornega IP-ja. Projektne omejitve in mesečna kvota ostajajo vključene.

Zunanje breme ima vnaprej določen ritem. Sestavljajo ga 55 % paketov ingest po deset dogodkov, 30 % neposrednih branj API-ja (Overview, Events, Notifications) in 15 % strežniških HTTP nalaganj istih strani prek dashboarda. Polovica bremena cilja glavni projekt. Vsak dvanajsti paket sproži eno pravilo in eno webhook dostavo. Prejemnik odgovori s sintetičnim HTTP 204 po 75 ms. Brief dobi eno namerno pretečeno opravilo na deset sekund in konča pred zunanjim klicem. Javni ponudniki, produkcija, brskalniška hidracija in mobilni SDK-ji niso del tega bremena. Prepustnost šteje zunanje zahteve generatorja. Dashboardovi notranji klici dodatno obremenijo API in bazo.

Pragovi so bili zapisani pred prvim tekom. Brez HTTP, omrežnih, timeout ali odvrženih zahtev. Vsaj 99 % ponujenih zahtev mora uspešno končati znotraj merilnega okna. p95 za ingest, branje API in dashboard mora ostati pri največ 250, 400 oziroma 800 ms, p99 vseh zahtev pri največ 2.000 ms. Povprečje odprtih opravil v zadnji tretjini sme biti največ tri nad prvo, najstarejše odprto opravilo največ 5 s, po ustavitvi bremena pa se obe vrsti izpraznita v največ 15 s. Najvišja potrjena stabilna stopnja mora merila držati najmanj 120 s. Generator omeji vzporednost na 192 in zahtevo na 4 s. Neodposlano zahtevo ob tej meji ali z več kot 500 ms zamude zabeleži kot odvrženo.

Čas se meri od načrtovanega prihoda do prejetega telesa odgovora. Kvantili so nearest-rank za uspešne odgovore, napake in neodposlane zahteve so štete ob njih. Viri in čakalne vrste so vzorčeni enkrat na sekundo. CPU v ms/s je procesni čas na sekundo, pri čemer 1.000 pomeni eno polno jedro. RSS in heap sta vrhova vzorca. Za PostgreSQL je CPU seštevek procesov te lokalne instance, dve vrednosti RSS pa sta vodilni in največji opazovani podrejeni proces. Skupni DB RSS iz tega ni izračunljiv, ker se deli pomnilnika preslikajo v več procesov.

### Stopnjevanje in vzdrževano breme

| Ponujeno zahtev/s | Okno | Uspešno do konca okna/s | p50/p95/p99 (ms) | Napake | Vrh webhook vrste |
|---:|---:|---:|---:|---:|---:|
| 15 | 12 s | 15,00 | 8,8 / 50,1 / 57,4 | 0 | 1 |
| 30 | 14 s | 30,00 | 5,5 / 43,8 / 51,7 | 0 | 1 |
| 60 | 15 s | 59,93 | 5,4 / 46,2 / 53,4 | 0 | 3 |
| 100 | 18 s | 99,94 | 5,7 / 56,9 / 66,2 | 0 | 5 |
| 140 | 18 s | 139,94 | 5,9 / 64,4 / 74,9 | 0 | 7 |
| 180 | 18 s | 179,78 | 6,4 / 80,4 / 101,3 | 0 | 9 |
| 240 | 18 s | 239,61 | 11,7 / 122,0 / 206,9 | 0 | 12 |
| 180 | 120 s | 179,82 | 8,0 / 131,5 / 237,6 | 0 | 10 |
| 190 | 120 s | 189,95 | 9,7 / 149,2 / 266,6 | 0 | 10 |
| 190 (ponovitev) | 120 s | 189,90 | 11,6 / 169,7 / 376,1 | 0 | 10 |
| 195 | 120 s | 193,56 | 12,3 / 270,1 / 1.114,6 | 82 | 10 |
| 210 | 120 s | 208,21 | 19,0 / 465,6 / 1.202,0 | 156 | 11 |
| 240 | 120 s | 231,80 | 30,9 / 988,0 / 2.875,5 | 792 | 13 |

V kratkem obhodu je bilo 73.590 sprejetih dogodkov, prav toliko shranjenih vrstic in obračunskih enot ter 613 pričakovanih in uspešnih dostav. Nobena kratka stopnja ni presegla meril. V daljšem teku pri 240 zahtevah/s je bilo 223 omrežnih časovnih iztekov in 569 odmetov generatorja. Drugih napak HTTP ni bilo. p95 za ingest, direktno branje in dashboard je dosegel 426,2, 784,8 oziroma 3.135,0 ms. V istem teku je bilo 155.290 potrjenih dogodkov, enako število zapisanih in obračunanih, ter 1.294 uspešnih od 1.294 pričakovanih webhook dostav. Vrsta se je izpraznila v približno eni sekundi po obremenitvi.

**Najvišja potrjena stabilna stopnja je 190 zahtev/s.** Oba 120-sekundna teka sta uspešno zaključila vseh 22.800 zunanjih zahtev, od tega 189,90–189,95/s znotraj okna. V vsakem je bilo sprejetih, zapisanih in obračunanih 125.400 dogodkov (1.045/s) ter uspešno dostavljenih vseh 1.045 pričakovanih obvestil. Desetsekundna okna skozi oba teka so zaključila 188,3–191,3 zahtev/s. Pri 195 zahtevah/s je 82 zahtev v zadnjih desetih sekundah ostalo neodposlanih, pri 210 zahtevah/s pa 156. Pri 210 sta tudi p95 direktnih branj in dashboarda presegla praga (441,0 in 1.105,6 ms). V vseh teh tekih se števec potrjenih dogodkov ujema z zapisi in obračunom. Razmik do prve neuspešne stopnje je 5 zahtev/s za to mešanico in dolžino okna.

| Površina pri 190 zahtevah/s | p95 obeh tekov (ms) |
|---|---:|
| Ingest | 34,7–60,1 |
| Branje API-ja | 195,2–214,2 |
| Dashboard | 236,6–369,9 |

| Proces | Mediana CPU pri 190 (ms/s) | Vrh RSS pri 190 (MiB) | Vrh RSS pri 240 (MiB) | Največ aktivnih / odprtih DB povezav pri 190 |
|---|---:|---:|---:|---:|
| API | 1.244–1.248 | 379–386 | 410 | 28–31 / 31 |
| Dashboard | 510–515 | 694–732 | 1.070 | 0 / 0 |
| Webhook worker | 26 | 93–95 | 95 | 0–1 / 2 |
| Brief worker | 2 | 89–90 | 88 | 1 / 5 |
| PostgreSQL | 5.582–5.655 | 23 vodilni / 173–177 največji podrejeni | 23 / 188 | 38 odprtih iz aplikacij skupaj |

Pri 190 je webhook vrsta dosegla 10 opravil, najstarejše 1,06 s, povprečje prve in zadnje tretjine pa je ostalo okoli pet. Brief vrsta je dosegla eno opravilo, v vsakem teku jih je bilo 12 pričakovano označenih kot pretečenih. Obe vrsti sta bili prazni približno v eni sekundi po ustavitvi. Pri vzdrževanih 240 je mediana CPU PostgreSQL narasla na 7.610 ms/s, vrh na 9.461 ms/s. API je dosegel vseh 31 aktivnih povezav, generator pa mejo 192 sočasnih zahtev. p99 je od prvih do zadnjih deset sekund narasel s 74 na 3.125 ms. Webhook vrsta je ostala omejena, medtem ko so branja in strežniški dashboard presegli prage. Rezultat je meja izmerjenega lokalnega sistema. Skupni gostitelj, rastoči nabor dogodkov, simulirani provider in dve minuti opazovanja omejujejo prenos na hosted ali večurno breme. V tej fazi nastavitve poola in produkcijska koda ostajajo enake.

### Regresije in odprta validacija

Polni dashboard `tsc` in svež standalone build brez izključevanja testov sta uspešna. Uspešni so tudi 37 ciljnih dashboard testov, 10 integracijskih API testov in lint repozitorija. Popravki so omejeni na testne tipe, mocke in regexe za obstoječi TypeScript cilj. Lokalni Compose parser je uspešen tudi s profilom `jobs`. Dockerjev pogon se še vedno ne odziva, zato končne Linux slike in njihov zagon ostajajo odprta naloga. Produkcijske objave in objave SDK paketov ni bilo.

## Faza 11 — Async & Parallel Execution

Pri vzdrževanem bremenu v fazi 10 so zakasnitve narasle, ko je API zasedel vseh 31 povezav, PostgreSQL CPU pa dosegel vrh 9.461 ms/s. Webhook vrsta je medtem ostala omejena. Zato nismo povečali števila vzporednih agregacij, velikosti poola, števila workerjev ali njihove hitrosti prevzema. Dashboard še naprej pretočno prikazuje neodvisne sekcije. Velike agregacije ohranijo že združene preglede in obstoječe meje iz faze 5.

Zaporedno branje projekta in pripadajoče organizacije ter ločeno preverjanje članstva je zamenjal en parametriziran stavek. Pridobi stanje projekta, arhiviranost organizacije in obstoj članstva iz istega PostgreSQL posnetka. Zaporedje pravil za neobstoječ, arhiviran in tuj projekt, podprti fallback ter organizacijski kontekst ostanejo enaki. Sprememba ne posega v izvedbo ingest transakcij, lease, retryje ali SDK-je.


V treh serijah po deset zaporednih zahtev na pot na istem lokalnem seedu je bilo SQL stavkov na zahtevo pri Events 6 → 4, Overview 20 → 18, dashboard bootstrap 11 → 9 in session context 14 → 12. Vsebina treh odgovorov je bila enaka. Overview se je razlikoval le v štirih časovnih mejah drsečega okna zaradi časa klica. Pri 120 in 190 ponujenih zahtevah/s je sprememba zmanjšala SQL stavke za približno 7,8 % glede na kontrolo. Pri 190 se je vrh aktivnih API povezav znižal z 31 na 24, p95 pa je v tem posameznem teku narasel s 172,9 na 184,4 ms. Fazi 11 zato pripisujemo manj SQL stavkov, medtem ko krajša latenca pod visokim bremenom ni potrjena. Profiliranje po skupnem SQL času še vedno postavlja na vrh Overview števce, grupiranje Events in strežniško odkrivanje aplikacij ter okolij.

Preverjanje je zaključilo 18 ciljnih API testov, API build in lint. Test z resnično bazo preveri lastni, tuj, arhiviran in izbrisan projekt, organizacijsko zahtevo brez projekta in fallback. Dockerjeva lokalna vtičnica ni dosegljiva. Končne Linux slike in njihovi zagoni ostajajo nepreverjeni.

## Končno primerjalno poročilo

### Primerjava od začetka do konca

Začetna revizija je dejanski izvor veje `29bb0e5f`. Kontrolna revizija pred fazo 11 je `2cea5b1e`. Vsaka različica zažene svoj API in svoj zgodovinski ali aktualni standalone dashboard. Dashboard na začetni reviziji je bil zgrajen z izključitvijo starih testnih datotek pri TypeScript preverjanju. Testne datoteke ne vstopajo v izvajanje. Končna različica uporablja celoten build iz faze 10, saj v fazi 11 dashboard koda ni bila spremenjena.

Primerjalni generator ponovi isti načrt prihoda zahtev, enako mešanico 55 % paketov po deset dogodkov, 30 % neposrednih branj in 15 % strežniških odgovorov dashboarda ter iste štiri sintetične projekte, pravila, kvote in prejemnike. Vsak zagon začne iz ločene kopije iste baze z 51.170 dogodki. Obremenitev stopnjuje pri 60 zahtevah/s (18 s), 120 zahtevah/s (20 s) in 190 zahtevah/s (120 s). Isto fizično okolje, lokalni nadomestek prejemnika, kriteriji in meje generatorja so iz faze 10. PostgreSQL `pg_stat_statements` šteje stavke vseh procesov na testni bazi, vključno s workerji, transakcijsko režijo in odčitavanjem meritev. SQL čas je seštevek izvedbe stavkov, zato lahko preseže stenski čas in ni enak procesnemu CPU-ju. Za primerjavo pri preobremenitvi ločujemo ponujeno breme od dejansko opravljenega dela.

| Različica | Ponujeno zahtev/s | Uspešno do konca okna/s | p50 / p95 / p99 (ms) | Napake in odmeti | SQL stavki |
|---|---:|---:|---:|---:|---:|
| Začetna | 60 | 59,94 | 9,5 / 68,4 / 78,6 | 0 | 39.784 |
| Pred fazo 11 | 60 | 59,94 | 6,1 / 47,1 / 55,0 | 0 | 33.188 |
| Končna | 60 | 59,94 | 5,6 / 44,6 / 53,9 | 0 | 30.610 |
| Začetna | 120 | 119,90 | 11,7 / 74,9 / 87,7 | 0 | 88.131 |
| Pred fazo 11 | 120 | 119,95 | 5,9 / 56,8 / 65,3 | 0 | 73.558 |
| Končna | 120 | 119,95 | 5,7 / 55,7 / 64,7 | 0 | 67.842 |
| Začetna | 190 | 138,32 | 766,1 / 2.549,1 / 3.217,8 | 6.020 | 576.842 |
| Pred fazo 11 | 190 | 189,92 | 11,1 / 172,9 / 333,5 | 0 | 686.494 |
| Končna | 190 | 189,68 | 12,7 / 184,4 / 353,5 | 0 | 633.676 |

Pri 120 zahtevah/s obe skrajni različici opravita vseh 2.400 zahtev. Končna različica zmanjša p95 za približno 26 %, SQL stavke za 23 % ter skupni čas SQL s 57,6 na 35,6 s. To okno omogoča primerjavo stroška enakega dela. Pri 190 začetna različica zabeleži 6.009 odmetov generatorja in 11 časovnih iztekov. Končna zaključi vseh 22.800 zahtev brez napak, od tega 22.762 v oknu. Doseže približno 37 % več zaključenih zahtev na sekundo znotraj okna in pri opravljenem delu 27,8 SQL stavkov na uspešno zahtevo, začetna 34,4. Ta količnik pri preobremenitvi vključuje tudi morebitno delo neuspešnih zahtev. Manjši absolutni SQL seštevek začetne različice pri 190 odraža manj opravljenega dela. Celotni SQL čas je bil 2.521 → 933 s. Natanko določena maksimalna stabilna stopnja začetne različice ni izmerjena, saj je bilo njeno okno pri 120 krajše od dveh minut. Končna različica potrdi 190 v 120 s. Kontrolna gradnja začetnega dashboarda se je prekrivala z začetkom kontrolnega okna pri 60, zato obremenitvene sklepe utemeljujemo predvsem na naslednjih oknih.

| Proces | CPU pri 120 začetna → končna (ms/s) | RSS pri 120 začetna → končna (MiB) | CPU pri 190 začetna → končna (ms/s) | RSS pri 190 začetna → končna (MiB) |
|---|---:|---:|---:|---:|
| API | 856 → 648 | 302 → 300 | 1.064 → 1.147 | 419 → 376 |
| Dashboard | 309 → 271 | 549 → 504 | 407 → 499 | 1.189 → 581 |
| Webhook | 14 → 11 | 94 → 90 | 28 → 26 | 116 → 93 |
| Brief | 2,3 → 1,8 | 89 → 89 | 2,9 → 2,2 | 90 → 89 |
| PostgreSQL | 2.982 → 1.860 | največji backend 103 → 118 | 8.491 → 6.362 | največji backend 195 → 188 |

CPU je mediana, RSS vrh. API ima pri 120 največ 6/28 → 5/26 aktivnih/odprtih PG povezav, pri 190 pa 31/31 → 24/31. PostgreSQL pri enakem opravljenem delu na 120 porabi približno 38 % manj CPU-ja. Pri 190 API in dashboard porabita več CPU-ja, ko zaključita več dela. Webhook vrsta v 190 oknu doseže 10 → 11 opravil, ostane blizu petih v prvi in zadnji tretjini končnega teka in se izprazni v približno pol sekunde po koncu prometa. Brief vrsta doseže eno opravilo.

V celotnem stopnjevanju se odzivi, baza, obračun in fake ponudnik ujemajo. Začetna različica potrdi, zapiše in obračuna po 111.550 dogodkov ter uspešno zaključi 929/929 pričakovanih dostav. Kontrola in končna različica vsaka potrdita, zapišeta in obračunata po 144.540 dogodkov ter dosežeta 1.204/1.204 dostav. V vsakem teku se je 15 sintetičnih Brief opravil končalo v pričakovanem `EXPIRED`. Sintetični obhodi ne dokazujejo lastnosti exactly-once zunaj teh pogojev. Produkcijske objave, mergea in objave SDK paketov ni bilo.

### Izidi vseh 11 faz

| Faza | Merljiv rezultat ali ugotovitev |
|---|---|
| 1. Architecture & Baseline | Dva zaključena zagona in 5.400 merjenih zahtev. Časovne meje releasov so po popravku prestale 4/4 primerov v UTC in Europe/Ljubljana. |
| 2. Database & Polling | Events 9 → 7 SQL stavkov na zahtevo. V 12 s mirovanja webhook 76 → 52 in Brief 38 → 14 SQL stavkov. |
| 3. Event Ingestion & Database Writes | Batch 100 s pravili obvestil 619 → 23 SQL stavkov, p95 približno 119–150 → 26–41 ms. Zapis, obračun in outbox so v isti transakciji. |
| 4. Frontend Performance | Events First Load JS 350 → 226 kB. Mediana dela skript Overview 692 → 529 ms. Notifications v brskalniškem vzorcu ostaja primerljiv. |
| 5. Algorithms & Data Processing | Overview pri večjem seedu p95 354–369 → 263–266 ms, SQL 22 → 20 in začasni zapisi 29,0–29,3 → 14,4 MiB na zahtevo. |
| 6. Memory & Resource Management | Po osmih valovih enkratnih projektov je zadržani heap 73,7 → 4,8 MiB. CPU za 20.000 check-in klicev 444–447 → 14–17 ms. |
| 7. Concurrency & Request Optimization | Osem sočasnih Events branj 24 → 3 klici. SDK ob zastoju 200 → 4 paketi v teku. Dve API repliki isto novo sejo obračunata enkrat. |
| 8. Dead Code & Dependencies | Aplikacijske datoteke produkcijskega API paketa 5,21 → 1,44 MB. Gradbeno okolje dashboarda ima 8,07 MB manj paketov. Pet SDK arhivov se ujema bajtno. |
| 9. Data Integrity & Reliability | Po HTTP 204 in napaki pri zapisu statusa 2 → 1 POST. Pri 60 sočasnih ustvarjanjih pravil 44 → 0 konfliktov `P2034`. |
| 10. Load & Regression Testing | Dvakrat 190 zahtev/s brez napak v 120 s. Pri 195 nastopi prvi odmet. Odpravljene so TypeScript napake v dashboard testih. |
| 11. Async & Parallel Execution | Projekt, organizacija in članstvo so prebrani z enim stavkom namesto treh, brez povečanja sočasnosti. |

Rezultati posameznih faz izhajajo iz različnih kontroliranih obremenitev in njihovih izboljšav ni mogoče seštevati. Za skupni učinek velja neposredna primerjava zgoraj. Preostala tveganja vključujejo večurne obremenitve, izpade zunanjih prejemnikov, nedostavljene SDK dogodke med izpadom API-ja in možnost ponovljenega generičnega webhook POST-a po odpovedi procesa med dostavo in potrditvijo. Produkcijski stroški in hosted kapaciteta niso bili merjeni.
