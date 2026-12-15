import { Form, DrawForm, FactoryForm } from '../form.js';
import { Mouse } from '../input.js';
import { byUser } from '../transformation.js';
import { ThemeImages } from '../theme.js';
import { IMAGE_MODES, imageMode } from '../draw.js';

// The width of a button of the title bar, and the delay between the two clicks of a double click.
const BUTTON = 46;
const DOUBLE_CLICK = 400;

/**
 * ControlWindow: a standard window, with a title bar. The title bar is its top border.
 *   - title ("")          : the text of the title bar.
 *   - image (""), imageMode ("stretch"): the address of an image drawn as the background of its content, and how
 *     it is placed, as for the image (controlimage.js).
 *   - closable (true)     : shows the close button; it calls close(), so onClosing() can refuse.
 *   - maximizable (true)  : shows the maximise button; a double click on the title bar does the same.
 *   - maximize(), restore(), toggleMaximize(), maximized (read-only): the window fills the area given by
 *     the host (desktop.area()), follows it when it changes, then goes back to its place and size.
 *   - minWidth (160), minHeight (80): the smallest size the user can give, as for any control.
 *   - onMove(), onResize(): as for any control; also called when the user maximises or restores it.
 * With the left button, the title bar moves the window and its edges resize it (canMove, canResize, true by
 * default); while the desktop is edited, the right button still does it everywhere, as for any control. A click brings it in front of the others.
 * Its colours come from Theme.control, and the background of its content from Theme.background.color.
 */
export class ControlWindow extends Form {
    #restore = null; // its place before it was maximised: { x, y, width, height, canMove, canResize }
    #mode = 'stretch';
    constructor(desktop){
        super(desktop);
        this.title = "";
        this.image = "";
        this.closable = true;
        this.maximizable = true;
        this.minWidth = 160;
        this.minHeight = 80;
        this.raise = true;
    }
    initialize(){
        super.initialize();
        this.canMove = true;
        this.canResize = true;
    }
    tick(){
        super.tick();
        // The area may change (the browser is resized): a maximised window follows it.
        if(this.#restore !== null) this.#fill();
    }

    /** A maximised window is written with the place, the size and the settings it will take back. */
    writeState(){
        const state = { ...super.writeState(), title: this.title, image: this.image, imageMode: this.imageMode, closable: this.closable, maximizable: this.maximizable, maximized: this.maximized };
        if(this.#restore !== null) Object.assign(state, { canMove: this.#restore.canMove, canResize: this.#restore.canResize });
        return state;
    }
    writePlace(){
        const place = this.#restore;
        return place === null ? super.writePlace() : { x: place.x, y: place.y, width: place.width, height: place.height };
    }
    readState(state, create){
        const { maximized, ...rest } = state;
        if(maximized === false) this.restore();
        super.readState(rest, create);
        if(maximized === true) this.maximize();
    }
    get imageMode(){ return this.#mode; }
    set imageMode(value){ this.#mode = imageMode(value); }
    stateChoices(){ return { ...super.stateChoices(), imageMode: IMAGE_MODES }; }
    get maximized(){ return this.#restore !== null; }
    /** Fills the area given by the host. Returns false if the host gives none: nothing changes. */
    maximize(){
        if(this.#restore !== null) return true;
        if(this.desktop.area() === null) return false;
        this.#restore = { x: this.inside.x, y: this.inside.y, width: this.size.width, height: this.size.height, canMove: this.canMove, canResize: this.canResize };
        this.canMove = false;
        this.canResize = false;
        this.#fill();
        return true;
    }
    /** Goes back to the place and the size it had before maximize(). */
    restore(){
        const place = this.#restore;
        if(place === null) return;
        this.#restore = null;
        this.canMove = place.canMove;
        this.canResize = place.canResize;
        this.move.to(place.x, place.y);
        this.resize.to(place.width, place.height);
    }
    toggleMaximize(){
        if(this.maximized) this.restore();
        else this.maximize();
    }
    #fill(){
        const area = this.desktop.area();
        if(area === null) return;
        if(this.inside.x !== area.x || this.inside.y !== area.y) this.move.to(area.x, area.y);
        if(this.size.width !== area.width || this.size.height !== area.height) this.resize.to(area.width, area.height);
    }

    /** The buttons of the title bar, from right to left: [{ name: 'close' | 'maximize', x, y, width, height }], in the window. */
    titleButtons(){
        const height = this.border.top;
        const width = Math.min(BUTTON, Math.round(height * 1.5));
        const names = [];
        if(this.closable) names.push('close');
        if(this.maximizable) names.push('maximize');
        return names.map((name, i) => ({ name, x: this.size.width - this.border.right - (i + 1) * width, y: 0, width, height }));
    }
    /** Is this point of the page on the title bar? */
    inTitle(x, y){
        const localX = x - this.inside.x, localY = y - this.inside.y;
        return localX >= 0 && localX < this.size.width && localY >= 0 && localY < this.border.top;
    }
    /** The name of the title bar button under this point of the page, or null. */
    titleButtonAt(x, y){
        const localX = x - this.inside.x, localY = y - this.inside.y;
        const button = this.titleButtons().find(b => localX >= b.x && localX < b.x + b.width && localY >= b.y && localY < b.y + b.height);
        return button === undefined ? null : button.name;
    }
    /** The name of the title bar button under the mouse, or null. */
    get hoveredButton(){
        const desktop = this.desktop;
        return desktop.mousehover.control === this ? this.titleButtonAt(desktop.mouse.x, desktop.mouse.y) : null;
    }
    /** The name of the title bar button held down, or null. */
    get pressedButton(){
        const mouse = this.desktop.mouse;
        const hovered = this.hoveredButton;
        return mouse.left && mouse.leftControl === this && hovered !== null && hovered === this.mouse.pressedButton ? hovered : null;
    }
}

export class MouseWindow extends Mouse {
    #pressed = null;    // the button of the title bar that received the press
    #downX = 0;
    #downY = 0;
    #lastClick = null;  // the last click on the title bar: { time, x, y }
    get pressedButton(){ return this.#pressed; }
    /** Near an edge it can be resized by, the window keeps the mouse: its controls do not cover its edges. */
    hover(){
        const control = this.control;
        const desktop = control.desktop;
        if(control.canResize && !(desktop.dragdrop.dragging)){
            const { x, y } = desktop.mouse;
            const grip = desktop.transformation.grip;
            const left = control.inside.x, top = control.inside.y;
            if(x <= left + grip || y <= top + grip || x >= left + control.size.width - grip || y >= top + control.size.height - grip){
                desktop.mousehover.candidate = control;
                return;
            }
        }
        super.hover();
    }
    /** The left button moves the window by its title bar, and resizes it by its edges. */
    grabs(){
        const control = this.control;
        const desktop = control.desktop;
        const edges = desktop.transformation;
        if(control.canResize && (edges.left || edges.right || edges.top || edges.bottom)) return true;
        const { x, y } = desktop.mouse;
        return control.canMove && control.inTitle(x, y) && control.titleButtonAt(x, y) === null;
    }
    leftDown(){
        const mouse = this.control.desktop.mouse;
        this.#pressed = this.control.titleButtonAt(mouse.x, mouse.y);
        this.#downX = mouse.x;
        this.#downY = mouse.y;
    }
    click(){
        const control = this.control;
        const { x, y } = control.desktop.mouse;
        const button = control.titleButtonAt(x, y);
        const pressed = this.#pressed;
        this.#pressed = null;
        if(button !== null){
            this.#lastClick = null;
            if(button !== pressed) return;
            if(button === 'close') control.close();
            else byUser(control, () => control.toggleMaximize());
            return;
        }
        // A double click on the title bar; the end of a move is not a click on it.
        if(!control.inTitle(x, y) || x !== this.#downX || y !== this.#downY){ this.#lastClick = null; return; }
        const now = Date.now();
        const last = this.#lastClick;
        if(control.maximizable && last !== null && now - last.time < DOUBLE_CLICK && last.x === x && last.y === y){
            this.#lastClick = null;
            byUser(control, () => control.toggleMaximize());
        }
        else this.#lastClick = { time: now, x, y };
    }
}

export class DrawWindow extends DrawForm {
    /** The background of the content, without a line: the border of the window is enough. */
    drawBackground(){
        const rect = this.control.rectangle.rectangleBackground();
        const theme = this.theme.background;
        this.paint.fillRectangle(rect.x, rect.y, rect.width, rect.height, theme.color);
        if(theme.image.url !== "") this.drawBackgroundImage(rect.x, rect.y, rect.width, rect.height, ThemeImages.get(theme.image.url), theme.image.mode);
        this.drawImageAt(this.control.image, rect.x, rect.y, rect.width, rect.height, this.control.imageMode);
    }
    /** The title bar, in place of the top border, and a line for each of the other borders. */
    drawBorder(){
        const control = this.control;
        const paint = this.paint;
        const border = control.border;
        const { x, y } = control.absolute;
        const { width, height } = control.size;
        const theme = this.theme.control;
        const line = theme.rectangle.color;
        paint.fillRectangle(x, y, width, border.top, theme.color);
        paint.fillRectangle(x, y, border.left, height, line);
        paint.fillRectangle(x + width - border.right, y, border.right, height, line);
        paint.fillRectangle(x, y + height - border.bottom, width, border.bottom, line);
        paint.fillRectangle(x, y, width, 1, line);
        paint.fillRectangle(x, y + border.top - 1, width, 1, line);
        this.drawTitle();
    }
    drawTitle(){
        const control = this.control;
        const border = control.border;
        const buttons = control.titleButtons();
        const left = control.absolute.x + border.left + 10;
        const right = buttons.length > 0 ? control.absolute.x + buttons.at(-1).x : control.absolute.x + control.size.width - border.right;
        // An open menu, or the label of a drag and drop, is in front of everything: the window below it is the one in front.
        const windows = control.desktop.controls.filter(form => !(control.desktop.popup !== null && control.desktop.popup.holds(form)) && form !== control.desktop.dragDropManager.label);
        const front = windows.at(-1) === control;
        const text = () => this.drawLabel(control.title, left, control.absolute.y, right - left - 10, border.top, 'left');
        // The window in front of the others has a plain title; the others, a faded one.
        if(front) text();
        else this.paint.withAlpha(this.theme.control.disabled.alpha, text);
        const hovered = control.hoveredButton, pressed = control.pressedButton;
        for(const button of buttons) this.drawTitleButton(button, hovered === button.name, pressed === button.name);
    }
    /** A button of the title bar: its tint when hovered or pressed (red for close), then its sign. */
    drawTitleButton(button, hovered, pressed){
        const control = this.control;
        const paint = this.paint;
        const theme = this.theme.control;
        const x = control.absolute.x + button.x, y = control.absolute.y + button.y + 1;
        const height = button.height - 2;
        let color = this.theme.text.font.color;
        if(hovered && button.name === 'close'){
            paint.fillRectangle(x, y, button.width, height, theme.danger);
            color = theme.accentText;
        }
        if(hovered && (button.name !== 'close' || pressed)) this.drawTint(x, y, button.width, height, pressed);
        const cx = x + Math.floor(button.width / 2), cy = y + Math.floor(height / 2);
        if(button.name === 'close'){
            paint.drawLine(cx - 5, cy - 5, cx + 5, cy + 5, color, 1);
            paint.drawLine(cx - 5, cy + 5, cx + 5, cy - 5, color, 1);
        }
        else if(control.maximized){
            // Two windows, one behind the other.
            paint.strokeRectangle(cx - 4.5, cy - 2.5, 7, 7, color, 1);
            paint.drawLine(cx - 2.5, cy - 4.5, cx + 4.5, cy - 4.5, color, 1);
            paint.drawLine(cx + 4.5, cy - 4.5, cx + 4.5, cy + 2.5, color, 1);
        }
        else paint.strokeRectangle(cx - 4.5, cy - 4.5, 9, 9, color, 1);
    }
    /** No handles: the cursor is enough to show the edges of a window. */
    drawResize(){}
}

export class FactoryWindow extends FactoryForm {
    static type = 'window';
    /** top: the height of the title bar. The other borders are lines. */
    create(x, y, width, height = width, top = 32, right = 1, bottom = right, left = right){
        return super.create(x, y, width, height, top, right, bottom, left);
    }
    createControl(){ return new ControlWindow(this.desktop); }
    createMouse(control){ return new MouseWindow(control); }
    createDraw(control){ return new DrawWindow(control); }
}
