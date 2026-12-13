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

        if(dnd.dragging && dnd.control === control) return;

        mousehover.candidate = control;

        if(!control.clip || (mouse.x >= form.Inside.x + control.Absolute.x+control.Border.left 
            && mouse.x < form.Inside.x + control.right-control.Border.right 
            && mouse.y >= form.Inside.y + control.Absolute.y+control.Border.top 
            && mouse.y < form.Inside.y + control.bottom-control.Border.bottom
        ))
        {
            for(let i = children.length - 1; i >= 0; i--){
                const child = children[i];
                if ( child && child.enabled && child.containsMouse() ){
                    if(dnd.dragging && dnd.control === child)continue;
                    child.Mouse.hover();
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
    // contrôle reçoit leftDown puis leftUp.
    // Le bouton du milieu, lui, sert à faire glisser : dragMiddle et
    // middleUp vont au contrôle de l'appui, même si la souris en sort.
    leftDown(){}
    leftUp(){}
    /**
     * Un clic : le bouton gauche appuyé puis relâché sur ce contrôle. Appelée après leftUp. Un appui relâché
     * ailleurs, un appui long, un geste interrompu ou un glisser-déposer n'en sont pas.
     */
    click(){}
    rightDown(){}
    rightUp(){}
    middleDown(){}
    middleUp(){}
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
    /**
     * Ce contrôle se sert-il de cette touche ? keys : { key, shift, ctrl, alt, meta }. Le support ne doit alors
     * pas s'en servir aussi (Espace qui fait défiler la page). Un champ de texte répond par sa propre méthode acceptsKey.
     */
    accepts(keys){ return false; }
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
