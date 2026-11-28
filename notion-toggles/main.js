"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// main.ts
var main_exports = {};
__export(main_exports, {
  default: () => NotionTogglesPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian = require("obsidian");
var import_state = require("@codemirror/state");
var import_view = require("@codemirror/view");
var import_language = require("@codemirror/language");
var TOGGLE_RE = /^(\s*)\+(?=[ \t]|$)/;
function indentWidth(text, tabSize) {
  let w = 0;
  for (const ch of text) {
    if (ch === " ") w++;
    else if (ch === "	") w += tabSize - w % tabSize;
    else break;
  }
  return w;
}
function toggleIndent(state, line) {
  const m = TOGGLE_RE.exec(line.text);
  if (!m) return null;
  const markerPos = line.from + m[1].length;
  const tree = (0, import_language.syntaxTree)(state);
  if (tree.length >= line.to) {
    const node = tree.resolveInner(markerPos + 1, -1);
    if (!/list/.test(node.name) || /code|math/.test(node.name)) return null;
  }
  return m[1];
}
function childRange(state, line) {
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
function foldOn(state, line) {
  let found = null;
  (0, import_language.foldedRanges)(state).between(line.from, line.to, (from, to) => {
    if (from >= line.from && from <= line.to) {
      found = { from, to };
      return false;
    }
  });
  return found;
}
function indentUnit(view) {
  const app = window.app;
  const useTab = app?.vault?.getConfig?.("useTab") ?? true;
  return useTab ? "	" : " ".repeat(view.state.tabSize);
}
function addFirstChild(view, line, indent) {
  const insert = "\n" + indent + indentUnit(view) + "- ";
  view.dispatch({
    changes: { from: line.to, insert },
    selection: import_state.EditorSelection.cursor(line.to + insert.length),
    scrollIntoView: true
  });
  view.focus();
}
function toggleLine(view, lineFrom) {
  const { state } = view;
  const line = state.doc.lineAt(lineFrom);
  const indent = toggleIndent(state, line);
  if (indent === null) return;
  const existing = foldOn(state, line);
  if (existing) {
    view.dispatch({ effects: import_language.unfoldEffect.of(existing) });
    return;
  }
  const range = childRange(state, line);
  if (!range) {
    addFirstChild(view, line, indent);
    return;
  }
  const effects = [import_language.foldEffect.of(range)];
  if (!state.field(import_language.foldState, false)) effects.push(import_state.StateEffect.appendConfig.of((0, import_language.codeFolding)()));
  const head = state.selection.main.head;
  const selection = head > range.from && head <= range.to ? import_state.EditorSelection.cursor(line.to) : void 0;
  view.dispatch({ effects, selection });
}
function handleEnter(view) {
  const { state } = view;
  const sel = state.selection;
  if (sel.ranges.length !== 1 || !sel.main.empty) return false;
  const head = sel.main.head;
  const line = state.doc.lineAt(head);
  if (head !== line.to) return false;
  const indent = toggleIndent(state, line);
  if (indent === null) return false;
  if (!line.text.slice(indent.length + 1).trim()) return false;
  const folded = foldOn(state, line);
  if (folded) {
    const lastHidden = state.doc.lineAt(folded.to);
    const changes = lastHidden.number < state.doc.lines ? { from: lastHidden.to + 1, insert: indent + "+ \n" } : { from: lastHidden.to, insert: "\n" + indent + "+ " };
    const cursor = lastHidden.number < state.doc.lines ? lastHidden.to + 1 + indent.length + 2 : lastHidden.to + changes.insert.length;
    view.dispatch({ changes, selection: import_state.EditorSelection.cursor(cursor), scrollIntoView: true });
    return true;
  }
  addFirstChild(view, line, indent);
  return true;
}
var ToggleWidget = class extends import_view.WidgetType {
  constructor(open, empty) {
    super();
    this.open = open;
    this.empty = empty;
  }
  eq(other) {
    return other.open === this.open && other.empty === this.empty;
  }
  toDOM(view) {
    const el = document.createElement("span");
    el.className = "nt-toggle" + (this.open ? " is-open" : "") + (this.empty ? " is-empty" : "");
    el.setAttribute("role", "button");
    el.setAttribute("aria-expanded", String(this.open));
    el.createSpan({ cls: "nt-tri" });
    const onPress = (e) => {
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
};
var toggleLineDeco = import_view.Decoration.line({ class: "nt-toggle-line" });
function buildDecorations(view) {
  const { state } = view;
  if (!state.field(import_obsidian.editorLivePreviewField, false)) return import_view.Decoration.none;
  const builder = new import_state.RangeSetBuilder();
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
      const markerTo = /[ \t]/.test(line.text.charAt(indent.length + 1)) ? markerFrom + 2 : markerFrom + 1;
      builder.add(line.from, line.from, toggleLineDeco);
      builder.add(
        markerFrom,
        markerTo,
        import_view.Decoration.replace({ widget: new ToggleWidget(open, !range) })
      );
    }
  }
  return builder.finish();
}
var togglePlugin = import_view.ViewPlugin.fromClass(
  class {
    constructor(view) {
      this.decorations = buildDecorations(view);
    }
    update(u) {
      if (u.docChanged || u.viewportChanged || (0, import_language.foldedRanges)(u.startState) !== (0, import_language.foldedRanges)(u.state) || u.startState.field(import_obsidian.editorLivePreviewField, false) !== u.state.field(import_obsidian.editorLivePreviewField, false) || (0, import_language.syntaxTree)(u.startState) !== (0, import_language.syntaxTree)(u.state)) {
        this.decorations = buildDecorations(u.view);
      }
    }
  },
  { decorations: (v) => v.decorations }
);
var NotionTogglesPlugin = class extends import_obsidian.Plugin {
  async onload() {
    this.registerEditorExtension([
      import_state.Prec.highest(togglePlugin),
      import_state.Prec.highest(import_view.keymap.of([{ key: "Enter", run: handleEnter }]))
    ]);
    this.addCommand({
      id: "turn-into-toggle",
      name: "Turn line into toggle (or back into a bullet)",
      icon: "chevron-right-square",
      editorCallback: (editor) => this.convertLines(editor)
    });
    this.registerMarkdownPostProcessor((el, ctx) => this.decorateReadingView(el, ctx));
  }
  convertLines(editor) {
    const from = editor.getCursor("from").line;
    const to = editor.getCursor("to").line;
    const lines = [];
    for (let n = from; n <= to; n++) lines.push(n);
    const anyPlain = lines.some((n) => !TOGGLE_RE.test(editor.getLine(n)));
    editor.transaction({
      changes: lines.map((n) => {
        const text = editor.getLine(n);
        let next;
        if (!anyPlain) next = text.replace(TOGGLE_RE, "$1-");
        else if (TOGGLE_RE.test(text)) next = text;
        else if (/^\s*[-*](?=[ \t]|$)/.test(text)) next = text.replace(/^(\s*)[-*]/, "$1+");
        else if (/^\s*\d+[.)](?=[ \t]|$)/.test(text)) next = text.replace(/^(\s*)\d+[.)]/, "$1+");
        else next = text.replace(/^(\s*)(?:>\s?)?/, "$1+ ");
        return { from: { line: n, ch: 0 }, to: { line: n, ch: text.length }, text: next };
      })
    });
    if (from === to) editor.setCursor({ line: from, ch: editor.getLine(from).length });
  }
  decorateReadingView(el, ctx) {
    const items = el.querySelectorAll("li[data-line]");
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
};
