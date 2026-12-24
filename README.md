# Canon

A codex for worldbuilding, with connected systems: entries, events, a timeline, a relations map and the story. Written first in English, and at home with Chinese names, dates and text.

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

Events stand apart. They have a time and join the entries that take part. Relation types say which classes may stand on each side, and are also part of the world.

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

## Where worlds are kept

Without any setup, worlds stay in the browser, separately for each address the app is opened from. Click the world's name to back one up to a file or open one.

To keep them in Supabase:

1. Run the SQL in `supabase/migrations` on the project.
2. Copy `.env.example` to `.env.local` and fill in the project's address and publishable key. On Vercel, set the same two variables.

The app then asks for a sign-in, and each account sees only its own worlds.

## Where things are

- `src/data/taxonomy.ts` holds the classes and what each can do, and `types.ts` everything a world contains.
- `src/data/derive.ts` works out what the systems tell each other. None of that is stored.
- `src/data/dates.ts` reads, compares and converts dates between the world's own calendars.
- `src/data/repository.ts` saves in the browser. `cloud.ts` and `rows.ts` save in Supabase.
- `src/linking/match.ts` decides which names match, with separate rules for English and Chinese.
- `src/editor` holds the text editor, the dropdown and the link itself.
- `src/ui` holds one file for each system, plus the parts they share. `mapLayout.ts` places the map and draws the regions.

`src/data/sample.ts` is a made-up world. Files in `private` are never committed.
