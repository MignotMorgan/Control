/**
 * A screen editor, opened in a page: Editor/screeneditor.js does the work, this file is what a program writes.
 *
 *   1. its own controls, registered before the editor is created: here a gauge. It is in the palette, the panel
 *      shows its value and its maximum, and it is saved and read like the others;
 *   2. its actions, under a name: the lines "on click", "on change" of the panel offer them;
 *   3. the editor, with the name under which the screen is kept and the screen of the first visit.
 *
 * Compose the screen with the mouse, set its controls, check "Try the screen" to use it, save it: the page opens
 * what was saved.
 */
import '../runtime.js';
import { Control } from '../control.js';
import { DrawFlat } from '../draw.js';
import { Mouse } from '../input.js';
import { Factory } from '../factory.js';
import { Controls } from '../serialize.js';
import { Actions } from '../actions.js';
import { Dialog } from '../Controls/controldialog.js';
import { FactoryLabel } from '../Controls/controllabel.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { FactoryCheckBox } from '../Controls/controlcheckbox.js';
import { FactoryList } from '../Controls/controllist.js';
import { FactoryWindow } from '../Controls/controlwindow.js';
import { ScreenEditor } from '../Editor/screeneditor.js';

// --- 1. A control of this program: a gauge. A press sets its value; it tells change. ---

class Gauge extends Control {
    value = 30;
    max = 100;
    /** To override; called when the user changes value. */
    onChange(){}
    // What it writes is what the editor shows, and what is saved.
    writeState(){ return { ...super.writeState(), value: this.value, max: this.max }; }
}
class DrawGauge extends DrawFlat {
    drawFace(){
        const { x, y } = this.control.absolute;
        const { width, height } = this.control.size;
        this.drawPanel(x, y, width, height, this.theme.control.field);
    }
    drawContent(){
        const control = this.control;
        const { x, y } = control.absolute;
        const { width, height } = control.size;
        const part = control.max > 0 ? Math.min(Math.max(control.value / control.max, 0), 1) : 0;
        this.paint.fillRectangle(x + 2, y + 2, Math.round((width - 4) * part), height - 4, this.theme.control.accent);
    }
}
class MouseGauge extends Mouse {
    leftDown(){
        const control = this.control;
        if(!control.usable) return;
        const part = Math.min(Math.max(this.position().x / control.size.width, 0), 1);
        control.value = Math.round(part * control.max);
        control.notify('change');
    }
}
class FactoryGauge extends Factory {
    static type = 'gauge';
    create(x, y, width, height = width, top = 0, right = top, bottom = top, left = right){
        return super.create(x, y, width, height, top, right, bottom, left);
    }
    createControl(){ return new Gauge(); }
    createDraw(control){ return new DrawGauge(control); }
    createMouse(control){ return new MouseGauge(control); }
}
Controls.register(FactoryGauge);

// --- 2. The actions of this program: what the controls of a screen can call, by name. ---

let editor = null;
Actions.register('showMessage', control => { Dialog.message('The control "' + control.id + '" called its action.', { title: "Action" }); });
Actions.register('showInTitle', control => {
    const value = 'checked' in control ? (control.checked ? "on" : "off") : 'value' in control ? String(control.value) : 'selectedIndex' in control ? String(control.selectedIndex) : "done";
    editor.screen.title = control.id + ": " + value;
});
Actions.register('emptyTitle', () => { editor.screen.title = ""; });

// --- 3. The editor ---

/** The screen of the first visit. */
function starter(){
    const window = new FactoryWindow().create(270, 20, 460, 340);
    window.title = "Screen";
    const put = (factory, place, properties) => window.add(Object.assign(factory.create(...place), properties));
    put(new FactoryLabel(), [20, 20, 200, 24], { id: 'title', text: "Name of the player" });
    put(new FactoryButton(), [20, 60, 120, 32], { id: 'play', text: "Play", actions: { click: 'showMessage' } });
    put(new FactoryCheckBox(), [20, 110, 160, 24], { id: 'sound', text: "Sound", checked: true, actions: { change: 'showInTitle' } });
    put(new FactoryList(), [240, 20, 180, 160], { id: 'levels', items: ["Forest", "Desert", "Mountain", "Island"] });
    return window;
}
editor = new ScreenEditor({
    storageKey: 'control-demo-screen',
    screen: starter,
    starts: { gauge: { width: 160, height: 20 } }
});
