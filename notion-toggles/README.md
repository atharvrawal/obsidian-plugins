# Notion-style Toggles for Obsidian

Toggle lists that work like Notion's: a ▶ triangle you click to show or hide what's nested under it.

## Using it

Start a line with `+ ` (plus, space). It becomes a toggle. Indent lines under it (Tab) to put them inside.

```
+ Toggle title
	- hidden until you open the toggle
	- more stuff
```

- **Click the triangle** to open or close the toggle. Works in Live Preview and Reading view.
- **Enter at the end of an open toggle's title** adds a first line inside it.
- **Enter at the end of a closed toggle's title** starts a new toggle below it.
- **Clicking an empty toggle** (dimmed triangle) adds a first line inside it.
- **Command palette → "Turn line into toggle (or back into a bullet)"** converts the current line or selection. Bind a hotkey under Settings → Hotkeys if you like.

Open/closed state is remembered per note (Obsidian's own fold memory) and is shared between Live Preview and Reading view.
It's plain Markdown: anywhere else, a toggle shows up as a normal bullet list.

Needs **Settings → Editor → Fold indent** on (it is by default).

## Build & install

```
npm install
npm run build
node install.mjs "/path/to/your/vault"
```

Then in Obsidian: Settings → Community plugins → turn on community plugins if needed → enable **Notion-style Toggles**.
