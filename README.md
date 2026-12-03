# Passa flaggan

Partyspel om flaggor och länder för en mobil och ett helt sällskap. I lobbyn
väljer man mellan tre spel:

- **Passa flaggan:** mobilen är en bomb med dold timer. Svara rätt och skicka
  mobilen till den vars namn dyker upp. Den som håller mobilen när det smäller
  förlorar ett liv. Sist kvar vinner.
- **Hemlig omröstning:** lugnare. Mobilen går runt och alla svarar i hemlighet
  på samma fråga och satsar 1–3 poäng. Sedan visas allas svar samtidigt.
- **Kluriga kartan:** kluringar för en spelare, med Sveriges landskap, älvar
  och sjöar som spelbräde. Ordlekar, koder, mönster och kartor som har ställts
  på huvudet, plus ett pussel av landskapen.

Spelet är en installerbar webbapp utan konton eller server, och fungerar helt
offline när det har öppnats en gång.

## Regler (version 1)

- 2–8 spelare med alias och ålder. Åldern föreslår en nivå (under 9 Barn,
  9–14 Normal, 15+ Nörd) som går att ändra.
- Alla har 3 liv. Bomben har en dold timer: 2–4 minuter första rundan, och
  varje runda blir cirka 15 % kortare, ner till 30 sekunder.
- De första varven tickar pulsen lugnt (två varv, eller ett med 5 spelare eller
  fler). Sedan ökar tempot fram till smällen. Det lugna läget slutar senast när
  halva tiden har gått.
- På startskärmen kryssar man i en eller flera kategorier. Frågorna blandas
  fråga för fråga. Den som sprängs väljer en eller två av dem till nästa runda,
  på skärmen före rundan.
- Rätt svar: nästa spelares namn visas och mobilen skickas. Timern tickar under
  överlämningen, och smäller det då är det mottagaren som förlorar livet.
- Fel svar: 1 sekunds spärr, 3 sekunder dras från bomben och en ny fråga visas.
- Ungefär var tionde fråga byts mot ett frikort som skickar vidare direkt.
- Ordningen slumpas, men alla får en tur per varv och ingen får mobilen två gånger i rad.

## Hemlig omröstning

- Samma spelare, nivåer och kategorier som Passa flaggan. Man väljer 5, 10
  eller 15 frågor.
- Alla får samma fråga. Mobilen går runt, och var och en väljer svar och satsar
  1–3 poäng på hur säker den är. Rätt ger insatsen, fel drar av den.
- När alla har svarat läggs mobilen i mitten och allas svar visas samtidigt,
  med facit.
- Vem som svarar först byts varje fråga. Det finns ingen tidsgräns.
- Frågan görs med så många alternativ som den högsta nivån behöver, och var och
  en ser sin nivås antal (Barn 3, Normal 4, Nörd 6), alltid med rätt svar.
  Svårigheten följer samma trappa från första till sista frågan (minst 10
  steg), skalad med snittet av spelarnas nivåer.
- Flest poäng efter sista frågan vinner. Blir det lika delar man på segern.

## Kluriga kartan

Ett spel för en spelare, utan alias och nivåval. Allt handlar om de 25
landskapen, 14 älvar och 9 sjöar, men ingen fråga är ett rent förhör. Man ska
klura ut svaret.

- **Resan norrut:** 15 stopp längs en slumpad väg genom grannlandskap från
  Skåne till Lappland. Varje stopp är en kluring, och de blir svårare ju längre
  norrut man kommer. Fel svar eller slut på tid kostar ett av tre liv. Rekordet
  sparas på mobilen.
- **Fritt spel:** välj en sorts kluring och spela åtta i rad med stigande
  svårighet. Resultatet ger upp till tre stjärnor per sort. **Blandat kaos**
  blandar alla sorter.
- **Sverigepusslet:** dra landskapen på plats i Götaland, Svealand, Norrland
  eller hela Sverige. Gränserna kan döljas, och i galet läge ligger bitarna
  vridna och snurras med ett tryck. Bästa tiden sparas.

Det finns 16 sorters kluringar:

| Sort | Vad man gör |
| --- | --- |
| Kluringar | Ordvitsar och tankenötter om namnen |
| Baklänges | Läs namnet från fel håll |
| Vokaltjuven | Någon har stulit alla vokaler |
| Bokstavssoppa | Reda ut ett omkastat namn |
| Ordmatte | Lägg ihop ledtrådar till ett namn |
| Gömda namn | Hitta namnet som gömmer sig i en mening |
| Vad kommer sen? | Fortsätt mönstret |
| Udda fågeln | Vilken hör inte hit, och varför? |
| Flätan | Två namn har flätats ihop |
| Hemlig kod | Knäck chiffret |
| Bokstavsjakten | Räkna bokstäver utan att tappa bort sig |
| Detektiven | Uteslut landskap med ledtrådar tills ett är kvar |
| Skuggan | Känn igen formen, även när den är vriden |
| Galna kartan | Kartan är spegelvänd eller upp och ner |
| Felkartan | Någon har bytt plats på skyltarna |
| Zoomen | Var är vi? Kartan är inzoomad |

Tiden är påslagen från början (40–75 sekunder per kluring beroende på sort) och
kan stängas av i menyn. På de svårare nivåerna skriver man svaret med
bokstavsbrickor i stället för att välja bland alternativ, och ibland vänds
uppgiften upp och ner eller börjar skaka.

Alla kluringar byggs av data. Kartfrågorna, grannarna och bokstavslekarna
räknas fram ur `data/sverige.json`, och testerna kontrollerar att varje sort
på varje nivå har exakt ett rätt svar. Gåtorna, ordmatten och de gömda orden
är skrivna för hand i `js/klur-data.js`.

### Kategorier

| Kategori | Fråga | Svårt blir det när … |
|---|---|---|
| Flaggor | Flagga → land, eller land → flagga | flaggorna är förväxlingsbara |
| Huvudstäder | Land → huvudstad, eller huvudstad → land | felsvaren är största staden, tidigare huvudstad eller grannens huvudstad |
| Störst | Vilket land är störst till ytan? | länderna är nästan lika stora |
| Flest invånare | Var bor flest människor? | länderna har nästan lika många invånare |
| Världsdel | I vilken världsdel ligger landet? | felsvaren är närliggande världsdelar |
| Siluett | Vilket land har formen? | felsvaren är grannar med liknande form |
| Grannar | Vilket land gränsar (INTE) till landet? | felsvaren ligger i samma region, och INTE-varianten dyker upp |
| Kust | Vilket land saknar kust? | felsvaren är kustländer som är grannar |
| Udda ut | Vilken flagga hör inte till världsdelen? | det udda landet ligger i en granndel och har liknande flagga |

Israel, Palestina, Vatikanstaten, Monaco och Singapore är inte med i
huvudstadsfrågorna (omstridda huvudstäder, eller huvudstaden heter som landet).
Länder i två världsdelar är inte med i Världsdel och Udda ut, och små länder och
utspridda ögrupper inte i Siluett.

### Svårighetstrappa

Svårigheten följer rundan. Trappan har lika många steg som matchen kan ha
rundor (liv × spelare − 1), men minst 10, så att den inte blir för brant med få
spelare. Revansch börjar om från första steget.

- **Kända länder först.** Alla länder är indelade i fem kändhetsgrupper i
  `data/kandhet.json`. Första rundan tar bara grupp 1 (t.ex. Sverige, USA,
  Japan). Sedan blandas svårare grupper in gradvis, så att andelen okända
  länder ökar jämnt, tills sista steget tar grupp 3–5.
- **Olika svåra kategorier.** Kategorier som är svårare i sig (Siluett, Störst,
  Flest invånare, Kust, Huvudstäder) når inte lika högt i trappan som Flaggor.
  Jämförelserna tar inte med mikrostater förrän allra sist, och Grannar frågar
  bara om länder som har en känd granne.
- **Olika först.** Felalternativen ligger långt från rätt svar i början och
  nära på slutet, se tabellen ovan. Flaggornas och siluetternas likhet räknas
  ut från bilderna (`data/flaggfarger.json` och `data/siluettform.json`, tas
  fram med `scripts/fingeravtryck.cjs`).

Spelarens nivå styr antalet alternativ, och Barn får dessutom halva svårigheten:

| Nivå | Alternativ | Svårighet |
|---|---|---|
| Barn | 3 | halva trappan |
| Normal | 4 | hela trappan |
| Nörd | 6 | hela trappan |

## Ljud

Spelets ljud syntetiseras med Web Audio API, bara musiken är ljudfiler. Det är gjort för en
stor Bluetooth-högtalare men mixat så att det hörs även i mobilens egen
högtalare. Högtalaren bär stämningen och mobilen ger personlig återkoppling med
färg och vibration.

- **Puls:** ett hjärtslag som ligger lugnt på 60 slag per minut de första
  varven och sedan ökar till 180 slag per minut fram till smällen.
  Ibland saktar det in en stund (en fint) så att man inte kan räkna ut timern.
  Ett fel svar får tempot att hoppa upp direkt.
- **Rätt och fel:** en kort swoosh och ett kort surr, under 200 ms.
- **Smällen:** en dov bomb med sub-bas, dån och ett långt muller. Allt tystnar och skärmen fryser i cirka 0,3 s plus
  Bluetooth-fördröjningen (`outputLatency`, annars 0,2 s). Sedan kommer
  smällen i ljud och bild samtidigt.
- **Keep-alive:** ett nästan ohörbart brus under hela matchen, så att
  högtalaren inte somnar och klipper början av nästa ljud.
- En limiter sist i kedjan hindrar smällen från att klippa.
- Ljud av/på finns på startskärmen och i pausrutan.
- **Musik:** lobbyn har låg menymusik (`ljud/meny.mp3`, loopar) som börjar vid
  första trycket, eftersom webbläsare inte tillåter ljud innan dess. När bara en
  spelare är kvar spelas vinnarlåten (`ljud/vinnare.mp3`). Under matchen spelas
  ingen musik.

## Utveckling

Inga beroenden behövs, bara Node 22 och Python för den lokala servern.

```sh
npm start        # http://localhost:8000
npm test         # tester av spelmotorn
npm run build    # efter ändringar i data/, js/, css/, index.html eller icons/
```

`npm run build` genererar `data/countries.json` och `precache.js` (listan med
filer som sparas för offline-läge, med en version som ändras när innehållet
ändras). Båda ska checkas in. CI kontrollerar att de är aktuella.

### Struktur

- `js/game.js`: spelmotorn för Passa flaggan (faser, bomb, liv, frikort), utan DOM
- `js/vote.js`: spelmotorn för Hemlig omröstning (svar, insatser, poäng), utan DOM
- `js/questions.js`: nivåer, svårighetstrappan och flaggfrågor
- `js/categories.js`: alla kategorier och deras felsvar
- `js/order.js`: turordningen
- `js/main.js`: gränssnittet: lobbyn, startskärmen och Passa flaggan
- `js/vote-view.js`: skärmarna i Hemlig omröstning
- `js/view.js`: det båda spelen ritar med (frågor, svarsknappar, facit)
- `js/klur.js`: skärmarna i Kluriga kartan (meny, resa, fritt spel)
- `js/klur-puzzles.js`: bygger kluringarna och rättar svaren, utan DOM
- `js/klur-data.js`: sorterna och de handskrivna kluringarna
- `js/klur-map.js`: kartgeometri, träfftest och kartritning, utan DOM
- `js/klur-pussel.js`: Sverigepusslet
- `js/audio.js`: ljudmotorn (puls, effekter, smäll, keep-alive) och vibration
- `js/tempo.js`: pulsens tempo och finter
- `sw.js`: service worker för offline-läge
- `data/kalla/lander.json`: källdatan, `data/kandhet.json`: kändhetsgrupperna
- `data/sverige.json`: landskap, älvar och sjöar som förenklade former i
  SWEREF 99 TM, där en enhet är en kilometer

## Publicering

Workflowen `.github/workflows/pages.yml` testar och publicerar till GitHub Pages
vid push till `main`. Slå på det en gång under **Settings → Pages → Source:
GitHub Actions**.

## Kända begränsningar

- Kluriga kartan är provspelad i en mobilstor webbläsare med mus, inte på en
  riktig pekskärm. Pusslets drag-och-släpp är det som mest behöver provas där.
- Vibration fungerar inte på iPhone (Safari saknar Vibration API).
- På iPhone sätts `navigator.audioSession.type = "playback"` så att ljudet
  hörs trots ljudlöst läge. Det kräver iOS 16.4 eller senare.
- Keep-alive-bruset ligger på cirka −72 dBFS. Om högtalaren ändå somnar kan
  `KEEPALIVE_GAIN` i `js/audio.js` höjas.

## Källor och licenser

- Flaggor: [lipis/flag-icons](https://github.com/lipis/flag-icons), MIT-licens (`flaggor/LICENSE-flag-icons.txt`).
- Typsnitt: [Lilita One](https://fonts.google.com/specimen/Lilita+One) och
  [Nunito](https://fonts.google.com/specimen/Nunito), SIL Open Font License
  (`fonts/OFL-*.txt`). Ligger lokalt så att de fungerar offline.
- Musik: skapad med [Suno](https://suno.com). Vilka rättigheter som gäller beror
  på vilket Suno-abonnemang låtarna gjordes med.
- Landsdata: [mledoze/countries](https://github.com/mledoze/countries), ODbL.
  Befolkning från Världsbanken, kartor från Natural Earth (public domain).
- Sverigekartan i Kluriga kartan: landskap, älvar och sjöar från
  [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap-bidragsgivare,
  ODbL. Rikets kontur från Natural Earth (public domain).
