import { Control } from '../control.js';
import { DrawFlat } from '../draw.js';
import { Factory } from '../factory.js';

/**
 * ControlLabel : un texte, sans fond.
 *   - text ("")      : le texte. Ses retours à la ligne sont gardés ; trop long, il est coupé.
 *   - align ("left") : 'left', 'center' ou 'right'.
 * La police vient du thème (Theme.text.font). Il ne prend pas le focus : un clic le donne à son parent.
 */
export class ControlLabel extends Control {
    constructor(){
        super();
        this.text = "";
        this.align = "left";
        this.canFocus = false;
    }
}

export class DrawLabel extends DrawFlat {
    drawContent(){
        const control = this.control;
        const rect = control.Rectangle.rectangleBackground();
        this.drawLabel(control.text, rect.x, rect.y, rect.width, rect.height, control.align);
    }
}

export class FactoryLabel extends Factory {
    /** Sans bordure, à moins d'en demander une : elle sert de marge autour du texte. */
    create(x, y, width, height = width, top = 0, right = top, bottom = top, left = right){
        return super.create(x, y, width, height, top, right, bottom, left);
    }
    createControl(){ return new ControlLabel(); }
    createDraw(control){ return new DrawLabel(control); }
}
