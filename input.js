import { Core } from './core.js';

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
        const mouse = Core.mouse;
        const mousehover = Core.mousehover;
        const dnd = Core.dragdrop;

        if(dnd.active && dnd.control === control) return;

        mousehover.selected = control;

        if(control.clip === false || (mouse.x >= form.Inside.x + control.Absolute.x+control.Border.left 
            && mouse.x <= form.Inside.x + control.right-control.Border.right 
            && mouse.y >= form.Inside.y + control.Absolute.y+control.Border.top 
            && mouse.y <= form.Inside.y + control.bottom-control.Border.bottom
        ))
        {
            for(let i = children.length - 1; i >= 0; i--){
                const child = children[i];
                if ( child && child.enable && child.containMouse() ){
                    if(dnd.active && dnd.control === child)continue;
                    child.Mouse.hover();
                    return;
                }
            }
        }
    }
    inside(){
        const control = this.control;
        const form = control.form;
        const mouse = Core.mouse;
        return  {
            x: mouse.x - form.Inside.x - control.Absolute.x,
            y: mouse.y - form.Inside.y - control.Absolute.y
        }
    }
    enter(){}
    leave(){}
    // Appuis et relâchements. L'appui va au contrôle sous la souris.
    // Le relâchement gauche ou droit va, comme un dépôt, au contrôle sous la
    // souris au moment du relâchement, comme le mouseup d'un navigateur : il
    // n'a pas forcément reçu l'appui, et le contrôle de l'appui n'est pas
    // prévenu d'un relâchement ailleurs. Exception : un glisser-déposer
    // (canDrag) passe par DragDropManager ; lâché sans avoir bougé, son
    // contrôle reçoit clickLeft puis clickLeftUp.
    // Le bouton du milieu, lui, sert à faire glisser : dragMiddle et
    // clickMiddleUp vont au contrôle de l'appui, même si la souris en sort.
    clickLeft(){}
    clickLeftUp(){}
    clickRight(){}
    clickRightUp(){}
    clickMiddle(){}
    clickMiddleUp(){}
    dragMiddle(){}
    /**
     * La molette sur ce contrôle. Renvoie true si le contrôle s'en est servi :
     * la page ne défile pas alors. Par défaut, rien n'est fait et la page défile.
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
}

export class Input {
    #control;
    constructor(control){
        this.#control = control;
        this.Mouse = null;
        this.Keyboard = null;
    }
    get control(){ return this.#control; }
}
