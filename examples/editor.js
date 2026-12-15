/**
 * A screen editor, opened in a page: Editor/screeneditor.js does the work, this file is what a program writes.
 *
 *   1. its own controls, registered before the editor is created: here a gauge. It is in the palette, the panel
 *      shows its value and its maximum, and it is saved and read like the others;
 *   2. its actions, under a name: the lines "on click", "on change" of the panel offer them;
 *   3. the editor, with the name under which the project is kept and the screens of the first visit: a menu
 *      and its options, each with a button that opens the other, and a question shown over the menu.
 *
 * Compose a screen with the mouse, set its controls, check "Try the screen" to use it, save: the page opens what
 * was saved. "Export" gives the project as a file; screen.html is the program that uses it, without the editor.
 */
import '../runtime.js';
import { storage } from '../browser.js';
import { Controls } from '../serialize.js';
import { Actions } from '../actions.js';
import { Dialog } from '../Controls/controldialog.js';
import { FactoryLabel } from '../Controls/controllabel.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { FactoryImage } from '../Controls/controlimage.js';
import { FactoryCheckBox } from '../Controls/controlcheckbox.js';
import { FactoryList } from '../Controls/controllist.js';
import { FactoryWindow } from '../Controls/controlwindow.js';
import { ScreenEditor } from '../Editor/screeneditor.js';
import { FactoryGauge } from './gauge.js';

// --- 1. A control of this program: a gauge (gauge.js). ---

Controls.register(FactoryGauge);

// --- 2. The actions of this program: what the controls of a screen can call, by name. ---

let editor = null;
// An action receives the control, then the text the screen gives it ("its value" in the editor), if any.
Actions.register('showMessage', (control, value) => { Dialog.message(value ?? 'The control "' + control.id + '" called its action.', { title: "Action" }); });
Actions.register('showInTitle', control => {
    const value = 'checked' in control ? (control.checked ? "on" : "off") : 'value' in control ? String(control.value) : 'selectedIndex' in control ? String(control.selectedIndex) : "done";
    editor.screen.title = control.id + ": " + value;
});
Actions.register('emptyTitle', () => { editor.screen.title = ""; });
// One action for every button that leads to a screen: its value is the name of the screen.
Actions.register('openScreen', (control, value) => { editor.openScreen(value); });
// A screen shown over the one that is used, which waits behind it; and what closes it.
Actions.register('openOver', (control, value) => { editor.openOver(value); });
Actions.register('closeScreen', () => { editor.closeScreen(); });

// --- 3. The editor ---

/** The screen of the first visit. */
function starter(){
    const window = new FactoryWindow().create(270, 20, 460, 340);
    window.title = "Screen";
    const put = (factory, place, properties) => window.add(Object.assign(factory.create(...place), properties));
    put(new FactoryLabel(), [20, 20, 200, 24], { id: 'title', text: "Name of the player" });
    put(new FactoryButton(), [20, 60, 120, 32], { id: 'play', text: "Play", actions: { click: 'showMessage' } });
    put(new FactoryCheckBox(), [20, 110, 160, 24], { id: 'sound', text: "Sound", checked: true, shows: 'sound', actions: { change: 'showInTitle' } });
    put(new FactoryList(), [240, 20, 180, 160], { id: 'levels', items: ["Forest", "Desert", "Mountain", "Island"] });
    put(new FactoryButton(), [20, 190, 120, 32], { id: 'options', text: "Options", actions: { click: { action: 'openScreen', value: 'options' } } });
    put(new FactoryButton(), [160, 190, 120, 32], { id: 'quit', text: "Quit", actions: { click: { action: 'openOver', value: 'quit' } } });
    return window;
}
/** The third screen of the first visit: a question, shown over the first one. */
function quit(){
    const window = new FactoryWindow().create(370, 150, 260, 150);
    window.title = "Quit";
    const put = (factory, place, properties) => window.add(Object.assign(factory.create(...place), properties));
    put(new FactoryLabel(), [20, 16, 220, 24], { id: 'question', text: "Leave the game?" });
    put(new FactoryButton(), [20, 60, 100, 32], { id: 'yes', text: "Yes", actions: { click: { action: 'showMessage', value: "Goodbye." } } });
    put(new FactoryButton(), [136, 60, 100, 32], { id: 'no', text: "No", actions: { click: 'closeScreen' } });
    const json = Controls.toJSON(window);
    window.dispose();
    return json;
}
/** The second screen of the first visit, as JSON: the options, with a button back to the first one. */
function options(){
    const window = new FactoryWindow().create(270, 20, 460, 340);
    window.title = "Options";
    const put = (factory, place, properties) => window.add(Object.assign(factory.create(...place), properties));
    put(new FactoryLabel(), [20, 20, 200, 24], { id: 'title', text: "Options" });
    // Each names the value of the program it shows (values.js): set here, it is found again when the screen is
    // opened again. The label shows the same value as the gauge.
    put(new FactoryCheckBox(), [20, 60, 160, 24], { id: 'music', text: "Music", checked: true, shows: 'music' });
    put(new FactoryGauge(), [20, 100, 160, 20], { id: 'volume', value: 60, shows: 'volume' });
    put(new FactoryLabel(), [190, 98, 60, 24], { id: 'percent', text: "60", shows: 'volume' });
    // An image: its address, as the page would write it. It adapts to the rectangle it is given.
    put(new FactoryImage(), [290, 20, 130, 90], { id: 'logo', image: 'logo.svg' });
    put(new FactoryButton(), [20, 190, 120, 32], { id: 'back', text: "Back", actions: { click: { action: 'openScreen', value: 'main' } } });
    const json = Controls.toJSON(window);
    window.dispose();
    return json;
}
const KEY = 'control-demo-screen';
const firstVisit = storage.get(KEY) === null;
editor = new ScreenEditor({
    storageKey: KEY,
    screen: starter,
    starts: { gauge: { width: 160, height: 20 } }
});
// Nothing was saved: the project gets its other screens, and the first one is shown.
if(firstVisit && editor.addScreen('options', options()) && editor.addScreen('quit', quit())){
    editor.showScreen('main');
    editor.say("Drag a type onto the screen.");
}
