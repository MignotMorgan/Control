import { Mouse, Keyboard } from '../input.js';
import { ControlLabel, DrawLabel, FactoryLabel } from './controllabel.js';
import { IMAGE_MODES, imageMode } from '../draw.js';

/**
 * ControlButton: a button.
 *   - text (""), align ("center"): as for the label.
 *   - image (""), imageMode ("contain"): the address of an image drawn behind the text, and how it is placed, as
 *     for the image (controlimage.js). A button without a text is then a button made of an image.
 *   - onClick(): to override; called on a click, or by Space or Enter when it has the focus.
 *   - click()  : the same click, made by the program.
 *   - hovered, pressed (read-only): the mouse is over it; it is held down.
 * enabled = false fades it, and nothing triggers it any more. Its colours come from Theme.control.
 */
export class ControlButton extends ControlLabel {
    #mode = 'contain';
    constructor(){
        super();
        this.image = "";
        this.align = "center";
        this.canFocus = true;
        // A button shows no value of the program: its text says what it does.
        this.valueKey = null;
        this.tabStop = true;
    }
    get imageMode(){ return this.#mode; }
    set imageMode(value){ this.#mode = imageMode(value); }
    stateChoices(){ return { ...super.stateChoices(), imageMode: IMAGE_MODES }; }
    writeState(){ return { ...super.writeState(), image: this.image, imageMode: this.imageMode }; }
    /** To override. */
    onClick(){}
    click(){
        if(this.usable) this.notify('click');
    }
    get hovered(){ return this.desktop !== null && this.desktop.mousehover.control === this; }
    get pressed(){ return this.hovered && this.desktop.mouse.left && this.desktop.mouse.leftControl === this; }
}

export class MouseButton extends Mouse {
    click(){ this.control.click(); }
}

export class KeyboardButton extends Keyboard {
    /** Space and Enter, without Ctrl, Alt or Meta: with them, it is a shortcut. */
    accepts(keys){
        return (keys.key === ' ' || keys.key === 'Enter') && !keys.ctrl && !keys.alt && !keys.meta;
    }
    keyDown(){
        const modifiers = this.control.desktop.modifiers;
        // A held key only clicks once.
        if(this.accepts(modifiers) && !modifiers.repeat) this.control.click();
    }
}

export class DrawButton extends DrawLabel {
    drawFace(){
        const control = this.control;
        const { x, y } = control.absolute;
        const { width, height } = control.size;
        this.drawPanel(x, y, width, height, this.theme.control.color);
        // Its image, over its background and under the tint and the text.
        this.drawImageAt(control.image, x, y, width, height, control.imageMode);
        if(control.usable && control.hovered) this.drawTint(x, y, width, height, control.pressed);
    }
}

export class FactoryButton extends FactoryLabel {
    static type = 'button';
    create(x, y, width, height = width, top = 4, right = top, bottom = top, left = right){
        return super.create(x, y, width, height, top, right, bottom, left);
    }
    createControl(){ return new ControlButton(); }
    createMouse(control){ return new MouseButton(control); }
    createKeyboard(control){ return new KeyboardButton(control); }
    createDraw(control){ return new DrawButton(control); }
}
