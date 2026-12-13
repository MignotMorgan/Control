import { Control } from '../control.js';
import { DrawFlat } from '../draw.js';
import { Factory } from '../factory.js';

/**
 * ControlLabel: a text, without a background.
 *   - text ("")      : the text. Its line breaks are kept; too long, it is cut.
 *   - align ("left") : 'left', 'center' or 'right'.
 * The font comes from the theme (Theme.text.font). It does not take the focus: a click gives it to its parent.
 */
export class ControlLabel extends Control {
    constructor(){
        super();
        this.text = "";
        this.align = "left";
        this.canFocus = false;
    }
    writeState(){ return { ...super.writeState(), text: this.text, align: this.align }; }
}

export class DrawLabel extends DrawFlat {
    drawContent(){
        const control = this.control;
        const rect = control.rectangle.rectangleBackground();
        this.drawLabel(control.text, rect.x, rect.y, rect.width, rect.height, control.align);
    }
}

export class FactoryLabel extends Factory {
    static type = 'label';
    /** Without a border, unless one is asked for: it serves as a margin around the text. */
    create(x, y, width, height = width, top = 0, right = top, bottom = top, left = right){
        return super.create(x, y, width, height, top, right, bottom, left);
    }
    createControl(){ return new ControlLabel(); }
    createDraw(control){ return new DrawLabel(control); }
}
