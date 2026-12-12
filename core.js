// L'état de départ de Core : au chargement, et après Core.reset().
// middleControl : le contrôle qui a reçu l'appui du bouton du milieu ; le glisser et le relâchement vont à lui.
const initialMouse = () => ({ x:0, y:0, downTime:Date.now(), upTime:Date.now(), duration:0, left:false, middle:false, right:false, middleControl:null });
const initialMousehover = () => ({ control:null, candidate:null });
const initialModifiers = () => ({ shift:false, ctrl:false, alt:false, meta:false, capslock:false, keyCode:0, key:"", shortcut:"" });
const initialDragdrop = () => ({ armed:false, dragging:false, control:null, parent:null, target:null, srcX:0, srcY:0, startX:0, startY:0, offsetX:0, offsetY:0, data:{ text:"", files: null } });
// grip : l'épaisseur du bord qui se saisit pour redimensionner ; touchGrip : la même pour un appui long.
// grabX, grabY : la distance entre le doigt et le bord saisi, gardée pendant le geste ; 0 à la souris.
const initialTransformation = () => ({ control:null, offsetX:0, offsetY:0, grabX:0, grabY:0, resize:false, grip:5, touchGrip:20, left:false, top:false, right:false, bottom:false, lock:false });

export class Core {
    static #version = "1.0.0";
    static #controls = [];
    static #mouse = initialMouse();
    static #mousehover = initialMousehover();
    static #modifiers = initialModifiers();
    static #dragdrop = initialDragdrop();
    static #transformation = initialTransformation();
    static #focus = null;

    static #DRAG_ACTIVATION = 6;
    static #AUTOSCROLL = 20;
    static #AUTOSCROLL_SPEED = 0.5;

    static get version(){ return this.#version; }
    static get controls(){ return this.#controls; }
    static get mouse(){ return this.#mouse; }
    static get mousehover(){ return this.#mousehover; }
    static get modifiers(){ return this.#modifiers; }
    static get dragdrop(){ return this.#dragdrop; }
    static get transformation(){ return this.#transformation; }
    static get focus(){ return this.#focus; }
    static set focus(value){ this.#focus = value; }

    /**
     * Remet tout l'état à son départ, comme si rien n'avait été créé ni touché. Surtout pour les tests.
     * Les fenêtres sont oubliées, pas détruites : aucune de leurs méthodes n'est appelée et leur
     * surface reste en place. Pour les détruire, appeler d'abord leur dispose().
     */
    static reset(){
        this.#controls.length = 0;
        Object.assign(this.#mouse, initialMouse());
        Object.assign(this.#mousehover, initialMousehover());
        Object.assign(this.#modifiers, initialModifiers());
        Object.assign(this.#dragdrop, initialDragdrop());
        Object.assign(this.#transformation, initialTransformation());
        this.#focus = null;
    }

    static get DRAG_ACTIVATION(){ return this.#DRAG_ACTIVATION; }
    static get AUTOSCROLL(){ return this.#AUTOSCROLL; }
    static get AUTOSCROLL_SPEED(){ return this.#AUTOSCROLL_SPEED; }
}