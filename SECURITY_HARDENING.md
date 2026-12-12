# Telemetry Tracker — security hardening

Veja `audit/security`, izhodišče `d3458666`. Spremembe in ohranjene omejitve po sklopih so v [SECURITY_AUDIT.md](SECURITY_AUDIT.md). Preizkusi uporabljajo lokalne procese, namenski PostgreSQL in sintetične podatke.

| Sklop | Rezultat | Preostalo |
|---|---|---|
| A-09 PII | Neveljavna, manjkajoča ali nedosegljiva politika ustavi zapis s HTTP 503 in `Retry-After: 5`. Obstoječi SDK-ji ne sprožijo samodejne ponovitve. | Lokalne invalidacije ne prečkajo procesov. Svežina na drugi repliki je omejena na 60 s. |
| A-04 Avtorizacija | Popis 125 literalnih registracij, pregled skupnih guardov in ciljni DB testi RBAC, branja, MCP in ingest poverilnic. | Popolna dinamična matrika kombinacij vlog in stanj, pravice do izvozov in izbris vseh vrst podatkov. |
| A-12 Stripe | Claim, deduplikacija in ponovni prevzem delujejo ob izključenih affiliates. Podvojen končan dogodek prejme 200, hkratna obdelava 409 z `Retry-After`. | End-to-end atomarnost zunanjih učinkov, naročniško stanje pri dogodkih različnih ID-jev iz napačnega vrstnega reda. |
| A-07 Omejevanje zahtev | MCP že ima skupne PostgreSQL buckete. Splošni in ingest limiter sta procesna. Pregledani sta ingress in DB možnost. | Izoliran večreplikni staging ali skupni ingress in njegova meritev. |
| A-08 SDK | 4 aktivni batchi, 32 čakajočih batchov, največ 1.000 čakajočih dogodkov, 16 neposrednih zahtev in 15 s do aborta. Presežek je zavrnjen z opozorilom. | Dolgotrajno delovanje v vseh SDK runtime okoljih ter custom fetch, ki ignorira signal. |
| A-15 Supply chain | Fastify 5.12.9, Next 15.5.29 in združljive tranzitivne posodobitve. `pnpm audit --prod` 28 → 3, Critical 1 → 0. Akcije so pripete na commit. | Zod 3 in deepmerge-ts 7 (High), glob 7 v React Native tooling (Moderate). Preverjanje vseh končnih tarballov in Linux slik. |
| Preostale kontrole | Dodana osnovna CSP na dashboardu in varno serializiranje JSON-LD. | Strožja politika CSP za skripte, končni proxy trust/egress, end-to-end retention in meritev obnovitve z dejansko pošto. |
| Docker | Statična pravila za Docker kontekst in uporabnika ter sintetični Compose parser. | Linux build, UID, zagoni in pregled plasti zahtevajo dosegljiv Docker daemon. |

### Supply chain

[CycloneDX SBOM](SECURITY_SBOM.cdx.json) vključuje 1.136 paketov iz pnpm lockfila in integritetne zgoščene vrednosti, kjer so navedene. Gre za inventar workspace rešitve odvisnosti. Docker paketi in graf dejanskih runtime odvisnosti niso vključeni. `npm pack --dry-run --ignore-scripts` je preveril sezname datotek vseh petih SDK-jev. Vite plugin v delovnem drevesu nima zgrajenega `dist`. Pregled po imenih ni pokazal dotenv datotek ali datotek s pripono ključev. Noben paket ni bil objavljen. [Fastify security advisories](https://github.com/fastify/fastify/security/advisories), [Next advisory](https://github.com/advisories/GHSA-pc58-hwjq-p385).

### Vzdrževana lokalna obremenitev

Za vsako revizijo je tekel en krog 120 s pri ponujenih 150 zahtevah/s na dveh kopijah istega sintetičnega fixturea s štirimi organizacijami in 51.170 začetnimi dogodki. Mešanica je imela 55 % batch ingesta, 30 % neposrednih API branj in 15 % dashboard zahtev. Oba kroga sta uporabila isti obstoječi standalone dashboard iz performance audita, vsakič API in workerje pripadajoče revizije. Webhook transport je simuliral odgovor 204 po 75 ms. V čakalno vrsto Brief so prihajala sintetična opravila s pretečenim rokom. Obe primerjavi sta izolirani od zunanjih ponudnikov.

| Metrika | Pred | Po |
|---|---:|---:|
| Zaključene v 120 s | 17.997 | 17.997 |
| Uspešne vse po drenu | 18.000/18.000 | 18.000/18.000 |
| p50/p95/p99 vseh | 6,61 / 95,34 / 173,26 ms | 6,56 / 94,75 / 171,33 ms |
| p95 ingest / API branje / dashboard | 8,19 / 118,63 / 150,65 ms | 7,86 / 114,51 / 146,04 ms |
| CPU API, mediana | 912 ms/s | 906 ms/s |
| CPU PostgreSQL, mediana | 3.980 ms/s | 3.850 ms/s |
| Vrhnji RSS API / dashboard / webhook | 363 / 557 / 93 MiB | 334 / 512 / 93 MiB |
| Odprte / aktivne DB povezave, maksimum | 40 / 22 | 40 / 18 |
| SQL stavki | 505.640 | 506.075 |
| Največ čakajočih ali aktivnih webhook/Brief opravil | 8 / 1 | 8 / 1 |
| Sprejeti batchi / zapisani dogodki / obračunane enote | 9.900 / 99.000 / 99.000 | 9.900 / 99.000 / 99.000 |
| Uspešno dostavljeni webhooki | 825 / 825 | 825 / 825 |

Dosežena prepustnost v oknu je bila v obeh krogih 149,975 zahtev/s. Ta dva kroga ne kažeta regresije pri izbranem bremenu. Meritvi ne določata nove zgornje meje kapacitete, delovanja Linux slik ali učinka novega Next dashboarda in skupnega limiterja na zmogljivost.

### Ciljne regresije

Uspešnih je 230 različnih ciljnih testov. API 176, dashboard 17, Core SDK 29, Node SDK 6 in statični Docker konfiguraciji 2. Uspeli so API build, dashboard TypeScript, ciljni lint in Compose parser. Lokalni Next HTTP preizkus je na relevantnih poteh prejel `Referrer-Policy: no-referrer` in dashboard CSP. Testi dejanskih ingest handlerjev ob napačnem pravilniku potrdijo 503 pri event, batch, error in session, enake števce zapisov in enot ter uspešno obnovitev.

Trije sveži procesi na revizijo z 10.000 dogodki in blokiranim transportom so dali mediano 9.996 → 32 čakajočih dogodkov in prirast heap po prisilnem GC 5.403.520 → 69.856 B. V vzorcu je bilo skupno pet aktivnih zahtev (štirje batchi in zagon seje). Test s signalom je potrdil tudi odtekanje vrste po timeoutih. Ob zasičenju se novi dogodki zavrnejo z omejeno pogostim opozorilom.

Pri 50 parih reset zahtev brez povezave s ponudnikom je bil po popravku p50 0,79 ms za obstoječ račun in 0,35 ms za manjkajoč račun, p95 pa 0,99 oziroma 0,50 ms. HTTP odgovora sta identična. Popravek A-16 prepreči izpis reset poverilnice in naslova v razvojni fallback log. Pri že dosegljivi napačno konfigurirani namestitvi bi dostop do teh logov omogočil uporabo tam izpisane poverilnice pred potekom. Časovna razlika A-03 ostaja. Zunanji poštni promet ni bil del testa.

### Production readiness checklist

- [x] Blokada zapisov, meteringa in prehoda na privzeta pravila ob nedosegljivi projektni PII politiki.
- [x] Stripe claim neodvisen od affiliates in ciljne regresije ponovitve in prevzema.
- [x] Omejen SDK backlog in časovno omejen transport v standardnem Fetch runtime.
- [x] Ciljne varnostne posodobitve, SBOM, pripete GitHub Actions reference in pregled SDK pack seznamov.
- [x] Lokalna validacija osnovnih dashboard varnostnih glav, redirect helperja, egress in proxy kontrol ter retention regresij.
- [x] Dva vzdrževana lokalna mešana kroga, z ujemanjem dogodkov, obračuna in webhook dostav.
- [ ] Potrdi medreplikno svežino PII in uvedi skupno omejevanje splošnih/ingest zahtev v izolirani topologiji.
- [ ] Dopolni dinamično matriko pravic in preveri življenjski cikel izvozov, hard delete, retention in egress v dejanski topologiji.
- [ ] Izmeri reset timing z izolirano pošto in potrdi strategijo za časovno izenačevanje. Preveri strožji CSP za skripte.
- [ ] Obravnavaj tri preostale produkcijske advisories, preveri končne pakete vseh SDK-jev in SBOM slik.
- [ ] Z delujočim Docker pogonom zgradi in zaženi Linux slike, preveri UID, opcijske workerje in dejanske plasti. Lokalni Docker Desktop in privzeti socket sta zavrnila povezavo zaradi manjkajoče vtičnice.
- [ ] Na ciljni topologiji potrdi končni dashboard, webhook zunanje učinke in obnašanje pri izgubi lastništva obdelave.

Produkcijska pripravljenost ostaja nepotrjena. Spremembe in meritve so lokalne.
