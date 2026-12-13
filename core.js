import { DragDropManager } from './dragdropmanager.js';

// L'état de départ d'un bureau : à sa création, et après reset().
// middleControl : le contrôle qui a reçu l'appui du bouton du milieu ; le glisser et le relâchement vont à lui.
// leftControl : le contrôle qui a reçu l'appui du bouton gauche, null si l'appui est abandonné ; relâché sur lui, c'est un clic.
const initialMouse = () => ({ x:0, y:0, downTime:Date.now(), upTime:Date.now(), duration:0, left:false, middle:false, right:false, middleControl:null, leftControl:null });
const initialMousehover = () => ({ control:null, candidate:null });
const initialModifiers = () => ({ shift:false, ctrl:false, alt:false, meta:false, capslock:false, keyCode:0, key:"", shortcut:"", repeat:false });
const initialDragdrop = () => ({ armed:false, dragging:false, control:null, parent:null, target:null, srcX:0, srcY:0, startX:0, startY:0, offsetX:0, offsetY:0, data:{ text:"", files: null } });
// grip : l'épaisseur du bord qui se saisit pour redimensionner ; touchGrip : la même pour un appui long.
// grabX, grabY : la distance entre le doigt et le bord saisi, gardée pendant le geste ; 0 à la souris.
const initialTransformation = () => ({ control:null, offsetX:0, offsetY:0, grabX:0, grabY:0, resize:false, grip:5, touchGrip:20, left:false, top:false, right:false, bottom:false, lock:false });

/**
 * Un bureau : des fenêtres, et ce qu'elles partagent (la souris, le focus, le clavier, le glisser-déposer,
 * la transformation en cours). Deux bureaux ne partagent rien : chacun a ses fenêtres et son focus.
 * Une fenêtre reçoit son bureau à sa création, new FactoryForm(desktop), et ses contrôles le lisent
 * par control.desktop.
 */
export class Desktop {
    /** L'élément de la page où s'affichent les fenêtres, choisi par start() (browser.js) ; null : la page entière. */
    container = null;
    dragDropManager = new DragDropManager(this);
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
    set focus(value){ this.#focus = value; }

    /**
     * Remet tout l'état à son départ, comme si rien n'avait été créé ni touché. Surtout pour les tests.
     * Les fenêtres sont oubliées, pas détruites : aucune de leurs méthodes n'est appelée et leur
     * surface reste en place. Pour les détruire, appeler d'abord leur dispose().
     */
    reset(){
        this.#controls.length = 0;
        Object.assign(this.#mouse, initialMouse());
        Object.assign(this.#mousehover, initialMousehover());
        Object.assign(this.#modifiers, initialModifiers());
        Object.assign(this.#dragdrop, initialDragdrop());
        Object.assign(this.#transformation, initialTransformation());
        this.#focus = null;
    }

    get DRAG_ACTIVATION(){ return this.#DRAG_ACTIVATION; }
    get AUTOSCROLL(){ return this.#AUTOSCROLL; }
    get AUTOSCROLL_SPEED(){ return this.#AUTOSCROLL_SPEED; }
}

/** Le bureau par défaut : celui des fenêtres créées sans en nommer un, new FactoryForm(). */
export const Core = new Desktop();
