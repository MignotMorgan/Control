/**
 * ScreenEditor: an editor of screens, to open in a program.
 *
 * A screen is a window and what it contains. The editor shows three windows:
 *   - "Tools": the file (New, Open, Save), undo and redo, copy and paste, the order, "Try the screen", and the
 *     palette, which lists the types known to Controls (serialize.js), yours included once registered. A type is
 *     dragged onto the screen, or chosen and added by "Add to the screen".
 *   - the screen being designed (selecting = true): a click selects a control; the arrows move it, the right
 *     button moves and resizes it, the Delete key removes it, Escape selects nothing. A click on the title of a
 *     tab also shows its page, to fill it.
 *   - "Properties": one line for each value the selected control writes (writeState): a text, a number, a check
 *     box, a list of texts. Enter, or leaving the field, applies it (readState). The lines "on click",
 *     "on change"… name the action an event calls (control.actions, actions.js); under each, "its value" is the
 *     text the screen gives to that action. Nothing here knows the types: a
 *     control of your own shows what its writeState gives. What holds more than a value (the nodes of a tree, the
 *     menus of a menu bar, the pages of tabs, the columns and the rows of a table) has a button "Edit…", which
 *     opens it as a text in a fourth window, "Content": see content.js for the rules of these texts.
 *
 *     import { ScreenEditor } from './Editor/screeneditor.js';
 *     Controls.register(FactoryGauge);                        // your own controls, before the editor is created
 *     Actions.register('startGame', control => …);            // your actions: the editor offers their names
 *     const editor = new ScreenEditor({ storageKey: 'my-game-menu' });
 *
 * OPTIONS, all optional:
 *   - desktop (Core)        : the desktop the editor opens in. It is put in edit mode.
 *   - storageKey ('control-screen') : the name under which "Save" keeps the screen.
 *   - storage (browser.js)  : where it is kept: an object with get(key) and set(key, value), in JSON values.
 *   - files (browser.js)    : the files of the user, for "Export" and "Import": an object with save(name, text)
 *                             and open(), a promise of { name, text } or of null.
 *   - types (null)          : the types of the palette; null: every registered type, except the windows.
 *   - starts ({})           : what a new control of a type starts with, beside its type: { gauge: { width: 160 } }.
 *   - screen (null)         : a function that returns the window shown when nothing is saved; null: an empty one.
 *   - windowFactory (FactoryWindow) : the factory of the windows of the editor and of a new screen.
 *
 * WHAT THE PROGRAM CAN DO: newScreen(), open(), save(), load(json), exportFile(name), importFile(), undo(), redo(), copy(), paste(), duplicate(),
 * order(front), add(type, x, y, parent), show(window), written(), record(), say(text), dispose(),
 * contentText(control), setContentText(text, control), editContent(control);
 * and read: screen, selection, tools, panel, contentWindow, types, trying (get/set), canUndo, canRedo.
 *
 * Undo and redo go back through the states of the screen, kept as JSON after each change; copy, paste and
 * duplicate go through the JSON of the control too. Functions are not saved: an action is, by its name.
 * The shortcuts, while the screen is edited: Ctrl or Cmd with Z, Y, Shift+Z, C, V, D.
 */
import { Core } from '../core.js';
import { storage as browserStorage, files as browserFiles } from '../browser.js';
import { Controls } from '../serialize.js';
import { Actions } from '../actions.js';
import { Events } from '../events.js';
import { Factory } from '../factory.js';
import { byUser, nudge } from '../transformation.js';
import { FactoryWindow } from '../Controls/controlwindow.js';
import { FactoryLabel } from '../Controls/controllabel.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { FactoryCheckBox } from '../Controls/controlcheckbox.js';
import { FactoryList } from '../Controls/controllist.js';
import { FactoryText } from '../Controls/controltext.js';
import { FactoryScrollBar } from '../Controls/controlscrollbar.js';
import { FactoryDropDown } from '../Controls/controldropdown.js';
import { matchesShortcut } from '../Controls/controlmenu.js';
import { CONTENTS } from './content.js';

// What a new control starts with, beside its type: a size that suits it and something to show. A type that is
// not here (one of yours) starts at 140 × 32, unless the option starts says otherwise.
const STARTS = {
    control: { height: 100 },
    label: { height: 24, text: "Label" },
    button: { text: "Button" },
    checkBox: { height: 24, text: "Check box" },
    scrollBar: { width: 16, height: 120 },
    list: { height: 100, items: ["One", "Two", "Three"] },
    tree: { width: 180, height: 120, roots: [{ text: "One", expanded: true, children: [{ text: "Two" }] }, { text: "Three" }] },
    table: { width: 220, height: 120, columns: [{ title: "Name", key: "Name" }, { title: "Value", key: "Value" }], items: [{ Name: "One", Value: 1 }, { Name: "Two", Value: 2 }] },
    splitter: { width: 6, height: 120 },
    dropDown: { items: ["One", "Two", "Three"], selectedIndex: 0 },
    tabs: { width: 220, height: 120, pages: [{ title: "One", control: { type: 'control', x: 0, y: 0, width: 100, height: 100, border: [0, 0, 0, 0] } },
        { title: "Two", control: { type: 'control', x: 0, y: 0, width: 100, height: 100, border: [0, 0, 0, 0] } }] },
    text: { height: 80 },
    richText: { width: 220, height: 120 },
    menuBar: { width: 220, height: 28, menus: [{ text: "Menu", items: [{ text: "One" }, { text: "Two" }] }] }
};
// What the editor sets on the controls to design them, and takes out of what it saves.
const EDITOR_ONLY = ['canMove', 'canResize', 'canDrop'];
const HISTORY = 50;                       // the states kept to undo
const ROW = 28, NAME = 136, FIELD = 160;  // a line of the panel: its height, the width of the name and of the field
const PLACE = ['x', 'y', 'width', 'height'];
const SHORTCUTS = [["Ctrl+Z", 'undo'], ["Ctrl+Y", 'redo'], ["Ctrl+Shift+Z", 'redo'], ["Ctrl+C", 'copy'], ["Ctrl+V", 'paste'], ["Ctrl+D", 'duplicate']];

/** Creates a control with this factory, sets its properties and places it in its parent. */
function put(parent, factory, place, properties = {}){
    const control = Object.assign(factory.create(...place), properties);
    parent.add(control);
    return control;
}
/** Takes out of the JSON of a control, and of what it contains, what the editor set to design it. */
function clean(json){
    for(const name of EDITOR_ONLY) delete json[name];
    (json.children ?? []).forEach(clean);
    return json;
}
/** A value as the text of its field. */
function shown(kind, value){
    if(value === null || value === undefined) return "";
    if(kind === 'list') return value.join(", ");
    return String(value).replaceAll("\n", "\\n");
}
const read = (control, key) => PLACE.includes(key) ? control.writePlace()[key] : control.writeState()[key];

export class ScreenEditor {
    #desktop;
    #storage;
    #storageKey;
    #files;
    #types;
    #starts;
    #firstScreen;
    #WindowFactory;
    #screen = null;
    #tools = null;
    #panel = null;
    #palette = null;
    #status = null;
    #trial = null;
    #bar = null;
    #holder = null;
    #sheet = null;
    #rows = [];
    // The window "Content", while it is open, and the control whose content it shows.
    #content = null;
    #contentOf = null;
    // Undo and redo: the states of the screen, as texts of JSON.
    #history = [];
    #position = -1;
    // The selected control was moved, resized or removed: its new state is noted once the gesture is over.
    #changed = false;
    // The chosen tab, row or item of the selected control when it was last looked at: a press on the title of a tab changes it.
    #index = undefined;
    #clipboard = null;
    // The values every control writes (those a class adds come first in the panel), and the events a plain control
    // has a method for (onMove, onResize): the others are those its class adds.
    #common;
    #plainEvents;
    // The numbers that can be left empty, for "no limit": those seen empty once.
    #emptiable = new Set();
    #follow = () => { this.#changed = true; this.#refresh(); };
    #undoing = [];       // what dispose() takes back
    #shortcutBefore = null;
    #disposed = false;

    constructor({ desktop = Core, storageKey = 'control-screen', storage = browserStorage, files = browserFiles, types = null, starts = {}, screen = null, windowFactory = FactoryWindow } = {}){
        this.#desktop = desktop;
        this.#storage = storage;
        this.#storageKey = storageKey;
        this.#files = files;
        // Windows are not placed inside a window.
        this.#types = (types ?? Controls.types.filter(type => type !== 'form' && type !== 'window')).slice();
        this.#starts = { ...STARTS, ...starts };
        this.#firstScreen = screen;
        this.#WindowFactory = windowFactory;
        desktop.editing = true;

        const plain = new Factory(desktop).create(0, 0, 10);
        this.#common = new Set(Object.keys(plain.writeState()));
        this.#plainEvents = new Set(Events.names.filter(name => typeof plain[Events.method(name)] === 'function'));
        plain.dispose();

        this.#buildTools();
        this.#buildPanel();
        // The panel follows the selection, and the place of the selected control while it is moved or resized.
        this.#undoing.push(desktop.events.on('select', (sender, control, before) => {
            if(before !== null){ before.events.off('move', this.#follow); before.events.off('resize', this.#follow); }
            if(control !== null){ control.events.on('move', this.#follow); control.events.on('resize', this.#follow); }
            if(control !== this.#contentOf) this.#closeContent();
            this.#build(control);
        }));
        // The screen itself is not removed by the Delete key: "New" empties it.
        this.#undoing.push(desktop.events.on('remove', (sender, control, event) => {
            if(control === this.#screen) event.cancel = true;
            else if(this.#inScreen(control)) this.#changed = true;
        }));
        // The shortcuts of the editor, while the screen is edited. A text field of the panel keeps its own (Ctrl+Z,
        // Ctrl+C…), and the shortcuts the program had before the editor still work.
        this.#shortcutBefore = desktop.shortcut;
        desktop.shortcut = keys => this.#shortcut(keys) ?? (typeof this.#shortcutBefore === 'function' ? this.#shortcutBefore(keys) : null);

        this.#build(null);
        if(!this.open()){
            this.show(typeof this.#firstScreen === 'function' ? this.#firstScreen() : this.#blank());
            this.say("Drag a type onto the screen.");
        }
        this.record();
    }

    /** The window being designed. */
    get screen(){ return this.#screen; }
    /** The selected control, if it is the screen or in it; or null. */
    get selection(){
        const selected = this.#desktop.selection;
        return selected !== null && this.#inScreen(selected) ? selected : null;
    }
    get tools(){ return this.#tools; }
    get panel(){ return this.#panel; }
    /** The window "Content", while it is open; or null. */
    get contentWindow(){ return this.#content !== null && this.#content.desktop !== null ? this.#content : null; }
    /** The types of the palette. */
    get types(){ return this.#types.slice(); }
    get canUndo(){ return this.#position > 0; }
    get canRedo(){ return this.#position < this.#history.length - 1; }
    /** Is the screen being tried? The desktop is then in use: the controls work, nothing is selected. */
    get trying(){ return !this.#desktop.editing; }
    set trying(value){
        this.#desktop.editing = value !== true;
        this.#trial.checked = value === true;
        if(value === true) this.#desktop.selection = null;
        this.say(value === true ? "In use: the controls work." : "Edited: a click selects.");
    }
    /** Writes a word in the status line of the tools. */
    say(text){ this.#status.text = String(text); }

    // --- The screen ---

    #inScreen(control){
        if(this.#screen === null) return false;
        for(let current = control; current !== null && current !== undefined; current = current.parent)
            if(current === this.#screen) return true;
        return false;
    }
    /** Makes a control of the screen, and what it contains, ready to be designed. */
    #prepare(control){
        if(control !== this.#screen){
            // The page of tabs fills them: it is not moved.
            const page = control.parent !== null && typeof control.parent.addPage === 'function';
            control.canMove = !page;
            control.canResize = !page;
        }
        // The screen and the plain controls hold others: a type dropped on them is created there.
        if(control === this.#screen || control.type === 'control'){
            control.canDrop = true;
            control.events.on('dragOver', (target, event) => { if(event.source !== this.#palette) event.cancel = true; });
            control.events.on('drop', (target, event) => {
                if(event.source === this.#palette) this.add(event.data, event.x - target.border.left, event.y - target.border.top, target);
            });
        }
        for(const child of control.children) if(!child.owned) this.#prepare(child);
    }
    /** Shows this window as the screen being designed; the one before is closed. The state is not noted: record() does. */
    show(window){
        const before = this.#screen;
        this.#closeContent();
        this.#screen = window;
        if(before !== null && before !== window && before.desktop !== null) before.dispose();
        window.id = 'screen';
        window.selecting = true;
        this.#prepare(window);
        this.#desktop.selection = null;
    }
    #blank(){
        const window = new this.#WindowFactory(this.#desktop).create(270, 20, 460, 340);
        window.title = "Screen";
        return window;
    }
    /** An empty screen. */
    newScreen(){
        this.show(this.#blank());
        this.record();
        this.say("A new screen.");
    }
    /** The JSON of the screen, { version, control }, without what the editor set to design it. */
    written(){
        const json = Controls.toJSON(this.#screen);
        clean(json.control);
        return json;
    }
    /** Keeps the screen under storageKey. Returns false if it could not be kept. */
    save(){
        const kept = this.#storage.set(this.#storageKey, this.written()) !== false;
        this.say(kept ? "Saved." : "The screen could not be saved.");
        return kept;
    }
    /** Opens what was saved. Returns false, and keeps the screen, if there is nothing or if it cannot be read. */
    open(){
        const json = this.#storage.get(this.#storageKey);
        if(json === null || json === undefined){ this.say("Nothing is saved yet."); return false; }
        return this.load(json);
    }
    /**
     * Shows the screen this JSON describes (what written() gives). Returns false, and keeps the screen, if it is
     * not a screen: an unknown type, another version, a control that is not a window…
     */
    load(json, done = "Opened."){
        let window;
        try{ window = Controls.fromJSON(json, this.#desktop); }
        catch(error){ this.say("Cannot open: " + error.message); return false; }
        if(!window.isForm()){ window.dispose(); this.say("Cannot open: it is not a window."); return false; }
        this.show(window);
        this.record();
        this.say(done);
        return true;
    }
    /** Gives the screen to the user as a file of JSON, named after storageKey by default. Returns false if it could not. */
    exportFile(name = this.#storageKey + '.json'){
        const given = this.#files.save(name, JSON.stringify(this.written(), null, 2)) !== false;
        this.say(given ? "Exported as " + name + "." : "The file could not be written.");
        return given;
    }
    /** Asks the user for a file and shows the screen it holds. A promise of true, or of false if nothing was opened. */
    async importFile(){
        const file = await this.#files.open();
        if(this.#disposed) return false;
        if(file === null || file === undefined){ this.say("No file was chosen."); return false; }
        let json;
        try{ json = JSON.parse(file.text); }
        catch{ this.say("Cannot open " + file.name + ": it is not JSON."); return false; }
        return this.load(json, "Imported " + file.name + ".");
    }

    // --- Adding controls ---

    /** A first id that no control of the screen has, nor those already taken: button1, button2… */
    #freeId(type, taken = new Set()){
        for(let n = 1; ; n++) if(this.#screen.find(type + n) === null && !taken.has(type + n)) return type + n;
    }
    /** Gives the JSON of a control, and of what it contains, ids that the screen does not have yet: button1, page1… */
    #rename(json, taken = new Set(), name = json.type){
        json.id = this.#freeId(name, taken);
        taken.add(json.id);
        (json.children ?? []).forEach(child => this.#rename(child, taken));
        // The pages of tabs are controls too.
        if(Array.isArray(json.pages)) json.pages.forEach(page => { if(page !== null && typeof page === 'object' && page.control) this.#rename(page.control, taken, 'page'); });
        return json;
    }
    /** Creates in parent the control this JSON describes, and selects it. The JSON is the way that works for every type. */
    #insert(parent, json, done){
        let control;
        try{
            control = Controls.fromJSON(json, this.#desktop);
        } catch(error){
            this.say("Cannot create " + json.type + ": " + error.message);
            return null;
        }
        // Movable before it is added: a fixed control would go behind the movable ones.
        control.canMove = true;
        // Beside the pages of tabs, it becomes a page.
        if(typeof parent.addPage === 'function') parent.addPage("Page " + (parent.pages.length + 1), control);
        else if(!parent.add(control)){ control.dispose(); this.say("It does not fit there."); return null; }
        this.#prepare(control);
        this.#desktop.focus = null;
        this.#desktop.selection = control;
        this.say(done + " " + control.id + ".");
        this.record();
        return control;
    }
    /** Creates a control of this type at (x, y) in parent (the screen by default), and selects it. Returns it, or null. */
    add(type, x = 20, y = 20, parent = this.#screen){
        if(!this.#types.includes(type)){ this.say("The palette has no " + type + "."); return null; }
        // What it starts with is copied: the controls do not share it. Its pages, if any, get ids of their own.
        const start = JSON.parse(JSON.stringify(this.#starts[type] ?? {}));
        return this.#insert(parent, this.#rename({ type, x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)), width: 140, height: 32, ...start }), "Added");
    }

    // --- Undo and redo ---

    /** Notes the state of the screen, if it is not the one already noted. What could be redone is forgotten. */
    record(){
        this.#changed = false;
        if(this.#screen === null) return;
        const state = JSON.stringify(this.written());
        if(state === this.#history[this.#position]) return;
        this.#history.splice(this.#position + 1);
        this.#history.push(state);
        if(this.#history.length > HISTORY) this.#history.shift();
        this.#position = this.#history.length - 1;
    }
    /** Shows the noted state again, and selects the control that was selected, found by its id. */
    #restore(){
        const desktop = this.#desktop;
        const before = this.#screen;
        const selected = desktop.selection === null ? null : desktop.selection === before ? before : desktop.selection.id;
        this.show(Controls.fromJSON(JSON.parse(this.#history[this.#position]), desktop));
        if(selected === before) desktop.selection = this.#screen;
        else if(typeof selected === 'string' && selected !== "") desktop.selection = this.#screen.find(selected);
    }
    undo(){
        if(this.#changed) this.record();
        if(!this.canUndo){ this.say("Nothing to undo."); return false; }
        this.#position--;
        this.#restore();
        this.say("Undone.");
        return true;
    }
    redo(){
        if(this.#changed) this.record();
        if(!this.canRedo){ this.say("Nothing to redo."); return false; }
        this.#position++;
        this.#restore();
        this.say("Redone.");
        return true;
    }

    // --- Copy, paste, duplicate, order ---

    /** The selected control, if it is one of the screen and not the screen itself; null, with a word, otherwise. */
    #chosen(){
        const control = this.selection;
        if(control !== null && control !== this.#screen) return control;
        this.say("Select a control of the screen first.");
        return null;
    }
    copy(){
        const control = this.#chosen();
        if(control === null) return false;
        this.#clipboard = clean(control.write());
        this.say("Copied " + control.id + ".");
        return true;
    }
    /** Creates the copied control again, a little lower and to the right, beside the selected control or in the screen. Returns it, or null. */
    paste(){
        if(this.#clipboard === null){ this.say("Nothing is copied."); return null; }
        const selected = this.selection;
        const parent = selected !== null && selected !== this.#screen && selected.parent !== null ? selected.parent : this.#screen;
        // Each paste a step further than the one before.
        this.#clipboard.x += 16;
        this.#clipboard.y += 16;
        return this.#insert(parent, this.#rename(JSON.parse(JSON.stringify(this.#clipboard))), "Pasted");
    }
    /** A copy of the selected control beside it, without touching what was copied. Returns it, or null. */
    duplicate(){
        const control = this.#chosen();
        if(control === null) return null;
        const json = clean(control.write());
        json.x += 16;
        json.y += 16;
        return this.#insert(control.parent, this.#rename(json), "Duplicated as");
    }
    /** Puts the selected control in front of those of its parent (true), or behind them (false). */
    order(front){
        const control = this.#chosen();
        if(control === null) return false;
        const children = control.parent.children;
        children.splice(children.indexOf(control), 1);
        if(front) children.push(control);
        else children.unshift(control);
        this.say(control.id + (front ? " is in front." : " is behind."));
        this.record();
        return true;
    }
    #shortcut(keys){
        if(!this.#desktop.editing || this.#disposed) return null;
        // On a Mac, Cmd does what Ctrl does elsewhere.
        const pressed = { ...keys, ctrl: keys.ctrl === true || keys.meta === true, meta: false };
        const found = SHORTCUTS.find(([shortcut]) => matchesShortcut(shortcut, pressed));
        return found === undefined ? null : () => this[found[1]]();
    }

    // --- The tools: the file, the palette ---

    #buildTools(){
        const desktop = this.#desktop;
        const tools = this.#tools = new this.#WindowFactory(desktop).create(20, 20, 230, 670);
        tools.id = 'tools';
        tools.title = "Tools";
        tools.closable = false;
        // A button of the tools does its work, then gives the keys back to the selection: Delete and the arrows go on.
        const handing = action => () => { action(); desktop.focus = null; };
        const tool = (text, id, action) => Object.assign(put(tools, new FactoryButton(desktop), [0, 0, 100, 30], { dock: 'top', id, text }), { onClick: handing(action) });
        /** Two buttons side by side, in a row docked at the top. */
        const pair = (...buttons) => {
            const row = put(tools, new Factory(desktop), [0, 0, 228, 30, 0], { dock: 'top', canFocus: false, clip: true });
            buttons.forEach(([text, id, action], index) =>
                Object.assign(put(row, new FactoryButton(desktop), [index * 114, 0, 114, 30], { id, text }), { onClick: handing(action) }));
        };
        tool("New", 'new', () => this.newScreen());
        tool("Open", 'open', () => this.open());
        tool("Save", 'save', () => this.save());
        pair(["Export", 'export', () => this.exportFile()], ["Import", 'import', () => { this.importFile(); }]);
        pair(["Undo", 'undo', () => this.undo()], ["Redo", 'redo', () => this.redo()]);
        pair(["Copy", 'copy', () => this.copy()], ["Paste", 'paste', () => this.paste()]);
        pair(["To front", 'front', () => this.order(true)], ["To back", 'back', () => this.order(false)]);
        const trial = this.#trial = put(tools, new FactoryCheckBox(desktop), [0, 0, 100, 30], { dock: 'top', id: 'try', text: "Try the screen" });
        trial.onChange = () => { this.trying = trial.checked; };
        this.#status = put(tools, new FactoryLabel(desktop), [0, 0, 100, 40, 4], { dock: 'bottom', id: 'status' });
        Object.assign(put(tools, new FactoryButton(desktop), [0, 0, 100, 30], { dock: 'bottom', id: 'add', text: "Add to the screen" }), {
            onClick: handing(() => {
                const palette = this.#palette;
                if(palette.selectedIndex === -1){ this.say("Choose a type first."); return; }
                // Each new control a little lower than the one before, so that they do not hide each other.
                const step = (this.#screen.children.length % 8) * 16;
                this.add(this.#types[palette.selectedIndex], 20 + step, 20 + step);
            })
        });
        this.#palette = put(tools, new FactoryList(desktop), [0, 0, 100, 100], { dock: 'fill', id: 'palette', items: this.#types.slice(), dragRows: true });
    }

    // --- The properties of the selected control ---

    #buildPanel(){
        const desktop = this.#desktop;
        const panel = this.#panel = new this.#WindowFactory(desktop).create(750, 20, 340, 560);
        panel.id = 'properties';
        panel.title = "Properties";
        panel.closable = false;
        this.#bar = put(panel, new FactoryScrollBar(desktop), [0, 0, 14, 100], { dock: 'right', id: 'scroll', canFocus: false });
        // The lines are on a sheet as tall as needed, which slides behind the opening of holder.
        const holder = this.#holder = put(panel, new Factory(desktop), [0, 0, 100, 100, 0], { dock: 'fill', id: 'holder', canFocus: false, clip: true });
        holder.customTheme().background.rectangle.lineWidth = 0;
        holder.tick = () => this.#place();
    }
    /** At each frame: notes a finished gesture, and places the sheet of the lines behind its opening. */
    #place(){
        const desktop = this.#desktop, holder = this.#holder, bar = this.#bar, sheet = this.#sheet;
        // A press on the title of a tab showed another page (designDown): the panel says so, and it can be undone.
        const selected = desktop.selection;
        if(selected !== null && selected.selectedIndex !== this.#index){
            this.#index = selected.selectedIndex;
            this.#changed = true;
            this.#refresh();
        }
        // The gesture on the selected control is over: its state is noted, to be undone.
        if(this.#changed && desktop.transformation.control === null) this.record();
        if(sheet === null) return;
        const hidden = Math.max(0, sheet.size.height - holder.size.height);
        bar.max = hidden;
        bar.page = Math.max(1, holder.size.height);
        bar.step = ROW;
        bar.visible = hidden > 0;
        if(sheet.size.width !== holder.size.width) sheet.resize.to(holder.size.width, sheet.size.height);
        sheet.move.to(holder.absolute.x, holder.absolute.y - Math.round(bar.value));
    }
    /** The events this control is made to tell: those its class has a method for (onClick, onChange…), and those that already have an action. */
    #eventsOf(control){
        const named = Object.keys(control.actions ?? {});
        return Events.names.filter(name => named.includes(name) || (!this.#plainEvents.has(name) && typeof control[Events.method(name)] === 'function'));
    }
    /** The choices of an action line: none, the declared actions, and the one the control names if it is not declared. */
    #choices(control, event){
        const current = Actions.named(control.actions[event])?.action ?? "";
        const names = Actions.names;
        return ["(none)", ...names, ...(current !== "" && !names.includes(current) ? [current + " (not declared)"] : [])];
    }
    /** What the panel can show of a value: 'boolean', 'number', 'string', 'list' (texts, numbers), 'content' (edited as a text, content.js), or null. */
    #kindOf(key, value){
        if(CONTENTS[key] !== undefined && Array.isArray(value)) return 'content';
        if(value === null){ this.#emptiable.add(key); return 'number'; }
        if(typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') return typeof value;
        if(Array.isArray(value) && value.every(item => typeof item === 'string' || typeof item === 'number')) return 'list';
        return null;
    }
    /** The value a field's text stands for; undefined if it is not one. */
    #parsed(key, kind, text){
        if(kind === 'string') return text.replaceAll("\\n", "\n");
        if(kind === 'list') return text.split(",").map(item => item.trim()).filter(item => item !== "");
        if(text.trim() === "") return this.#emptiable.has(key) ? null : undefined;
        const number = Number(text);
        return Number.isFinite(number) ? number : undefined;
    }
    /** Writes the value in the control, as the user would; a value the control refuses changes nothing. */
    #apply(control, key, value){
        if(value === undefined || control.desktop === null) return;
        try{
            if(key === 'x') nudge(control, value - control.inside.x, 0);
            else if(key === 'y') nudge(control, 0, value - control.inside.y);
            else if(key === 'width' && value !== null) byUser(control, () => control.resize.to(Math.max(1, value), control.size.height));
            else if(key === 'height' && value !== null) byUser(control, () => control.resize.to(control.size.width, Math.max(1, value)));
            else if(!PLACE.includes(key)) control.readState({ [key]: value }, json => Controls.fromJSON(json, this.#desktop));
        } catch(error){
            this.say(key + ": " + error.message);
        }
        this.record();
    }
    /** Names the action of this event of the control, alone or with the text it receives; an empty name removes it. */
    #setAction(control, event, action, value){
        const actions = { ...control.actions };
        if(action === "") delete actions[event];
        else actions[event] = value === "" ? action : { action, value };
        this.#apply(control, 'actions', actions);
    }
    /** Shows in each line the value the control has now; not in the field being typed in, unless all is true. */
    #refresh(all = false){
        for(const row of this.#rows){
            if(row.kind === 'content') continue;
            if(row.kind === 'value'){
                const value = Actions.named(row.control.actions[row.event])?.value ?? "";
                if((all || this.#desktop.focus !== row.editor) && row.editor.text !== value) row.editor.setText(value);
                continue;
            }
            if(row.kind === 'action'){
                const current = Actions.named(row.control.actions[row.event])?.action ?? "";
                row.editor.items = this.#choices(row.control, row.event);
                row.editor.selectedIndex = current === "" ? 0 : Actions.names.includes(current) ? 1 + Actions.names.indexOf(current) : row.editor.items.length - 1;
                continue;
            }
            const value = read(row.control, row.key);
            if(row.kind === 'boolean') row.editor.checked = value === true;
            else if((all || this.#desktop.focus !== row.editor) && row.editor.text !== shown(row.kind, value)) row.editor.setText(shown(row.kind, value));
        }
    }
    /** Builds the lines of the panel for this control, or its help if nothing is selected. */
    #build(control){
        const desktop = this.#desktop;
        if(this.#sheet !== null) this.#sheet.dispose();
        this.#rows = [];
        this.#index = control?.selectedIndex;
        this.#bar.value = 0;
        const keys = [];
        if(control !== null){
            const state = control.writeState();
            // What is edited with a content (the rows of a table, with its columns) has no line of its own.
            const covered = new Set(Object.keys(state).filter(key => this.#kindOf(key, state[key]) === 'content').flatMap(key => CONTENTS[key].covers ?? []));
            const names = Object.keys(state).filter(key => !EDITOR_ONLY.includes(key) && key !== 'id' && !covered.has(key));
            for(const key of ['id', ...PLACE, ...names.filter(key => !this.#common.has(key)), ...names.filter(key => this.#common.has(key))]){
                const kind = PLACE.includes(key) ? 'number' : this.#kindOf(key, state[key]);
                if(kind !== null) keys.push({ key, kind });
            }
            // After the id and the place: what its events do.
            // Under each one, the text the screen gives to its action.
            keys.splice(5, 0, ...this.#eventsOf(control).flatMap(event => [{ key: 'on ' + event, kind: 'action', event }, { key: 'on ' + event + ' value', kind: 'value', event }]));
        }
        const sheet = this.#sheet = put(this.#holder, new Factory(desktop), [0, 0, NAME + FIELD + 12, Math.max(ROW, keys.length * ROW + 6), 0], { id: 'sheet', canFocus: false });
        sheet.customTheme().background.rectangle.lineWidth = 0;
        if(control === null){
            put(sheet, new FactoryLabel(desktop), [8, 8, NAME + FIELD, 60], { id: 'nothing', text: "Nothing is selected.\nClick a control of the screen." });
            sheet.resize.to(sheet.size.width, 80);
            return;
        }
        keys.forEach(({ key, kind, event }, index) => {
            const y = 4 + index * ROW;
            put(sheet, new FactoryLabel(desktop), kind === 'value' ? [20, y, NAME - 20, ROW - 4] : [8, y, NAME - 8, ROW - 4], { text: kind === 'value' ? "its value" : key });
            let editor;
            if(kind === 'action'){
                editor = put(sheet, new FactoryDropDown(desktop), [NAME, y, FIELD, ROW - 4], { id: 'p-' + key.replace(' ', '-'), items: this.#choices(control, event) });
                editor.onChange = () => {
                    // Another action keeps the value that was typed; no action has none.
                    if(editor.selectedIndex === 0) this.#setAction(control, event, "", "");
                    else if(editor.selectedIndex <= Actions.names.length) this.#setAction(control, event, Actions.names[editor.selectedIndex - 1], Actions.named(control.actions[event])?.value ?? "");
                    this.#refresh(true);
                };
            } else if(kind === 'value'){
                editor = put(sheet, new FactoryText(desktop), [NAME, y, FIELD, ROW - 4, 1], { id: 'p-' + key.replaceAll(' ', '-'), multiline: false, acceptsTab: false });
                Object.assign(editor.customTheme().text.margin, { top: 3, right: 4, bottom: 3, left: 4 });
                const commit = () => {
                    const named = Actions.named(control.actions[event]);
                    const value = editor.text.trim();
                    if(named === null){ if(value !== "") this.say("Choose an action first."); }
                    else if(value !== (named.value ?? "")) this.#setAction(control, event, named.action, value);
                    this.#refresh(true);
                };
                editor.events.on('keyDown', (field, pressed) => { if(pressed.key === 'Enter') commit(); });
                editor.events.on('blur', () => { if(control.desktop !== null && !this.#disposed) commit(); });
            } else if(kind === 'content'){
                editor = put(sheet, new FactoryButton(desktop), [NAME, y, FIELD, ROW - 4], { id: 'p-' + key, text: "Edit…" });
                editor.onClick = () => { this.editContent(control); };
            } else if(kind === 'boolean'){
                editor = put(sheet, new FactoryCheckBox(desktop), [NAME, y, FIELD, ROW - 4], { id: 'p-' + key });
                editor.onChange = () => { this.#apply(control, key, editor.checked); this.#refresh(true); };
            } else {
                editor = put(sheet, new FactoryText(desktop), [NAME, y, FIELD, ROW - 4, 1], { id: 'p-' + key, multiline: false, acceptsTab: false });
                // A field of one short line: smaller margins than a text to write in.
                Object.assign(editor.customTheme().text.margin, { top: 3, right: 4, bottom: 3, left: 4 });
                const commit = () => {
                    if(editor.text !== shown(kind, read(control, key))) this.#apply(control, key, this.#parsed(key, kind, editor.text));
                    this.#refresh(true);
                };
                editor.events.on('keyDown', (field, pressed) => { if(pressed.key === 'Enter') commit(); });
                editor.events.on('blur', () => { if(control.desktop !== null && !this.#disposed) commit(); });
            }
            this.#rows.push({ control, key, kind, event, editor });
        });
        this.#refresh(true);
    }

    // --- The content: nodes, menus, pages, columns and rows, as a text ---

    /** The value of this control that is edited as a text (content.js): 'roots', 'menus', 'pages', 'columns'; or null. */
    #contentKey(control){
        if(control === null || control === undefined || control.desktop === null) return null;
        const state = control.writeState();
        return Object.keys(CONTENTS).find(key => Array.isArray(state[key])) ?? null;
    }
    /** The content of this control (the selected one by default) as a text; null if it has none. */
    contentText(control = this.selection){
        const key = this.#contentKey(control);
        return key === null ? null : CONTENTS[key].write(control);
    }
    /** Sets the content of this control (the selected one by default) from a text. Returns false if it has none, or if the text is refused. */
    setContentText(text, control = this.selection){
        const key = this.#contentKey(control);
        if(key === null){ this.say("This control has no content to edit."); return false; }
        // The controls the text adds (a new page) are made ready to be designed once they are in place.
        const made = [];
        const make = json => {
            const created = Controls.fromJSON({ ...json, id: this.#freeId('page', new Set(made.map(one => one.id))) }, this.#desktop);
            made.push(created);
            return created;
        };
        try{
            CONTENTS[key].apply(control, String(text), make);
        } catch(error){
            this.say("The content: " + error.message);
            return false;
        }
        for(const created of made) if(created.desktop !== null) this.#prepare(created);
        this.record();
        this.#refresh(true);
        this.say("Content of " + control.id + " changed.");
        return true;
    }
    #closeContent(){
        const window = this.#content;
        this.#content = null;
        this.#contentOf = null;
        if(window !== null && window.desktop !== null) window.dispose();
    }
    /** Opens the content of this control (the selected one by default) as a text, in the window "Content". Returns the window, or null. */
    editContent(control = this.selection){
        const key = this.#contentKey(control);
        if(key === null){ this.say("This control has no content to edit."); return null; }
        const desktop = this.#desktop;
        this.#closeContent();
        const window = this.#content = new this.#WindowFactory(desktop).create(280, 150, 460, 400);
        this.#contentOf = control;
        window.id = 'content';
        window.title = "Content of " + control.id;
        put(window, new FactoryLabel(desktop), [0, 0, 100, 64, 6], { dock: 'top', id: 'content-help', text: CONTENTS[key].help });
        const row = put(window, new Factory(desktop), [0, 0, 100, 34, 0], { dock: 'bottom', canFocus: false, clip: true });
        row.customTheme().background.rectangle.lineWidth = 0;
        const field = put(window, new FactoryText(desktop), [0, 0, 100, 100, 1], { dock: 'fill', id: 'content-text', acceptsTab: false, wrap: false });
        field.customTheme().text.font.family = "monospace";
        field.setText(CONTENTS[key].write(control));
        Object.assign(put(row, new FactoryButton(desktop), [4, 2, 110, 30], { id: 'content-apply', text: "Apply" }), {
            onClick: () => {
                if(control.desktop === null){ this.say("This control is no longer in the screen."); this.#closeContent(); }
                else if(this.setContentText(field.text, control)) this.#closeContent();
                desktop.focus = null;
            }
        });
        Object.assign(put(row, new FactoryButton(desktop), [120, 2, 110, 30], { id: 'content-cancel', text: "Cancel" }), {
            onClick: () => { this.#closeContent(); desktop.focus = null; }
        });
        field.focus();
        return window;
    }

    /** Closes the editor: its windows and the screen, its listeners, its shortcuts. The desktop stays in the mode it is in. */
    dispose(){
        if(this.#disposed) return;
        this.#disposed = true;
        const desktop = this.#desktop;
        desktop.selection = null;
        for(const undo of this.#undoing) undo();
        desktop.shortcut = this.#shortcutBefore;
        this.#closeContent();
        const windows = [this.#screen, this.#tools, this.#panel];
        this.#screen = null;
        for(const window of windows) if(window !== null && window.desktop !== null) window.dispose();
        this.#sheet = null;
        this.#rows = [];
    }
}
