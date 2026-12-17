export class Mouse {
    #control;
    constructor(control){
        this.#control = control;
    }
    get control(){ return this.#control; }
    hover(){
        const control = this.control;
        const form = control.form;
        const children = control.children;
        const mouse = this.control.desktop.mouse;
        const mousehover = this.control.desktop.mousehover;
        const dnd = this.control.desktop.dragdrop;

        if(dnd.dragging && dnd.moves && dnd.control === control) return;

        mousehover.candidate = control;

        if(!control.clip || (mouse.x >= form.inside.x + control.absolute.x+control.border.left 
            && mouse.x < form.inside.x + control.right-control.border.right 
            && mouse.y >= form.inside.y + control.absolute.y+control.border.top 
            && mouse.y < form.inside.y + control.bottom-control.border.bottom
        ))
        {
            for(let i = children.length - 1; i >= 0; i--){
                const child = children[i];
                if ( child && child.enabled && child.containsMouse() ){
                    if(dnd.dragging && dnd.moves && dnd.control === child)continue;
                    child.mouse.hover();
                    return;
                }
            }
        }
    }
    position(){
        const control = this.control;
        const form = control.form;
        const mouse = this.control.desktop.mouse;
        return  {
            x: mouse.x - form.inside.x - control.absolute.x,
            y: mouse.y - form.inside.y - control.absolute.y
        }
    }
    enter(){}
    leave(){}
    // Presses and releases. The press goes to the control under the mouse.
    // The left or right release goes, like a drop, to the control under the
    // mouse at that moment, like the mouseup of a browser: it
    // did not necessarily receive the press; the control of the press is then
    // told by leftUpOutside. Exception: a drag and drop
    // (canDrag) goes through DragDropManager; released without having moved, its
    // control receives leftDown then leftUp.
    // The middle button, however, is used to drag: dragMiddle and
    // middleUp go to the control of the press, even if the mouse leaves it.
    leftDown(){}
    leftUp(){}
    /**
     * The left button, pressed on this control, is released elsewhere: on another control or on none. Called
     * after the leftUp of that other control. Nothing by default; a bar that is dragged ends its move here.
     */
    leftUpOutside(){}
    /**
     * Does a left press here move or resize the control, as the right button does? Asked at each left press;
     * false by default. The title bar and the edges of a window (ControlWindow) answer true.
     */
    grabs(){ return false; }
    /**
     * While the control is being designed, does a left drag from an empty place of it draw a rectangle that selects
     * the controls placed on it (dispatcher.js)? Asked at each left press. True when it holds controls of its own;
     * the window being designed always draws one. The tabs answer false: their bar shows a page.
     */
    selectsInside(){ return this.control.children.some(child => !child.owned); }
    /**
     * The left button pressed on the control while it is being designed (control.selecting, dispatcher.js): the
     * press has selected it and never uses it. To override for what the design itself needs to show: tabs show the
     * page whose title is pressed. Nothing by default; no event is told and no action is called from here.
     */
    designDown(){}
    /**
     * A click: the left button pressed then released on this control. Called after leftUp. A press released
     * elsewhere, a long press, an interrupted gesture or a drag and drop are not clicks.
     */
    click(){}
    rightDown(){}
    rightUp(){}
    middleDown(){}
    middleUp(){}
    dragMiddle(){}
    /**
     * The mouse moves while the left button, pressed on this control, is held: called at each move, even if the mouse
     * leaves the control. Not called for a control that is itself dragged (canDrag). Nothing by default; a list
     * starts carrying its row here.
     */
    dragLeft(){}
    /**
     * The wheel over this control. Returns true if the control used it:
     * the page then does not scroll. By default, nothing is done and the page scrolls.
     */
    wheel(deltaX, deltaY){ return false; }
}

export class Keyboard {
    #control;
    constructor(control){
        this.#control = control;
    }
    get control(){ return this.#control; }
    keyDown(){}
    keyUp(){}
    /**
     * Does this control use this key? keys: { key, shift, ctrl, alt, meta }. The host must then not
     * use it as well (Space scrolling the page). A text field answers through its own acceptsKey method.
     */
    accepts(keys){ return false; }
    /**
     * A shortcut of the window: a key the control that has the focus does not use is offered to every control of
     * its window. Returns the function to run for this key, or null. keys: { key, shift, ctrl, alt, meta }.
     * Null by default; a menu bar answers for the shortcuts of its menus.
     */
    shortcut(keys){ return null; }
}

export class Input {
    #control;
    constructor(control){
        this.#control = control;
        this.mouse = null;
        this.keyboard = null;
    }
    get control(){ return this.#control; }
}
