# obsidian-plugins

My personal Obsidian plugins, one folder per plugin.

| Plugin | What it does |
| --- | --- |
| [notion-toggles](notion-toggles/) | Notion-style toggle lists: start a line with `+ `, click the ▶ to open or close it. |

## Installing a plugin

Each plugin folder already includes a built `main.js`, so you don't need Node just to install one.
Copy these three files into `<your vault>/.obsidian/plugins/<plugin-id>/`:

- `main.js`
- `manifest.json`
- `styles.css` (if the plugin has one)

`<plugin-id>` is the `id` in that plugin's `manifest.json`. Then in Obsidian go to
**Settings → Community plugins**, turn community plugins on if needed, and enable the plugin.

If you have Node, the plugin's install script does the copying:

```sh
cd notion-toggles
node install.mjs "/path/to/your/vault"
```

## Changing a plugin

Plugins are written in TypeScript and bundled into a single `main.js`. Node is only used for that
build step; Obsidian itself just loads `main.js`.

```sh
cd <plugin>
npm install      # first time only
npm run build    # type-checks and writes main.js
node install.mjs "/path/to/your/vault"
```

Then turn the plugin off and on again in Obsidian (or restart Obsidian) to load the new version.
Commit the rebuilt `main.js` along with your source changes so the repo always has a working build.

## Adding a new plugin

Copy an existing plugin folder as a starting point, give it a new `id` and `name` in
`manifest.json`, and add it to the table above.
