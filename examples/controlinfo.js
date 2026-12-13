/** A debugging aid for the demos: shows the mouse, the focus, the drag and drop and the frames per second. */
import { FactoryText, ControlText } from '../Controls/controltext.js';

export class ControlInfo extends ControlText {
    constructor(){
        super();
        this.readonly = true;
        this.frames = 0;
        this.fps = 0;
        this.lastSec = performance.now();
    }
    initialize(){
        this.customTheme().text.font.size = 12;
    }
    tick(){
        super.tick();
        const mouse = this.desktop.mouse;
        const mousehover = this.desktop.mousehover;
        const dnd = this.desktop.dragdrop;
        const transformation = this.desktop.transformation;
        const focus = this.desktop.focus;

        this.text = "mouse : " + mouse.x + " : " + mouse.y + " time : " + mouse.duration + "\n";
        this.text += "focus : " + (focus === null ? "null" : focus.id) + "\n"; 
        this.text += "transformation : " + (transformation.control === null ? "null" : transformation.control.id) + "\n";
        this.text += "dnd : " 
            + " armed: " + dnd.armed
            + " dragging: " + dnd.dragging
            + " control: " + (dnd.control === null ? "null" : dnd.control.id) 
            + " parent: " + (dnd.parent === null ? "null" : dnd.parent.id) 
            + " target: " + (dnd.target === null ? "null" : dnd.target.id) 
            + "\n";
        this.text += "mousehover : " + (mousehover.control === null ? "null" : "id ; " + mousehover.control.id
            + " x: " + mousehover.control.inside.x
            + " y: " + mousehover.control.inside.y 
            + " width: " + mousehover.control.size.width 
            + " height: " + mousehover.control.size.height
            ) + "\n";
        if(mousehover.control !== null){
            const mhx = mouse.x - mousehover.control.form.inside.x - mousehover.control.absolute.x;
            const mhy = mouse.y - mousehover.control.form.inside.y - mousehover.control.absolute.y;
            this.text += "mousehover Inside:  x: " + mhx + " y: " + mhy + "\n";
        } else{
            this.text += "mousehover Inside: \n";
        }

        this.frames++;
        const now = performance.now();
        if (now - this.lastSec >= 1000) {
            this.fps = this.frames;
            this.frames = 0;
            this.lastSec += 1000;
        }
        this.text += "fps : " + this.fps + "\n";
    }
}

export class FactoryControlInfo extends FactoryText {
    createControl(){ return new ControlInfo(); }
}
