// Copies the built plugin into an Obsidian vault: node install.mjs "/path/to/vault"
import fs from "node:fs";
import path from "node:path";
const vault = process.argv[2];
if (!vault || !fs.existsSync(path.join(vault, ".obsidian"))) {
	console.error('Usage: node install.mjs "/path/to/your/vault"  (folder that contains .obsidian)');
	process.exit(1);
}
const id = JSON.parse(fs.readFileSync("manifest.json", "utf8")).id;
const dest = path.join(vault, ".obsidian", "plugins", id);
fs.mkdirSync(dest, { recursive: true });
for (const f of ["main.js", "manifest.json", "styles.css"]) fs.copyFileSync(f, path.join(dest, f));
console.log("Installed to " + dest);
