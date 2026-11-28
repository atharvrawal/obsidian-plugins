import { Editor, MarkdownPostProcessorContext, Plugin, editorLivePreviewField } from "obsidian";
import { EditorSelection, EditorState, Line, Prec, RangeSetBuilder, StateEffect } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, ViewPlugin, ViewUpdate, WidgetType, keymap } from "@codemirror/view";
import { codeFolding, foldEffect, foldState, foldedRanges, syntaxTree, unfoldEffect } from "@codemirror/language";

/**
 * A toggle is a list item written with the `+` marker:
 *
 *   + Toggle title
 *   	- hidden until the toggle is opened
 *
 * It is plain Markdown, so it still renders as a normal list anywhere else.
 * Open/closed state uses Obsidian's own fold state, which Obsidian saves
 * per note and shares between Live Preview and Reading view.
 */
const TOGGLE_RE = /^(\s*)\+(?=[ \t]|$)/;

// ---------- helpers on the document ----------

function indentWidth(text: string, tabSize: number): number {
	let w = 0;
	for (const ch of text) {
		if (ch === " ") w++;
		else if (ch === "\t") w += tabSize - (w % tabSize);
		else break;
	}
	return w;
}

/** Return the indentation (as written) if `line` is a toggle, else null. */
function toggleIndent(state: EditorState, line: Line): string | null {
	const m = TOGGLE_RE.exec(line.text);
	if (!m) return null;
	const markerPos = line.from + m[1].length;
	// Make sure the parser sees a list marker here (not code, math, frontmatter...).
	const tree = syntaxTree(state);
	if (tree.length >= line.to) {
		const node = tree.resolveInner(markerPos + 1, -1);
		if (!/list/.test(node.name) || /code|math/.test(node.name)) return null;
	}
	return m[1];
}

/** The range holding the toggle's children (end of title line → end of last child), or null if empty. */
function childRange(state: EditorState, line: Line): { from: number; to: number } | null {
	const { doc } = state;
	const tab = state.tabSize;
	const base = indentWidth(line.text, tab);
	let last = -1;
	for (let n = line.number + 1; n <= doc.lines; n++) {
		const text = doc.line(n).text;
		if (!text.trim()) continue;
		if (indentWidth(text, tab) > base) last = n;
		else break;
	}
	return last < 0 ? null : { from: line.to, to: doc.line(last).to };
}

function foldOn(state: EditorState, line: Line): { from: number; to: number } | null {
	let found: { from: number; to: number } | null = null;
	foldedRanges(state).between(line.from, line.to, (from, to) => {
		if (from >= line.from && from <= line.to) {
			found = { from, to };
			return false;
		}
	});
	return found;
}

function indentUnit(view: EditorView): string {
	// Respect Obsidian's "Indent using tabs" setting.
	const app = (window as any).app;
	const useTab = app?.vault?.getConfig?.("useTab") ?? true;
	return useTab ? "\t" : " ".repeat(view.state.tabSize);
}

// ---------- actions ----------

function addFirstChild(view: EditorView, line: Line, indent: string) {
	const insert = "\n" + indent + indentUnit(view) + "- ";
	view.dispatch({
		changes: { from: line.to, insert },
		selection: EditorSelection.cursor(line.to + insert.length),
		scrollIntoView: true,
	});
	view.focus();
}

function toggleLine(view: EditorView, lineFrom: number) {
	const { state } = view;
	const line = state.doc.lineAt(lineFrom);
	const indent = toggleIndent(state, line);
	if (indent === null) return;

	const existing = foldOn(state, line);
	if (existing) {
		view.dispatch({ effects: unfoldEffect.of(existing) });
		return;
	}

	const range = childRange(state, line);
	if (!range) {
		// Empty toggle: open it by giving it a first child, like Notion's "click to add".
		addFirstChild(view, line, indent);
		return;
	}

	const effects: StateEffect<unknown>[] = [foldEffect.of(range)];
	if (!state.field(foldState, false)) effects.push(StateEffect.appendConfig.of(codeFolding()));
	// Don't leave the cursor stranded inside hidden lines.
	const head = state.selection.main.head;
	const selection = head > range.from && head <= range.to ? EditorSelection.cursor(line.to) : undefined;
	view.dispatch({ effects, selection });
}

/** Enter at the end of a toggle title: open toggle → new first child; closed toggle → new toggle after it. */
function handleEnter(view: EditorView): boolean {
	const { state } = view;
	const sel = state.selection;
	if (sel.ranges.length !== 1 || !sel.main.empty) return false;
	const head = sel.main.head;
	const line = state.doc.lineAt(head);
	if (head !== line.to) return false;
	const indent = toggleIndent(state, line);
	if (indent === null) return false;
	// Empty title: let Obsidian handle it (removes the marker, like Notion).
	if (!line.text.slice(indent.length + 1).trim()) return false;

	const folded = foldOn(state, line);
	if (folded) {
		// New toggle goes after the hidden content. Insert at the start of the next line
		// rather than at the fold's edge, so CodeMirror keeps the toggle closed.
		const lastHidden = state.doc.lineAt(folded.to);
		const changes =
			lastHidden.number < state.doc.lines
				? { from: lastHidden.to + 1, insert: indent + "+ \n" }
				: { from: lastHidden.to, insert: "\n" + indent + "+ " };
		const cursor =
			lastHidden.number < state.doc.lines ? lastHidden.to + 1 + indent.length + 2 : lastHidden.to + changes.insert.length;
		view.dispatch({ changes, selection: EditorSelection.cursor(cursor), scrollIntoView: true });
		return true;
	}
	addFirstChild(view, line, indent);
	return true;
}

// ---------- Live Preview rendering ----------

class ToggleWidget extends WidgetType {
	constructor(readonly open: boolean, readonly empty: boolean) {
		super();
	}
	eq(other: ToggleWidget) {
		return other.open === this.open && other.empty === this.empty;
	}
	toDOM(view: EditorView): HTMLElement {
		const el = document.createElement("span");
		el.className = "nt-toggle" + (this.open ? " is-open" : "") + (this.empty ? " is-empty" : "");
		el.setAttribute("role", "button");
		el.setAttribute("aria-expanded", String(this.open));
		el.createSpan({ cls: "nt-tri" });
		const onPress = (e: Event) => {
			e.preventDefault();
			e.stopPropagation();
			toggleLine(view, view.posAtDOM(el));
		};
		el.addEventListener("mousedown", onPress);
		el.addEventListener("click", (e) => {
			e.preventDefault();
			e.stopPropagation();
		});
		return el;
	}
	ignoreEvent() {
		return true;
	}
}

const toggleLineDeco = Decoration.line({ class: "nt-toggle-line" });

function buildDecorations(view: EditorView): DecorationSet {
	const { state } = view;
	if (!state.field(editorLivePreviewField, false)) return Decoration.none;
	const builder = new RangeSetBuilder<Decoration>();
	let lastLine = 0;
	for (const { from, to } of view.visibleRanges) {
		for (let pos = from; pos <= to; ) {
			const line = state.doc.lineAt(pos);
			pos = line.to + 1;
			if (line.number <= lastLine) continue;
			lastLine = line.number;
			const indent = toggleIndent(state, line);
			if (indent === null) continue;
			const range = childRange(state, line);
			const open = !!range && !foldOn(state, line);
			const markerFrom = line.from + indent.length;
			// Replace "+ " (marker and its space) so the title lines up with normal bullets.
			const markerTo = /[ \t]/.test(line.text.charAt(indent.length + 1)) ? markerFrom + 2 : markerFrom + 1;
			builder.add(line.from, line.from, toggleLineDeco);
			builder.add(
				markerFrom,
				markerTo,
				Decoration.replace({ widget: new ToggleWidget(open, !range) })
			);
		}
	}
	return builder.finish();
}

const togglePlugin = ViewPlugin.fromClass(
	class {
		decorations: DecorationSet;
		constructor(view: EditorView) {
			this.decorations = buildDecorations(view);
		}
		update(u: ViewUpdate) {
			if (
				u.docChanged ||
				u.viewportChanged ||
				foldedRanges(u.startState) !== foldedRanges(u.state) ||
				u.startState.field(editorLivePreviewField, false) !== u.state.field(editorLivePreviewField, false) ||
				syntaxTree(u.startState) !== syntaxTree(u.state)
			) {
				this.decorations = buildDecorations(u.view);
			}
		}
	},
	{ decorations: (v) => v.decorations }
);

// ---------- plugin ----------

export default class NotionTogglesPlugin extends Plugin {
	async onload() {
		this.registerEditorExtension([
			Prec.highest(togglePlugin),
			Prec.highest(keymap.of([{ key: "Enter", run: handleEnter }])),
		]);

		this.addCommand({
			id: "turn-into-toggle",
			name: "Turn line into toggle (or back into a bullet)",
			icon: "chevron-right-square",
			editorCallback: (editor: Editor) => this.convertLines(editor),
		});

		this.registerMarkdownPostProcessor((el, ctx) => this.decorateReadingView(el, ctx));
	}

	private convertLines(editor: Editor) {
		const from = editor.getCursor("from").line;
		const to = editor.getCursor("to").line;
		const lines: number[] = [];
		for (let n = from; n <= to; n++) lines.push(n);
		const anyPlain = lines.some((n) => !TOGGLE_RE.test(editor.getLine(n)));
		editor.transaction({
			changes: lines.map((n) => {
				const text = editor.getLine(n);
				let next: string;
				if (!anyPlain) next = text.replace(TOGGLE_RE, "$1-");
				else if (TOGGLE_RE.test(text)) next = text;
				else if (/^\s*[-*](?=[ \t]|$)/.test(text)) next = text.replace(/^(\s*)[-*]/, "$1+");
				else if (/^\s*\d+[.)](?=[ \t]|$)/.test(text)) next = text.replace(/^(\s*)\d+[.)]/, "$1+");
				else next = text.replace(/^(\s*)(?:>\s?)?/, "$1+ ");
				return { from: { line: n, ch: 0 }, to: { line: n, ch: text.length }, text: next };
			}),
		});
		if (from === to) editor.setCursor({ line: from, ch: editor.getLine(from).length });
	}

	private decorateReadingView(el: HTMLElement, ctx: MarkdownPostProcessorContext) {
		const items = el.querySelectorAll<HTMLLIElement>("li[data-line]");
		if (!items.length) return;
		const info = ctx.getSectionInfo(el);
		if (!info) return;
		const lines = info.text.split("\n");
		items.forEach((li) => {
			const n = info.lineStart + parseInt(li.getAttribute("data-line") ?? "", 10);
			if (isNaN(n) || !TOGGLE_RE.test(lines[n] ?? "")) return;
			li.addClass("nt-toggle-item");
			const hasChildren = !!li.querySelector(
				":scope > ul, :scope > ol, :scope > blockquote, :scope > pre, :scope > table, :scope > div:not(.list-collapse-indicator), :scope > p ~ p"
			);
			if (!hasChildren && !li.querySelector(":scope > .nt-toggle-empty")) {
				li.prepend(createSpan({ cls: "nt-toggle-empty" }));
			}
		});
	}
}
