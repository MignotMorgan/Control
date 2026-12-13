import { Control } from '../control.js';
import { DrawFlat } from '../draw.js';
import { Factory } from '../factory.js';
import { Mouse, Keyboard } from '../input.js';
import { FactoryScrollBar } from './controlscrollbar.js';

const BAR = 14;    // la largeur de la barre de défilement, en pixels
const MARGIN = 6;  // entre le bord d'une ligne et son texte

/**
 * ControlList : des lignes, dont une peut être choisie.
 *   - items ([])           : les éléments, dans un tableau ordinaire : le modifier suffit, rien n'est à appeler.
 *   - itemText(item)       : le texte d'un élément ; à remplacer s'ils ne sont pas des textes : list.itemText = user => user.name.
 *   - selectedIndex (-1)   : la ligne choisie, -1 si aucune. L'écrire l'amène dans la partie visible, sans appeler onChange().
 *   - selectedItem (lecture) : son élément, ou null.
 *   - onChange()           : à remplacer ; appelée quand l'utilisateur choisit une autre ligne.
 *   - select(index)        : la choisit comme le ferait l'utilisateur.
 *   - rowHeight (0)        : la hauteur d'une ligne ; 0 : selon la police.
 *   - scrollBar (lecture)  : sa barre de défilement, cachée quand tout tient ; l'unité est la ligne.
 * À la souris : clic, molette, barre. Au clavier : flèches, Page préc./suiv., Début et Fin.
 * Seules les lignes visibles sont dessinées.
 */
export class ControlList extends Control {
    #selected = -1;
    #scrollBar = null;
    constructor(){
        super();
        this.tabStop = true;
        this.items = [];
        this.rowHeight = 0;
    }
    initialize(){
        super.initialize();
        const bar = new FactoryScrollBar().create(0, 0, BAR);
        // La barre fait partie de la liste : le focus reste à la liste.
        bar.canFocus = false;
        this.add(bar);
        this.#scrollBar = bar;
    }
    get scrollBar(){ return this.#scrollBar; }
    /** À remplacer. */
    onChange(){}
    itemText(item){ return String(item); }

    get selectedIndex(){ return this.#selected < this.items.length ? this.#selected : -1; }
    set selectedIndex(index){
        this.#selected = this.#valid(index) ? index : -1;
        if(this.#selected !== -1) this.reveal(this.#selected);
    }
    get selectedItem(){
        const index = this.selectedIndex;
        return index === -1 ? null : this.items[index];
    }
    /** Choisit cette ligne et l'amène dans la partie visible ; onChange() est appelée si elle n'était pas déjà choisie. */
    select(index){
        if(!this.#valid(index)) return;
        const changed = index !== this.selectedIndex;
        this.selectedIndex = index;
        if(changed) this.onChange();
    }
    #valid(index){ return Number.isInteger(index) && index >= 0 && index < this.items.length; }

    /** La hauteur d'une ligne, en pixels. */
    lineHeight(){ return this.rowHeight > 0 ? this.rowHeight : Math.round(this.Theme.text.font.size * 1.5); }
    /** Le nombre de lignes visibles, avec la fraction de la dernière. */
    visibleRows(){ return Math.max(0, this.Rectangle.rectangleBackground().height / this.lineHeight()); }
    /** Le rectangle des lignes, dans la fenêtre : la liste sans sa barre. */
    rowsRectangle(){
        const rect = this.Rectangle.rectangleBackground();
        if(this.#scrollBar.visible) rect.width -= BAR;
        return rect;
    }
    /** La ligne sous la souris, ou -1. */
    rowAtMouse(){
        const rect = this.rowsRectangle();
        const position = this.Mouse.position();
        const x = position.x + this.Absolute.x - rect.x;
        const y = position.y + this.Absolute.y - rect.y;
        if(x < 0 || x >= rect.width || y < 0 || y >= rect.height) return -1;
        const index = Math.floor(y / this.lineHeight() + this.#scrollBar.value);
        return this.#valid(index) ? index : -1;
    }
    /** Fait défiler juste assez pour que cette ligne soit entière. */
    reveal(index){
        this.layout();
        const bar = this.#scrollBar;
        const last = index + 1 - this.visibleRows();
        if(bar.value > index) bar.value = index;
        else if(bar.value < last) bar.value = Math.min(last, index);
    }
    /** Règle la barre sur le nombre de lignes, la taille et le thème de la liste, qui ont pu changer. */
    layout(){
        const bar = this.#scrollBar;
        const rect = this.Rectangle.rectangleBackground();
        const rows = this.visibleRows();
        bar.max = Math.max(0, this.items.length - rows);
        bar.page = rows;
        bar.visible = bar.enabled = bar.max > 0;
        bar.Draw.Theme = this.Theme;
        if(bar.Size.width !== BAR || bar.Size.height !== rect.height) bar.Resize.to(BAR, rect.height);
        const x = rect.x + rect.width - BAR;
        if(bar.Absolute.x !== x || bar.Absolute.y !== rect.y) bar.Move.to(x, rect.y);
    }
    tick(){
        super.tick();
        this.layout();
    }
}

export class MouseList extends Mouse {
    click(){ this.control.select(this.control.rowAtMouse()); }
    /** Au bout, la molette n'est pas prise : la page défile. */
    wheel(deltaX, deltaY){ return this.control.scrollBar.Mouse.wheel(0, deltaY); }
}

export class KeyboardList extends Keyboard {
    /** La ligne où mène cette touche, ou null si la liste ne s'en sert pas. */
    #target(keys){
        if(keys.ctrl || keys.alt || keys.meta) return null;
        const control = this.control;
        const index = control.selectedIndex;
        const last = control.items.length - 1;
        const page = Math.max(1, Math.floor(control.visibleRows()) - 1);
        switch(keys.key){
            case 'ArrowUp': return index === -1 ? last : Math.max(0, index - 1);
            case 'ArrowDown': return Math.min(last, index + 1);
            case 'PageUp': return Math.max(0, index - page);
            case 'PageDown': return Math.min(last, Math.max(0, index) + page);
            case 'Home': return 0;
            case 'End': return last;
            default: return null;
        }
    }
    accepts(keys){ return this.#target(keys) !== null; }
    keyDown(){
        const target = this.#target(this.control.desktop.modifiers);
        if(target !== null) this.control.select(target);
    }
}

export class DrawList extends DrawFlat {
    drawFace(){
        const { x, y } = this.control.Absolute;
        const { width, height } = this.control.Size;
        this.drawPanel(x, y, width, height, this.Theme.control.field);
    }
    drawContent(){
        const control = this.control;
        // Les éléments ont pu changer depuis tick().
        control.layout();
        const paint = this.Paint;
        const theme = this.Theme.control;
        const rect = control.rowsRectangle();
        const height = control.lineHeight();
        const scroll = control.scrollBar.value;
        const selected = control.selectedIndex;
        const hovered = control.usable && control.desktop.mousehover.control === control ? control.rowAtMouse() : -1;
        const end = Math.min(control.items.length, Math.ceil(scroll + rect.height / height));
        paint.clipRectangle(rect.x, rect.y, rect.width, rect.height, () => {
            for(let i = Math.floor(scroll); i < end; i++){
                const y = Math.round(rect.y + (i - scroll) * height);
                if(i === selected) paint.fillRectangle(rect.x, y, rect.width, height, theme.accent);
                else if(i === hovered) this.drawTint(rect.x, y, rect.width, height);
                this.drawLabel(control.itemText(control.items[i]), rect.x + MARGIN, y, rect.width - 2 * MARGIN, height, 'left', i === selected ? theme.accentText : undefined);
            }
        });
    }
}

export class FactoryList extends Factory {
    create(x, y, width, height = width, top = 2, right = top, bottom = top, left = right){
        return super.create(x, y, width, height, top, right, bottom, left);
    }
    createControl(){ return new ControlList(); }
    createMouse(control){ return new MouseList(control); }
    createKeyboard(control){ return new KeyboardList(control); }
    createDraw(control){ return new DrawList(control); }
}
