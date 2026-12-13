export class Drag {
    #active = false;
    #control;
    constructor(control){
        this.#control = control;
    }
    get control(){ return this.#control; }
    get active(){ return this.#active; }
    set active(value){ this.#active = value; }

    // Override to react (desktop: this.control.desktop). These are about the dragged control; the target is desktop.dragdrop.target.
    // The events dragStart and dragEnd (events.js) tell the same to listeners, and let the control carry data instead.
    /** The drag is armed: the button is down on this control. */
    start(){}
    /** Does this control accept being dropped in target? */
    validate(target){ return true; }
    /** This control arrives over a target. */
    enter(){}
    /** On every move over a target. */
    over(){}
    /** This control leaves the target, or the drag is abandoned over it. */
    leave(){}
    /** This control was just dropped in the target: it is already its child. */
    drop(){}
}

export class Drop {
    #active = false;
    #control;
    constructor(control){
        this.#control = control;
    }
    get control(){ return this.#control; }
    get active(){ return this.#active; }
    set active(value){ this.#active = value; }

    target(){
        if(this.active){ return this.control; }
        else if(this.control.parent){ return this.control.parent.drop.target(); }
        else{ return null; }
    }
    // The events dragEnter, dragOver, dragLeave and drop (events.js) tell the same to listeners.
    // Override to react (desktop: this.control.desktop). These are about the target. What is dragged is desktop.dragdrop.control (a control),
    // or null for a drop coming from the host: its content is then in desktop.dragdrop.data, when drop() is called.
    /** Does this target accept this control? */
    validate(source){ return true; }
    /** Something dragged arrives over this target. */
    enter(){}
    /** On every move over this target. */
    over(){}
    /** What was dragged leaves this target, or the drag is abandoned. */
    leave(){}
    /** Drop in this target: the dropped control is already its child; text or files are in desktop.dragdrop.data. */
    drop(){}
}
