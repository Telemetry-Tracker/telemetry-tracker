# Popravki uporabniških poti in obrazcev

Izhodišče je inventar 43 poti iz [UX_AUDIT.md](UX_AUDIT.md). Oznake TT-QA so iz neodvisnega pregleda. Vsaka oznaka ima svojo vrstico, skupne ugotovitve pa si delijo popravek.

| Ugotovitev | Status in izvedba | Preverjanje |
|---|---|---|
| UX-01 | Popravljeno. Telegram in drugi delivery obrazci dovolijo poskus oddaje ob manjkajočih vrednostih. Telegram pokaže trajni primer URL-ja in Chat ID-ja, napako ob polju ter fokus. Vnos ostane po zavrnitvi. | Chromium, namizno in iPhone 13. Prazen in neveljaven Chat ID, fokus, ohranjen vnos, uspešna konfiguracija. |
| UX-02 | Popravljeno. Ustvarjanje projekta pokaže omejitev paketa ali manjkajočo pravico, ohrani osnutek in potrdi uspeh. | OWNER v Chromiumu. Omejitev FREE, simuliran HTTP 503, prikaz obeh napak, ohranjen vnos in prvi projekt v onboardingu. |
| UX-03 | Popravljeno skupaj s TT-QA-06. Čarovnik uporablja javni ingest URL namestitve. Pri manjkajoči konfiguraciji poda nadomestni naslov z navodilom. | Lokalni mobilni Connect wizard do prvega SDK dogodka. Regresijski testi za predoglede vseh osmih frameworkov. |
| UX-04 | Popravljeno. Čarovnik uporabi obstoječo pravico za registracijo aplikacij in ključev. VIEWER dobi razlago in še vedno vidi navodila. | OWNER v onboardingu. Mobilni EDITOR vidi Continue, VIEWER dobi napotilo. |
| UX-05 | Popravljeno. Check-ins prikazuje meje in primere ob polju, označi neveljaven interval, cron ali časovno cono, razloči neuspeh in uspeh. API dodaja identifikator polja za neveljavne urnike ali destinacije. | Brskalnik in regresijski test. Neveljaven IANA vnos ostane fokusiran, popravljena vrednost Europe/Ljubljana uspešno shrani monitor. |
| UX-06 | Popravljeno. Preklic MCP tokena imenuje token in zahteva potrditev. Ob uspehu je prikazano obvestilo. | Lokalni Chromium. Ustvarjanje tokena, zavrnitev potrditve in potrjen preklic. Regresija preveri, da zavrnitev ne pokliče strežniške akcije. |
| UX-07 | Popravljeno. Neskladni gesli se označita ob potrditvi, krajše geslo ob novem geslu. Odgovor o rezultatu ostane v razdelku. | Lokalni Chromium. Neskladni gesli in fokus potrditve. |
| UX-08 | Popravljeno. Obnova gesla poveže napako z e-poštnim poljem in fokusom. Odziv za veljaven naslov ostane generičen. | Lokalni Chromium. Neveljavna vrednost in generičen uspeh za sintetični naslov. |
| UX-09 | Popravljeno. Agent access prikaže različne naslednje korake za manjkajočo pravico, izklopljen MCP, sejo in začasno napako. | Mobilni VIEWER z omogočenim MCP potrdi sporočilo 403. Ostale različice odgovora so pregledane po kodi. |
| TT-QA-01 | Popravljeno. Novice ostanejo neoznačene. API sprejme privolitev samo ob izrecnem `true`. | Tipkovnica in neuspešna oddaja na obeh širinah. Lokalni API zahtevek brez parametra in preverjen zapis v PostgreSQL. |
| TT-QA-02 | Popravljeno. Applications, Events in Destinations pojasnijo predpogoje, ponujajo povezave in osvežitev dogodkov ob ohranjenem osnutku. | Mobilni Chromium od praznega projekta prek prvega lokalnega dogodka do shranjenega Telegram pravila. |
| TT-QA-03 | Uveden na pregledanih ciljnih obrazcih. Preostala uvedba in pokritost sta navedeni spodaj. Nadgrajeni skupni `Field`, `AuthField`, `FormFeedback` in varovalka oddaje. Projektni obrazec pokaže normaliziran slug in konflikt, Check-ins trajno pokaže meje, Telegram uporablja skupni vzorec. | Chromium in ciljni regresijski testi. Podvojen slug, obvezno polje, povezava ARIA, fokus, ohranjen vnos, pending, ponovna in dvojna oddaja. Glej pokritost dodatnih obrazcev. |
| TT-QA-04 | Popravljeno. Pasica in obvestilo o zavrnitvi sta v toku strani. Klik na Cookie settings fokusira ponovno odprto izbiro. | Chromium, namizno in iPhone 13. CTA na ceniku z odprto pasico, Enter, Reject in dosegljivo dejanje registracije po zavrnitvi. |
| TT-QA-05 | Popravljeno. Seznam loči vse pojavitve od zadnjega dogodka. Uporablja obstoječi raw endpoint, ohrani filtre in omogoča praznjenje filtrov. | Lokalni Chromium. Dve lokalno ingestirani pojavitvi, obe pod isti povezavi, ohranjen filter aplikacije. Izvoz in razčlenitev ostajata v obstoječem backlogu. |
| TT-QA-06 | Popravljeno skupaj z UX-03. Isti javni naslov v `.env` in primerih kode. | Testi predlog, lokalni čarovnik s konfiguriranim javnim URL-jem in delujoč ingest. |
| TT-QA-07 | Popravljeno. Iskanje v dokumentaciji pove, ko ni zadetkov, omogoča čiščenje in poišče Alerts po izrazu Telegram. | Chromium. Neznan izraz, Clear in Telegram zadetek. |

## Pokritost preostalih obrazcev

- **Skupni vzorec.** Polja z znanimi zahtevami prikažejo obveznost ali neobveznost. Trajni namigi in napake se vežejo na ID polja. Pri lastni validaciji se fokus premakne na prvo neveljavno polje. Dvojno oddajo prepreči sinhrona varovalka pred prvim čakanjem. FormFeedback označi uspeh kot status in zavrnitev kot alert. Vnos se čisti po uspehu.
- **Razširjena uporaba.** Skupni vzorec uporabljajo ustvarjanje organizacije ter projekta, preimenovanje projekta, Team vabila, obrazec za API ključ, MCP tokeni, Check-ins, delivery, custom alert pravila, menjava in obnova gesla ter javni kontakt, naročanje na novice in affiliate enrollment. Prijava in registracija uporabljata skupni avtentikacijski vzorec. Nadgradnja skupnega Field pokrije tudi obstoječe kontrole na profilu, preferencah, obvestilih, PII in affiliate nastavitvah, kadar te uporabljajo neposredni vnos.
- **Preostanek popisa.** Ogled poti potrjuje navigacijo in prikaz prvega zaslona. Starejši obrazci in akcije, ki še uporabljajo lokalne vzorce (med drugim affiliate administracija, preimenovanje organizacije in arhiviranje, billing, labs, filtri in modali), ohranijo svoje pogodbe. Za affiliate administracijo so bile dodatno označene zahteve in pojasnjeni razlogi za onemogočeno oddajo, brez dinamičnega preizkusa founder akcij. Za ostale lokalne vzorce ni potrjena popolna enotnost validacije, fokusa in povratnih informacij.
- **Področja brez dinamične potrditve.** Dejanska dostava Telegrama, webhookov ali e-pošte, pristni token iz prejete pošte, Stripe Checkout/Portal, affiliate skrbniška izplačila, končna self-hosted Docker slika, Safari/VoiceOver, fizične mobilne naprave ter vsaka kombinacija vlog, filtrov in API napak na vseh 43 poteh. Sintetična sprememba vloge in testna posodobitev paketa sta bili omejeni na lokalno bazo.

## Izvedeni ciljni testi

- Dashboard Vitest, 29 testov v šestih datotekah. API Vitest, 53 testov v treh datotekah z omogočeno lokalno MCP DB integracijo.
- Chromium pri 1440 × 900 in z emulacijo iPhone 13. Sintetični računi OWNER, EDITOR in VIEWER. Lokalna PostgreSQL baza, API in dashboard, selektivna napaka 503 prek lokalnega proxyja. Skupni brskalniški preizkus onboardinga vključuje nadaljevanje po odjavi, prijavi in sintetični ponastavitvi gesla.
- Na mobilni širini so bili dodatno izvedeni preimenovanje projekta (zavrnitev in uspeh), zapis API ključa in vabilo člana (zavrnitev in pridobitev testne povezave).
- Na mobilni širini sta bila pri Contact in Product updates potrjena ohranitev vnosa in fokus na prvo neveljavno polje. Test je našel tudi dvojni ID pri kontaktu in naročanju na novice, ki ga je odpravil edinstveni ID naročniškega polja.
- Ponovni ogled 39 statičnih poti na namizju in izbranih kontekstov na mobilni širini. Billing in Integrations sta se po dveh lokalnih prekinitvah povezave prikazala ob zaporedni ponovitvi.
- Različni PostgreSQL ključi in cilji v testu so namenjeni izključno lokalni konfiguraciji. Zunanji kanali in plačilne storitve niso bili poklicani.
