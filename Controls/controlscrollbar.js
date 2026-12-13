import { Control } from '../control.js';
import { DrawFlat } from '../draw.js';
import { Factory } from '../factory.js';
import { Mouse, Keyboard } from '../input.js';

const THUMB_MIN = 16;      // la longueur minimale de la poignée, en pixels
const WHEEL_STEPS = 3 / 100; // un cran de molette (100) avance de 3 pas

/** value ramenée entre 0 et max ; 0 si ce n'est pas un nombre. */
const within = (value, max) => Number.isFinite(value) ? Math.min(Math.max(value, 0), max) : 0;

/**
 * ControlScrollBar : une barre de défilement, ou un curseur à glisser (volume, zoom…).
 *   - value (0)  : la position, de 0 à max. L'écrire n'appelle pas onChange().
 *   - max (100)  : la plus grande valeur. Pour faire défiler un contenu : sa taille moins la partie visible.
 *   - page (10)  : la partie visible, dans la même unité ; elle donne la longueur de la poignée, et le pas de Page préc./suiv.
 *   - step (1)   : le pas des flèches ; un cran de molette en fait trois.
 *   - horizontal (false).
 *   - onChange() : à remplacer ; appelée quand l'utilisateur change value.
 * value n'est pas arrondie : en glissant, elle prend toutes les valeurs, comme 12,4. L'arrondir si besoin.
 * À la souris : glisser la poignée, ou appuyer ailleurs sur la barre pour l'y amener ; molette.
 * Au clavier, quand elle a le focus : flèches, Page préc./suiv., Début et Fin.
 */
export class ControlScrollBar extends Control {
    #value = 0;
    #grab = 0; // où la poignée a été saisie, depuis son début
    #dragging = false;
    constructor(){
        super();
        this.tabStop = true;
        this.max = 100;
        this.page = 10;
        this.step = 1;
        this.horizontal = false;
    }
    // La valeur écrite est gardée telle quelle et bornée à la lecture : l'ordre où l'on écrit value et max ne compte pas.
    get value(){ return within(this.#value, Math.max(0, this.max)); }
    set value(value){ this.#value = value; }
    /** À remplacer. */
    onChange(){}

    /** Va à value, comme le ferait l'utilisateur : onChange() est appelée si la position change. Renvoie true si elle a changé. */
    scrollTo(value){
        const before = this.value;
        this.#value = within(value, Math.max(0, this.max));
        if(this.#value === before) return false;
        this.onChange();
        return true;
    }
    scrollBy(delta){ return this.scrollTo(this.value + delta); }

    /** La poignée : { start, length } le long de la barre, en pixels depuis son bord ; null s'il n'y a rien à faire défiler. */
    thumb(){
        if(!(this.max > 0)) return null;
        const track = this.#track();
        const page = Math.max(0, this.page);
        const length = Math.min(track, Math.max(THUMB_MIN, track * page / (this.max + page)));
        return { start: (track - length) * this.value / this.max, length };
    }
    #track(){ return this.horizontal ? this.Size.width : this.Size.height; }

    get dragging(){ return this.#dragging; }
    /** L'appui : saisit la poignée, ou l'amène sous la souris. */
    mouseDown(){
        const thumb = this.thumb();
        if(thumb === null) return;
        const at = this.#mouse();
        const onThumb = at >= thumb.start && at < thumb.start + thumb.length;
        this.#grab = onThumb ? at - thumb.start : thumb.length / 2;
        this.#dragging = true;
        this.mouseDrag();
    }
    /** Suit la souris tant que l'appui dure, même si elle sort de la barre. Appelée à chaque mouvement et à chaque image. */
    mouseDrag(){
        if(!this.#dragging) return;
        const thumb = this.thumb();
        // L'appui est fini, abandonné (appui long…), ou le contrôle a été retiré ou désactivé.
        if(thumb === null || !this.usable || this.desktop === null || this.desktop.mouse.leftControl !== this){ this.#dragging = false; return; }
        const free = this.#track() - thumb.length;
        if(free > 0) this.scrollTo((this.#mouse() - this.#grab) / free * this.max);
    }
    #mouse(){
        const position = this.Mouse.position();
        return this.horizontal ? position.x : position.y;
    }
    tick(){
        super.tick();
        this.mouseDrag();
    }
}

export class MouseScrollBar extends Mouse {
    leftDown(){ this.control.mouseDown(); }
    leftUp(){ this.control.mouseDrag(); }
    hover(){
        super.hover();
        this.control.mouseDrag();
    }
    /** Au bout, la molette n'est pas prise : la page défile. */
    wheel(deltaX, deltaY){
        const control = this.control;
        const delta = control.horizontal && deltaX !== 0 ? deltaX : deltaY;
        return control.scrollBy(delta * WHEEL_STEPS * control.step);
    }
}

export class KeyboardScrollBar extends Keyboard {
    /** Le déplacement que demande cette touche, ou null. */
    #move(keys){
        if(keys.ctrl || keys.alt || keys.meta) return null;
        const control = this.control;
        switch(keys.key){
            case 'ArrowUp': case 'ArrowLeft': return -control.step;
            case 'ArrowDown': case 'ArrowRight': return control.step;
            case 'PageUp': return -control.page;
            case 'PageDown': return control.page;
            case 'Home': return -Infinity;
            case 'End': return Infinity;
            default: return null;
        }
    }
    accepts(keys){ return this.#move(keys) !== null; }
    keyDown(){
        const control = this.control;
        const move = this.#move(control.desktop.modifiers);
        if(move === null) return;
        if(move === -Infinity) control.scrollTo(0);
        else if(move === Infinity) control.scrollTo(control.max);
        else control.scrollBy(move);
    }
}

export class DrawScrollBar extends DrawFlat {
    drawFace(){
        const { x, y } = this.control.Absolute;
        const { width, height } = this.control.Size;
        this.Paint.fillRectangle(x, y, width, height, this.Theme.control.color);
    }
    drawContent(){
        const control = this.control;
        const thumb = control.thumb();
        if(thumb === null) return;
        const { x, y } = control.Absolute;
        const { width, height } = control.Size;
        // La poignée laisse voir deux pixels de barre de chaque côté.
        const box = control.horizontal ? [x + thumb.start, y + 2, thumb.length, height - 4] : [x + 2, y + thumb.start, width - 4, thumb.length];
        this.Paint.fillRectangle(...box, this.Theme.control.rectangle.color);
        const hovered = control.usable && control.desktop.mousehover.control === control;
        if(hovered || control.dragging) this.drawTint(...box, control.dragging);
    }
}

export class FactoryScrollBar extends Factory {
    create(x, y, width, height = width, top = 0, right = top, bottom = top, left = right){
        return super.create(x, y, width, height, top, right, bottom, left);
    }
    createControl(){ return new ControlScrollBar(); }
    createMouse(control){ return new MouseScrollBar(control); }
    createKeyboard(control){ return new KeyboardScrollBar(control); }
    createDraw(control){ return new DrawScrollBar(control); }
}
