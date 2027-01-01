# Canon

A codex for worldbuilding, with connected systems: entries, places, events, a timeline, a relations map and the story. Worlds can be written in English and Chinese side by side.

Run it with Node.js 22 or later:

```
npm install
npm run dev
```

- `npm test` runs every test, including the database's, on a small Postgres that needs no setup.
- `npm run build` checks types and builds the site into `dist`.
- `npm run build:single` builds a one-file version into `dist-single` that opens without a server.

## How a world is divided up

Classes are fixed, because each one behaves differently. Types belong to the world and can be added, renamed and removed in the app.

| Class | Acts | Is acted on | Has members | Starting types |
| --- | --- | --- | --- | --- |
| Characters | yes | yes | | Human, Deity, Monster, Other |
| Places | | yes | | Building, City, Location |
| Groups | yes | yes | yes | Organization, Nation, Faction |
| Artifacts | | yes | | Item, Equipment, Mech |
| Ideas | | | | Concept, Technology and system, Religion |

Places and events have tabs of their own. A place is a stage set, described below. An event has a time and joins the entries that take part.

A character or artifact is either unique or generic, like a foot soldier or an iron sword. Characters start out unique and artifacts generic. Only unique ones are on the relations map, and only generic ones can be in a place several times. Relation types say which classes may stand on each side, and are also part of the world.

## Writing and linking

- Every world has a page for free writing at the top of its entries. It starts out as **Outline**, 大纲 in Chinese, and its title can be changed like any other. Its name is never offered as a link.
- The bar above a text makes headings, subheadings, bold, italic, lists and quotations. Hovering over a button shows its keys. Markdown works too while typing: `# `, `- `, `1. `, `> `, `**bold**` and `*italic*`. Texts are stored as the editor's own JSON, not as Markdown.
- Stored names are offered as they are typed, and Tab links them. `@` searches every entry.
- To make an entry or event without leaving the text, type `@` and its new name and choose what it is. Or select words that are already there, then right-click them or press Ctrl+K (⌘K on a Mac). Either way the words become a link, and one **Undo** takes back both the entry and the link.
- **Summarize**, beside a summary, has your own AI write it in one line from the text and features below it. It can be undone.
- A dashed link, or a dashed circle in a list, stands for something that is still only a name. It goes away once a summary or text is written, in either language.

## The timeline

- **Read** runs from top to bottom, with a card for each event and lines for the entries you follow. **Compare** runs from left to right, with a line for every life, and zooms from centuries to single days.
- An event is one dot when it is a moment, and two dots with a line between when it lasts. A hollow dot is only roughly dated.
- Selecting an event draws a band across everyone involved, as long as the event itself.
- Dates can be a day, month, year, decade or century: `1577-03-14`, `14 March 1577`, `1570s`, `王历1577年3月14日`. Each calendar sets how long its months are and what they are called.

## The relations map

- Drag to the right to select what is fully inside the box, or to the left to select everything it touches. Shift adds to the selection.
- Drag any selected entry to move them all. A group moves by its name and takes its members along.
- Double-click an entry, or right-click it, to draw a relation to another one. Click an empty spot to find or create the other entry.
- Click a line to change its class, type or direction, or to remove it.
- The bar in the corner draws groups as fluid shapes or as boxes, and sets how blobby or round they are.
- Pan with the middle button, or hold Space and drag. Zoom with the wheel.

## Pictures

An entry can have two pictures, and each is set on its own:

- **Concept art** is shown wide, 16:9, beside the entry's text. It can have several versions, such as one for each age or part of the plot, and each has a name. The primary version is the large one, and the others stand below it. Clicking any of them shows it whole, where the arrows lead through all versions and each can be named, made primary, replaced or deleted. Dragging the small pictures changes their order. Pasting or dropping a picture on the page adds a version.
- **The avatar** is square, and shown in a circle before the entry's name, in lists, on the timeline and on the relations map. When one is chosen, dragging and zooming decide which part of it to keep.

## Forms of a character

- **Feature**, under a character's summary, holds what an artist needs: sex, age, height, weight, colors of eyes, hair and skin, personality, weapons, apparel, accessory and anything else. All of it is optional.
- A character can have several forms, such as a childhood or a time in exile, each with a title. Dragging the titles changes their order.
- **Copy text**, at the top of the page, copies the character as an artist or an image model needs it: name, summary, the form on the screen, description and features. It is in the language being written in. What is blank in that language is copied from the other one, and what is blank in both is left out.

## Places

- A place shows up to two pictures large, such as a human view and a top-down view, and any others below them. Dragging one picture onto another trades their places.
- **Involved characters** and **Items** are whatever the description links to, so linking is the way to add one. Each character has a form there. A generic one also has a number, or is plural, and can be there in several forms at once. Then each of its links can say which of them it means.
- Scenes set in the place, and events that involve it, are listed beside the text.
- **Copy text** makes one prompt of the place. With **Include characters** and **Include items**, each of those follows in full, and numbers in brackets in the description show who is doing what.
- Places have no dates or relations of their own. Ones from before places had a tab are kept, and stand under **Earlier dates and relations** until they are removed.

## Maps

Maps stand above the places in the **Places** tab, and a world can have several. A map keeps only shapes and points. Names, texts and events belong to the entries that its parts are linked to.

- **Land** is wherever regions have been painted, and the rest is ocean. Erasing a region takes its land away as well, unless **Keep the land** is on or a region around it still has it.
- **Terrain** is what the land looks like: plains, grassland, mountains, hills, forest, marsh, desert, snow, snowy mountains, hills and forest, and lakes, painted with a brush, or with a bucket that fills up to the nearest border. It never changes the land or the regions. The drawings follow from the painted area, with the highest peaks in the middle of a range. The eraser takes it back to plains. Rivers and lakes that reach the coast open into the ocean.
- **Rugged edge** says how much the edge of a brush looks like a real coast. The noise that shapes it belongs to the spot on the map, so strokes over the same spot fit together.
- **Regions** are countries, provinces, city states and the like. Typing a name after painting links it to an entry, or makes a new one. **Belongs to** puts a region inside another one, and its border follows from that: first class is the thickest, and each class below is thinner. Borders are drawn where land meets land. By the sea, the coastline and a band of the region's color mark its edge. A province is painted inside its country: the brush, the bucket and the eraser stop at the country's border and never change it. When the country itself is painted larger, the new land goes to the provinces nearest to it, or stays the country's own where it is nearest to land in no province. **Move** drags a region with everything in it: the regions inside, terrain, places and roads. It covers what it lands on and leaves ocean behind, or plain land of the country around it. A province stays inside its country's border, and what would stick out is cut off. Regions that are not inside one another never overlap, so painting one takes the land from its neighbour. A region that is put inside another one with **Belongs to** brings its land along.
- What belongs to what on the map is separate from the relations, so that a layout can be tried out freely. A group that is already part of another one on the map goes into it when it is linked, and one click adds the relation the other way.
- **Places** are nodes with a sign. They can also be dragged onto the map from the list. A city, village, fortress or port can be the capital of any region around it.
- **Roads** are drawn freehand or point by point, and are one network: a road that touches or crosses another joins it. They lead through every kind of place they pass, unless that is turned off, and follow a place that is moved. A place that is put on a road joins it. The road eraser, and taking out a point, remove that part from the network.
- **Scale** puts a bar on the map and says what its length stands for. Dragging its end changes the scale and never the map. Roads then say how long they are.
- **Crop** cuts the map to a proportion. What is outside is kept, and comes back when the frame is made larger.
- **Events** that involve something on the map are red flags beside it. Selecting one, or pointing at it in the list, marks everyone involved who is on the map.
- Ctrl+Z takes back every step while the map is open. `[` and `]` change the brush. Clicking a region again selects the one around it.

## Two languages

- Entries, events, scenes, chapters and storylines have a title, summary and text in English and in Chinese. The two are independent: writing one never changes the other. The switch at the top of each page, the timeline and the relations map included, chooses which one is shown, and it stays the same from page to page.
- Whatever is blank in one language shows the other language's words in grey, as a hint.
- Other names belong to no language. All of them are always shown, and all of them link.
- **Translate** fills what is blank from the other language, using your own AI provider. It is given every name of the entries the text mentions, and links always use one of an entry's own names if it has any in that language. It can be undone in one step. The provider is held to a fixed form with one text for each paragraph, and long texts go in several requests at once. The model and its thinking level are chosen beside the button or in **Settings**. The levels are the provider's own, and are remembered for each model on each device. Every answer is then checked: a paragraph with a missing text, a lost link or a broken tag is asked for again, and nothing is written until all of them are sound.
- The language of the menus is a separate choice, under **Settings**. A new word in the app needs a Chinese one in `src/i18n.zh.ts`, which a test checks.

## Where worlds are kept

Without any setup, worlds stay in the browser, separately for each address the app is opened from.

To keep them in Supabase:

1. Run the SQL in `supabase/migrations` on the project, in order.
2. Deploy the function that talks to AI providers: `supabase functions deploy ai`. Everything but translation and summaries works without it.
3. Copy `.env.example` to `.env.local` and fill in the project's address and publishable key. On Vercel, set the same two variables.

The app then asks for a sign-in, and each account sees only its own worlds.

### Moving a world

Canon opens on a page with every world, where worlds are added, imported and deleted. **Canon** at the top of the side bar leads back there.

Inside a world, click its name at the bottom of the side bar, then **Export**, for one JSON file with the whole world and its pictures. **Import a file**, on the first page, adds the world in it beside the others, with a new id, and never replaces one. Files from earlier versions of Canon can be imported too.

The file is a world as `src/data/types.ts` describes it, plus `images`, which holds each picture as a data URL under its id. It may be written by hand or by another program. Only `version` and `entries` are required, missing lists get their usual contents, and references that lead nowhere are left out and counted.

### AI keys

A key is typed in once, sent to the `ai` function, checked with its provider and encrypted in Supabase Vault. It never comes back: the app only learns its last four characters. No signed-in person can read the table or the vault, the function sends a key only to its own provider's fixed address, and nothing is logged. The one-file version without Supabase has no safe place for a key, so it has no translation or summaries.

## Where things are

- `src/data/taxonomy.ts` holds the classes and what each can do, and `types.ts` everything a world contains.
- `src/data/derive.ts` works out what the systems tell each other. None of that is stored.
- `src/data/dates.ts` reads, compares and converts dates between the world's own calendars.
- `src/data/art.ts` reads and changes the versions of an entry's concept art.
- `src/data/forms.ts` reads and changes the forms of a character.
- `src/data/staging.ts` works out who and what is in a place, and `copy.ts` writes characters and places as text to hand over.
- `src/data/atlas.ts` holds maps and every change to them, `roads.ts` their network of roads, and `shapes.ts` the areas and curves they are made of.
- `src/data/worldFile.ts` exports and imports worlds, and `check.ts` makes sure an imported file is whole.
- `src/data/repository.ts` saves in the browser. `cloud.ts` and `rows.ts` save in Supabase.
- `src/data/text.ts` holds what is written in each language, and `src/i18n.ts` the app's own words.
- `src/ai` prepares a text for translation or a summary and puts the result back. `supabase/functions/ai` holds the keys and calls the providers.
- `src/linking/match.ts` decides which names match, with separate rules for English and Chinese.
- `src/editor` holds the text editor, the bar above it, the dropdown and the link itself. `options.ts` decides what the dropdown offers.
- `src/ui` holds one file for each system, plus the parts they share. `mapLayout.ts` places the relations map and draws its groups. `AtlasView.tsx`, `AtlasPanel.tsx` and `AtlasMarks.tsx` are the maps of the world.
- `public` holds the app icon for light and dark backgrounds. `index.html` has a simpler one for browser tabs, and `src/ui/BookMark.tsx` draws the book on the sign-in page.

`src/data/sample.ts` is the made-up world a new account starts with. Its words are in `sampleText.ts` and its map in `sampleMap.ts`. A test checks that it uses every type, and every field but the pictures. The other tests work on a small world of their own, in `tests/lanternCoast.ts`. Files in `private` are never committed.
