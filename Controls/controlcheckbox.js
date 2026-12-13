import { ControlButton, DrawButton, FactoryButton } from './controlbutton.js';

const BOX = 16; // le côté de la case, en pixels
const GAP = 8;  // entre la case et le texte

/**
 * ControlCheckBox : une case à cocher et son texte.
 *   - text ("")       : le texte, à droite de la case.
 *   - checked (false) : cochée ? L'écrire n'appelle pas onChange().
 *   - onChange()      : à remplacer ; appelée quand l'utilisateur (ou click()) la coche ou la décoche.
 * Elle s'actionne comme un bouton : clic, Espace ou Entrée.
 */
export class ControlCheckBox extends ControlButton {
    constructor(){
        super();
        this.align = "left";
        this.checked = false;
    }
    /** À remplacer. */
    onChange(){}
    onClick(){
        this.checked = !this.checked;
        this.onChange();
    }
}

export class DrawCheckBox extends DrawButton {
    drawFace(){}
    drawContent(){
        const control = this.control;
        const paint = this.Paint;
        const theme = this.Theme.control;
        const rect = control.Rectangle.rectangleBackground();
        const x = rect.x;
        const y = Math.round(rect.y + (rect.height - BOX) / 2);
        this.drawPanel(x, y, BOX, BOX, control.checked ? theme.accent : theme.field);
        if(control.checked){
            paint.drawLine(x + 3.5, y + 8, x + 7, y + 11.5, theme.accentText, 2);
            paint.drawLine(x + 6.5, y + 11.5, x + 12.5, y + 4.5, theme.accentText, 2);
        }
        if(control.usable && control.hovered) this.drawTint(x, y, BOX, BOX, control.pressed);
        this.drawLabel(control.text, x + BOX + GAP, rect.y, rect.width - BOX - GAP, rect.height, control.align);
    }
}

export class FactoryCheckBox extends FactoryButton {
    createControl(){ return new ControlCheckBox(); }
    createDraw(control){ return new DrawCheckBox(control); }
}
