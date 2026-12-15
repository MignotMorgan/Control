/**
 * A control of the program, for the demos of the screen editor: a gauge. A press sets its value; it tells change.
 * The editor (editor.js) and the page that uses the screen (screen.js) both register it: a saved screen that holds
 * a gauge can only be read by a program that knows the gauge.
 */
import { Control } from '../control.js';
import { DrawFlat } from '../draw.js';
import { Mouse } from '../input.js';
import { Factory } from '../factory.js';

class Gauge extends Control {
    value = 30;
    max = 100;
    // The property a value of the program is shown in (control.shows, values.js): the editor then offers the line "shows".
    valueKey = 'value';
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
export class FactoryGauge extends Factory {
    static type = 'gauge';
    create(x, y, width, height = width, top = 0, right = top, bottom = top, left = right){
        return super.create(x, y, width, height, top, right, bottom, left);
    }
    createControl(){ return new Gauge(); }
    createDraw(control){ return new DrawGauge(control); }
    createMouse(control){ return new MouseGauge(control); }
}
