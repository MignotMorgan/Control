/**
 * The content of the controls that hold more than one value, as a text the user types: the nodes of a tree, the
 * menus of a menu bar, the pages of tabs, the columns and the rows of a table.
 *
 * CONTENTS is read by the screen editor (screeneditor.js). Each entry has the name of the value the control writes
 * (writeState): any control that writes "roots", "menus", "pages" or "columns" in the same shape is edited the
 * same way, yours included.
 *   - help              : the rules of the text, shown above it.
 *   - covers            : the other values of the control that this text sets too, which need no line of their own.
 *   - write(control)    : the content as a text.
 *   - apply(control, text, make) : sets the content from the text. make(json) creates a control (a new page).
 *
 * THE TEXTS
 *   A tree (roots): one line for each node; two spaces more at the start put it under the line above.
 *       Weapons
 *         Sword
 *         Bow
 *       Armour
 *   A menu bar (menus): the same, a menu then its items. An item: "Text = action : value | shortcut"; the action is
 *   a name declared with Actions.register (actions.js), the value a text it receives; both can be left out. A line
 *   of "-" is a separator. An item with lines under it opens them as a sub-menu. To write = or | in a text: \= and
 *   \|; to write : in the name of an action: \:.
 *       File
 *         New = newGame | Ctrl+N
 *         Options = openScreen : options
 *         -
 *         Quit = quit
 *   Tabs (pages): one line for each page, its title. The pages keep what they contain, in their order: the first
 *   line is the first page. A line more adds an empty page at the end; a line less removes the last page.
 *   A table (columns): the first line is the titles of the columns, then one line for each row; "|" between the
 *   cells. A cell that is a number is kept as a number. To write | in a cell: \|.
 *       Name | Price
 *       Sword | 12
 *       Bow | 8
 */
const STEP = "  ";
/** A text on one line. */
const flat = text => String(text ?? "").replace(/\s*\n\s*/g, " ").trim();
const escaped = (text, ...signs) => signs.reduce((result, sign) => result.replaceAll(sign, "\\" + sign), flat(text));
const lines = text => String(text).replace(/\r\n?/g, "\n").split("\n").filter(line => line.trim() !== "");

/** Cuts a line at each sign that has no backslash before it; "\|" gives the sign itself. */
function cut(text, sign){
    const parts = [""];
    for(let i = 0; i < text.length; i++){
        if(text[i] === "\\" && text[i + 1] === sign){ parts[parts.length - 1] += sign; i++; }
        else if(text[i] === sign) parts.push("");
        else parts[parts.length - 1] += text[i];
    }
    return parts.map(part => part.trim());
}
/** Cuts a text in two at the first sign that has no backslash before it: [before, after], after being null without one. */
function halve(text, sign){
    let before = "";
    for(let i = 0; i < text.length; i++){
        if(text[i] === "\\" && text[i + 1] === sign){ before += sign; i++; }
        else if(text[i] === sign) return [before.trim(), text.slice(i + 1).trim()];
        else before += text[i];
    }
    return [before.trim(), null];
}
/** The lines as a tree, by the spaces at their start: [{ text, children }]. */
function outline(text){
    const roots = [];
    const open = [{ indent: -1, children: roots }];
    for(const line of lines(text)){
        const indent = line.replace(/\t/g, STEP).match(/^ */)[0].length;
        while(open[open.length - 1].indent >= indent) open.pop();
        const entry = { text: line.trim(), children: [] };
        open[open.length - 1].children.push(entry);
        open.push({ indent, children: entry.children });
    }
    return roots;
}
/** The nodes there were, by the texts that lead to them: what the text does not say is kept from them. */
function byPath(nodes, under, path = "", found = new Map()){
    for(const node of nodes ?? []){
        if(node === null || typeof node !== 'object') continue;
        const here = path + "\n" + flat(node.text);
        if(!found.has(here)) found.set(here, node);
        if(Array.isArray(node[under])) byPath(node[under], under, here, found);
    }
    return found;
}
/** A cell as a value: a number when the text is exactly one. */
const cell = text => text !== "" && String(Number(text)) === text ? Number(text) : text;

export const CONTENTS = {
    roots: {
        help: "One line for each node.\nTwo spaces at the start of a line put it under the line above.",
        write(control){
            const result = [];
            const walk = (nodes, depth) => {
                for(const node of nodes ?? []){
                    result.push(STEP.repeat(depth) + flat(node.text));
                    walk(node.children, depth + 1);
                }
            };
            walk(control.roots, 0);
            return result.join("\n");
        },
        apply(control, text){
            // A node that was open stays open.
            const before = byPath(control.roots, 'children');
            const build = (entries, path) => entries.map(entry => {
                const here = path + "\n" + entry.text;
                const node = { text: entry.text };
                if(entry.children.length > 0){
                    node.children = build(entry.children, here);
                    if(before.get(here)?.expanded === true) node.expanded = true;
                }
                return node;
            });
            control.readState({ roots: build(outline(text), "") });
        }
    },
    menus: {
        help: "One line for each menu; its items under it, after two spaces.\nAn item: Text = action : value | shortcut. A line of - separates.",
        write(control){
            const result = [];
            const walk = (items, depth) => {
                for(const item of items ?? []){
                    if(item.separator === true){ result.push(STEP.repeat(depth) + "-"); continue; }
                    let line = escaped(item.text, "=", "|");
                    if(depth > 0 && typeof item.action === 'string' && item.action !== ""){
                        line += " = " + escaped(item.action, ":", "|");
                        if(typeof item.value === 'string' && flat(item.value) !== "") line += " : " + escaped(item.value, "|");
                    }
                    if(depth > 0 && typeof item.shortcut === 'string' && item.shortcut !== "") line += " | " + flat(item.shortcut);
                    result.push(STEP.repeat(depth) + line);
                    if(Array.isArray(item.items)) walk(item.items, depth + 1);
                }
            };
            walk(control.menus, 0);
            return result.join("\n");
        },
        apply(control, text){
            // What the text does not say (enabled: false…) is kept from the item that had the same texts above it.
            const before = byPath(control.menus, 'items');
            const build = (entries, path, depth) => entries.map(entry => {
                if(depth > 0 && /^-+$/.test(entry.text)) return { separator: true };
                const [left, shortcut = ""] = cut(entry.text, "|");
                // After the first "=": the action, then after the first ":" the value, which may hold any sign.
                const [name, right] = halve(left, "=");
                const [action, value] = halve(right ?? "", ":");
                const here = path + "\n" + name;
                const { text: was, items, action: old, value: given, shortcut: sign, separator, ...kept } = before.get(here) ?? {};
                const item = { ...kept, text: name };
                if(depth > 0 && action !== "") item.action = action;
                if(depth > 0 && action !== "" && value !== null && value !== "") item.value = value;
                if(depth > 0 && shortcut !== "") item.shortcut = shortcut;
                if(depth === 0 || entry.children.length > 0) item.items = build(entry.children, here, depth + 1);
                return item;
            });
            control.readState({ menus: build(outline(text), "", 0) });
        }
    },
    pages: {
        help: "One line for each page: its title.\nA line more adds a page; a line less removes the last one.",
        write(control){ return control.pages.map(page => flat(page.title)).join("\n"); },
        apply(control, text, make){
            const titles = lines(text).map(line => line.trim());
            const pages = control.pages;
            titles.forEach((title, index) => {
                if(index < pages.length) pages[index].title = title;
                else control.addPage(title, make({ type: 'control', x: 0, y: 0, width: 100, height: 100, border: [0, 0, 0, 0] }));
            });
            for(let index = pages.length - 1; index >= titles.length; index--) control.removePage(index).dispose();
        }
    },
    columns: {
        covers: ['items'],
        help: "The first line: the titles of the columns, with | between them.\nThen one line for each row: its cells, with | between them.",
        write(control){
            const columns = control.columns;
            if(columns.length === 0) return "";
            const result = [columns.map(column => escaped(column.title, "|")).join(" | ")];
            // The rows of the program (objects of its own) are not shown: they are not written with the screen.
            if(control.writeState().items !== undefined)
                for(const item of control.items) result.push(columns.map(column => escaped(item?.[column.key], "|")).join(" | "));
            return result.join("\n");
        },
        apply(control, text){
            const [first, ...rows] = lines(text);
            const taken = new Set();
            // A column keeps its place: its width, its alignment and its key stay with it when its title changes.
            const columns = (first === undefined ? [] : cut(first, "|")).map((title, index) => {
                const column = { ...control.columns[index], title };
                let key = column.key ?? (title === "" ? "column" + (index + 1) : title);
                for(let n = 2; taken.has(key); n++) key = (column.key ?? title) + n;
                taken.add(key);
                column.key = key;
                return column;
            });
            const state = { columns };
            if(control.writeState().items !== undefined)
                state.items = rows.map(row => {
                    const cells = cut(row, "|");
                    return Object.fromEntries(columns.map((column, index) => [column.key, cell(cells[index] ?? "")]));
                });
            control.readState(state);
        }
    }
};
