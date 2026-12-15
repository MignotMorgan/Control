import { Control } from '../control.js';
import { DrawFlat, IMAGE_MODES, imageMode } from '../draw.js';
import { Factory } from '../factory.js';

/**
 * ControlImage: an image, in the rectangle of the control. There is no anchor and no scale: the image adapts to
 * the rectangle, which is moved and resized as for any control.
 *   - image ("")            : the address of the image, as the page would write it: "images/logo.png".
 *   - imageMode ("contain") : how it is placed. 'contain': whole, not deformed, centred; 'cover': fills the
 *                             rectangle without being deformed, what goes past is cut; 'stretch': fills it,
 *                             deformed if need be; 'none': at its own size, from the top left corner, cut.
 * While the image is not loaded, or if its address is wrong, nothing is drawn; a control that is being designed
 * (in an editor) draws a frame with the address instead, so that it can be seen and taken.
 * It does not take the focus: a click gives it to its parent.
 */
export class ControlImage extends Control {
    #mode = 'contain';
    constructor(){
        super();
        this.image = "";
        this.canFocus = false;
    }
    get imageMode(){ return this.#mode; }
    set imageMode(value){ this.#mode = imageMode(value); }
    stateChoices(){ return { ...super.stateChoices(), imageMode: IMAGE_MODES }; }
    writeState(){ return { ...super.writeState(), image: this.image, imageMode: this.imageMode }; }
}

export class DrawImage extends DrawFlat {
    drawContent(){
        const control = this.control;
        const rect = control.rectangle.rectangleBackground();
        if(this.drawImageAt(control.image, rect.x, rect.y, rect.width, rect.height, control.imageMode)) return;
        if(!control.designed) return;
        this.drawPanel(rect.x, rect.y, rect.width, rect.height, this.theme.control.color);
        this.drawLabel(control.image === "" ? "image" : control.image, rect.x, rect.y, rect.width, rect.height, 'center');
    }
}

export class FactoryImage extends Factory {
    static type = 'image';
    /** Without a border, unless one is asked for. */
    create(x, y, width, height = width, top = 0, right = top, bottom = top, left = right){
        return super.create(x, y, width, height, top, right, bottom, left);
    }
    createControl(){ return new ControlImage(); }
    createDraw(control){ return new DrawImage(control); }
}
