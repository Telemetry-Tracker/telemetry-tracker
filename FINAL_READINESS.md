# Telemetry Tracker — Final Integration & Production Readiness

**Aktualni status: GO.** Produkcijska izdaja `03e12de2` je uspešno prestala CI, Trivy za vse tri slike in produkcijske preizkuse. Opozorili #1003 in #1004 sta odpravljeni. [Rezultati zadnje izdaje](#zaprtje-opozoril-zod-3-in-glob-7--13-december-2026).

**Zgodovinska odločitev za PR #1002.** Lastnik je odobril merge PR #1002 in kontrolirano produkcijsko izdajo. Pred mergeom se ponovno potrdita stanje zaščitenih kontrol in obnovljiv backup baze. Lokalni kandidat je na `audit/security`, izhodišče te faze je `e4fbc276`. Aktualni `origin/main@ac74dbb4` je integriran samo v audit vejo. Primerjava z `origin/develop@8a3e3180` se združi brez konflikta. Dokazi prejšnjih faz so v [performance auditu](PERFORMANCE_AUDIT.md), [security auditu](SECURITY_AUDIT.md), [hardening poročilu](SECURITY_HARDENING.md) in [SBOM](SECURITY_SBOM.cdx.json).

## Odpravljeno in preverjeno

| Področje | Rezultat |
|---|---|
| Integracija | Konflikt v `event-alerts.ts` je rešen. V paketu ostanejo transakcijski zapis in deduplikacija obvestil, pravila, ki zahtevajo receipt, ter Telegram prikaz dovoljenih izdelkov. Testi pokrivajo prekrivanje pravil, omejen nabor podatkov in izolacijo destinacij. |
| PII med replikami | Avtenticirani ingest uporabi PII politiko iz istega branja projekta, ki ga že zahteva API ključ. Po commitani spremembi jo naslednja zahteva prebere brez TTL okna in brez dodatnega SQL branja na tej poti. Legacy ingest politiko bere neposredno. Zahteva, ki je že prebrala politiko pred spremembo, se lahko zaključi s takratno politiko. |
| Začasni izpad PII | Poseben odgovor `503` z `Retry-After: 5` in kodo `INGEST_PII_POLICY_UNAVAILABLE` nastane pred zapisi in obračunom dogodka. Obstoječi SDK-ji ohranjajo javne podpise in obstoječe obnašanje pri neuspehu. |
| Skupna projektna omejitev | `INGEST_RATE_LIMIT_STORE=postgres` uporabi atomski token bucket s po eno vrstico na projekt v obstoječem PostgreSQL. Privzeti enoprocesni limiter je ohranjen. Test z dvema neodvisnima API procesoma je pri 12 sočasnih zahtevah porabil natanko štiri preostale tokene, vrnil osem 429 in zapisal štiri dogodke. Pravilo velja na dosedanjih mestih projektne RPS kontrole. |
| Stripe | Izgubljeni lastnik claima ne more več potrditi obdelave. Ponovno prevzeti claim lahko potrdi trenutni lastnik. Enaka obvestila uporabljajo stabilni ključ in transakcijski outbox. |
| Build | Svež standalone dashboard, API, worker entrypointi in vseh pet SDK paketov. Za lokalni Next build je bil začasno izklopljen regenerabilni diskovni cache, ker je prvi poskus dosegel ENOSPC. Izključitev ni del commita. Vsi tarballi imajo dejanska runtime in tipska vstopna mesta ter razrešene workspace odvisnosti. |
| Migracije | `20261215120000_add_ingest_rate_bucket` doda tabelo in foreign key. Nadgradnja kopije obstoječe sintetične baze je uspela. Starejša koda tabele ne potrebuje. V obstoječe migracije ni bilo poseženo. |

### Omejen retry

Za odjemalca, ki potrebuje retry, je primeren največ en poskus za eksplicitno kodo `INGEST_PII_POLICY_UNAVAILABLE` po `Retry-After` in znotraj lastnega časovnega proračuna. Prvotni poskus pri tem odgovoru telemetrije še ni zapisal. Splošni 503, timeout ali prekinjena povezava lahko nastopijo tudi po commitu, zato niso dovolj varen signal za avtomatsko ponovitev. Samodejni retry v SDK ni uveden. Zanesljivo ponavljanje po dvoumnih izidih potrebuje strežniško idempotenco surovih dogodkov.

## Zgodovinski release blockerji in pogoji za prihodnjo širitev

- **Linux release artefakti.** Docker Desktop nima dostopnega socketa. Končni Linux build, runtime UID, zagoni, pregled plasti ter image scan še niso verificirani.
- **Večreplikni javni ingress.** Projektna postgres omejitev je preverjena, splošni Fastify in predavtentikacijski limiterji ostajajo procesni. Pred povečanjem števila replik preveri skupno omejitev na obstoječem zaupnem ingressu, proxy trust in egress. Dokler je ni, velja omejitev ene replike za namestitve, ki računajo na globalni proračun teh limiterjev.
- **Samodejne Stripe spremembe naročnin.** Starejši `subscription.updated` po brisanju konkretne naročnine ne obnovi povezave. Še vedno ni splošnega vrstnega reda za različne `updated` dogodke iste naročnine. CAS na claimu prepreči napačno potrditev, zunanji učinki posameznega handlerja pred iztekom claima pa nimajo splošne transakcijske garancije. Pred produkcijsko razširitvijo billing sprememb zahtevaj preizkus z zakasnelimi dostavami in primerjavo s kanoničnim stanjem Stripe.
- **Potrditev dejanskega staging okolja.** Lokalna baza in native build ne preverita pravic v gostovani infrastrukturi, konfiguracije CORS/CSP na edgeu, nastavitev produkcijskega poštnega kanala ali vedenja neodvisnih egress pravil.

## Tveganja in kasnejše naloge ob prvotni izdaji

- **Odvisnosti.** Deepmerge-ts 7 je dosežen prek Prisma configa in ni neposredno uvožen v request handlerje. Ugotovitev glob 7 ostaja v tooling poti React Native. Oba nadomestka zahtevata major prehod; ne uvajaj globalnih preusmeritev brez ločenih build testov. Zod 3 je dosegljiv na API vhodih. Ingest ima 200 KiB body limit in prevelika batch polja zavrne varno pred validacijo elementov. Tveganje drugih Zod shem ostaja odprto. Pred izpostavitvijo večjemu neavtenticiranemu prometu preveri obstoječe body limite in ingress. [DeepmergeTS](https://github.com/advisories/GHSA-ggr8-5vv4-36mx), [Zod](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5), [glob](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g).
- **Password reset.** Velja prej izmerjena razlika p50 0,79 proti 0,35 ms brez poštnega ponudnika, z generičnim odgovorom in redakcijo razvojnega fallback loga. Obravnavaj jo z ločeno odločitvijo o poštnem outboxu ali drugi rešitvi časovnega kanala. Trenutna omejitev prometa ostane.
- **Avtorizacija in življenjski cikel.** Ciljni testi zajemajo tuje identifikatorje v lastnem projektu, zavrnjeno arhiviranje tuje organizacije/projekta, aktivna članstva in fallback. Ločena CSV/JSON izvozna API pot v pregledanem runtime popisu ni bila ugotovljena. Preostalo preverjanje celotne matrike vlog in brisanja/retention na ravni vseh vrst podatkov ostane samostojna naloga.
- **SDK build.** Tarballi so lokalni. Odobritev objave, verzioniranje ter matrika vseh platform niso izvedeni. Splošni CSP za skripte in okoljski egress ostajata za staging.

## Staging in izdaja

1. **Izberi referenco.** Uporabi potrjeni commit audita, zaklenjene odvisnosti in isto konfiguracijo za vse replike. Za Linux validacijo je izvedljiva ločena GitHub Actions naloga na `ubuntu-24.04` s sintetičnim PostgreSQL in brez produkcijskega okolja, registrskih poverilnic ali push korakov. Zgradi tri Dockerfile, zaženi API, dashboard in workerje v izolirani mreži, preveri `id -u`, smoke zahteve in loge. Preišči vse plasti s testnim dotenv markerjem in zaženi pripet image scanner z aktualno bazo. CI ni bil sprožen. [GitHub runner Ubuntu 24.04](https://github.com/actions/runner-images/blob/main/images/ubuntu/Ubuntu2404-Readme.md).
2. **Uporabi additive migracijo pred preklopom.** Na staging kopiji zaženi `prisma migrate deploy`, potrdi status in uporabi isto shemo za stare in nove procese. Pred produkcijo potrdi obnovljiv backup in preizkušen app rollback.
3. **Preveri staging promet.** Zaženi dva API procesa z `INGEST_RATE_LIMIT_STORE=postgres`. Preveri spremembo PII prek prvega in naslednji ingest prek drugega, skupne 429, vsote usage, canary webhook in zastoj DB. Preveri dashboard varnostne glave z dejanskim proxyjem. V self-host okolju ohrani `TRUST_RAILWAY_EDGE=false`; na Railway preveri, da zaupanja vredni proxy prepiše sprejete IP headerje. Objavo zadrži, če odprti kriteriji za izbrano topologijo niso potrjeni.
4. **Izdaja po odobritvi.** Enkrat izvedi migracijo. Najprej zaženi API canary ter preveri ingest, kvote in status DB. Nato usklajeno preklopi vse API replike na skupno shrambo, workerje in dashboard. Med preklopom na mešano različico limiterja ne pripisuj globalne garancije. Spremljaj HTTP napake, 429/503, p95/p99, DB povezave, zaklepe, čakalne vrste in Stripe obdelavo. SDK objava je ločen postopek.
5. **Rollback.** Vrni prej preverjene slike za API, workerje in dashboard. Additive tabelo pusti na mestu. Če predhodna različica ne uporablja skupnega limiterja ali deduplikacije Stripe, najprej omeji promet na en proces oziroma začasno zadrži Stripe dostavo do potrditve varnega ponovnega prevzema. Preveri stanje dogodkov, usage in outboxa. Podatkov ne povračaj z vzvratno migracijo.

## Zmogljivost in integriteta

Pred performance auditom (`29bb0e5f`) je bil v prejšnjem primerjalnem auditu p95 74,9 ms pri 120 zahtevah/s in 88.131 SQL stavkih. Po performance auditu (`3dcb6794`) je bilo v istem oknu 55,7 ms in 67.842 SQL stavkov, približno 26 % manjša p95 in 23 % manj stavkov. Pri ponujenih 190 zahtevah/s je stara različica zaključila 138,32 zahtev/s znotraj okna in imela 6.020 napak/odmetov; performance veja je dosegla 189,68 zahtev/s brez napak ali odmetov. To so zgodovinski rezultati primerljivih parov. Sedanja faza je merila par proti izhodišču hardeninga `d3458666` pri 150 zahtevah/s, zato iz obeh parov ne sledi en neposreden rezultat za trenutno revizijo proti prvotni.

### Sveži primerjalni krog

En krog 120 s na revizijo pri 150 zahtevah/s in istem kloniranem fixtureu s štirimi organizacijami in 51.170 začetnimi dogodki. Mešanica je bila 55 % paketov po deset dogodkov, 30 % neposrednih branj in 15 % strežniških zahtev dashboarda. Uporabljeni so lokalni PostgreSQL 16, workerji pripadajoče različice in simuliran webhook transport. Izhodišče `d3458666` uporablja obstoječi referenčni dashboard iz performance audita in procesni limiter. Integrirani kandidat uporablja svež dashboard, API `1.22.42` in projektni limiter PostgreSQL.

| Metrika | Izhodišče | Integrirani kandidat |
|---|---:|---:|
| Uspešno do konca okna/s | 149,975 | 149,983 |
| Uspešno po drenu / napake | 18.000 / 0 | 18.000 / 0 |
| p50 / p95 / p99 | 6,37 / 85,83 / 116,88 ms | 6,56 / 85,09 / 120,54 ms |
| p95 ingest / API branje / dashboard | 7,20 / 97,15 / 106,46 ms | 7,54 / 101,82 / 111,38 ms |
| SQL stavki | 506.420 | 516.426 |
| DB CPU, mediana | 3.824 ms/s | 3.826 ms/s |
| API CPU, mediana | 902 ms/s | 893 ms/s |
| API / dashboard vrhnji RSS | 336 / 572 MiB | 384 / 549 MiB |
| Odprte / aktivne DB povezave, maksimum | 41 / 9 | 40 / 11 |
| Največ čakajočih ali aktivnih webhook/Brief opravil | 8 / 1 | 7 / 1 |
| Dogodki / obračunane enote / dostavljeni webhooki | 99.000 / 99.000 / 825 | 99.000 / 99.000 / 825 |

Skupni SQL seštevek je zrasel za približno 2 %, kar je blizu enemu dodatnemu stavku na batch. Primerjava hkrati vključuje novejše odvisnosti, integracijo z mainom in nov dashboard, zato sprememb p99 ali RSS ni mogoče pripisati samo limiterju. Krog ne določa nove maksimalne stabilne prepustnosti.

### Končna lokalna validacija

Uspelo je 64 ciljnih API in sedem ciljnih dashboard testov. Med njimi so dejanski HTTP zahtevki na dva API procesa, PII zavrnitve in recovery, prekrivanje pravil za obvestila, arhiviranje tujih projektov/organizacij, Stripe izguba claima in poznejša dostava predhodne posodobitve že preklicane naročnine. Uspešni so TypeScript build API-ja in dashboarda, ciljni lint, CLI smoke štirih workerjev ter lokalna gradnja in pregled petih SDK tarballov. Benchmark je uporabljal svež dashboard kandidata. Referenčni dashboard je obstoječi standalone artefakt iz performance preverjanja.

## Začetna odločitev po Linux validaciji

**Zgodovinski NO-GO za prve slike.** [PR #1002](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/1002) cilja na `main`.

- Izolirani [Linux workflow](https://github.com/Telemetry-Tracker/telemetry-tracker/actions/runs/49021091485) je uspešno zgradil vse tri slike linux/amd64, preveril UID 1000, zagnal API, obe različici dashboarda in štiri workerje ter potrdil odsotnost sintetičnega dotenv označevalca v končnih plasteh. Containerji so uporabili ločeno interno mrežo in sintetični PostgreSQL. Objave slik in deploymenta ni bilo.
- Trivy je pri vseh treh slikah zavrnil kriterij High/Critical. API ima po kategorijah Debian in Node 25 + 83 najdb, od tega 1 + 3 Critical. Vsaka dashboard slika ima 44 + 37 najdb, od tega 6 + 2 Critical. To so najdbe po ciljih skena in se med slikami lahko ponavljajo. Pred izdajo preveri in odpravi prizadete komponente baznih slik ter npm runtime in znova izvedi image gate. Najdb ni dovoljeno izločiti brez utemeljene presoje.
- [CodeQL](https://github.com/Telemetry-Tracker/telemetry-tracker/actions/runs/49021091200) je uspel. Prvi [polni CI](https://github.com/Telemetry-Tracker/telemetry-tracker/actions/runs/49021091288) je padel na štirih zastarelih pričakovanjih za SQL release izraze in vpis Stripe deduplikacije brez affiliates. Vsa štiri popravljena pričakovanja so prestala ciljni lokalni tek. Za merge ostaja potreben uspešen polni CI popravljenega commita.
- Stripe `subscription.updated` osveži kanonično stanje pod zaklepom organizacije in veljavnega claima. Zapis in zaključek claima sta v isti transakciji. Zakasnela dostava ne prepiše stanja s starim snapshotom, ponovitev brez spremembe ne sproži novega obvestila, izgubljeni lastnik pa ne prebere ali zapiše stanja. Pri začasni napaki transakcija razveljavi spremembe. Uspelo je 14 ciljnih testov. Preizkus uporablja sintetični kanonični Stripe odgovor. Plačljiva produkcijska integracija ni bila klicana. [Stripe o vrstnem redu dogodkov](https://docs.stripe.com/webhooks#event-ordering).
- Produkcijski Railway ima eno konfigurirano API repliko in avtomatsko sledi `main`. PR okolja so izključena. Skupni predavtentikacijski ingress limiter zato ni kriterij za to enoreplikno izdajo. Ponovno ga ovrednoti pred dodajanjem druge replike ali regije.
- Zod 3 ostaja prizadet. Javni batch preveri največ 100 dogodkov pred validacijo elementov in zahteva ingest poverilnico. MCP je v produkciji omogočen, pred protokolnim validatorjem pa zahteva token, uveljavi kvoto in omeji telo na 16 KiB. Pri statičnem pregledu trenutnih javnih poti ni bila potrjena neomejena neavtenticirana validacija polj. To ne zapira advisoryja. Veljajo preostala avtorizirana tveganja in ločen kriterij image skena. [Zod advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5).
- Na namenski lokalni staging bazi je uspela additive migracija. Zaporedje prejšnji API → kandidat → prejšnji API je na isti novi shemi vrnilo tri uspešne odgovore ter zapisalo in obračunalo tri dogodke. Produkcijska konfiguracija in podatki niso bili spremenjeni. Pred izdajo odobri še kontroliran staging preizkus Stripe sandboxa in načrt izdaje. Odobritev za merge zdaj ni potrebna.

## Ponovna validacija PR #1002

- [Začetni deduplicirani inventar](docs/RELEASE_IMAGE_FINDINGS.tsv) vsebuje **130** kombinacij identifikatorja, komponente in namestitvene različice. V njem je 42 najdb za Debian, 87 za npm/Corepack/pnpm iz baznih slik in 1 za dejansko odvisnost aplikacije. Razvrstitev uporablja tudi poti paketov iz prvotnega Trivy poročila.
- Vse tri slike uporabljajo podprti Node 22 na Debianu 13. Končna stopnja kopira samo binarno datoteko Node iz graditelja, uporabi aktualne Debian popravke ter ohrani UID 1000, TLS in Prisma združljivost. npm, pnpm in Corepack ostanejo v graditelju. Scan še vedno preverja High in Critical ter skrivnosti.
- Edina najdba začetnega Trivy skena v aplikacijskem drevesu je bila `deepmerge-ts@7.1.5` v Prisma configu. Na isti Prisma različici je razrešena na 8.0.2. Uspeli so generiranje Prisma Clienta, API build in status migracij na sintetični bazi. Knjižnica je dosegljiva pri nalaganju lokalne konfiguracije Prisma CLI. Uporabniško JSON telo ne vstopa v to združevanje objektov. [CVE-2026-40345](https://github.com/advisories/GHSA-ggr8-5vv4-36mx).
- `pnpm audit --prod` ima še dve ugotovitvi. Zod 3 je High in dosegljiv na avtenticiranih validacijskih poteh, kjer veljajo omejitve teles in batcha. Združljiv popravek za Zod 3 ni objavljen; popolna odprava zahteva usklajeno migracijo shem in MCP združljivosti. Glob 7 je Moderate in je v React Native tooling poti, ki je ni v nobeni od treh strežniških slik. [Zod](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5), [glob](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g).
- **Stripe sandbox je uspel.** V samostojnem testnem računu smo potrdili `livemode=false` in uporabili ničelno ceno brez plačilne metode. Lokalni staging API je sprejel sedem podpisanih dostav štirih dogodkov, ki jih je ustvaril Stripe sandbox. Strogo kontrolirani vrstni red dostav je bil v preizkusu lokalno predvajan. Kanonično stanje je API prebral iz Stripe. Potrjeni so prehod PRO → BUSINESS, zakasnela posodobitev, podvojitve, ponovni prevzem izteklega claima (dva poskusa, status `processed`) in preklic na FREE. Stripe produkcija ni bila uporabljena.

Vmesni [preizkus Debian 13 slim](https://github.com/Telemetry-Tracker/telemetry-tracker/actions/runs/49040141090) je imel po 46 High in 0 Critical na vsaki sliki, vse v baznem OS. npm in skrivnosti so ostali brez najdb. Polni CI in CodeQL sta uspela. Ker vse tri slike še vedno padajo na istem pragu, kandidat prehaja na Debian 13 Distroless, ki odstrani runtime pripomočke brez aplikacijske uporabe. [Vsebina Distroless CC](https://github.com/GoogleContainerTools/distroless/blob/main/cc/README.md).

### Končni rezultat slik

| Slika | Začetni Trivy High / Critical | Debian 13 slim High / Critical | Distroless High / Critical |
|---|---:|---:|---:|
| API in workerji | 104 / 4 | 46 / 0 | 0 / 0 |
| Hosted dashboard | 73 / 8 | 46 / 0 | 0 / 0 |
| Self-hosted dashboard | 73 / 8 | 46 / 0 | 0 / 0 |

Začetni stolpec prikazuje celoten Trivy seštevek po sliki pred deduplikacijo. Vmesnih 46 najdb na sliko izhaja iz osnovnih paketov, med drugim util-linux, SQLite, systemd, ncurses, Perl in libacl. HTTP handlerji ne izvajajo teh sistemskih pripomočkov ali odpirajo SQLite baz. Odstranjeni so bili z uporabo podprte minimalne baze ob ohranitvi ABI Debian 13, Node 22 in UID 1000. Končni sken ni našel High, Critical ali skrivnosti v nobeni sliki. Prag in skenerja ostajata enaka. [Začetni sken](https://github.com/Telemetry-Tracker/telemetry-tracker/actions/runs/49021091485) · [Končni Linux build, smoke in sken](https://github.com/Telemetry-Tracker/telemetry-tracker/actions/runs/49040881351).

Polni CI s testi, gradnjo in preverjanjem artefaktov ter CodeQL sta uspela na preverjenem kandidatu `b83fdec2`. Docker runtime na sintetičnem PostgreSQL je potrdil migracijo in status sheme, API, obe obliki dashboarda ter štiri workerje. Railway uporablja Dockerfile privzete zagone oziroma neposredne ukaze `node`, ki jih končne slike podpirajo. Iz slike je odstranjen tudi interaktivni shell. [Polni CI](https://github.com/Telemetry-Tracker/telemetry-tracker/actions/runs/49040881382) · [CodeQL](https://github.com/Telemetry-Tracker/telemetry-tracker/actions/runs/49040881365).

**Zgodovinski GO za enoreplikni kandidat PR #1002.** Takrat sta ostali dve opozorili iz registra npm. Pri Zod še velja omejitev vhodov in avtentikacija; glob 7 ostaja v tooling poti React Native. Obstoječi vrstni red migracije in rollbacka ostaja veljaven. Railway sledi `main`. Posamične zgodovinske kontrole niso več ovira za trenutno izdajo; pogoji za večreplikno širitev ostanejo ločeni.

## Zaprtje opozoril Zod 3 in glob 7 · 13. december 2026

[PR #1008](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/1008) je bil po uspešnem [CI](https://github.com/Telemetry-Tracker/telemetry-tracker/actions/runs/49095369898) in [Linux validaciji](https://github.com/Telemetry-Tracker/telemetry-tracker/actions/runs/49095369847) združen v `main` in objavljen na Railwayu kot `03e12de2`. Rezultati prejšnjih kandidatov zgoraj so zgodovinski.

- **[#1003](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/1003), High, odpravljeno.** API in dashboard uporabljata Zod 4.6.7. Obstoječi MCP SDK podpira Zod 4. Oblike UUID-jev, časovnih žigov UTC in podatkov SDK-ja ostanejo združljive. [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5)
- **[#1004](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/1004), Moderate, odpravljeno.** Odstranjena je neuporabljena deklaracija peer odvisnosti, ki je v tem repozitoriju samodejno nameščala React Native in dve poti do glob 7. Preostali glob v drevesu je 14.0.6. [GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g)
- `pnpm audit` in `pnpm audit --prod` sta se spremenila z 1 High in 1 Moderate na 0. [Ponovljeni Trivy pregled](https://github.com/Telemetry-Tracker/telemetry-tracker/actions/runs/49095369847) je pri API, hosted dashboard in self-hosted dashboard slikah zaznal po 0 High, 0 Critical in 0 skrivnosti.
- Izolirani produkcijski preizkus je potrdil API, prijavljen Overview, MCP `tools/list` in `list_projects`, zajem dogodkov z objavljenimi Core 1.5.3, Node 1.4.2 in React Native 1.3.2, zajem strežniške napake z Next.js 1.3.3 ter nalaganje source mapa z Vite pluginom 1.1.0. Testna ključa sta preklicana, testni projekt in organizacija arhivirana. SDK izdaja ni bila izvedena.
