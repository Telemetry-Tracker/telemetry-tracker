# Telemetry Tracker — UX, validacija obrazcev in uporabniške poti

**Referenca:** `main@67ae2e1e`. **Faza:** pregled pred implementacijo. Produkcijski računi, plačila, pošta in dostava opozoril niso del tega preizkusa. Brskalniški preizkusi uporabljajo lokalni API, izolirani PostgreSQL in sintetične račune. Namizni viewport je 1440 × 900, mobilni emulira iPhone 13. Brskalnik je Chromium, zato rezultat sam po sebi ne potrjuje vedenja Safari/VoiceOver ali dejanskih mobilnih naprav.

## Kako brati pokritost

- **B** — odprta stran ali izveden navedeni scenarij v brskalniku. Ogled strani ne potrjuje pravilnosti vseh njenih akcij. Natančni izidi so v zapisniku na koncu.
- **S** — pregled poti, implementacije ali pogodb; dejanska oddaja oziroma odziv nista bila potrjena v brskalniku.
- **N** — izvedba ni bila preverjena, naveden je razlog ali manjka ustrezna konfiguracija.
- **P0** — glavna pot je nedosegljiva brez obvoda. **P1** — pomemben korak je blokiran, zavajajoč ali zahteva pomoč. **P2** — pot je izvedljiva, vendar manj jasna ali dostopna. **P3** — manjša nedoslednost.

Dashboard in javna avtentikacija imata skupno izvorno kodo. V self-hosted Compose se razlikujejo naslov API-ja, privzeto dovoljenje registracije, Stripe in zunanji kanali. Lokalni pregled s skupno kodo ne šteje kot preizkus končne self-hosted Docker slike ali dejanske hosted konfiguracije. [Compose](selfhost/docker-compose.yml)

## Inventar poti in akcij

Popis vsebuje 43 izvornih poti (39 dashboard in štiri javne avtentikacijske). Vrstice z več potmi združujejo sorodne funkcije. Produkcijska pot affiliate skrbnika in podrobnost affiliate računa zahtevata ločeno omogočeno vlogo. Zbirke **Traces**, **Logs**, **Flags** in **Dashboards** so označene kot *Coming soon*.

| Pot | Obrazci, modali, čarovniki in akcije | Pokritost |
|---|---|---|
| `/login` | E-pošta, geslo, prikaz gesla, prijava, povezavi do registracije in obnove, nadaljevanje na ciljno pot | B/S |
| `/register` | Ime, e-pošta, geslo in ponovitev, pogoji, opcijski marketing, povabilo, plan in referral | B/S; dejansko povabilo N |
| `/forgot-password` | E-pošta, pošlji povezavo, generična potrditev, vrnitev na prijavo | B/S; dostava N |
| `/reset-password` | Žeton iz povezave, novo geslo, stanje brez žetona, vrnitev na prijavo | B prikaz; API ponastavitev s sintetičnim žetonom in povratno prijavo B; oddaja prek prejete povezave N |
| `/dashboard`, `/dashboard/overview` | Preusmeritev na Overview, izbira obdobja, primerjava, app/env/platform/release, tabele in strani, povezava na SDK setup | B; vse kombinacije filtrov S |
| `/dashboard/apps/connect` | Ime aplikacije, framework, registracija, obstoječi ali novi ključ, namestitev in kopiranje, testni dogodek, čakanje, ponovno preverjanje in dokončanje | B celoten čarovnik v brskalniku in lokalni SDK dogodek; S ostale framework variante |
| `/dashboard/events`, `/dashboard/events/[id]` | Filtri in iskanje, raw/aggregate, razvrščanje/strani, odpiranje dogodka in ogled podatkov | B seznam in podrobnost; S posamezne akcije |
| `/dashboard/errors`, `/dashboard/errors/[id]` | Statusi, filtri, iskanje in strani, podrobnost napake, pojavitve, kontekst in stack trace, sprememba stanja | B seznam in podrobnost; S mutacija |
| `/dashboard/sessions`, `/dashboard/sessions/[id]` | Filtri, segmenti, obdobje, razvrščanje in strani, podrobnosti seje | B seznam in podrobnost; S posamezne akcije |
| `/dashboard/visits` | Obdobje, združevanje, filtri in navigacija po metrikah | B prikaz; S akcije |
| `/dashboard/performance` | Filtri, obdobje, Web Vitals in njihove podrobnosti | B prikaz; S akcije |
| `/dashboard/releases` | Filtri, izbira obdobja, seznam in povezave na releasne podatke | B prikaz; S akcije |
| `/dashboard/search` | Globalno iskanje, poizvedba, kategorije, rezultati in navigacija | B prikaz; S akcije |
| `/dashboard/alerts` | Custom pravila (create/edit, pogoji, kanali, toggle, brisanje), sistemska pravila napak/kvot, e-poštni prejemniki, webhooki in kanali (Generic, Slack, Discord, Teams, Telegram), dodajanje/test/toggle/brisanje, skrivnost podpisa, dnevnik dostav, PII | B prikaz; Telegram scenariji v zapisniku; zunanja dostava N |
| `/dashboard/checkins` | Create/edit interval ali cron, time zone, grace/runtime in destinacije, refresh, podrobnosti zgodovine, razkritje/kopiranje/rotacija URL, pause/resume, brisanje | B prikaz in oddaja neveljavne časovne cone; ostale akcije S |
| `/dashboard/notifications` | Obseg projekta/organizacije, tip, neprebrano, odpiranje, označi prebrano, nastavitve | B prikaz; S akcije |
| `/dashboard/flags`, `/dashboard/logs`, `/dashboard/traces`, `/dashboard/dashboards` | Informativni zasloni in navigacija | B prikaz; feature tokovi N |
| `/dashboard/settings`, `/dashboard/settings/profile` | Preusmeritev na profil, prikazno ime, avatar (naloži/odstrani), shranjevanje in discard | B profil; S oddaje |
| `/dashboard/settings/preferences` | Časovni pas in nastavitve uporabnika, shrani/discard | B prikaz; S oddaje |
| `/dashboard/settings/appearance` | Izbira teme in videza | B prikaz; S interakcije |
| `/dashboard/settings/notifications` | Prednostne nastavitve posameznih obvestil, email/in-app, shrani | B prikaz; S oddaje |
| `/dashboard/settings/shortcuts` | Seznam tipkovnih bližnjic | B prikaz; S tipkovni prehod |
| `/dashboard/settings/security` | Menjava gesla, seznam sej, preklic posamezne in drugih sej | B prikaz; S akcije |
| `/dashboard/settings/keys` | Ustvari ključ z opcijskim imenom in app scope, dovoljenje za source maps, enkratni prikaz, kopiraj ključ oziroma SDK konfiguracijo, preklic | B prikaz in en uspešen zapis prek UI; S kopiranje in preklic |
| `/dashboard/settings/agent-access` | MCP token z imenom, projekti in potekom; enkratni prikaz, preklic, povezava do navodil | B prikaz in ustvarjanje sintetičnega tokena; S preklic in konfiguracija MCP odjemalca |
| `/dashboard/settings/source-maps` | Navodila, kopiranje ID-ja in konfiguracije | B prikaz; S kopiranje |
| `/dashboard/settings/organization` | Prva/dodatna organizacija, prvi/dodatni projekt, opcijski slug, preimenovanje organizacije/projekta, arhiviranje, uporaba in meje paketa | B prikaz in scenariji v zapisniku; S ostale mutacije |
| `/dashboard/settings/team` | Povabi e-pošto in vlogo, kopiraj/prekliči povabilo, spremeni vlogo, odstrani člana | B prikaz in pridobitev testne povezave; sprejem in dostava povabila N |
| `/dashboard/settings/billing` | Izbira paketa, poraba, checkout intent, Stripe portal, pogoji za lastnika in omejitve | B lokalni prikaz; Checkout/Portal N |
| `/dashboard/settings/audit` | Pregled revizijske sledi in filtri | B prikaz; S interakcije |
| `/dashboard/settings/integrations` | Status integracij in povezave do nastavitev, SDK, email, webhooks, Slack, Discord, Teams, Telegram, GitHub | B prikaz; S prehodi; zunanji sistemi N |
| `/dashboard/settings/labs` | Eksperimentalni toggli | B prikaz; S shranjevanje |
| `/dashboard/settings/changelog`, `/dashboard/settings/support` | Changelog, zunanje povezave za podporo | B prikaz; oddaja podpore N |
| `/dashboard/settings/affiliates`, `/dashboard/settings/affiliates/[affiliateId]` | Ustvari affiliate, omogoči/onemogoči, kopiraj referral, rešitev referral statusa, zapis izplačila | S; lokalni običajni OWNER nima founder dostopa; izplačila N |
| Skupna lupina | Mobilna navigacija, menjava org/projekta, quick actions, app/env, profil in odjava, obvestila, command palette, dialog bližnjic, date-range in napredni filtri | S; vidni deli zajeti ob ogledih strani |
| Javne spremljevalne površine | Piškotki (sprejmi/zavrni/spremeni), contact, marketing subscribe in affiliate enrollment | S popis; pošiljanje oziroma zunanje storitve N |

## Pregled validacije po skupinah obrazcev

Pri statičnem pregledu sem spremljal obveznost in format, front/back preverjanje, mesto napake, ohranjanje podatkov, pending/success/error ter možnost podvojene oddaje. Vrstice ne pomenijo, da so vsi kriteriji uspešni.

| Obrazci | Ugotovitve |
|---|---|
| Prijava in registracija | Zod na odjemalcu ter ločen strežniški odgovor. Napake vhodov so ob poljih, zavrnitev API-ja je na ravni obrazca. Kontrolirana polja in pending omogočajo ponovni poskus. Scenariji v zapisniku. |
| Pozabljeno geslo in reset | Obrazca imata čakanje, napako in naslednjo povezavo. E-poštna napaka pri obnovi je na ravni obrazca. Prejeta pošta in ponovitev žetona nista del lokalnega testa. |
| Organizacija in projekt | Obstoječa prva nastavitev je najdljiva. Ustvarjanje organizacije uporabi potrditveno stanje in napako. Ustvarjanje projekta pri zavrnitvi ali obrezanem praznem imenu preprosto vrne rezultat brez statusa. UX-02. |
| Preimenovanje in arhiviranje | Server actions in sporočila v komponentah; arhiviranje uporablja brskalniški confirm. Rok hrambe in preklic nista dinamično preverjena. |
| Team | Tip email in izbor vloge; pending, splošna napaka in kopiranje povabila. Odstranitev in preklic uporabljata confirm. Samopostrežni prehod po povabilu ostaja S. |
| API ključi | Opcijsko ime in app scope, switch za source maps, enkratni prikaz in kopiranje. Napake prek sporočil/toastov in pending. Preklic ima confirm; obnova izgubljenega ključa prek UI ostaja S. |
| MCP | Ime in dnevi imajo HTML omejitve, projekti so v skupini. Napake so na ravni obrazca. Preklic v komponenti neposredno sproži mutacijo, brez enake potrditve kot pri API ključu. UX-06. |
| SDK wizard | Ime, framework in register imajo lasten pending/error. Koraki key/install/verify vsebujejo nadaljevanje in preverjanje; pravica za ustvarjanje je posredovana statično. Self-hosted naslov navodil in vloge sta UX-03 in UX-04. |
| Custom in built-in alert pravila | Polja so odvisna od vrste pogoja, obdobja, destinacije in vloge. Obstajajo ločene strežniške sheme ter statusi operacij; kombinacije pogojev, pragov, cooldown in napake še zahtevajo celotno matriko. |
| Delivery in e-poštni prejemniki | Polja se spreminjajo po ponudniku. Pri webhooku se preverjanje praznih vrednosti odraža v neaktivnem gumbu, neveljaven format pa šele v toastu. UX-01. |
| PII, preferences, notifications, labs | Dirty/pending, reset ali reload ter sporočila; PII ima ločeno opozorilo o neuspelem nalaganju. Tipkovni preizkus posameznih polj in vse neuspešne oddaje ostajajo S. |
| Profil, avatar, varnost sej | Kontrolirana polja in ločene napake, omejitve avatara in gesla, preklic seje. Ohranjanje pri simuliranih napakah in dvojnem kliku ostaja S. |
| Check-ins | HTML omejitve in backend za cron/IANA. Napaka se prikaže v skupnem območju nad obrazcem. Po uspešnem shranjevanju se obrazec zapre in seznam osveži. UX-05. |
| Časovni filtri in iskanje | Query, obdobje in filtri se uporabljajo v več seznamih. Napake za vse neveljavne datume, stanja brez zadetkov in tipkovno vračanje fokusa ostajajo S. |
| Naročnine | Začnejo prehod na Stripe in vrnejo napake v toast. Pravo plačilo, portali, prehodi paketov in manjkajoč način plačila so N. |
| Affiliate, javni contact in marketing | Obrazci in akcije so popisani. Njihovi napredni statusi, omejitve, prikaz napak in poskusi v več vlogah ostajajo S/N. |

## Ugotovitve za odločitev pred popravki

### UX-01 · P1 · Dodajanje Telegram destinacije

- **Lokacija:** Alerts → Delivery, `AlertsClient.tsx` in skupni `Field`.
- **Ponovitev:** izberi Telegram, vnesi Bot API URL, Chat id pusti prazen ali vnesi samo presledke. Nato vnesi neveljaven neprazen Chat id in izberi Add telegram.
- **Pričakovano:** jasno označeni obvezni polji, konkretna navodila za format in pridobitev Chat ID-ja, vidna razlaga, zakaj oddaja ni na voljo, napaka vezana na ustrezno polje.
- **Dejansko po kodi:** gumb je neaktiven pri praznem URL-ju ali Chat ID-ju. Uporabnik ob gumbu ne dobi razloga. Neveljaven neprazen vnos je poslan API-ju in napaka je le v toastu. URL in Chat id nimata povezave `label[for]` z vnosom. Potrditev v brskalniku in posnetki so spodaj.
- **Vpliv:** nastavitev kanala se lahko ustavi brez razlage, posebno pri delu z mobilno tipkovnico ali bralnikom zaslona.
- **Predlog:** trajna navodila in primer ob poljih, povezan label, validacija ob oddaji in `aria-describedby` za lokalno napako. Razloži manjkajoči vnos tudi ob neaktivnem gumbu.

### UX-02 · P1 · Drugi projekt pri omejitvi paketa FREE

- **Lokacija:** Settings → Organization → Add a project, `createProjectAction`.
- **Ponovitev:** kot OWNER organizacije FREE z enim aktivnim projektom vpiši ime in oddaj obrazec za drugi projekt. Različica: vnesi samo presledke.
- **Pričakovano:** opozorilo pred oddajo ali jasen rezultat s paketno omejitvijo in naslednjim korakom. Podatki naj ostanejo v obrazcu.
- **Dejansko po kodi:** API uveljavi omejitev, akcija pa pri ne-OK odgovoru izvede goli `return`. Obrezano prazno ime ima enak izid. Obrazec nima prikaza rezultata akcije. Pri obeh zavrnitvah obrazec v brskalniku ni prikazal pojasnila. V zadnjem preizkusu se je polje ponastavilo.
- **Vpliv:** lastnik ne ve, ali je zahteva uspela, zakaj projekta ni ali kateri paket ga odklene.
- **Predlog:** že pred oddajo prikaži stanje kvote, ob zavrnitvi pa vrni strukturiran rezultat in ga pokaži ob obrazcu. Ohrani vrednosti in dodaj jasno čakanje.

### UX-03 · P1 · SDK čarovnik poda hosted API naslov v self-hosted okolju

- **Lokacija:** Connect application → Install, `connectAppSnippets` in Next.js predloge.
- **Ponovitev po kodi:** zaženi self-hosted Compose z lastnim javnim API URL, odpri SDK čarovnik in kopiraj ponujeno konfiguracijo.
- **Pričakovano:** primer uporabi javni naslov API-ja lastne namestitve ali jasno zahteva, naj ga uporabnik vnese.
- **Dejansko:** `connectAppSnippets` uporabi `HOSTED_API_URL`; Compose v dashboardu loči interni `API_URL` in npr. javni `CHECKIN_PUBLIC_BASE_URL`. V lokalnem brskalniku na lastnem API originu je čarovnik dejansko prikazal hosted naslov. Končna self-hosted Docker slika ni bila preizkušena.
- **Vpliv:** uporabnik lahko nastavi napačen naslov za svoj ključ in ostane v koraku čakanja na prvi dogodek.
- **Predlog:** čarovniku podaj določen javni ingest URL namestitve. Manjkajoči javni naslov pokaži kot jasen nastavitveni korak.

### UX-04 · P2 · Connect application ne prikaže zanesljivo pravic

- **Lokacija:** `dashboard/apps/connect/page.tsx`, posredovanje `canCreate`.
- **Ponovitev po kodi:** odpri čarovnik kot VIEWER in poskusi registrirati aplikacijo ali ustvariti ključ.
- **Pričakovano:** čarovnik obdrži bralni dostop in pokaže, kdo lahko izvede korak, ki zahteva višjo vlogo.
- **Dejansko po kodi:** stran poda `canCreate` brez izračuna vloge. Če začetno branje uspe, komponenta ponudi akcijo in šele backend lahko oddajo zavrne.
- **Vpliv:** uporabnik izpolni obrazec, čeprav nima pravice.
- **Predlog:** uporabi obstoječe capabilities in ob vidnem koraku označi zahtevano vlogo. V mobilnem brskalniku je VIEWER dejansko videl gumb Continue. Učinka po kliku ne štejem kot potrjen odjemalski prikaz zavrnitve.

### UX-05 · P2 · Check-ins pokaže napako stran od napačnega polja

- **Lokacija:** Check-ins → Create monitor, `CheckInsClient.tsx`.
- **Ponovitev po kodi:** izberi Cron, vpiši veljaven izraz, a neveljaven IANA časovni pas, in oddaj.
- **Pričakovano:** napaka ob časovnem pasu in fokus ali pomik k polju, pri tem ostanejo vrednosti.
- **Dejansko v brskalniku:** pri `Not/AZone` je prikazan skupni »Invalid monitor schedule or destinations« nad obrazcem. Polje je obdržalo vnos, neposredna vezava na napako je manjkala.
- **Vpliv:** pri manjšem zaslonu lahko vzrok zavrnitve ostane zunaj trenutnega pogleda.
- **Predlog:** preslikaj znane validacijske napake na polja, ohrani skupno napako za nepričakovane odzive.

### UX-06 · P2 · Nedosledna potrditev preklica MCP tokena

- **Lokacija:** Settings → Agent access v primerjavi z API keys.
- **Ponovitev po kodi:** kot uporabnik s pravico izberi Revoke pri aktivnem MCP tokenu; nato primerjaj z Revoke pri ingest ključu.
- **Pričakovano:** dosleden potrditveni korak za preklic dostopa, ki lahko prekine integracijo.
- **Dejansko po kodi:** API keys najprej pokaže confirm, Agent access takoj pokliče strežniško akcijo. Dinamičen preklic ni bil izveden.
- **Vpliv:** nenameren klik lahko prekine MCP odjemalca.
- **Predlog:** dodaj potrditev, ki imenuje token in razloži učinek. Po uspehu jasno potrdi preklic.

### UX-07 · P2 · Menjava gesla v nastavitvah pokaže neusklajenost samo v toastu

- **Lokacija:** Settings → Security, `SecuritySettingsClient.tsx`.
- **Ponovitev po kodi:** odpri Change password in vnesi različni vrednosti za novo geslo in potrditev.
- **Pričakovano:** trajna napaka pod potrditvijo, povezana s poljem, in fokus na vrednosti, ki jo je treba popraviti.
- **Dejansko po kodi:** oddaja se ustavi z `toast.error("New passwords do not match")`. Ob polju ni dodatne povratne informacije. Vrednosti ostanejo v stanju.
- **Vpliv:** če uporabnik spregleda toast ali se premakne po mobilnem zaslonu, ne more pregledati razloga ob vnosu.
- **Predlog:** uporabi lokalno napako s povezavo prek `aria-describedby` in toast obdrži le za splošne dogodke.

### UX-08 · P3 · Obnova gesla poda neveljaven e-poštni naslov kot splošno napako

- **Lokacija:** Forgot password, `ForgotPasswordForm.tsx`.
- **Ponovitev:** kot neprijavljen uporabnik oddaj prazno polje Email.
- **Pričakovano:** napaka neposredno ob polju z razlago, kaj je treba vnesti, in enak generični odgovor za pravilno oblikovan vnos, ne glede na obstoj računa.
- **Dejansko po kodi:** obrazec `noValidate` pošlje vrednost v server action. Napaka je pod poljem kot splošni alert, brez vezave na vhod. Generični uspešni odgovor je ločen.
- **Vpliv:** vizualni uporabnik ima naslednji korak, z bralnikom zaslona pa povezava s poljem manjka.
- **Predlog:** uporabi obstoječi mehanizem napak auth polja in ohrani generični uspešni odgovor.

### UX-09 · P2 · Agent access združi različne vzroke v eno sporočilo

- **Lokacija:** Settings → Agent access, page.tsx.
- **Ponovitev po kodi:** primerjaj onemogočen MCP, račun brez pravice ali začasen ne-OK odgovor iz API-ja.
- **Pričakovano:** ločeno navodilo za pravice, nastavitev operaterja ali ponovni poskus.
- **Dejansko po kodi:** vsak ne-OK odgovor prikaže isto besedilo »Agent access is disabled or unavailable to your account«. Nadaljnja poved govori hkrati o vlogah in konfiguraciji.
- **Vpliv:** uporabnik ne more vedeti, ali naj ponovno poskusi, spremeni aktivni projekt, prosi lastnika ali nastavi storitev.
- **Predlog:** loči dovoljenje, konfiguracijo in začasno napako s povezavo do ustreznega naslednjega koraka.

## Brskalniški zapisnik

| Scenarij | Izid |
|---|---|
| Namizni pregled poti | 39 navigacij na statične dashboard in auth URL-je. V vseh je bil v DOM prebran naslov strani. Prijavljenega uporabnika sta Login in Register preusmerila na Overview. Affiliate admin je pri običajnem OWNER pokazal 404. V izmerjenih navigacijah ni bilo dokumentnega horizontalnega overflowa. |
| Mobilni pregled poti | Odprti Overview, Organization, Connect application, API keys, Team, Forgot password in Reset password ter preusmeritvi Login in Register v prijavljenem kontekstu. Poseben gostujoči kontekst je oddal prazno prijavo, registracijo in obnovo gesla. |
| Prijava in registracija brez podatkov | Brskalnik je pri prijavi prikazal npr. »Enter a valid email« in »Required«. Pri registraciji je prikazal napake za prazna polja in pogoje. Obnova je prikazala splošno besedilo, ki uporabnika usmeri k vnosu e-pošte. |
| Onboarding in nadaljevanje | Mobilna registracija → Get started → prva organizacija → prvi projekt → Connect application. Odjava in prijava sta ohranili korake. Lokalna API ponastavitev s sintetičnim žetonom in ponovna prijava sta nadaljevali pri API ključu. Po ponovni prijavi z obstoječim ključem so se pojavila navodila za SDK. Objavljeni Core SDK je poslal prvi dogodek, čarovnik ga je zaznal. Naslednja namizna prijava je odprla običajni Overview. |
| Telegram, prazen Chat id | **Potrjeno na namizju in mobilno.** Z izpolnjenim sintetičnim Bot API URL je bil »Add telegram« neaktiven. Izrecnega razloga ali obveznosti ob polju ni. [Namizni posnetek](docs/ux-audit/telegram-desktop.png) · [Mobilni posnetek](docs/ux-audit/telegram-mobile.png) |
| Telegram, neveljaven Chat id | **Potrjeno na obeh širinah.** Po oddaji je toast izpisal »Telegram chat id is invalid«. Polje je obdržalo vnos, atribut aria-describedby je manjkal. Telegram sporočilo ni bilo poslano. |
| Projekt pri omejitvi FREE | **Potrjeno.** Backend je zavrnil drugi projekt s 403, Next server action je zaključil z 200 in uporabnik ni dobil razloga. V zadnjem ponovljenem preizkusu se je vnos izpraznil. [Posnetek po oddaji](docs/ux-audit/project-free-limit.png) |
| Projekt, simuliran backend 503 | **Potrjeno.** Lokalni proxy je samo za sintetični POST vrnil 503. Vnos se je izpraznil, pod obrazcem ni bilo alerta, nov projekt ni bil ustvarjen. |
| Podrobnosti telemetrije | V brskalniku so se odprle tri podrobnosti iz izoliranega ingest fixturea: dogodek, napaka in seja. Urejanje statusa, kombinacije filtrov in navigacija z bralnikom zaslona niso potrjeni. |
| Vloge | Lokalna OWNER, EDITOR in VIEWER računa sta obiskala relevantne sklope. EDITOR in VIEWER sta odprla Connect, Team, Agent access in Alerts. Pri VIEWER je bil Continue v čarovniku viden. To ni popolna matrika vseh dovoljenj. |

| Check-ins, napačna časovna cona | **Potrjeno.** Izpolnjen obrazec je vračal skupno napako »Invalid monitor schedule or destinations«; neveljavni vnos je ostal, napaka pa ni bila povezana s poljem. |
| API key, Team, MCP | Brskalniška akcija Create API key je zapisala testni ključ v izolirano bazo. Team je ustvaril povezavo za sintetično povabilo; prejem e-pošte in sprejem povezave nista bila preverjena. Agent access je prikazal enkratni rezultat ustvarjanja testnega tokena. |
| SDK URL in tipkovnica | Pri lokalnem originu je namestitveni čarovnik izpisal hosted API URL. Na strani Alerts je prvi Tab fokusiral »Skip to main content«. Nadaljnji fokus dialogov, tab-order in bralniki zaslona ostanejo odprti. |

### Meje poročila

Popis zajema vse datoteke dashboard page.tsx, štiri javne avtentikacijske strani in spremljajoče interaktivne površine, odkrite v skupnih komponentah. Število dinamičnih preizkusov je manjše od števila možnih kombinacij obrazcev, vlog, vrst podatkov in okoljskih nastavitev. Vloge in paketi nad preizkušenim scenarijem FREE, ponudniki obvestil, email, Stripe, dejanski Safari/VoiceOver, izključno tipkovna navigacija od začetka do konca in končna self-hosted Docker slika ostanejo odprti za ciljno validacijo. Pri prvem paralelnem ogledu je lokalni IP dosegel omejitev zahtev. Ključne ponovitve so potekale ločeno z višjo mejo izključno v lokalnem testnem procesu. Prikaza 429 ne obravnavam kot dokazane produkcijske napake.

**Predlagani vrstni red:** UX-01 in UX-02 najprej, nato self-hosted SDK naslov (UX-03) in pravice čarovnika (UX-04). Naslednji korak je odobritev obsega popravkov. Faza pregleda ni spreminjala aplikacijske kode.
