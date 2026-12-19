/**
 * ScreenEditor: an editor of screens, to open in a program.
 *
 * A screen is a window and what it contains; a project is several screens, each under its name (screens.js).
 * The editor shows three windows:
 *   - "Tools": the screens of the project (a list to choose the one being designed; Add, Rename, Remove, Move up,
 *     Move down), the
 *     file (New, Open, Save), undo and redo (of the screen being designed, and of the list of screens, from the
 *     screen a change of the list showed), copy and paste, the order, "Try the screen", and the
 *     palette, which lists the types known to Controls (serialize.js), yours included once registered. A type is
 *     dragged onto the screen, or chosen and added by "Add to the screen".
 *   - the screen being designed (selecting = true): a click selects a control; the arrows move it, the right
 *     button moves and resizes it, the Delete key removes it, Escape selects nothing. A click on the title of a
 *     tab also shows its page, to fill it. Ctrl+click (Cmd+click) adds a control to the selection, and a
 *     rectangle drawn from an empty place of the screen, a panel or a page, selects those it touches (dispatcher.js): the arrows,
 *     the right button, Delete, copy, paste, duplicate and the order then act on all of them (selected), and the
 *     panel shows the values they all have, "(several)" where they differ: one set there is set in each one.
 *     "Align…" lines them up (align.js); Ctrl+Shift and an arrow (Cmd+Shift on a Mac) line them up on that side.
 *   - "Properties": one line for each value the selected control writes (writeState): a text, a number, a check
 *     box, a list of texts. Enter, or leaving the field, applies it (readState). The lines "on click",
 *     "on change"… name the action an event calls (control.actions, actions.js); under each, "its value" is the
 *     text the screen gives to that action. The line "shows" names the value of the program a control shows
 *     (control.shows, values.js): "music" for a check box, "score" for a label. It is a list of the names known
 *     (valueNames), with "Type a name…" for a new one, so that two controls name the same value without a typing
 *     mistake. Nothing here knows the types: a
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
 *   - storageKey ('control-screen') : the name under which "Save" keeps the project.
 *   - storage (browser.js)  : where it is kept: an object with get(key) and set(key, value), in JSON values.
 *   - files (browser.js)    : the files of the user, for "Export" and "Import": an object with save(name, text)
 *                             and open(), a promise of { name, text } or of null.
 *   - types (null)          : the types of the palette; null: every registered type, except the windows.
 *   - starts ({})           : what a new control of a type starts with, beside its type: { gauge: { width: 160 } }.
 *   - screen (null)         : a function that returns the window shown when nothing is saved; null: an empty one.
 *                             It is the first screen of the project, named "main".
 *   - windowFactory (FactoryWindow) : the factory of the windows of the editor and of a new screen.
 *   - dialogFactory (FactoryDialog) : the factory of the boxes that ask the name of a screen, or before removing one.
 *   - screenActions (['openScreen', 'openOver']) : the names of the actions whose value is the name of a screen.
 *                             The panel offers the screens of the project for their value, and renaming a screen
 *                             rewrites them.
 *
 * WHAT THE PROGRAM CAN DO: newScreen(), open(), save(), load(json), exportFile(name), importFile(), undo(), redo(), copy(), paste(), duplicate(),
 * order(front), align(how), add(type, x, y, parent), show(window), written(), writtenProject(), record(), say(text), dispose(),
 * contentText(control), setContentText(text, control), editContent(control),
 * addScreen(name, json), showScreen(name), openScreen(name), openOver(name), closeScreen(), renameScreen(to, name),
 * removeScreen(name), moveScreen(by, name), addImage(name, source, size), chooseImage(control), removeImage(name), imageUses(name);
 * and read: screen, selection, tools, panel, contentWindow, types, trying (get/set), canUndo, canRedo, screens,
 * currentScreen, images, snap, valueNames.
 *
 * THE IMAGES OF THE PROJECT: an image chosen on the computer is kept in the project, under the name of its file,
 * as the image itself ("data:image/…"): writtenProject() gives { project, screens, images: { name: source } }.
 * The line "image" of the panel lists them. An image heavier than maxImageSize (an option, 500 000 bytes) is refused.
 * The same line takes the image of the selected control out of the project ("Remove the image…"), after
 * asking, since it is not undone. The controls that showed it, in every screen, show none any more (a name the
 * project no longer has would be taken for the address of a file): each of these screens gets one more state, which
 * can be undone. imageUses(name) counts them.
 *
 * THE PROJECT. "Save", "Open", "Export" and "Import" keep and read all the screens together:
 * { project: 1, screens: [{ name, screen }] }, which Screens (screens.js) shows in a program. A screen saved
 * alone by an earlier version ({ version, control }) is still read. "New", undo and redo act on the screen being
 * designed only: each screen has its own states to undo. Adding, renaming, moving and removing a screen are not
 * undone.
 *
 * THE TRIAL. "Try the screen" puts the desktop in use. At its end the screen is shown again as it was drawn: what
 * the trial changed in it (a box that was checked) is not kept. The values of the program (desktop.values) are put
 * aside while it lasts, so that it starts from what was drawn, and given back at its end.
 *
 * Undo and redo go back through the states of the screen, kept as JSON after each change; copy, paste and
 * duplicate go through the JSON of the control too. Functions are not saved: an action is, by its name.
 * The shortcuts, while the screen is edited: Ctrl or Cmd with Z, Y, Shift+Z, C, V, D.
 */
import { Core, Desktop } from '../core.js';
import { storage as browserStorage, files as browserFiles } from '../browser.js';
import { Controls } from '../serialize.js';
import { Actions } from '../actions.js';
import { Screens } from '../screens.js';
import { ThemeImages } from '../theme.js';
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
import { Dialog, FactoryDialog } from '../Controls/controldialog.js';
import { CONTENTS } from './content.js';
import { Snap } from './snap.js';
import { ALIGNMENTS, arrange, fewest } from './align.js';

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
    menuBar: { width: 220, height: 28, menus: [{ text: "Menu", items: [{ text: "One" }, { text: "Two" }] }] },
    image: { width: 120, height: 90 }
};
// What the editor sets on the controls to design them, and takes out of what it saves.
const EDITOR_ONLY = ['canMove', 'canResize', 'canDrop'];
const HISTORY = 50;                       // the states kept to undo, in each screen, and the changes of the list of screens
/** A screen of the project, with no state yet. times: for each state, its number in the order of all the changes. */
const newEntry = name => ({ name, history: [], times: [], position: -1 });
/**
 * The controls of this JSON (a screen, or a part of it) that show the image of this name: how many. With clear,
 * they show none any more.
 */
function imageUsers(json, name, clear = false){
    if(Array.isArray(json)) return json.reduce((sum, one) => sum + imageUsers(one, name, clear), 0);
    if(json === null || typeof json !== 'object') return 0;
    let own = 0;
    if(typeof json.type === 'string' && json.image === name){
        own = 1;
        if(clear) json.image = "";
    }
    return own + Object.values(json).reduce((sum, one) => sum + imageUsers(one, name, clear), 0);
}
// The last choices of the line "image" of the panel.
const CHOOSE_FILE = "Choose a file…", TYPE_ADDRESS = "Type an address…", REMOVE_IMAGE = "Remove the image…";
// The last choice of the line "shows" of the panel.
const TYPE_NAME = "Type a name…";
/** Adds to names the values that the controls of this JSON (a screen, or a part of it) show. */
function shownNames(json, names){
    if(Array.isArray(json)){ for(const one of json) shownNames(one, names); return names; }
    if(json === null || typeof json !== 'object') return names;
    if(typeof json.type === 'string' && typeof json.shows === 'string' && json.shows !== '') names.add(json.shows);
    for(const one of Object.values(json)) shownNames(one, names);
    return names;
}
const ROW = 28, NAME = 136, FIELD = 160;  // a line of the panel: its height, the width of the name and of the field
const PLACE = ['x', 'y', 'width', 'height'];
const SEVERAL = "(several)";                // in a line of the panel, when the selected controls have different values
const SHORTCUTS = [["Ctrl+Z", 'undo'], ["Ctrl+Y", 'redo'], ["Ctrl+Shift+Z", 'redo'], ["Ctrl+C", 'copy'], ["Ctrl+V", 'paste'], ["Ctrl+D", 'duplicate']];
// Ctrl+Shift and an arrow line up the selection on that side (align.js): how → [the key, what the list "Align…" shows].
const ALIGN_KEYS = { left: ['ArrowLeft', '←'], right: ['ArrowRight', '→'], top: ['ArrowUp', '↑'], bottom: ['ArrowDown', '↓'] };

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
    #DialogFactory;
    #screenActions;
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
    // The screens of the project, in their order. Each has its name and its own states to undo and redo, as texts
    // of JSON: the one at position is the screen as it is. The screen being designed is the one at #current.
    #entries = [newEntry('main')];
    #current = 0;
    // The order of the changes: each state noted in a screen, and each change of the list of screens, takes the next number.
    #clock = 0;
    // The changes of the list of screens (added, renamed, moved, removed) that can be undone, the last at the end,
    // and those undone, that can be redone: { text, time, undo, redo, before, after }. before and after: the screen
    // shown before the change and after it; only there is the change undone, and redone.
    #done = [];
    #undone = [];
    // The screen that was designed when a trial went to another one (openScreen): the end of the trial comes back to it.
    #returnTo = null;
    #screenList = null;
    // The screens a trial shows over the one being tried (openOver): [{ name, window, pane, raise }], the last in front.
    #overs = [];
    // The lines of the panel are to be built again at the next frame: the kind of one of them changed.
    #rebuild = false;
    // The values of the program (desktop.values) as they were before a trial, given back at its end.
    #valuesBefore = null;
    // The selected control was moved, resized or removed: its new state is noted once the gesture is over.
    #changed = false;
    // The chosen tab, row or item of the selected control when it was last looked at: a press on the title of a tab changes it.
    #index = undefined;
    #clipboard = null;
    // The values every control writes (those a class adds come first in the panel), and the events a plain control
    // has a method for (onMove, onResize): the others are those its class adds.
    #common;
    #snap;
    #plainEvents;
    // The numbers that can be left empty, for "no limit": those seen empty once.
    #emptiable = new Set();
    #follow = () => { this.#changed = true; this.#refresh(); };
    #undoing = [];       // what dispose() takes back
    #shortcutBefore = null;
    #disposed = false;
    #images = new Map(); // the images the project carries: name → the image itself, as an address "data:…"
    #maxImageSize;

    constructor({ maxImageSize = 500000, desktop = Core, storageKey = 'control-screen', storage = browserStorage, files = browserFiles, types = null, starts = {}, screen = null, windowFactory = FactoryWindow, dialogFactory = FactoryDialog, screenActions = ['openScreen', 'openOver'] } = {}){
        this.#desktop = desktop;
        this.#storage = storage;
        this.#storageKey = storageKey;
        this.#files = files;
        this.#maxImageSize = maxImageSize;
        // Windows are not placed inside a window.
        this.#types = (types ?? Controls.types.filter(type => type !== 'form' && type !== 'window')).slice();
        this.#starts = { ...STARTS, ...starts };
        this.#firstScreen = screen;
        this.#WindowFactory = windowFactory;
        this.#DialogFactory = dialogFactory;
        this.#screenActions = new Set(screenActions);
        desktop.editing = true;
        this.#snap = new Snap(desktop);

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
            this.#buildSelection();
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
    /** The controls of the screen selected together (Ctrl+click), the main one (selection) last. */
    get selected(){ return this.#desktop.selected.filter(control => this.#inScreen(control)); }
    get tools(){ return this.#tools; }
    get panel(){ return this.#panel; }
    /** The window "Content", while it is open; or null. */
    get contentWindow(){ return this.#content !== null && this.#content.desktop !== null ? this.#content : null; }
    /** The types of the palette. */
    get types(){ return this.#types.slice(); }
    /** What makes a control that is moved stick to its neighbours (snap.js): snap.enabled, snap.distance. */
    get snap(){ return this.#snap; }
    get canUndo(){ return this.#entry.position > 0 || this.#stepToUndo !== null; }
    get canRedo(){ return this.#entry.position < this.#entry.history.length - 1 || this.#stepToRedo !== null; }
    /**
     * The change of the list of screens that "Undo" takes back now, or null: the last one, if the screen being
     * designed is the one it showed, and nothing was changed in it since. Otherwise "Undo" goes back in the screen
     * being designed: drawing in one screen, then going to another, Ctrl+Z there does not take the first one away.
     * Nothing of the list is undone during a trial.
     */
    get #stepToUndo(){
        const step = this.#done.at(-1), entry = this.#entry;
        if(step === undefined || this.trying || step.after !== entry) return null;
        return entry.position <= 0 || step.time > entry.times[entry.position] ? step : null;
    }
    /** The change of the list of screens that "Redo" does again now, or null: the last undone, if the screen being designed is the one its undoing showed, and it came before the state of the screen to redo. */
    get #stepToRedo(){
        const step = this.#undone.at(-1), entry = this.#entry;
        if(step === undefined || this.trying || step.before !== entry) return null;
        return entry.position >= entry.history.length - 1 || step.time < entry.times[entry.position + 1] ? step : null;
    }
    get #entry(){ return this.#entries[this.#current]; }
    /** The names of the screens of the project, in their order. */
    get screens(){ return this.#entries.map(entry => entry.name); }
    /** The name of the screen being designed. */
    get currentScreen(){ return this.#entry.name; }
    /** Is the screen being tried? The desktop is then in use: the controls work, nothing is selected. */
    get trying(){ return !this.#desktop.editing; }
    set trying(value){
        const was = this.trying, values = this.#desktop.values;
        // What was drawn is noted before it is used: the end of the trial shows it again.
        if(value === true && !was){
            this.record();
            // The trial starts from what was drawn: the values of the program (values.js) are put aside until its end.
            this.#valuesBefore = values.toJSON();
            values.clear();
        }
        this.#closeOvers();
        // The trial went to another screen (openScreen): the one that was designed comes back, and the screen
        // the trial ends on is left as it was drawn.
        const back = this.#returnTo;
        this.#returnTo = null;
        // The values of the trial are forgotten first: the screen that comes back must not take them.
        if(value !== true && was) values.clear();
        if(value !== true && back !== null && back !== this.#entry.name && this.screens.includes(back)) this.showScreen(back);
        else if(value !== true && was) this.#showEntry();
        if(value !== true && was){
            values.clear();
            values.load(this.#valuesBefore);
            this.#valuesBefore = null;
        }
        this.#desktop.editing = value !== true;
        this.#trial.checked = value === true;
        if(value === true){
            this.#desktop.selection = null;
            this.#screen.followValues();
        }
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
        this.#closeOvers();
        this.#closeContent();
        this.#screen = window;
        if(before !== null && before !== window && before.desktop !== null) before.dispose();
        window.id = 'screen';
        window.selecting = true;
        this.#prepare(window);
        this.#desktop.selection = null;
        // Tried, a screen that opens takes and gives its values at once, as in the program (screens.js).
        if(this.trying) window.followValues();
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
    /** The JSON of the screen being designed, { version, control }, without what the editor set to design it. */
    written(){
        const json = Controls.toJSON(this.#screen);
        clean(json.control);
        return json;
    }
    /** The JSON of the project: { project, screens: [{ name, screen }] }, each screen as written() gives it. What Screens (screens.js) reads. */
    writtenProject(){
        const project = { project: Screens.version, screens: this.#entries.map(entry =>
            ({ name: entry.name, screen: entry === this.#entry && this.#screen !== null ? this.written() : JSON.parse(entry.history[entry.position]) })) };
        // The images it carries, if any: { name: the image itself }.
        if(this.#images.size > 0) project.images = Object.fromEntries(this.#images);
        return project;
    }
    /** Keeps the project, all its screens, under storageKey. Returns false if it could not be kept. */
    save(){
        const kept = this.#storage.set(this.#storageKey, this.writtenProject()) !== false;
        this.say(kept ? "Saved." : this.#images.size > 0 ? "Not saved: no room left?\nExport keeps it in a file." : "The project could not be saved.");
        return kept;
    }
    /** Opens what was saved. Returns false, and keeps the screen, if there is nothing or if it cannot be read. */
    open(){
        const json = this.#storage.get(this.#storageKey);
        if(json === null || json === undefined){ this.say("Nothing is saved yet."); return false; }
        return this.load(json);
    }
    /**
     * Shows what this JSON describes. A screen (what written() gives) takes the place of the one being designed.
     * A project (what writtenProject() gives) takes the place of the project: a screen whose name is already
     * there gets one more state, which can be undone; the screens the project does not name are removed. Returns
     * false, and keeps everything, if it cannot be read: an unknown type, another version, a control that is not
     * a window…
     */
    load(json, done = "Opened."){
        if(Screens.isProject(json)) return this.#loadProject(json, done);
        let window;
        try{ window = Controls.fromJSON(json, this.#desktop); }
        catch(error){ this.say("Cannot open: " + error.message); return false; }
        if(!window.isForm()){ window.dispose(); this.say("Cannot open: it is not a window."); return false; }
        this.show(window);
        this.record();
        this.say(done);
        return true;
    }
    /** The state of the screen this JSON describes, as record() notes it. Throws if it is not a screen. */
    #state(json){
        const window = Controls.fromJSON(json, this.#desktop);
        try{
            if(!window.isForm()) throw new TypeError("it is not a window.");
            window.id = 'screen';
            return JSON.stringify({ ...Controls.toJSON(window), control: clean(window.write()) });
        } finally{
            window.dispose();
        }
    }
    /** Adds a state to those of a screen, if it is not the one it is in. What could be redone is forgotten. */
    #note(entry, state){
        if(state === entry.history[entry.position]) return;
        entry.history.splice(entry.position + 1);
        entry.times.splice(entry.position + 1);
        entry.history.push(state);
        entry.times.push(++this.#clock);
        if(entry.history.length > HISTORY){ entry.history.shift(); entry.times.shift(); }
        entry.position = entry.history.length - 1;
        this.#undone.length = 0;
    }
    /**
     * Notes a change of the list of screens, once it is done, to be undone: { text, undo, redo, before }, before
     * being the screen undo() shows. What could be redone is forgotten.
     */
    #did(step){
        step.time = ++this.#clock;
        step.after = this.#entry;
        this.#done.push(step);
        if(this.#done.length > HISTORY) this.#done.shift();
        this.#undone.length = 0;
    }
    /** Shows the screen being designed as its noted state says. */
    #showEntry(){
        this.show(Controls.fromJSON(JSON.parse(this.#entry.history[this.#entry.position]), this.#desktop));
    }
    #loadProject(json, done){
        let read, images;
        try{
            read = Screens.read(json).map(({ name, screen }) => {
                try{ return { name, state: this.#state(screen) }; }
                catch(error){ throw new TypeError('the screen "' + name + '": ' + error.message); }
            });
            images = Screens.images(json);
        } catch(error){
            this.say("Cannot open: " + error.message);
            return false;
        }
        this.record();
        const shown = this.#entry.name;
        const before = this.#entries;
        this.#entries = read.map(({ name, state }) => {
            const entry = before.find(one => one.name === name) ?? newEntry(name);
            this.#note(entry, state);
            return entry;
        });
        this.#current = Math.max(0, this.#entries.findIndex(entry => entry.name === shown));
        this.#returnTo = null;
        // The changes of the list of screens before are not undone any more: the list is the one of the project.
        this.#done = [];
        this.#undone = [];
        // The images of the project take the place of those there were.
        this.#forgetImages();
        for(const [name, source] of Object.entries(images)){ this.#images.set(name, source); ThemeImages.define(name, source); }
        this.#showEntry();
        this.#listScreens();
        this.say(done);
        return true;
    }
    /** Gives the project to the user as a file of JSON, named after storageKey by default. Returns false if it could not. */
    exportFile(name = this.#storageKey + '.json'){
        const given = this.#files.save(name, JSON.stringify(this.writtenProject(), null, 2)) !== false;
        this.say(given ? "Exported as " + name + "." : "The file could not be written.");
        return given;
    }
    /**
     * Asks the user for a file. A project takes the place of the project (load). A screen alone is added to the
     * project, under the name of its file. A promise of true, or of false if nothing was opened.
     */
    async importFile(){
        const file = await this.#files.open();
        if(this.#disposed) return false;
        if(file === null || file === undefined){ this.say("No file was chosen."); return false; }
        let json;
        try{ json = JSON.parse(file.text); }
        catch{ this.say("Cannot open " + file.name + ": it is not JSON."); return false; }
        if(Screens.isProject(json)) return this.load(json, "Imported " + file.name + ".");
        const name = String(file.name ?? "").replace(/\.json$/i, "").trim();
        return this.addScreen(this.#freeName(name === "" ? 'screen' : name, name !== ""), json, "Imported " + file.name + ".");
    }

    // --- The images of the project ---

    /** The names of the images the project carries. */
    get images(){ return [...this.#images.keys()]; }
    #forgetImages(){
        for(const name of this.#images.keys()) ThemeImages.forget(name);
        this.#images.clear();
    }
    /**
     * Puts an image in the project under this name: source is the image itself, as an address "data:image/…".
     * size: its weight in bytes. A name already there is replaced. Returns the name, or null if it is refused: not
     * an image, or heavier than maxImageSize (500 000 bytes by default).
     */
    addImage(name, source, size = typeof source === 'string' ? source.length : 0){
        name = String(name ?? "").trim();
        if(name === ""){ this.say("An image needs a name."); return null; }
        if(typeof source !== 'string' || !source.startsWith('data:image/')){ this.say('"' + name + '"\nis not an image.'); return null; }
        if(size > this.#maxImageSize){
            const kb = bytes => Math.ceil(bytes / 1000) + " KB";
            this.say("The image is too large:\n" + kb(size) + ", " + kb(this.#maxImageSize) + " at most.");
            return null;
        }
        const replaced = this.#images.has(name);
        this.#images.set(name, source);
        ThemeImages.define(name, source);
        this.#refresh(true);
        this.say((replaced ? 'Replaced the image\n"' : 'Added the image\n"') + name + '".');
        return name;
    }
    /**
     * Takes an image out of the project. The controls that showed it, in every screen, show none any more: one more
     * state for each of these screens, which can be undone there. Returns false if there is none.
     */
    removeImage(name){
        if(!this.#images.delete(name)){ this.say('No image is named\n"' + name + '".'); return false; }
        ThemeImages.forget(name);
        if(this.#changed) this.record();
        for(const entry of this.#entries){
            const shown = entry === this.#entry && this.#screen !== null;
            const json = shown ? this.written() : JSON.parse(entry.history[entry.position]);
            if(imageUsers(json, name, true) === 0) continue;
            this.#note(entry, JSON.stringify(json));
            if(shown) this.#restore();
        }
        this.#refresh(true);
        this.say('Removed the image\n"' + name + '".');
        return true;
    }
    /**
     * Asks the user for an image on the computer, puts it in the project and gives it to this control (the selected
     * one by default), if it has an image. A promise of the name of the image, or of null.
     */
    async chooseImage(control = this.selection){
        const file = await this.#files.open('image/*', { dataURL: true });
        if(this.#disposed) return null;
        if(file === null || file === undefined){ this.say("No file was chosen."); return null; }
        const name = this.addImage(file.name, file.url, file.size);
        if(name === null) return null;
        if(control !== null && control !== undefined && control.desktop !== null && typeof control.writeState().image === 'string'){
            this.#apply(control, 'image', name);
            this.#refresh(true);
        }
        return name;
    }
    /**
     * The controls that show this image of the project, in all its screens: { controls, screens }, two numbers.
     * Only what the screens name is seen: not an image a program gives a control itself.
     */
    imageUses(name){
        let controls = 0, screens = 0;
        for(const screen of this.writtenProject().screens){
            const found = imageUsers(screen.screen, name);
            controls += found;
            if(found > 0) screens++;
        }
        return { controls, screens };
    }
    /** The line "image", choice "Remove the image…": asks first, since it is not undone. */
    async #askRemoveImage(name){
        const { controls, screens } = this.imageUses(name);
        const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");
        const uses = controls === 0 ? "No control shows it." : plural(controls, "control") + " in " + plural(screens, "screen") + " will show none.";
        const sure = await Dialog.confirm('Remove the image "' + name + '"?\n' + uses + "\nThis cannot be undone.", { title: "Remove", factory: new this.#DialogFactory(this.#desktop) });
        if(this.#disposed || sure !== true) return false;
        return this.removeImage(name);
    }
    // --- The values the controls show ---

    /**
     * The names of the values known, in the order of the alphabet: those the controls of the project show, in all
     * its screens, and those the program has given (desktop.values).
     */
    get valueNames(){
        const names = new Set(this.#desktop.values.names);
        for(const screen of this.writtenProject().screens) shownNames(screen.screen, names);
        return [...names].sort((a, b) => a.localeCompare(b));
    }
    /** The choices of the line "shows": none, the names known, the name the control has if it is not one of them, then a new one. */
    #showsChoices(control){
        const current = control.writeState().shows ?? "";
        const names = this.valueNames;
        return ["(none)", ...names, ...(current !== "" && !names.includes(current) ? [current] : []), TYPE_NAME];
    }
    /** The line "shows", choice "Type a name…": asks the name in a box. */
    async #askValueName(control){
        const answer = await Dialog.prompt("The name of the value:", { title: "Shows", value: control.writeState().shows ?? "", factory: new this.#DialogFactory(this.#desktop) });
        if(this.#disposed || answer === null || answer === undefined || control.desktop === null) return false;
        this.#apply(control, 'shows', String(answer).trim());
        this.#refresh(true);
        return true;
    }
    /** The line "image", choice "Type an address…": asks the address in a box. */
    async #askAddress(control){
        const answer = await Dialog.prompt("The address of the image:", { title: "Image", value: control.image ?? "", factory: new this.#DialogFactory(this.#desktop) });
        if(this.#disposed || answer === null || answer === undefined || control.desktop === null) return false;
        this.#apply(control, 'image', String(answer).trim());
        this.#refresh(true);
        return true;
    }
    /**
     * The choices of a line "image": none, the images of the project, the address the control has if it is not one
     * of them, then where to get another, and, if the control shows an image of the project, taking it out.
     */
    #imageChoices(control){
        const current = control.writeState().image ?? "";
        const names = this.images;
        return ["(none)", ...names, ...(current !== "" && !names.includes(current) ? [current] : []), CHOOSE_FILE, TYPE_ADDRESS, ...(names.includes(current) ? [REMOVE_IMAGE] : [])];
    }

    // --- The screens of the project ---

    /** A name no screen has: the base itself if plain allows it, or the base and a number from 2. */
    #freeName(base, plain = false){
        const names = this.screens;
        if(plain && !names.includes(base)) return base;
        for(let n = 2; ; n++) if(!names.includes(base + n)) return base + n;
    }
    /** Why a screen cannot take this name, or null. */
    #refused(name, except = null){
        if(name === "") return "A screen needs a name.";
        if(this.#entries.some(entry => entry.name === name && entry !== except)) return 'A screen is already named\n"' + name + '".';
        return null;
    }
    /** Shows in the tools the screens of the project and the one being designed. */
    #listScreens(){
        const list = this.#screenList;
        if(list === null) return;
        list.items = this.screens;
        list.selectedIndex = this.#current;
        // The lines of the panel that choose a screen offer the same names.
        this.#refresh(true);
    }
    /**
     * Adds a screen to the project and shows it to be designed: an empty one, or the one this JSON describes
     * (what written() gives). Its name is "screen2", "screen3"… by default. Returns false, with a word, if the
     * name is taken or if the JSON is not a screen. "Undo" takes it out again.
     */
    addScreen(name = this.#freeName('screen'), json = null, done = null){
        name = String(name).trim();
        const refused = this.#refused(name);
        if(refused !== null){ this.say(refused); return false; }
        let state = null;
        if(json !== null){
            try{ state = this.#state(json); }
            catch(error){ this.say("Cannot open: " + error.message); return false; }
        }
        this.record();
        const from = this.#entry, entry = newEntry(name), index = this.#entries.length;
        this.#entries.push(entry);
        this.#current = index;
        if(state === null){
            this.show(this.#blank());
            this.record();
        } else {
            this.#note(this.#entry, state);
            this.#showEntry();
        }
        this.#listScreens();
        this.#did({ text: 'adding "' + name + '"', undo: () => this.#takeOut(entry, from), redo: () => this.#putBack(entry, index), before: from });
        this.say(done ?? 'Added the screen\n"' + name + '".');
        return true;
    }
    /** Shows this screen of the project to be designed, as it was left. Returns false if no screen has this name. */
    showScreen(name){
        const index = this.#entries.findIndex(entry => entry.name === name);
        if(index === -1){ this.say('No screen is named\n"' + name + '".'); return false; }
        if(index !== this.#current){
            // What a trial changed in the screen that goes away is not kept: it comes back as it was drawn.
            if(!this.trying) this.record();
            this.#current = index;
            this.#showEntry();
        }
        this.#listScreens();
        this.say('Showing "' + name + '".');
        return true;
    }
    /**
     * What an action "open this screen" does in the editor: Actions.register('openScreen', (control, value) =>
     * editor.openScreen(value)). While the screen is tried, the other screen is shown to be tried too, and the
     * end of the trial comes back to the one that was designed. Otherwise it is showScreen().
     */
    openScreen(name){
        if(this.trying && this.#returnTo === null) this.#returnTo = this.#entry.name;
        this.#closeOvers();
        return this.showScreen(name);
    }
    /**
     * What an action "open this screen over the one that is shown" does in the editor: Actions.register('openOver',
     * (control, value) => editor.openOver(value)). While the screen is tried, the other screen is shown in front,
     * as it was drawn, and the one behind waits, shaded; closeScreen() closes it. Otherwise it is showScreen().
     */
    openOver(name){
        if(!this.trying) return this.showScreen(name);
        const entry = this.#entries.find(one => one.name === name);
        if(entry === undefined){ this.say('No screen is named\n"' + name + '".'); return false; }
        const desktop = this.#desktop;
        const under = this.#overs.at(-1)?.window ?? this.#screen;
        const window = Controls.fromJSON(JSON.parse(entry.history[entry.position]), desktop);
        window.id = 'over';
        if(this.trying) window.followValues();
        // The screen behind waits: a shade over it takes the mouse, and a click no longer brings it in front. The
        // tools stay within reach, to end the trial: the window in front is not modal here.
        const pane = put(under, new Factory(desktop), [0, 0, under.size.width - under.border.left - under.border.right, under.size.height - under.border.top - under.border.bottom, 0], { owned: true, canFocus: false, canMove: true });
        // (Movable, as the controls being designed are: a fixed control would go behind them.)
        Object.assign(pane.customTheme().background, { color: "rgba(0, 0, 0, 0.25)" }).rectangle.lineWidth = 0;
        this.#overs.push({ name, window, pane, under, raise: under.raise });
        under.raise = false;
        desktop.focus = null;
        this.say('"' + name + '" is shown\nover the screen.');
        return true;
    }
    /** What an action "close the screen in front" does in the editor: closes the screen a trial showed over another. Returns false if there is none. */
    closeScreen(){
        const over = this.#overs.pop();
        if(over === undefined){ this.say("No screen is shown\nover another."); return false; }
        over.window.dispose();
        over.pane.dispose();
        over.under.raise = over.raise;
        this.say('Closed "' + over.name + '".');
        return true;
    }
    #closeOvers(){
        while(this.#overs.length > 0) this.closeScreen();
    }
    /** Rewrites, in what this JSON holds, the actions that open the screen "from": they open "to". Returns how many. */
    #retarget(json, from, to){
        let count = 0;
        const walk = value => {
            if(Array.isArray(value)){ value.forEach(walk); return; }
            if(value === null || typeof value !== 'object') return;
            // An action of a control ({ action, value }) and an item of a menu are written the same way.
            if(typeof value.action === 'string' && this.#screenActions.has(value.action) && value.value === from){ value.value = to; count++; }
            Object.values(value).forEach(walk);
        };
        walk(json);
        return count;
    }
    /** Moves a screen (the one being designed by default) one place earlier (-1) or later (1) in the project. The first screen is the one a program opens first. */
    moveScreen(by, name = this.#entry.name){
        const index = this.#entries.findIndex(entry => entry.name === name);
        if(index === -1){ this.say('No screen is named\n"' + name + '".'); return false; }
        const to = index + (by < 0 ? -1 : 1);
        if(to < 0 || to >= this.#entries.length){ this.say('"' + name + '" is already\nthe ' + (by < 0 ? "first" : "last") + "."); return false; }
        const entry = this.#entries[index];
        this.#moveEntry(entry, to);
        this.#did({ text: 'moving "' + name + '"', undo: () => this.#moveEntry(entry, index), redo: () => this.#moveEntry(entry, to), before: this.#entry });
        this.say('"' + name + '" is the screen\nnumber ' + (to + 1) + ".");
        return true;
    }
    /**
     * Gives another name to a screen (the one being designed by default). The actions that open it by its name
     * (the option screenActions), in every screen and in every state to undo, open it under its new name.
     */
    renameScreen(to, name = this.#entry.name){
        to = String(to).trim();
        const entry = this.#entries.find(one => one.name === name);
        if(entry === undefined){ this.say('No screen is named\n"' + name + '".'); return false; }
        const refused = this.#refused(to, entry);
        if(refused !== null){ this.say(refused); return false; }
        this.record();
        const count = this.#setName(entry, to);
        if(to !== name) this.#did({ text: 'renaming "' + name + '"', undo: () => this.#setName(entry, name), redo: () => this.#setName(entry, to), before: this.#entry });
        this.say(count === 0 ? 'Renamed as\n"' + to + '".' : 'Renamed as "' + to + '".\n' + count + (count === 1 ? " action follows." : " actions follow."));
        return true;
    }
    /** Gives this name to a screen, and to the actions that open it, in every screen and in every state to undo. Returns how many actions of the screens as they are follow. */
    #setName(entry, to){
        const name = entry.name;
        entry.name = to;
        if(this.#returnTo === name) this.#returnTo = to;
        let count = 0, shown = false;
        if(to !== name) for(const one of this.#entries){
            one.history = one.history.map((state, position) => {
                const json = JSON.parse(state);
                const found = this.#retarget(json, name, to);
                if(found === 0) return state;
                if(position === one.position){ count += found; shown ||= one === this.#entry; }
                return JSON.stringify(json);
            });
        }
        // The screen being designed has such actions: it is shown again as it is now written.
        if(shown) this.#restore();
        this.#listScreens();
        return count;
    }
    /** Puts a screen at this place in the list. */
    #moveEntry(entry, to){
        const shown = this.#entry;
        this.#entries.splice(this.#entries.indexOf(entry), 1);
        this.#entries.splice(to, 0, entry);
        this.#current = this.#entries.indexOf(shown);
        this.#listScreens();
    }
    /**
     * Removes a screen from the project (the one being designed by default), with its states. "Undo" puts it back,
     * with its states. A project keeps one screen.
     */
    removeScreen(name = this.#entry.name){
        const index = this.#entries.findIndex(entry => entry.name === name);
        if(index === -1){ this.say('No screen is named\n"' + name + '".'); return false; }
        if(this.#entries.length === 1){ this.say("A project keeps one screen."); return false; }
        // What was just changed in it comes back with it.
        if(this.#changed) this.record();
        const entry = this.#entries[index];
        this.#takeOut(entry);
        this.#did({ text: 'removing "' + name + '"', undo: () => this.#putBack(entry, index), redo: () => this.#takeOut(entry), before: entry });
        this.say('Removed the screen\n"' + name + '".');
        return true;
    }
    /** Takes a screen out of the list. If it was being designed, then is shown if it is still there; otherwise the next one, or the last. */
    #takeOut(entry, then = null){
        const index = this.#entries.indexOf(entry), shown = this.#entry;
        this.#entries.splice(index, 1);
        if(this.#returnTo === entry.name) this.#returnTo = null;
        if(shown === entry){
            const back = then === null ? -1 : this.#entries.indexOf(then);
            this.#current = back !== -1 ? back : Math.min(index, this.#entries.length - 1);
            this.#showEntry();
        }
        else this.#current = this.#entries.indexOf(shown);
        this.#listScreens();
    }
    /** Puts a screen back in the list at this place, with its states, and shows it to be designed. */
    #putBack(entry, index){
        this.#entries.splice(Math.min(index, this.#entries.length), 0, entry);
        this.#current = this.#entries.indexOf(entry);
        this.#showEntry();
        this.#listScreens();
    }
    /** The button "Rename": asks for the name. */
    async #askName(){
        const name = this.#entry.name;
        const answer = await Dialog.prompt("The name of the screen:", { title: "Rename", value: name, factory: new this.#DialogFactory(this.#desktop) });
        if(this.#disposed || answer === null || answer === undefined) return false;
        return this.renameScreen(answer, name);
    }
    /** The button "Remove": asks first. */
    async #askRemove(){
        const name = this.#entry.name;
        if(this.#entries.length === 1){ this.say("A project keeps one screen."); return false; }
        const sure = await Dialog.confirm('Remove the screen "' + name + '"?\n"Undo" brings it back.', { title: "Remove", factory: new this.#DialogFactory(this.#desktop) });
        if(this.#disposed || sure !== true) return false;
        return this.removeScreen(name);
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
        return this.#insertAll([{ parent, json }], done)[0] ?? null;
    }
    /**
     * Creates the controls these JSON describe, each in its parent ([{ parent, json }]), and selects them together:
     * one state to undo. Returns those created; one that cannot be is said, and the others are still created.
     */
    #insertAll(items, done){
        const created = [];
        let refused = null;
        for(const { parent, json } of items){
            let control;
            try{
                control = Controls.fromJSON(json, this.#desktop);
            } catch(error){
                refused = "Cannot create " + json.type + ": " + error.message;
                continue;
            }
            // Movable before it is added: a fixed control would go behind the movable ones.
            control.canMove = true;
            // Beside the pages of tabs, it becomes a page.
            if(typeof parent.addPage === 'function') parent.addPage("Page " + (parent.pages.length + 1), control);
            else if(!parent.add(control)){ control.dispose(); refused = "It does not fit there."; continue; }
            this.#prepare(control);
            created.push(control);
        }
        if(created.length === 0){ this.say(refused); return created; }
        this.#desktop.focus = null;
        this.#desktop.select(created);
        this.say(refused ?? (created.length === 1 ? done + " " + created[0].id + "." : done + " " + created.length + " controls."));
        this.record();
        return created;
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
        this.#note(this.#entry, JSON.stringify(this.written()));
    }
    /** Shows the noted state again, and selects the control that was selected, found by its id. */
    #restore(){
        const desktop = this.#desktop;
        const before = this.#screen;
        const selected = desktop.selected.map(control => control === before ? before : control.id);
        this.#showEntry();
        desktop.select(selected.map(id => id === before ? this.#screen : typeof id === 'string' && id !== "" ? this.#screen.find(id) : null));
    }
    /** Undoes the last change: of the screen being designed, or of the list of screens if it is more recent. */
    undo(){
        if(this.#changed) this.record();
        const step = this.#stepToUndo;
        if(step !== null){
            this.#done.pop();
            step.undo();
            this.#undone.push(step);
            this.say("Undone: " + step.text + ".");
            return true;
        }
        if(!this.canUndo){ this.say("Nothing to undo."); return false; }
        this.#entry.position--;
        this.#restore();
        this.say("Undone.");
        return true;
    }
    /** Does again the first change undone: of the screen being designed, or of the list of screens if it came first. */
    redo(){
        if(this.#changed) this.record();
        const step = this.#stepToRedo;
        if(step !== null){
            this.#undone.pop();
            step.redo();
            this.#done.push(step);
            this.say("Redone: " + step.text + ".");
            return true;
        }
        if(!this.canRedo){ this.say("Nothing to redo."); return false; }
        this.#entry.position++;
        this.#restore();
        this.say("Redone.");
        return true;
    }

    // --- Copy, paste, duplicate, order ---

    /**
     * The selected controls of the screen, not the screen itself, and not those inside another one of them (they
     * go with it); an empty list, with a word, if there is none.
     */
    #chosen(){
        const controls = Desktop.outermost(this.selected).filter(control => control !== this.#screen);
        if(controls.length === 0) this.say("Select a control of the screen first.");
        return controls;
    }
    /** "button1", or "3 controls": what is done is said of them. */
    static #named(controls){ return controls.length === 1 ? controls[0].id : controls.length + " controls"; }
    /** Copies the selected controls, all those selected together. */
    copy(){
        const controls = this.#chosen();
        if(controls.length === 0) return false;
        this.#clipboard = controls.map(control => clean(control.write()));
        this.say("Copied " + ScreenEditor.#named(controls) + ".");
        return true;
    }
    /**
     * Creates the copied controls again, a little lower and to the right, beside the selected control or in the
     * screen, at the same distances from each other, and selects them. Returns the first one, or null.
     */
    paste(){
        if(this.#clipboard === null){ this.say("Nothing is copied."); return null; }
        const selected = this.selection;
        const parent = selected !== null && selected !== this.#screen && selected.parent !== null ? selected.parent : this.#screen;
        const taken = new Set();
        // Each paste a step further than the one before.
        for(const json of this.#clipboard){ json.x += 16; json.y += 16; }
        return this.#insertAll(this.#clipboard.map(json => ({ parent, json: this.#rename(JSON.parse(JSON.stringify(json)), taken) })), "Pasted")[0] ?? null;
    }
    /** A copy of each selected control beside it, in the same parent, without touching what was copied. Returns the first one, or null. */
    duplicate(){
        const controls = this.#chosen();
        if(controls.length === 0) return null;
        const taken = new Set();
        return this.#insertAll(controls.map(control => {
            const json = clean(control.write());
            json.x += 16;
            json.y += 16;
            return { parent: control.parent, json: this.#rename(json, taken) };
        }), controls.length === 1 ? "Duplicated as" : "Duplicated")[0] ?? null;
    }
    /** Puts the selected controls in front of those of their parent (true), or behind them (false), in the order they had. */
    order(front){
        const controls = this.#chosen();
        if(controls.length === 0) return false;
        const place = control => control.parent.children.indexOf(control);
        controls.sort((a, b) => front ? place(a) - place(b) : place(b) - place(a));
        for(const control of controls){
            const children = control.parent.children;
            children.splice(children.indexOf(control), 1);
            if(front) children.push(control);
            else children.unshift(control);
        }
        this.say(ScreenEditor.#named(controls) + (controls.length === 1 ? (front ? " is in front." : " is behind.") : (front ? " are in front." : " are behind.")));
        this.record();
        return true;
    }
    /**
     * Lines up the selected controls (align.js): how is 'left', 'centre', 'right', 'top', 'middle', 'bottom', 'width',
     * 'height', 'size', 'across' or 'down'; on the ends of the group. One state to undo. Those placed by docking are
     * left alone. Returns false, with a word, if there are too few: two, three to spread.
     */
    align(how){
        if(!(how in ALIGNMENTS)){ this.say('No alignment is named\n"' + how + '".'); return false; }
        const controls = Desktop.outermost(this.selected).filter(control => control !== this.#screen && (control.dock ?? 'none') === 'none');
        if(controls.length < fewest(how)){ this.say(fewest(how) === 3 ? "Select three controls or more." : "Select two controls or more."); return false; }
        arrange(controls, how);
        this.record();
        this.say(controls.length + " controls " + ALIGNMENTS[how][1] + ".");
        return true;
    }
    #shortcut(keys){
        if(!this.#desktop.editing || this.#disposed) return null;
        // On a Mac, Cmd does what Ctrl does elsewhere.
        const pressed = { ...keys, ctrl: keys.ctrl === true || keys.meta === true, meta: false };
        const found = SHORTCUTS.find(([shortcut]) => matchesShortcut(shortcut, pressed));
        if(found !== undefined) return () => this[found[1]]();
        // Like the arrows alone move the selection, not while a field has the keys.
        const focus = this.#desktop.focus;
        if(focus !== null && focus !== undefined) return null;
        const how = Object.keys(ALIGN_KEYS).find(how => matchesShortcut("Ctrl+Shift+" + ALIGN_KEYS[how][0], pressed));
        return how === undefined ? null : () => this.align(how);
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
        // A button that asks something in a dialogue box leaves the keys to the box.
        const asking = action => () => { action(); };
        /** Buttons side by side, in a row docked at the top. */
        const pair = (...buttons) => {
            const row = put(tools, new Factory(desktop), [0, 0, 228, 30, 0], { dock: 'top', canFocus: false, clip: true });
            const width = 228 / buttons.length;
            buttons.forEach(([text, id, action, wrap = handing], index) =>
                Object.assign(put(row, new FactoryButton(desktop), [index * width, 0, width, 30], { id, text }), { onClick: wrap(action) }));
        };
        // The screens of the project: the one being designed is chosen in the list.
        const list = this.#screenList = put(tools, new FactoryDropDown(desktop), [0, 0, 100, 30], { dock: 'top', id: 'screens', items: this.screens, selectedIndex: this.#current });
        list.onChange = handing(() => { if(list.selectedItem !== null) this.showScreen(list.selectedItem); });
        pair(["Add", 'screen-add', () => this.addScreen()], ["Rename", 'screen-rename', () => { this.#askName(); }, asking], ["Remove", 'screen-remove', () => { this.#askRemove(); }, asking]);
        pair(["Move up", 'screen-up', () => this.moveScreen(-1)], ["Move down", 'screen-down', () => this.moveScreen(1)]);
        pair(["New", 'new', () => this.newScreen()], ["Open", 'open', () => this.open()], ["Save", 'save', () => this.save()]);
        pair(["Export", 'export', () => this.exportFile()], ["Import", 'import', () => { this.importFile(); }]);
        pair(["Undo", 'undo', () => this.undo()], ["Redo", 'redo', () => this.redo()]);
        pair(["Copy", 'copy', () => this.copy()], ["Paste", 'paste', () => this.paste()]);
        pair(["To front", 'front', () => this.order(true)], ["To back", 'back', () => this.order(false)]);
        // Lining up the selected controls: the list does it, then shows its title again.
        const hows = Object.keys(ALIGNMENTS);
        const align = put(tools, new FactoryDropDown(desktop), [0, 0, 100, 30], { dock: 'top', id: 'align', items: ["Align…", ...hows.map(how => ALIGNMENTS[how][0] + (how in ALIGN_KEYS ? " (Ctrl+Shift+" + ALIGN_KEYS[how][1] + ")" : ""))], selectedIndex: 0 });
        align.onChange = handing(() => {
            const index = align.selectedIndex;
            align.selectedIndex = 0;
            if(index > 0) this.align(hows[index - 1]);
        });
        // On one row: the trial, and whether a control that is moved sticks to its neighbours (snap.js).
        const checks = put(tools, new Factory(desktop), [0, 0, 228, 30, 0], { dock: 'top', canFocus: false, clip: true });
        const trial = this.#trial = put(checks, new FactoryCheckBox(desktop), [0, 0, 144, 30], { id: 'try', text: "Try the screen" });
        trial.onChange = () => { this.trying = trial.checked; };
        const snap = put(checks, new FactoryCheckBox(desktop), [144, 0, 84, 30], { id: 'snap', text: "Snap", checked: this.#snap.enabled });
        snap.onChange = handing(() => { this.#snap.enabled = snap.checked; this.say(snap.checked ? "A control that is moved\nsticks to its neighbours." : "A control that is moved\nsticks to nothing."); });
        // The messages: three lines, cut between the words to fit.
        this.#status = put(tools, new FactoryLabel(desktop), [0, 0, 100, 66, 4], { dock: 'bottom', id: 'status', wrap: true });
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
        const desktop = this.#desktop, holder = this.#holder, bar = this.#bar;
        if(this.#rebuild){
            this.#rebuild = false;
            this.#buildSelection();
        }
        const sheet = this.#sheet;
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
    /** Does this event of the control call an action that opens a screen (the option screenActions)? Its value is then chosen among the screens. */
    #opensScreen(control, event){
        const named = Actions.named(control.actions[event]);
        return named !== null && this.#screenActions.has(named.action);
    }
    /** The choices of a line that names a screen: none, the screens of the project, and the one named if it is not one of them. */
    #screenChoices(control, event){
        const value = Actions.named(control.actions[event])?.value ?? "";
        const names = this.screens;
        return ["(none)", ...names, ...(value !== "" && !names.includes(value) ? [value + " (not found)"] : [])];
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
    /** Writes the value in the control, as the user would; a value the control refuses changes nothing. note: one more state to undo. */
    #apply(control, key, value, note = true){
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
        if(note) this.record();
    }
    /** Writes the value in each of these controls: one state to undo. Each one is placed on its own (Desktop.apart). */
    #applyAll(controls, key, value){
        if(value === undefined) return;
        this.#desktop.apart(() => { for(const control of controls) this.#apply(control, key, value, false); });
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
            if(row.controls !== undefined){ this.#refreshAll(row, all); continue; }
            if(row.kind === 'content') continue;
            if(row.kind === 'screen'){
                const value = Actions.named(row.control.actions[row.event])?.value ?? "";
                row.editor.items = this.#screenChoices(row.control, row.event);
                row.editor.selectedIndex = value === "" ? 0 : this.screens.includes(value) ? 1 + this.screens.indexOf(value) : row.editor.items.length - 1;
                continue;
            }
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
            if(row.kind === 'choice'){ row.editor.selectedIndex = row.choices.indexOf(value); continue; }
            if(row.kind === 'shows'){
                // The names are looked for in all the screens: only when the whole panel is shown again, not at each move.
                if(all) row.editor.items = this.#showsChoices(row.control);
                const index = row.editor.items.indexOf(value, 1);
                if(value !== "" && (index === -1 || index === row.editor.items.length - 1)) row.editor.items = this.#showsChoices(row.control);
                row.editor.selectedIndex = value === "" ? 0 : row.editor.items.indexOf(value, 1);
                continue;
            }
            if(row.kind === 'image'){
                row.editor.items = this.#imageChoices(row.control);
                row.editor.selectedIndex = value === "" ? 0 : row.editor.items.indexOf(value, 1);
                continue;
            }
            if(row.kind === 'boolean') row.editor.checked = value === true;
            else if((all || this.#desktop.focus !== row.editor) && row.editor.text !== shown(row.kind, value)) row.editor.setText(shown(row.kind, value));
        }
    }
    /** A line of the panel for several controls: the value they all have, or "(several)" if they differ. */
    #refreshAll(row, all){
        const values = row.controls.map(control => read(control, row.key));
        const same = values.every(value => JSON.stringify(value) === JSON.stringify(values[0]));
        if(row.kind === 'choice'){ row.editor.selectedIndex = same ? row.choices.indexOf(values[0]) : -1; return; }
        if(row.kind === 'boolean'){
            row.editor.checked = same && values[0] === true;
            row.editor.text = same ? "" : SEVERAL;
            return;
        }
        const text = same ? shown(row.kind, values[0]) : "";
        row.editor.placeholder = same ? "" : SEVERAL;
        if((all || this.#desktop.focus !== row.editor) && row.editor.text !== text) row.editor.setText(text);
    }
    /** Builds the panel for what is selected: the lines of one control, those several have in common, or the help. */
    #buildSelection(){
        const selected = this.selected;
        if(selected.length > 1) this.#buildAll(selected);
        else this.#build(this.#desktop.selection);
    }
    /**
     * The values every one of these controls writes, of the same kind, with the same choices: [{ key, kind, choices }].
     * Not the id, the image, what it shows, its content or its events: each control has its own.
     */
    #commonKeys(controls){
        const states = controls.map(control => control.writeState());
        const choices = controls.map(control => typeof control.stateChoices === 'function' ? control.stateChoices() : {});
        const covered = new Set(states.flatMap(state => Object.keys(state).filter(key => this.#kindOf(key, state[key]) === 'content').flatMap(key => CONTENTS[key].covers ?? [])));
        const names = Object.keys(states[0]).filter(key => !EDITOR_ONLY.includes(key) && !['id', 'shows', 'image'].includes(key) && !covered.has(key) && states.every(state => key in state));
        const keys = [];
        for(const key of [...PLACE, ...names.filter(key => !this.#common.has(key)), ...names.filter(key => this.#common.has(key))]){
            const kinds = states.map((state, index) => PLACE.includes(key) ? 'number' : Array.isArray(choices[index][key]) && typeof state[key] === 'string' ? 'choice' : this.#kindOf(key, state[key]));
            if(kinds[0] === null || kinds[0] === 'content' || kinds.some(kind => kind !== kinds[0])) continue;
            if(kinds[0] === 'choice' && choices.some(one => JSON.stringify(one[key]) !== JSON.stringify(choices[0][key]))) continue;
            keys.push({ key, kind: kinds[0], choices: kinds[0] === 'choice' ? choices[0][key].slice() : undefined });
        }
        return keys;
    }
    /** Builds the lines of the panel for several controls: what they have in common; a value set there is set in each one. */
    #buildAll(selected){
        const desktop = this.#desktop;
        if(this.#sheet !== null) this.#sheet.dispose();
        this.#rows = [];
        this.#index = undefined;
        this.#bar.value = 0;
        const controls = selected.filter(control => control !== this.#screen && control.desktop !== null);
        const keys = controls.length === 0 ? [] : this.#commonKeys(controls);
        const top = 52;
        const sheet = this.#sheet = put(this.#holder, new Factory(desktop), [0, 0, NAME + FIELD + 12, top + keys.length * ROW + 6, 0], { id: 'sheet', canFocus: false });
        sheet.customTheme().background.rectangle.lineWidth = 0;
        put(sheet, new FactoryLabel(desktop), [8, 4, NAME + FIELD, top - 8], { id: 'nothing', text: selected.length + " controls are selected.\nA value set here is set in each one." });
        keys.forEach(({ key, kind, choices }, index) => {
            const y = top + index * ROW;
            put(sheet, new FactoryLabel(desktop), [8, y, NAME - 8, ROW - 4], { text: key });
            let editor;
            if(kind === 'choice'){
                editor = put(sheet, new FactoryDropDown(desktop), [NAME, y, FIELD, ROW - 4], { id: 'p-' + key, items: choices });
                editor.onChange = () => { if(choices[editor.selectedIndex] !== undefined) this.#applyAll(controls, key, choices[editor.selectedIndex]); this.#refresh(true); };
            } else if(kind === 'boolean'){
                editor = put(sheet, new FactoryCheckBox(desktop), [NAME, y, FIELD, ROW - 4], { id: 'p-' + key });
                editor.onChange = () => { this.#applyAll(controls, key, editor.checked); this.#refresh(true); };
            } else {
                editor = put(sheet, new FactoryText(desktop), [NAME, y, FIELD, ROW - 4, 1], { id: 'p-' + key, multiline: false, acceptsTab: false });
                Object.assign(editor.customTheme().text.margin, { top: 3, right: 4, bottom: 3, left: 4 });
                // Left as it was shown (empty, when they differ), the field changes nothing.
                const commit = () => {
                    const values = controls.filter(control => control.desktop !== null).map(control => shown(kind, read(control, key)));
                    const was = values.every(value => value === values[0]) ? values[0] : "";
                    if(editor.text !== was) this.#applyAll(controls, key, this.#parsed(key, kind, editor.text));
                    this.#refresh(true);
                };
                editor.events.on('keyDown', (field, pressed) => { if(pressed.key === 'Enter') commit(); });
                editor.events.on('blur', () => { if(!this.#disposed && controls.some(control => control.desktop !== null)) commit(); });
            }
            this.#rows.push({ controls, key, kind, editor, choices });
        });
        this.#refresh(true);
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
            // What is chosen among a few texts (how an image is placed) has a list instead of a field.
            const choices = typeof control.stateChoices === 'function' ? control.stateChoices() : {};
            // What is edited with a content (the rows of a table, with its columns) has no line of its own.
            const covered = new Set(Object.keys(state).filter(key => this.#kindOf(key, state[key]) === 'content').flatMap(key => CONTENTS[key].covers ?? []));
            const names = Object.keys(state).filter(key => !EDITOR_ONLY.includes(key) && key !== 'id' && key !== 'shows' && !covered.has(key));
            // After the id and the place: the value of the program it shows, for a control that can show one (valueKey).
            const shows = control.valueKey !== null && control.valueKey !== undefined && 'shows' in state ? ['shows'] : [];
            for(const key of ['id', ...PLACE, ...shows, ...names.filter(key => !this.#common.has(key)), ...names.filter(key => this.#common.has(key))]){
                const kind = PLACE.includes(key) ? 'number' : (key === 'image' || key === 'shows') && typeof state[key] === 'string' ? key : Array.isArray(choices[key]) && typeof state[key] === 'string' ? 'choice' : this.#kindOf(key, state[key]);
                if(kind !== null) keys.push({ key, kind, choices: kind === 'choice' ? choices[key].slice() : undefined });
            }
            // Then what its events do. Under each one, the text the screen gives to its action.
            keys.splice(5 + shows.length, 0, ...this.#eventsOf(control).flatMap(event => [{ key: 'on ' + event, kind: 'action', event }, { key: 'on ' + event + ' value', kind: this.#opensScreen(control, event) ? 'screen' : 'value', event }]));
        }
        const sheet = this.#sheet = put(this.#holder, new Factory(desktop), [0, 0, NAME + FIELD + 12, Math.max(ROW, keys.length * ROW + 6), 0], { id: 'sheet', canFocus: false });
        sheet.customTheme().background.rectangle.lineWidth = 0;
        if(control === null){
            put(sheet, new FactoryLabel(desktop), [8, 8, NAME + FIELD, 60], { id: 'nothing', text: "Nothing is selected.\nClick a control of the screen." });
            sheet.resize.to(sheet.size.width, 80);
            return;
        }
        keys.forEach(({ key, kind, event, choices }, index) => {
            const y = 4 + index * ROW;
            put(sheet, new FactoryLabel(desktop), kind === 'value' || kind === 'screen' ? [20, y, NAME - 20, ROW - 4] : [8, y, NAME - 8, ROW - 4], { text: kind === 'value' ? "its value" : kind === 'screen' ? "its screen" : key });
            let editor;
            if(kind === 'action'){
                editor = put(sheet, new FactoryDropDown(desktop), [NAME, y, FIELD, ROW - 4], { id: 'p-' + key.replace(' ', '-'), items: this.#choices(control, event) });
                editor.onChange = () => {
                    // Another action keeps the value that was typed; no action has none.
                    if(editor.selectedIndex === 0) this.#setAction(control, event, "", "");
                    else if(editor.selectedIndex <= Actions.names.length) this.#setAction(control, event, Actions.names[editor.selectedIndex - 1], Actions.named(control.actions[event])?.value ?? "");
                    this.#refresh(true);
                    // An action that opens a screen has a list of the screens for value; another one, a text.
                    const under = this.#rows.find(row => row.control === control && row.event === event && row.kind !== 'action');
                    if(under !== undefined && (under.kind === 'screen') !== this.#opensScreen(control, event)) this.#rebuild = true;
                };
            } else if(kind === 'screen'){
                editor = put(sheet, new FactoryDropDown(desktop), [NAME, y, FIELD, ROW - 4], { id: 'p-' + key.replaceAll(' ', '-'), items: this.#screenChoices(control, event) });
                editor.onChange = () => {
                    const named = Actions.named(control.actions[event]);
                    const names = this.screens;
                    if(named !== null && editor.selectedIndex === 0) this.#setAction(control, event, named.action, "");
                    else if(named !== null && editor.selectedIndex <= names.length) this.#setAction(control, event, named.action, names[editor.selectedIndex - 1]);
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
            } else if(kind === 'shows'){
                editor = put(sheet, new FactoryDropDown(desktop), [NAME, y, FIELD, ROW - 4], { id: 'p-' + key, items: this.#showsChoices(control) });
                editor.onChange = () => {
                    const items = editor.items, index = editor.selectedIndex;
                    // The last one asks a new name; the list shows again what the control has meanwhile.
                    if(index === items.length - 1) this.#askValueName(control);
                    else if(index >= 0) this.#apply(control, key, index === 0 ? "" : items[index]);
                    this.#refresh(true);
                };
            } else if(kind === 'image'){
                editor = put(sheet, new FactoryDropDown(desktop), [NAME, y, FIELD, ROW - 4], { id: 'p-' + key, items: this.#imageChoices(control) });
                editor.onChange = () => {
                    const items = editor.items, index = editor.selectedIndex;
                    // The last ones get an image from elsewhere, or take it out; the list shows again what the control has meanwhile.
                    if(items[index] === CHOOSE_FILE) this.chooseImage(control);
                    else if(items[index] === TYPE_ADDRESS) this.#askAddress(control);
                    else if(items[index] === REMOVE_IMAGE) this.#askRemoveImage(control.writeState().image);
                    else if(index >= 0) this.#apply(control, key, index === 0 ? "" : items[index]);
                    this.#refresh(true);
                };
            } else if(kind === 'choice'){
                editor = put(sheet, new FactoryDropDown(desktop), [NAME, y, FIELD, ROW - 4], { id: 'p-' + key, items: choices });
                editor.onChange = () => { if(choices[editor.selectedIndex] !== undefined) this.#apply(control, key, choices[editor.selectedIndex]); this.#refresh(true); };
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
            this.#rows.push({ control, key, kind, event, editor, choices });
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
        this.#snap.dispose();
        this.#forgetImages();
        this.#closeContent();
        this.#closeOvers();
        const windows = [this.#screen, this.#tools, this.#panel];
        this.#screen = null;
        for(const window of windows) if(window !== null && window.desktop !== null) window.dispose();
        this.#sheet = null;
        this.#rows = [];
    }
}
