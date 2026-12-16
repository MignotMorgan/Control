import { ControlButton, DrawButton, FactoryButton } from './controlbutton.js';

const BOX = 16; // the side of the box, in pixels
const GAP = 8;  // between the box and the text

/**
 * ControlCheckBox: a check box and its text.
 *   - text ("")       : the text, on the right of the box.
 *   - checked (false) : is it checked? Writing it does not call onChange().
 *   - onChange()      : to override; called when the user (or click()) checks or unchecks it.
 * It is triggered like a button: click, Space or Enter.
 */
export class ControlCheckBox extends ControlButton {
    constructor(){
        super();
        this.align = "left";
        this.valueKey = 'checked';
        this.checked = false;
    }
    // A check box draws its box and its text: it has no image, unlike the button it comes from.
    writeState(){
        const { image, imageMode, ...state } = super.writeState();
        return { ...state, checked: this.checked };
    }
    stateChoices(){
        const { imageMode, ...choices } = super.stateChoices();
        return choices;
    }
    /** To override. */
    onChange(){}
    onClick(){
        this.checked = !this.checked;
        this.notify('change');
    }
}

export class DrawCheckBox extends DrawButton {
    drawFace(){}
    drawContent(){
        const control = this.control;
        const paint = this.paint;
        const theme = this.theme.control;
        const rect = control.rectangle.rectangleBackground();
        const x = rect.x;
        const y = Math.round(rect.y + (rect.height - BOX) / 2);
        this.drawPanel(x, y, BOX, BOX, control.checked ? theme.accent : theme.field);
        if(control.checked){
            paint.drawLine(x + 3.5, y + 8, x + 7, y + 11.5, theme.accentText, 2);
            paint.drawLine(x + 6.5, y + 11.5, x + 12.5, y + 4.5, theme.accentText, 2);
        }
        if(control.usable && control.hovered) this.drawTint(x, y, BOX, BOX, control.pressed);
        this.drawLabel(control.text, x + BOX + GAP, rect.y, rect.width - BOX - GAP, rect.height, control.align, undefined, control.wrap);
    }
}

export class FactoryCheckBox extends FactoryButton {
    static type = 'checkBox';
    createControl(){ return new ControlCheckBox(); }
    createDraw(control){ return new DrawCheckBox(control); }
}
