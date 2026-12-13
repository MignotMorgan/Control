import { Mouse, Keyboard } from '../input.js';
import { ControlLabel, DrawLabel, FactoryLabel } from './controllabel.js';

/**
 * ControlButton : un bouton.
 *   - text (""), align ("center") : comme l'étiquette.
 *   - onClick() : à remplacer ; appelée au clic, ou par Espace ou Entrée quand il a le focus.
 *   - click()   : le même clic, fait par le programme.
 *   - hovered, pressed (lecture) : la souris est dessus ; il est tenu enfoncé.
 * enabled = false le pâlit, et plus rien ne l'actionne. Ses couleurs viennent de Theme.control.
 */
export class ControlButton extends ControlLabel {
    constructor(){
        super();
        this.align = "center";
        this.canFocus = true;
        this.tabStop = true;
    }
    /** À remplacer. */
    onClick(){}
    click(){
        if(this.usable) this.onClick();
    }
    get hovered(){ return this.desktop !== null && this.desktop.mousehover.control === this; }
    get pressed(){ return this.hovered && this.desktop.mouse.left && this.desktop.mouse.leftControl === this; }
}

export class MouseButton extends Mouse {
    click(){ this.control.click(); }
}

export class KeyboardButton extends Keyboard {
    /** Espace et Entrée, sans Ctrl, Alt ni Meta : avec eux, c'est un raccourci. */
    accepts(keys){
        return (keys.key === ' ' || keys.key === 'Enter') && !keys.ctrl && !keys.alt && !keys.meta;
    }
    keyDown(){
        const modifiers = this.control.desktop.modifiers;
        // Une touche tenue ne clique qu'une fois.
        if(this.accepts(modifiers) && !modifiers.repeat) this.control.click();
    }
}

export class DrawButton extends DrawLabel {
    drawFace(){
        const control = this.control;
        const { x, y } = control.Absolute;
        const { width, height } = control.Size;
        this.drawPanel(x, y, width, height, this.Theme.control.color);
        if(control.usable && control.hovered) this.drawTint(x, y, width, height, control.pressed);
    }
}

export class FactoryButton extends FactoryLabel {
    create(x, y, width, height = width, top = 4, right = top, bottom = top, left = right){
        return super.create(x, y, width, height, top, right, bottom, left);
    }
    createControl(){ return new ControlButton(); }
    createMouse(control){ return new MouseButton(control); }
    createKeyboard(control){ return new KeyboardButton(control); }
    createDraw(control){ return new DrawButton(control); }
}
