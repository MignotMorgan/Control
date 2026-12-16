import { Control } from '../control.js';
import { DrawFlat } from '../draw.js';
import { Factory } from '../factory.js';

/**
 * ControlLabel: a text, without a background.
 *   - text ("")      : the text. Its line breaks are kept; too long, it is cut, unless wrap.
 *   - align ("left") : 'left', 'center' or 'right'.
 *   - wrap (false)   : true: the text also goes to the next line between two words, to fit the width; if it is
 *                      higher than the label, its first lines are shown. A word wider than the label is cut at its edge.
 *   - shows ("")     : the name of a value of the program (values.js) to write instead of text: a score, a name.
 * The font comes from the theme (Theme.text.font). It does not take the focus: a click gives it to its parent.
 */
export class ControlLabel extends Control {
    constructor(){
        super();
        this.text = "";
        this.align = "left";
        this.wrap = false;
        this.canFocus = false;
        this.valueKey = 'text';
    }
    /** A label only shows: it gives nothing to the value it names, and writes any value as a text ("Score" shows 120). */
    shownValue(){ return this.valueKey === 'text' ? undefined : super.shownValue(); }
    showValue(value){
        if(this.valueKey === 'text') this.text = String(value);
        else super.showValue(value);
    }
    writeState(){ return { ...super.writeState(), text: this.text, align: this.align, wrap: this.wrap }; }
}

export class DrawLabel extends DrawFlat {
    drawContent(){
        const control = this.control;
        const rect = control.rectangle.rectangleBackground();
        this.drawLabel(control.text, rect.x, rect.y, rect.width, rect.height, control.align, undefined, control.wrap);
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
