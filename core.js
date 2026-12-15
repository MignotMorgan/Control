import { DragDropManager } from './dragdropmanager.js';
import { Events } from './events.js';
import { Values } from './values.js';

// The initial state of a desktop: when it is created, and after reset().
// middleControl: the control that received the press of the middle button; the drag and the release go to it.
// leftControl: the control that received the press of the left button, null if the press is abandoned; released on it, it is a click.
// swallowed: the left press only selected a control (control.selecting): its release does nothing.
// rightControl: the same for the right button; released on it, it asks for the menu of the control (contextMenu).
const initialMouse = () => ({ x:0, y:0, downTime:Date.now(), upTime:Date.now(), duration:0, left:false, middle:false, right:false, middleControl:null, leftControl:null, rightControl:null, swallowed:false });
const initialMousehover = () => ({ control:null, candidate:null });
const initialModifiers = () => ({ shift:false, ctrl:false, alt:false, meta:false, capslock:false, keyCode:0, key:"", shortcut:"", repeat:false });
// control: the control being dragged, or the one the carried data comes from; null for a drop coming from the host.
// moves: the control follows the mouse and will change parent; false: it stays, and carries payload (text: its label).
// accepted: would the target under the mouse take the drop? vetoed: a listener of dragEnter or dragOver refused it.
// blocked: a listener of dragStart refused this press: it will not become a drag.
const initialDragdrop = () => ({ armed:false, dragging:false, control:null, parent:null, target:null, srcX:0, srcY:0, startX:0, startY:0, offsetX:0, offsetY:0,
    moves:true, payload:null, text:"", accepted:false, vetoed:false, blocked:false, data:{ text:"", files: null } });
// grip: the thickness of the edge that is grabbed to resize; touchGrip: the same for a long press.
// grabX, grabY: the distance between the finger and the grabbed edge, kept during the gesture; 0 with the mouse.
// button: the button that started the move or the resize, 'left' or 'right'; its release ends it.
// origin: the place and the size of the control when it was grabbed; Escape gives them back.
// keep: what the user must leave of a window inside the area of the host, in pixels, so that it can be grabbed again; 0: no limit.
const initialTransformation = () => ({ control:null, offsetX:0, offsetY:0, grabX:0, grabY:0, resize:false, button:null, origin:null, grip:5, touchGrip:20, keep:40, left:false, top:false, right:false, bottom:false, lock:false });

/**
 * A desktop: windows, and what they share (the mouse, the focus, the keyboard, the drag and drop,
 * the transformation in progress). Two desktops share nothing: each has its own windows and focus.
 * A window is given its desktop when it is created, new FactoryForm(desktop), and its controls read it
 * through control.desktop.
 */
export class Desktop {
    /** The element of the page where the windows are shown, chosen by start() (browser.js); null: the whole page. */
    container = null;
    /** The values of the program, by their names (values.js): what the controls that name one show (control.shows). */
    values = new Values();
    /**
     * What decides where a control goes while the mouse moves or resizes it, or null: an object with
     * move(control, x, y), which returns { x, y }, edge(control, axis, value), which returns the place of the edge
     * that is pulled, and guides(form), the lines to draw meanwhile. The screen editor sets one (Editor/snap.js).
     */
    snap = null;
    dragDropManager = new DragDropManager(this);
    /**
     * Where the windows can be shown: { x, y, width, height }, or null if the host does not tell.
     * The host replaces this method (browser.js). A maximised window fills this area.
     */
    area(){ return null; }
    /**
     * The modal window nearest the front (form.modal = true), or null. While it is open, the mouse and the keyboard
     * only go to it and to the windows in front of it.
     */
    get modal(){
        const controls = this.#controls;
        for(let i = controls.length - 1; i >= 0; i--)
            if(controls[i].modal === true) return controls[i];
        return null;
    }
    /** Is this window behind a modal one? It then receives neither the mouse nor the keyboard. */
    blocks(form){
        const controls = this.#controls;
        const i = controls.indexOf(form);
        if(i === -1) return false;
        for(let j = controls.length - 1; j > i; j--)
            if(controls[j].modal === true) return true;
        return false;
    }
    /** The menu open over everything (ControlMenu), or null: a press outside it closes it, and goes no further. */
    popup = null;
    /**
     * The two modes of a desktop, which share the right button (and the long press of a finger):
     *   - true, editing: it moves and resizes the controls that allow it (canMove, canResize). The one who builds
     *     the screen arranges it.
     *   - false, use: it moves nothing, and opens the menu of the control (control.contextMenu). The Menu key and
     *     Shift+F10 open the menu of the control that has the focus.
     * In both, a window (ControlWindow) is moved by its title bar and resized by its edges, with the left button.
     */
    editing = true;
    /**
     * The shortcuts of the program itself, which belong to no control: a function that receives the keys
     * { key, shift, ctrl, alt, meta } and returns what to do, a function, or null. Asked for a key that neither the
     * control that has the focus nor a menu of its window uses, and not while a modal window waits.
     *     desktop.shortcut = keys => keys.ctrl && keys.key === 'z' ? undo : null;
     */
    shortcut = null;
    /**
     * The listeners of the desktop: desktop.events.on('select', (desktop, control, before) => …) is told when the
     * selected control changes, and on('remove', (desktop, control, event) => …) before the Delete key removes it.
     */
    events = new Events(this);
    #selection = null;
    /**
     * The control selected to be designed, or null. A left click selects a control inside a control whose
     * selecting is true, while the desktop is edited; the code can select any control. The one that loses the
     * selection tells deselect, the one that takes it tells select, then the desktop tells select.
     * The selected control is outlined. While no control has the focus, the arrows move it, the Delete key removes
     * it, and Escape selects nothing.
     */
    get selection(){ return this.#selection; }
    set selection(value){
        const before = this.#selection;
        if(value === undefined) value = null;
        if(before === value) return;
        this.#selection = value;
        if(before !== null) before.notify('deselect');
        if(this.#selection === value && value !== null) value.notify('select');
        if(this.#selection === value) this.events.emit('select', value, before);
    }
    #version = "1.0.0";
    #controls = [];
    #mouse = initialMouse();
    #mousehover = initialMousehover();
    #modifiers = initialModifiers();
    #dragdrop = initialDragdrop();
    #transformation = initialTransformation();
    #focus = null;

    #DRAG_ACTIVATION = 6;
    #AUTOSCROLL = 20;
    #AUTOSCROLL_SPEED = 0.5;

    get version(){ return this.#version; }
    get controls(){ return this.#controls; }
    get mouse(){ return this.#mouse; }
    get mousehover(){ return this.#mousehover; }
    get modifiers(){ return this.#modifiers; }
    get dragdrop(){ return this.#dragdrop; }
    get transformation(){ return this.#transformation; }
    get focus(){ return this.#focus; }
    /** Gives the focus to this control, or to none (null). The one that loses it tells blur, the one that takes it focus. */
    set focus(value){
        const before = this.#focus;
        if(before === value) return;
        let taken = false;
        if(before !== null && typeof before.hears === 'function' && before.hears('blur')){
            // Nobody has the focus while blur is told: a listener may give it to another control, which then keeps it.
            this.#focus = null;
            try{ before.notify('blur'); }
            finally{
                taken = this.#focus !== null;
                if(!taken) this.#focus = value;
            }
        }
        else this.#focus = value;
        if(!taken && value !== null && typeof value.hears === 'function' && value.hears('focus')) value.notify('focus');
    }

    /**
     * Puts the whole state back to its start, as if nothing had been created or touched. Mostly for tests.
     * The windows are forgotten, not destroyed: none of their methods is called and their
     * surface stays in place. To destroy them, call their dispose() first.
     */
    reset(){
        this.#controls.length = 0;
        Object.assign(this.#mouse, initialMouse());
        Object.assign(this.#mousehover, initialMousehover());
        Object.assign(this.#modifiers, initialModifiers());
        Object.assign(this.#dragdrop, initialDragdrop());
        this.dragDropManager.label = null;
        Object.assign(this.#transformation, initialTransformation());
        this.#focus = null;
        this.#selection = null;
        this.shortcut = null;
        this.events.clear();
        this.popup = null;
        this.editing = true;
        this.values = new Values();
        this.snap = null;
    }

    get DRAG_ACTIVATION(){ return this.#DRAG_ACTIVATION; }
    get AUTOSCROLL(){ return this.#AUTOSCROLL; }
    get AUTOSCROLL_SPEED(){ return this.#AUTOSCROLL_SPEED; }
}

/** The default desktop: the one of the windows created without naming any, new FactoryForm(). */
export const Core = new Desktop();
