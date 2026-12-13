/**
 * A screen editor: compose a window with the mouse, set its controls, save it, open it again.
 *
 *   - "Tools": the palette lists every type known to Controls (serialize.js), yours included once registered.
 *     Drag a type onto the screen, or choose it and press "Add to the screen".
 *   - "Screen": the window being designed (selecting = true). A click selects a control; the arrows move it, the
 *     right button moves and resizes it, the Delete key removes it, Escape selects nothing.
 *   - "Properties": one line for each value the selected control writes (writeState): a text, a number, a check
 *     box. Enter, or leaving the field, applies it (readState). Nothing here knows the types: a control of your own
 *     shows what its writeState gives.
 *   - The lines "on click", "on change"… name the action an event calls (control.actions, actions.js). The
 *     program declares its actions (Actions.register); the editor only writes their names, which are saved.
 *   - Undo and redo (Ctrl+Z, Ctrl+Y) go back through the states of the screen, kept as JSON after each change.
 *     Copy, paste and duplicate (Ctrl+C, Ctrl+V, Ctrl+D) go through the JSON of the control too. "To front" and
 *     "To back" change which control covers the others: a click does not.
 *   - "Save" writes the screen in the browser as JSON; "Open" reads it; the page opens what was saved.
 *   - "Try the screen" puts the desktop in use: the controls work, nothing is selected.
 *
 * Functions are not saved: an action is, by its name. The three actions declared here are examples; a game
 * declares its own before it reads the screen.
 */
import '../runtime.js';
import { Core } from '../core.js';
import { storage } from '../browser.js';
import { Controls } from '../serialize.js';
import { Actions } from '../actions.js';
import { Events } from '../events.js';
import { Dialog } from '../Controls/controldialog.js';
import { FactoryDropDown } from '../Controls/controldropdown.js';
import { matchesShortcut } from '../Controls/controlmenu.js';
import { Factory } from '../factory.js';
import { byUser, nudge } from '../transformation.js';
import { FactoryWindow } from '../Controls/controlwindow.js';
import { FactoryLabel } from '../Controls/controllabel.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { FactoryCheckBox } from '../Controls/controlcheckbox.js';
import { FactoryList } from '../Controls/controllist.js';
import { FactoryText } from '../Controls/controltext.js';
import { FactoryScrollBar } from '../Controls/controlscrollbar.js';

Core.editing = true;

const SAVED = 'control-demo-screen';

/** Creates a control with this factory, sets its properties and places it in its parent. */
function put(parent, factory, place, properties = {}){
    const control = Object.assign(factory.create(...place), properties);
    parent.add(control);
    return control;
}

// ---------------------------------------------------------------------------------------------------------------
// The screen being designed
// ---------------------------------------------------------------------------------------------------------------

// What a new control starts with, beside its type: a size that suits it and something to show. A type that is
// not here (one of yours) starts at 140 × 32.
const START = {
    control: { height: 100 },
    label: { height: 24, text: "Label" },
    button: { text: "Button" },
    checkBox: { height: 24, text: "Check box" },
    scrollBar: { width: 16, height: 120 },
    list: { height: 100, items: ["One", "Two", "Three"] },
    tree: { width: 180, height: 120 },
    table: { width: 220, height: 120 },
    splitter: { width: 6, height: 120 },
    dropDown: { items: ["One", "Two", "Three"], selectedIndex: 0 },
    tabs: { width: 220, height: 120 },
    text: { height: 80 },
    richText: { width: 220, height: 120 },
    menuBar: { width: 220, height: 28 }
};
// Windows are not placed inside a window.
const TYPES = Controls.types.filter(type => type !== 'form' && type !== 'window');
// What the editor sets on the controls to design them, and takes out of what it saves.
const EDITOR_ONLY = ['canMove', 'canResize', 'canDrop'];

let screen = null;

// The actions of this program: what the controls of a screen can call, by name.
Actions.register('showMessage', control => { Dialog.message('The control "' + control.id + '" called its action.', { title: "Action" }); });
Actions.register('showInTitle', control => {
    const value = 'checked' in control ? (control.checked ? "on" : "off") : 'selectedIndex' in control ? String(control.selectedIndex) : "done";
    screen.title = control.id + ": " + value;
});
Actions.register('emptyTitle', () => { screen.title = ""; });

/** Makes a control of the screen, and what it contains, ready to be designed. */
function prepare(control){
    if(control !== screen){
        control.canMove = true;
        control.canResize = true;
    }
    // The screen and the plain controls hold others: a type dropped on them is created there.
    if(control === screen || control.type === 'control'){
        control.canDrop = true;
        control.events.on('dragOver', (target, event) => { if(event.source !== palette) event.cancel = true; });
        control.events.on('drop', (target, event) => { if(event.source === palette) create(target, event.data, event.x - target.border.left, event.y - target.border.top); });
    }
    for(const child of control.children) if(!child.owned) prepare(child);
}
/** Shows this window as the screen being designed; the one before is closed. */
function show(next){
    if(screen !== null) screen.dispose();
    screen = next;
    screen.id = 'screen';
    screen.selecting = true;
    prepare(screen);
    Core.selection = null;
}
/** A first id that no control of the screen has: button1, button2… */
function freeId(type){
    for(let n = 1; ; n++) if(screen.find(type + n) === null) return type + n;
}
/** Creates in parent the control this JSON describes, and selects it. The JSON is the way that works for every type. */
function insert(parent, json, done){
    let control;
    try{
        control = Controls.fromJSON(json);
    } catch(error){
        say("Cannot create " + json.type + ": " + error.message);
        return null;
    }
    // Movable before it is added: a fixed control would go behind the movable ones.
    control.canMove = true;
    if(!parent.add(control)){ control.dispose(); say("It does not fit there."); return null; }
    prepare(control);
    Core.focus = null;
    Core.selection = control;
    say(done + " " + control.id + ".");
    record();
    return control;
}
/** Creates a control of this type at (x, y) in parent. */
function create(parent, type, x, y){
    if(!TYPES.includes(type)) return null;
    return insert(parent, { type, x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)), width: 140, height: 32, ...START[type], id: freeId(type) }, "Added");
}
/** An empty screen. */
function blank(){
    const window = new FactoryWindow().create(270, 20, 460, 340);
    window.title = "Screen";
    return window;
}
/** The screen of the first visit. */
function starter(){
    const window = blank();
    put(window, new FactoryLabel(), [20, 20, 200, 24], { id: 'title', text: "Name of the player" });
    put(window, new FactoryButton(), [20, 60, 120, 32], { id: 'play', text: "Play", actions: { click: 'showMessage' } });
    put(window, new FactoryCheckBox(), [20, 110, 160, 24], { id: 'sound', text: "Sound", checked: true, actions: { change: 'showInTitle' } });
    put(window, new FactoryList(), [240, 20, 180, 160], { id: 'levels', items: ["Forest", "Desert", "Mountain", "Island"] });
    return window;
}
/** Takes out of the JSON of a control, and of what it contains, what the editor set to design it. */
function clean(json){
    for(const name of EDITOR_ONLY) delete json[name];
    (json.children ?? []).forEach(clean);
    return json;
}
/** The JSON of the screen, without what the editor set to design it. */
function written(){
    const json = Controls.toJSON(screen);
    clean(json.control);
    return json;
}

// --- Undo and redo: the states of the screen, as texts of JSON ---

const HISTORY = 50;
const history = [];
let position = -1;
// The selected control was moved, resized or removed: its new state is noted once the gesture is over.
let changed = false;
/** Notes the state of the screen, if it is not the one already noted. What could be redone is forgotten. */
function record(){
    changed = false;
    if(screen === null) return;
    const state = JSON.stringify(written());
    if(state === history[position]) return;
    history.splice(position + 1);
    history.push(state);
    if(history.length > HISTORY) history.shift();
    position = history.length - 1;
}
/** Shows the noted state again, and selects the control that was selected, found by its id. */
function restore(){
    const selected = Core.selection === null ? null : Core.selection === screen ? screen : Core.selection.id;
    show(Controls.fromJSON(JSON.parse(history[position])));
    if(selected === screen) Core.selection = screen;
    else if(selected !== null && selected !== "") Core.selection = screen.find(selected);
}
function undo(){
    if(changed) record();
    if(position <= 0){ say("Nothing to undo."); return; }
    position--;
    restore();
    say("Undone.");
}
function redo(){
    if(changed) record();
    if(position >= history.length - 1){ say("Nothing to redo."); return; }
    position++;
    restore();
    say("Redone.");
}

// --- Copy, paste, duplicate, order ---

/** The selected control, if it is one of the screen and not the screen itself; null, with a word, otherwise. */
function chosen(){
    const control = Core.selection;
    if(control !== null && control !== screen && control.desktop !== null) return control;
    say("Select a control of the screen first.");
    return null;
}
/** Gives the JSON of a control, and of what it contains, ids that the screen does not have yet. */
function rename(json, taken = new Set()){
    let n = 1;
    while(screen.find(json.type + n) !== null || taken.has(json.type + n)) n++;
    json.id = json.type + n;
    taken.add(json.id);
    (json.children ?? []).forEach(child => rename(child, taken));
    return json;
}
let clipboard = null;
function copy(){
    const control = chosen();
    if(control === null) return;
    clipboard = clean(control.write());
    say("Copied " + control.id + ".");
}
/** Creates the copied control again, a little lower and to the right, beside the selected control or in the screen. */
function paste(){
    if(clipboard === null){ say("Nothing is copied."); return; }
    const selected = Core.selection;
    const parent = selected !== null && selected !== screen && selected.parent !== null ? selected.parent : screen;
    // Each paste a step further than the one before.
    clipboard.x += 16;
    clipboard.y += 16;
    insert(parent, rename(JSON.parse(JSON.stringify(clipboard))), "Pasted");
}
function duplicate(){
    const control = chosen();
    if(control === null) return;
    const json = clean(control.write());
    json.x += 16;
    json.y += 16;
    insert(control.parent, rename(json), "Duplicated as");
}
/** Puts the selected control in front of those of its parent, or behind them. */
function order(front){
    const control = chosen();
    if(control === null) return;
    const children = control.parent.children;
    children.splice(children.indexOf(control), 1);
    if(front) children.push(control);
    else children.unshift(control);
    say(control.id + (front ? " is in front." : " is behind."));
    record();
}

// The shortcuts of the editor, while the screen is edited. A text field of the panel keeps its own (Ctrl+Z, Ctrl+C…).
const SHORTCUTS = [["Ctrl+Z", undo], ["Ctrl+Y", redo], ["Ctrl+Shift+Z", redo], ["Ctrl+C", copy], ["Ctrl+V", paste], ["Ctrl+D", duplicate]];
Core.shortcut = keys => {
    if(!Core.editing) return null;
    const found = SHORTCUTS.find(([shortcut]) => matchesShortcut(shortcut, keys));
    return found === undefined ? null : found[1];
};
function save(){
    say(storage.set(SAVED, written()) ? "Saved in this browser." : "The browser refused to save.");
}
/** Opens what was saved. Returns false, and keeps the screen, if there is nothing or if it cannot be read. */
function open(){
    const json = storage.get(SAVED);
    if(json === null){ say("Nothing is saved yet."); return false; }
    let window;
    try{ window = Controls.fromJSON(json); }
    catch(error){ say("Cannot open: " + error.message); return false; }
    if(!window.isForm()){ window.dispose(); say("What is saved is not a window."); return false; }
    show(window);
    say("Opened.");
    return true;
}

// ---------------------------------------------------------------------------------------------------------------
// The tools: the file, the palette
// ---------------------------------------------------------------------------------------------------------------

const tools = new FactoryWindow().create(20, 20, 230, 640);
tools.id = 'tools';
tools.title = "Tools";
tools.closable = false;
// A button of the tools does its work, then gives the keys back to the selection: Delete and the arrows go on.
const handing = action => () => { action(); Core.focus = null; };
const tool = (text, id, action) => Object.assign(put(tools, new FactoryButton(), [0, 0, 100, 30], { dock: 'top', id, text }), { onClick: handing(action) });
tool("New", 'new', () => { show(blank()); record(); say("A new screen."); });
tool("Open", 'open', () => { if(open()) record(); });
tool("Save", 'save', save);
/** Two buttons side by side, in a row docked at the top. */
function pair(...buttons){
    const row = put(tools, new Factory(), [0, 0, 228, 30, 0], { dock: 'top', canFocus: false, clip: true });
    buttons.forEach(([text, id, action], index) =>
        Object.assign(put(row, new FactoryButton(), [index * 114, 0, 114, 30], { id, text }), { onClick: handing(action) }));
}
pair(["Undo", 'undo', undo], ["Redo", 'redo', redo]);
pair(["Copy", 'copy', copy], ["Paste", 'paste', paste]);
pair(["To front", 'front', () => order(true)], ["To back", 'back', () => order(false)]);
const trial = put(tools, new FactoryCheckBox(), [0, 0, 100, 30], { dock: 'top', id: 'try', text: "Try the screen" });
trial.onChange = () => {
    Core.editing = !trial.checked;
    if(trial.checked) Core.selection = null;
    say(trial.checked ? "In use: the controls work." : "Edited: a click selects.");
};
const status = put(tools, new FactoryLabel(), [0, 0, 100, 40, 4], { dock: 'bottom', id: 'status' });
function say(text){ status.text = text; }
Object.assign(put(tools, new FactoryButton(), [0, 0, 100, 30], { dock: 'bottom', id: 'add', text: "Add to the screen" }), {
    onClick: () => {
        if(palette.selectedIndex === -1){ say("Choose a type first."); return; }
        // Each new control a little lower than the one before, so that they do not hide each other.
        const step = (screen.children.length % 8) * 16;
        create(screen, TYPES[palette.selectedIndex], 20 + step, 20 + step);
    }
});
const palette = put(tools, new FactoryList(), [0, 0, 100, 100], { dock: 'fill', id: 'palette', items: TYPES, dragRows: true });

// ---------------------------------------------------------------------------------------------------------------
// The properties of the selected control
// ---------------------------------------------------------------------------------------------------------------

const panel = new FactoryWindow().create(750, 20, 340, 560);
panel.id = 'properties';
panel.title = "Properties";
panel.closable = false;
const ROW = 28, NAME = 136, FIELD = 160;
const bar = put(panel, new FactoryScrollBar(), [0, 0, 14, 100], { dock: 'right', id: 'scroll', canFocus: false });
// The lines are on a sheet as tall as needed, which slides behind the opening of holder.
const holder = put(panel, new Factory(), [0, 0, 100, 100, 0], { dock: 'fill', id: 'holder', canFocus: false, clip: true });
holder.customTheme().background.rectangle.lineWidth = 0;
let sheet = null;
let rows = [];
const place = () => {
    // The gesture on the selected control is over: its state is noted, to be undone.
    if(changed && Core.transformation.control === null) record();
    if(sheet === null) return;
    const hidden = Math.max(0, sheet.size.height - holder.size.height);
    bar.max = hidden;
    bar.page = Math.max(1, holder.size.height);
    bar.step = ROW;
    bar.visible = hidden > 0;
    if(sheet.size.width !== holder.size.width) sheet.resize.to(holder.size.width, sheet.size.height);
    sheet.move.to(holder.absolute.x, holder.absolute.y - Math.round(bar.value));
};
holder.tick = place;

// The values every control writes: those a class adds come first in the panel.
const plain = new Factory().create(0, 0, 10);
const COMMON = new Set(Object.keys(plain.writeState()));
const PLACE = ['x', 'y', 'width', 'height'];
// The events a plain control has a method for (onMove, onResize): the others are those its class adds.
const PLAIN_EVENTS = new Set(Events.names.filter(name => typeof plain[Events.method(name)] === 'function'));
/** The events this control is made to tell: those its class has a method for (onClick, onChange…), and those that already have an action. */
function eventsOf(control){
    const named = Object.keys(control.actions ?? {});
    return Events.names.filter(name => named.includes(name) || (!PLAIN_EVENTS.has(name) && typeof control[Events.method(name)] === 'function'));
}
/** The choices of an action line: none, the declared actions, and the one the control names if it is not declared. */
function choices(control, event){
    const current = control.actions[event] ?? "";
    const names = Actions.names;
    return ["(none)", ...names, ...(current !== "" && !names.includes(current) ? [current + " (not declared)"] : [])];
}
// The numbers that can be left empty, for "no limit": those seen empty once.
const emptiable = new Set();
plain.dispose();

/** What the panel can show of a value: 'boolean', 'number', 'string', 'list' (texts, numbers), or null. */
function kindOf(key, value){
    if(value === null){ emptiable.add(key); return 'number'; }
    if(typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') return typeof value;
    if(Array.isArray(value) && value.every(item => typeof item === 'string' || typeof item === 'number')) return 'list';
    return null;
}
const read = (control, key) => PLACE.includes(key) ? control.writePlace()[key] : control.writeState()[key];
/** A value as the text of its field. */
function shown(kind, value){
    if(value === null || value === undefined) return "";
    if(kind === 'list') return value.join(", ");
    return String(value).replaceAll("\n", "\\n");
}
/** The value a field's text stands for; undefined if it is not one. */
function parsed(key, kind, text){
    if(kind === 'string') return text.replaceAll("\\n", "\n");
    if(kind === 'list') return text.split(",").map(item => item.trim()).filter(item => item !== "");
    if(text.trim() === "") return emptiable.has(key) ? null : undefined;
    const number = Number(text);
    return Number.isFinite(number) ? number : undefined;
}
/** Writes the value in the control, as the user would; a value the control refuses changes nothing. */
function apply(control, key, value){
    if(value === undefined || control.desktop === null) return;
    try{
        if(key === 'x') nudge(control, value - control.inside.x, 0);
        else if(key === 'y') nudge(control, 0, value - control.inside.y);
        else if(key === 'width' && value !== null) byUser(control, () => control.resize.to(Math.max(1, value), control.size.height));
        else if(key === 'height' && value !== null) byUser(control, () => control.resize.to(control.size.width, Math.max(1, value)));
        else if(!PLACE.includes(key)) control.readState({ [key]: value }, json => Controls.fromJSON(json));
    } catch(error){
        say(key + ": " + error.message);
    }
    record();
}
/** Shows in each line the value the control has now; not in the field being typed in, unless all is true. */
function refresh(all = false){
    for(const row of rows){
        if(row.kind === 'action'){
            const current = row.control.actions[row.event] ?? "";
            row.editor.items = choices(row.control, row.event);
            row.editor.selectedIndex = current === "" ? 0 : Actions.names.includes(current) ? 1 + Actions.names.indexOf(current) : row.editor.items.length - 1;
            continue;
        }
        const value = read(row.control, row.key);
        if(row.kind === 'boolean') row.editor.checked = value === true;
        else if((all || Core.focus !== row.editor) && row.editor.text !== shown(row.kind, value)) row.editor.setText(shown(row.kind, value));
    }
}
const follow = () => { changed = true; refresh(); };
/** Builds the lines of the panel for this control, or its help if nothing is selected. */
function build(control){
    if(sheet !== null) sheet.dispose();
    rows = [];
    bar.value = 0;
    const keys = [];
    if(control !== null){
        const state = control.writeState();
        const names = Object.keys(state).filter(key => !EDITOR_ONLY.includes(key) && key !== 'id');
        for(const key of ['id', ...PLACE, ...names.filter(key => !COMMON.has(key)), ...names.filter(key => COMMON.has(key))]){
            const kind = PLACE.includes(key) ? 'number' : kindOf(key, state[key]);
            if(kind !== null) keys.push({ key, kind });
        }
        // After the id and the place: what its events do.
        keys.splice(5, 0, ...eventsOf(control).map(event => ({ key: 'on ' + event, kind: 'action', event })));
    }
    sheet = put(holder, new Factory(), [0, 0, NAME + FIELD + 12, Math.max(ROW, keys.length * ROW + 6), 0], { id: 'sheet', canFocus: false });
    sheet.customTheme().background.rectangle.lineWidth = 0;
    if(control === null){
        put(sheet, new FactoryLabel(), [8, 8, NAME + FIELD, 60], { id: 'nothing', text: "Nothing is selected.\nClick a control of the screen." });
        sheet.resize.to(sheet.size.width, 80);
        return;
    }
    keys.forEach(({ key, kind, event }, index) => {
        const y = 4 + index * ROW;
        put(sheet, new FactoryLabel(), [8, y, NAME - 8, ROW - 4], { text: key });
        let editor;
        if(kind === 'action'){
            editor = put(sheet, new FactoryDropDown(), [NAME, y, FIELD, ROW - 4], { id: 'p-' + key.replace(' ', '-'), items: choices(control, event) });
            editor.onChange = () => {
                const actions = { ...control.actions };
                if(editor.selectedIndex === 0) delete actions[event];
                else if(editor.selectedIndex <= Actions.names.length) actions[event] = Actions.names[editor.selectedIndex - 1];
                apply(control, 'actions', actions);
                refresh(true);
            };
        } else if(kind === 'boolean'){
            editor = put(sheet, new FactoryCheckBox(), [NAME, y, FIELD, ROW - 4], { id: 'p-' + key });
            editor.onChange = () => { apply(control, key, editor.checked); refresh(true); };
        } else {
            editor = put(sheet, new FactoryText(), [NAME, y, FIELD, ROW - 4, 1], { id: 'p-' + key, multiline: false, acceptsTab: false });
            // A field of one short line: smaller margins than a text to write in.
            Object.assign(editor.customTheme().text.margin, { top: 3, right: 4, bottom: 3, left: 4 });
            const commit = () => {
                if(editor.text !== shown(kind, read(control, key))) apply(control, key, parsed(key, kind, editor.text));
                refresh(true);
            };
            editor.events.on('keyDown', (field, pressed) => { if(pressed.key === 'Enter') commit(); });
            editor.events.on('blur', () => { if(control.desktop !== null) commit(); });
        }
        rows.push({ control, key, kind, event, editor });
    });
    refresh(true);
}
// The panel follows the selection, and the place of the selected control while it is moved or resized.
Core.events.on('select', (desktop, control, before) => {
    if(before !== null){ before.events.off('move', follow); before.events.off('resize', follow); }
    if(control !== null){ control.events.on('move', follow); control.events.on('resize', follow); }
    build(control);
});
// The screen itself is not removed by the Delete key: "New" empties it.
Core.events.on('remove', (desktop, control, event) => {
    if(control === screen) event.cancel = true;
    else changed = true;
});

build(null);
if(!open()){
    show(starter());
    say("Drag a type onto the screen.");
}
record();
