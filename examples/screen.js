/**
 * The other side of the screen editor: a program that uses a screen someone drew, without the editor.
 *
 * It does three things:
 *   1. it registers its own controls (the gauge) and declares its actions, under the names the screen uses;
 *   2. it reads the screen: the one "Save" kept in the browser (editor.html), or a file given by "Export";
 *   3. it shows it, the desktop in use: the buttons act, nothing is moved or selected.
 *
 * What a button does is decided here, not in the file: the same screen can serve another program, which gives
 * other functions to the same names.
 */
import '../runtime.js';
import { Core } from '../core.js';
import { storage, files } from '../browser.js';
import { Controls } from '../serialize.js';
import { Actions } from '../actions.js';
import { Dialog } from '../Controls/controldialog.js';
import { FactoryWindow } from '../Controls/controlwindow.js';
import { FactoryLabel } from '../Controls/controllabel.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { FactoryGauge } from './gauge.js';

// The desktop is in use: the right button moves nothing.
Core.editing = false;

// --- 1. What this program knows: its controls and its actions ---

Controls.register(FactoryGauge);

let screen = null;
// An action receives the control, then the text the screen gives it ("its value" in the editor), if any.
Actions.register('showMessage', (control, value) => { Dialog.message(value ?? 'The control "' + control.id + '" called its action.', { title: "Action" }); });
Actions.register('showInTitle', control => {
    const value = 'checked' in control ? (control.checked ? "on" : "off") : 'value' in control ? String(control.value) : 'selectedIndex' in control ? String(control.selectedIndex) : "done";
    screen.title = control.id + ": " + value;
});
Actions.register('emptyTitle', () => { screen.title = ""; });

// --- 2 and 3. Reading a screen and showing it ---

// A small window to choose where the screen comes from, and to say what happened.
const bar = new FactoryWindow().create(20, 20, 230, 210);
bar.id = 'source';
bar.title = "The program";
bar.closable = false;
const add = (factory, place, properties) => { const control = Object.assign(factory.create(...place), properties); bar.add(control); return control; };
const status = add(new FactoryLabel(), [0, 0, 100, 70, 6], { dock: 'fill', id: 'status' });
add(new FactoryButton(), [0, 0, 100, 30], { dock: 'top', id: 'saved', text: "Read what is saved" }).onClick = () => read(storage.get('control-demo-screen'), "what is saved");
add(new FactoryButton(), [0, 0, 100, 30], { dock: 'top', id: 'file', text: "Read a file…" }).onClick = async () => {
    const file = await files.open();
    if(file === null){ status.text = "No file was chosen."; return; }
    let json = null;
    try{ json = JSON.parse(file.text); }
    catch{ status.text = file.name + " is not JSON."; return; }
    read(json, file.name);
};

/** Shows the screen this JSON describes, in place of the one before. A screen that cannot be read changes nothing. */
function read(json, name){
    if(json === null){ status.text = "Nothing is saved yet:\ndraw a screen in the editor\nand save it."; return; }
    let window;
    try{ window = Controls.fromJSON(json); }
    catch(error){ status.text = "Cannot read " + name + ":\n" + error.message; return; }
    if(!window.isForm()){ window.dispose(); status.text = name + " is not a screen."; return; }
    if(screen !== null) screen.dispose();
    screen = window;
    // The names of the actions that this program does not declare: the screen works, those do nothing.
    const missing = new Set();
    const inMenus = items => (items ?? []).forEach(item => {
        if(typeof item.action === 'string' && !Actions.has(item.action)) missing.add(item.action);
        inMenus(item.items);
    });
    const look = control => {
        for(const entry of Object.values(control.actions)){
            const named = Actions.named(entry);
            if(named !== null && !Actions.has(named.action)) missing.add(named.action);
        }
        // The items of a menu bar name actions too.
        if(Array.isArray(control.menus)) inMenus(control.menus);
        control.children.forEach(look);
    };
    look(screen);
    status.text = "Showing " + name + "." + (missing.size > 0 ? "\nNot declared: " + [...missing].join(", ") + "." : "");
}
read(storage.get('control-demo-screen'), "what is saved");
