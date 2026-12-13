# Popravki uporabniških poti in obrazcev

Izhodišče je inventar 43 poti iz [UX_AUDIT.md](UX_AUDIT.md). Oznake TT-QA so iz neodvisnega pregleda. Vsaka oznaka ima svojo vrstico, skupne ugotovitve pa si delijo popravek.

| Ugotovitev | Status in izvedba | Preverjanje |
|---|---|---|
| UX-01 | Popravljeno. Telegram in drugi delivery obrazci dovolijo poskus oddaje ob manjkajočih vrednostih. Telegram pokaže trajni primer URL-ja in Chat ID-ja, napako ob polju ter fokus. Vnos ostane po zavrnitvi. | Chromium, namizno in iPhone 13. Prazen in neveljaven Chat ID, fokus, ohranjen vnos, uspešna konfiguracija. |
| UX-02 | Popravljeno. Ustvarjanje projekta pokaže omejitev paketa ali manjkajočo pravico, ohrani osnutek in potrdi uspeh. | OWNER v Chromiumu. Omejitev FREE, simuliran HTTP 503, prikaz obeh napak, ohranjen vnos in prvi projekt v onboardingu. |
| UX-03 | Popravljeno skupaj s TT-QA-06. Čarovnik uporablja javni ingest URL namestitve. Pri manjkajoči konfiguraciji poda nadomestni naslov z navodilom. | Mobilni Connect wizard do prvega dogodka tudi na končni self-hosted Docker sliki. Regresijski testi za predoglede vseh osmih frameworkov. |
| UX-04 | Popravljeno. Čarovnik uporabi obstoječo pravico za registracijo aplikacij in ključev. VIEWER dobi razlago in še vedno vidi navodila. | OWNER v onboardingu. Mobilni EDITOR vidi Continue. VIEWER dobi napotilo, View setup pa odpre navodila brez osvežitve na obeh širinah. |
| UX-05 | Popravljeno. Check-ins prikazuje meje in primere ob polju, označi neveljaven interval, cron ali časovno cono, razloči neuspeh in uspeh. API dodaja identifikator polja za neveljavne urnike ali destinacije. | Brskalnik in regresijski test. Neveljaven IANA vnos in decimalni interval označita ustrezno polje. Preklop v obe smeri prezre skriti neveljavni osnutek; oddaja uporablja samo aktivni urnik. Potrjeno na obeh širinah in z regresijskima testoma. |
| UX-06 | Popravljeno. Preklic MCP tokena imenuje token in zahteva potrditev. Ob uspehu je prikazano obvestilo. | Lokalni Chromium. Ustvarjanje tokena, zavrnitev potrditve in potrjen preklic. Regresija preveri, da zavrnitev ne pokliče strežniške akcije. |
| UX-07 | Popravljeno. Neskladni gesli se označita ob potrditvi, krajše geslo ob novem geslu. Odgovor o rezultatu ostane v razdelku. | Lokalni Chromium. Neskladni gesli fokusirata potrditev. Napačno trenutno geslo dobi napako in fokus ob trenutnem geslu, popravek pa uspe na obeh širinah. |
| UX-08 | Popravljeno. Obnova gesla poveže napako z e-poštnim poljem in fokusom. Odziv za veljaven naslov ostane generičen. | Lokalni Chromium. Neveljavna vrednost in generičen uspeh za sintetični naslov. |
| UX-09 | Popravljeno. Agent access prikaže različne naslednje korake za manjkajočo pravico, izklopljen MCP, sejo in začasno napako. | Mobilni VIEWER z omogočenim MCP potrdi sporočilo 403. Ostale različice odgovora so pregledane po kodi. |
| TT-QA-01 | Popravljeno. Novice ostanejo neoznačene. API sprejme privolitev samo ob izrecnem `true`. | Tipkovnica in neuspešna oddaja na obeh širinah. Lokalni API zahtevek brez parametra in preverjen zapis v PostgreSQL. |
| TT-QA-02 | Popravljeno. Applications, Events in Destinations pojasnijo predpogoje, ponujajo povezave in osvežitev dogodkov ob ohranjenem osnutku. | Mobilni Chromium od praznega projekta prek prvega lokalnega dogodka do shranjenega Telegram pravila. |
| TT-QA-03 | Uveden na ciljnih obrazcih in razširjen na nastavitvene in founder obrazce. Preostala dokazna pokritost je navedena spodaj. Nadgrajeni skupni `Field`, `AuthField`, `FormFeedback` in varovalka oddaje. Projektni obrazec pokaže normaliziran slug in konflikt, Check-ins trajno pokaže meje, Telegram uporablja skupni vzorec. | Chromium in ciljni regresijski testi. Podvojen slug, obvezno polje, povezava ARIA, fokus, ohranjen vnos, pending, ponovna in dvojna oddaja. Glej pokritost dodatnih obrazcev. |
| TT-QA-04 | Popravljeno. Pasica in obvestilo o zavrnitvi sta v toku strani. Klik na Cookie settings fokusira ponovno odprto izbiro. | Chromium, namizno in iPhone 13. CTA na ceniku z odprto pasico, Enter, Reject in dosegljivo dejanje registracije po zavrnitvi. |
| TT-QA-05 | Popravljeno. Seznam loči vse pojavitve od zadnjega dogodka. Uporablja obstoječi raw endpoint, ohrani filtre in omogoča praznjenje filtrov. | Lokalni Chromium. Dve lokalno ingestirani pojavitvi, obe pod isti povezavi, ohranjen filter aplikacije. Izvoz in razčlenitev ostajata v obstoječem backlogu. |
| TT-QA-06 | Popravljeno skupaj z UX-03. Isti javni naslov v `.env` in primerih kode. | Testi predlog in končna self-hosted Docker slika. Preverjen javni URL iz Compose ter dejanski ingest in zaznava dogodka. |
| TT-QA-07 | Popravljeno. Iskanje v dokumentaciji pove, ko ni zadetkov, omogoča čiščenje in poišče Alerts po izrazu Telegram. | Chromium. Neznan izraz, Clear in Telegram zadetek. |

## Pokritost preostalih obrazcev

- **Skupni vzorec.** Polja z znanimi zahtevami prikažejo obveznost ali neobveznost. Trajni namigi in napake se vežejo na ID polja. Pri lastni validaciji se fokus premakne na prvo neveljavno polje. Dvojno oddajo prepreči sinhrona varovalka pred prvim čakanjem. FormFeedback označi uspeh kot status in zavrnitev kot alert. Vnos se čisti po uspehu.
- **Razširjena uporaba.** Skupni vzorec uporabljajo ustvarjanje organizacije ter projekta, preimenovanje projekta, Team vabila, obrazec za API ključ, MCP tokeni, Check-ins, delivery, custom alert pravila, menjava in obnova gesla ter javni kontakt, naročanje na novice in affiliate enrollment. Prijava in registracija uporabljata skupni avtentikacijski vzorec. Nadgradnja skupnega Field pokrije tudi obstoječe kontrole na profilu, preferencah, obvestilih, PII in affiliate nastavitvah, kadar te uporabljajo neposredni vnos.
- **Nadaljevanje PR #1010.** Skupni rezultat oddaje in varovanje pred podvojitvijo sta uporabljena tudi za shranjevanje dashboard, notification, Labs in profilnih nastavitev, avatarje, preimenovanje in arhiviranje organizacije, alert in PII nastavitve, billing dejanja ter founder obrazce. Datumski filter ohrani neveljavni vnos, pokaže napako in fokus ter dovoli ponovni poskus. Skupni popover omogoči pomik do akcij na majhnem zaslonu.
- **Preostale interakcije.** Pri kontrolah filtrov, iskanja in preklopov brez zapisa so merila drugačna od obrazca za ustvarjanje. Prazen poizvedbeni filter je veljaven. Prikaz vseh kombinacij praznih stanj, modala, vlog in API odzivov na vseh 43 poteh ostaja neizčrpno preverjen. Podrobnejši status je spodaj.
- **Zunanji scenariji.** Dejanska dostava Telegrama, webhookov in e-pošte, ponastavitev iz dejanskega e-sporočila, Stripe Checkout/Portal, nakazilo affiliate partnerju, Safari/VoiceOver in fizične mobilne naprave niso del lokalne potrditve. Founder vloga, API konfiguracija in shranjevanje affiliate podatkov so izvedljivi lokalno s sintetično nastavitvijo brez uporabe Stripe plačil.

## Izvedeni ciljni testi

- Dashboard Vitest, 29 testov v šestih datotekah. API Vitest, 53 testov v treh datotekah z omogočeno lokalno MCP DB integracijo.
- Chromium pri 1440 × 900 in z emulacijo iPhone 13. Sintetični računi OWNER, EDITOR in VIEWER. Lokalna PostgreSQL baza, API in dashboard, selektivna napaka 503 prek lokalnega proxyja. Skupni brskalniški preizkus onboardinga vključuje nadaljevanje po odjavi, prijavi in sintetični ponastavitvi gesla.
- Na mobilni širini so bili dodatno izvedeni preimenovanje projekta (zavrnitev in uspeh), zapis API ključa in vabilo člana (zavrnitev in pridobitev testne povezave).
- Na mobilni širini sta bila pri Contact in Product updates potrjena ohranitev vnosa in fokus na prvo neveljavno polje. Test je našel tudi dvojni ID pri kontaktu in naročanju na novice, ki ga je odpravil edinstveni ID naročniškega polja.
- Ponovni ogled 39 statičnih poti na namizju in izbranih kontekstov na mobilni širini. Billing in Integrations sta se po dveh lokalnih prekinitvah povezave prikazala ob zaporedni ponovitvi.
- Različni PostgreSQL ključi in cilji v testu so namenjeni izključno lokalni konfiguraciji. Zunanji kanali in plačilne storitve niso bili poklicani.

## Nadaljevanje na PR #1010

| Površina iz inventarja | Dejansko preverjena oddaja | Preostala pokritost |
|---|---|---|
| Organizacija in projekti | Preimenovanje z belino vrne vezano napako in fokus, veljavno ime uspe. Arhiviranje projekta preklicano in potrjeno, rezultat preverjen v lokalni bazi. Predhodni testi ustvarjanja pokrivajo omejitev paketa, podvojen slug in 503. | Arhiviranje celotne organizacije in vse kombinacije vlog niso ponovljene v brskalniku. |
| Profile in avatar | Mobilno shranjevanje imena, zavrnjen neveljaven PNG, uspešen prenos veljavnega PNG in odstranitev. | Dodatni tipi in mejne velikosti niso preizkušeni v brskalniku. |
| Preferences, Notifications in Labs | Mobilni uspešni zapisi vseh treh. Pri Preferences je simulirani 503 pustil izbiro v obrazcu, popravljeni transport pa je ob ponovitvi uspešno shranil isto vrednost. | Kombinacije vseh preklopov, časovnih pasov in kategorij obvestil niso izčrpno preverjene. |
| Alerts in PII | Neveljaven e-naslov ohrani osnutek in dobi fokus. Popravljen naslov se shrani. PII zavrne simulirani 503, ohrani deny-key in ga ob ponovitvi uspešno shrani. Dosedanji scenariji Telegram in pravil so navedeni v matriki zgoraj. | Zunanje dostave za ponudnike so ločene. |
| Billing | LASTNIK vidi trajno napako Checkout akcije, ko lokalna Stripe konfiguracija manjka. | Uspešno preusmerjanje in stanje naročnine zahtevata Stripe sandbox. |
| Affiliate administracija | Lokalni founder odda prazno ime, napačen email in neveljavno kodo, preveri fokus in nato uspešno ustvari partnerja. | Referral hold je bil po obveznem razlogu uspešno razrešen v brskalniku (HTTP 200 in preverjen zapis v bazi). Ročno evidentiranje izplačila je pokrito v lokalnih API integracijskih testih, brskalniška oddaja ostaja odprta. |
| Datumski filter | Izbirnik prikaže manjkajoč ali obrnjen datumski interval in obdrži vnos. Na končni self-hosted sliki je mobilni Chromium po popravku dosegel Apply, ohranil obrnjen interval in uspešno oddal popravljenega. | Matrika ne potrjuje vseh kombinacij filtrov in bližnjic na vseh seznamih. |

Dashboard Vitest za nadaljevanje je izvedel 46 testov v osmih datotekah. Affiliate API integracija je izvedla 38 testov z lokalno bazo in mockom Stripe. Vključuje regresijo za ohranjanje izbire po napaki in ponovno oddajo.

### Končna self-hosted slika

Zgrajena sta bila dejanska Linux/ARM64 API in dashboard runner iz repozitorijskih Dockerfile-ov. Izolirani Compose projekt je zagnal PostgreSQL, API, dashboard in evaluator. API je uspešno uporabil vseh 62 migracij. API, dashboard in evaluator so tekli z UID 1000. Healthchecka API-ja in dashboarda sta uspela. Mobilni Chromium je v kontejnerjih izvedel registracijo, prvo organizacijo, projekt, Connect, ustvarjanje ključa in prvi dogodek prek javnega URL-ja lastne namestitve. Evaluator je opravil prvi cikel brez zunanjega pošiljanja.


## Ponovitev po neodvisnem Tačkovem pregledu

Tačkov prvi preizkus je na obeh širinah potrdil 14 od 16 ugotovitev in podal priporočilo NO-GO. Spodaj je ciljni interni ponovni preizkus petih konkretnih težav iz pregleda. Izveden je bil v Chromiumu pri 1440 × 900 in z emulacijo iPhone 13, z lokalnim dashboardom, API-jem in sintetičnimi podatki.

| Površina | Rezultat na obeh širinah |
|---|---|
| Connect kot VIEWER (UX-04) | Klik View setup takoj pokaže navodila za obstoječo aplikacijo. |
| Check-ins (UX-05, TT-QA-03) | Vrednost 300.5 ostane v polju. Ob polju je sporočilo, da so dovoljene cele sekunde, in polje dobi fokus. |
| Check-ins (UX-05, TT-QA-03) | Interval → Cron uspe s skritim decimalnim intervalom. Cron → Interval uspe s skritima napačnima cron izrazom in časovno cono. Regresijska testa preverita tudi odsotnost neaktivnih polj v zahtevku. |
| Menjava gesla (UX-07, TT-QA-03) | Napačno trenutno geslo ostane v polju, ki dobi vezano napako in fokus. Ponovna oddaja s pravilnim trenutnim geslom uspe. |
| Navigacija | Dolgo ime in naslov ostaneta znotraj menija. Na mobilni širini skrit stranski meni po zaprtju ne sega na stran in njegov uporabniški gumb ni viden. |

Ciljni Vitest je opravil 22 testov v treh datotekah. Rezultati veljajo za navedeni interni ponovni preizkus. Tačkova neodvisna ponovitev na tej reviziji in zunanji scenariji iz matrike ostajajo odprti.

## Zaključek audita in produkcijska izdaja

Tačko je na commitu `7a7fbf6e` neodvisno ponovil vseh pet popravkov na namizni in mobilni širini. Vsi so uspeli, končno priporočilo je bilo **GO**. [PR #1010](https://github.com/Telemetry-Tracker/telemetry-tracker/pull/1010)

GitHub CI, CodeQL, pregled in Linux validacija slik so bili uspešni pred združitvijo. PR je bil 13. decembra 2026 ob 23.28 po času Europe/Ljubljana združen v `main` kot `59c33000`. [GitHub CI](https://github.com/Telemetry-Tracker/telemetry-tracker/actions/runs/49171162991) · [Linux validacija](https://github.com/Telemetry-Tracker/telemetry-tracker/actions/runs/49171162964)

Neodvisno preverjanje je pustilo eno neblokirajočo težavo. Escape zapre uporabniški meni, fokus pa se ne vrne na njegov gumb. [Backlog #1011](https://github.com/Telemetry-Tracker/telemetry-tracker/issues/1011)

Railway je na `59c33000` uspešno objavil API, dashboard, alert-webhook-worker in oba cron servisa. Produkcijski API poroča različico `1.22.42`, zdravo bazo in zdrav evaluator. Pri zagonu je Prisma našla 62 migracij, brez čakajočih migracij.

Produkcijski smoke s sintetičnim računom je potrdil registracijo, ponovno prijavo in nadaljevanje onboardinga do organizacije, projekta in ključa. Že objavljeni Core SDK je zapisal prvi dogodek, čarovnik ga je zaznal in Overview se je odprl. Mobilni Chromium je potrdil View setup brez osvežitve, napako in fokus ob decimalnem intervalu v Check-ins ter napako in fokus ob napačnem trenutnem geslu. Po preizkusu je bil testni ključ preklican, projekt in organizacija arhivirana, seja pa odjavljena.

**UX audit zaključen.** Omejitve pokritosti iz matrike veljajo tudi po produkcijskem smoke testu.
