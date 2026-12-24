# Design: the window seat

Version 4.0.0, December 2026. The owner asked for an app that is a pleasure to open, that belongs to Mumbai and to Indian trains, and that suits different ages, while finding a train stays quick.

## The idea

Every screen is a window seat. Behind the page a scene goes by: the real station, the real time of day, and the kind of train you are looking at. The page slides over it like a sheet. The yellow board that hangs in front is the station board everyone here knows.

- **Home** looks at your station, then the way ahead. The pin button shows the place you are at.
- **A train** moves through the places it passes. When it leaves Bandra, the window leaves Bandra.
- **Outstation** trains travel through India: ghats, coast, desert, rivers, and the known sight of about 100 cities.
- **Time:** sunrise and sunset are worked out for the place and date. Lamps come on after dark, rain falls from June to September, and lanterns, kites, stars and marigolds appear around their festivals.

## Eleven styles

The owner picked these from reference pictures. Up to 3.1.0 the styles shared one drawing and changed mostly in colour. Since 4.0.0 each one draws its own line, sky, trees, water, houses, people, animals and border (`js/world/styles.js`).

| Style | Drawn as | Lettering |
|---|---|---|
| Clear Line | European comic strip: one even black line, flat colour, no shading | Righteous |
| Mewar Court | Rajasthani miniature: flat fields of red and yellow, leaf-by-leaf trees, palaces, faces from the side, a painted border. Tells the older story of a place first | Rozha One |
| Pattachitra | Odisha scroll painting: bold outline, every surface filled with pattern, large eyes, floral border | Yatra One |
| Horn OK Please | Indian truck art: glossy enamel, sun rays, lotuses, loud signboards | Horn (a cut-down copy of a free font, see `fonts/OFL.txt`) |
| Monsoon Print | Japanese woodblock: indigo, mist, slanting rain all year | Shippori Mincho |
| Pop Dhamaka | Cheaply printed action comic: big colour dots, thick outline, speed lines, shouted words. Hero: **Dabba Dash**, a dabbawala who runs over the rooftops with the lunch still hot | Bangers |
| Midnight Ink | Noir comic: black ink, white paper, dry brush and one red. Hero: **Signal Didi**, who stands above the line with her flag and long scarf | Staatliches |
| Sky Deco | 1930s airbrushed poster: stepped towers, search beams, streamlined cars. Hero: **Patang**, a pilot under a kite as big as a house | Marquee (a cut-down copy of a free font) |

The last three (5.0.0, `js/world/heroes.js`) answer a request for Spider-Man, Batman, Superman and Marvel styles. Those characters belong to Marvel and DC. Both stores remove apps that use them without a licence, so these heroes are our own, in name, shape, costume and colour.

They follow the manner of an art form. No artwork, character, logo or lettering is copied from any artist, book or series.

Three clean styles (5.0.0) are for people who want a plain, professional tool. No scenery, no trains, no swinging signs, and the drawing engine never starts, so they use the least battery. They differ in layout, not only colour:

| Style | Idea |
|---|---|
| Timetable | Railway signage: ruled rows from edge to edge, large narrow times, black, white and one red |
| Executive | Soft cards, navy, generous space |
| Control Room | Dense rows, times in a fixed-width face, two columns on a wide screen, amber on black at night |

The rain in Monsoon Print is part of the art. It is not a weather report.

## What we learned, and what we did with it

| Finding | In the app |
|---|---|
| Tide Guide won an Apple Design Award in 2026 with a palette that matches the sky | One sky engine colours the scene by the hour |
| Flighty takes airport boards as its model and shows what matters at each stage | The board, and a big countdown that changes from "reaches" to "left" to "get off" |
| (Not Boring) Weather sells skins that change the whole look | Styles change lettering, shapes, light and drawing, not only the colours |
| Reviews of m-Indicator praise the data. It is the free rival | We do not hide data behind the picture. Time, platform and delay stay on top |
| Passing through nature on the way to work goes together with better mental health (a link, not proof of cause) | One line about each place, to give a reason to look up |

## Rules

- One tap from home to the list of trains. The picture never waits for a tap and never delays one.
- Motion uses only `transform`, `opacity` and the canvas. The window stops when it is off screen or the phone is locked. "Less movement" and the phone's own setting hold it still.
- Words never sit on the painting. They get a panel, so every pattern stays strong and every word stays readable (4.5 to 1 or better).
- Sounds are off until chosen. Vibration can be switched off.

## Why plain canvas and not a game engine

A game or 3D engine is larger than this whole app. The scene is painted in strips that are kept and slid along, so each frame is cheap. The drawing code takes about 1 ms per frame with the processor slowed four times (Chromium on a computer, December 2026). It has not been measured on a real budget phone. If frames come slowly, the app lowers the picture's sharpness by itself.

## What is not certain

Many lines in `js/world/places.js` were checked against the sources below. Others are general knowledge that was not looked up, for example dates such as 1928 for Juhu airfield and 1934 for Lalbaugcha Raja, and most of the city lines. The drawings are simplified, not accurate models.

## Sources

Design: [Apple Design Awards 2026](https://www.apple.com/newsroom/2026/06/apple-reveals-winners-of-the-2026-apple-design-awards/), [Flighty at Apple Developer](https://developer.apple.com/news/?id=970ncww4), [Flighty design study](https://blakecrosley.com/guides/design/flighty), [(Not Boring) Weather](https://apps.apple.com/us/story/id1591100111), [m-Indicator reviews](https://apps.apple.com/in/app/m-indicator/id593278253), [nature on the commute](https://www.sciencedaily.com/releases/2018/10/181018095349.htm), [Yatra One](https://fontsource.org/fonts/yatra-one/about), [Mumbai Art Deco](https://scroll.in/magazine/1073866/how-mumbais-art-deco-buildings-evoke-the-sea).

Places: [Churchgate](https://artsandculture.google.com/story/fAVh91RIwddxJw), [Marine Lines](https://en.wikipedia.org/wiki/Marine_Lines), [Dhobi Ghat](https://en.wikipedia.org/wiki/Dhobi_Ghat_(Mumbai)), [vada pav at Dadar](https://www.dnaindia.com/mumbai/lifestyle-the-tale-of-mumbai-s-first-vada-pav-maker-2091193), [Bandra station](https://www.freepressjournal.in/amp/lifestyle/165-years-of-bandra-station-interesting-facts-about-this-mumbai-landmark), [the Parle smell](https://indiantelevision.com/mam/the-smell-that-told-mumbaikars-which-station-was-next/), [Gilbert Hill](https://en.wikipedia.org/wiki/Gilbert_Hill), [Vasai](https://en.wikipedia.org/wiki/Battle_of_Vasai), [Thane](https://en.wikipedia.org/wiki/Thane_railway_station), [Matunga](https://en.wikipedia.org/wiki/Matunga_railway_station), [Talawe flamingos](https://roundglasssustain.com/urban-jungle/flamingos-talawe-wetlands), [Konkan Railway](https://konkanrailway.com/salient_features), [festivals on the locals](https://www.localsamosa.com/people-culture/mumbai-local-trains-celebrate-festivals-7370897).
