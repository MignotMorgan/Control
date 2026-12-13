export class Lineage {
    Drag = null;
    Drop = null;
    #control;
    #children = [];
    #parent = null;
    #form = null;
    #desktop = null; // le bureau de la dernière fenêtre : un contrôle retiré y a peut-être encore le focus
    #max = -1; // -1 : illimité ; 0 : aucun enfant
    constructor(control){
        this.#control = control;
    }
    get control(){ return this.#control; }
    get children(){ return this.#children; }
    get parent(){ return this.#parent; }
    get form(){ return this.#form; }
    get max(){ return this.#max; }
    /** Ce contrôle est une fenêtre (Form) : il devient la fenêtre de toute sa branche. Une fenêtre n'a pas de parent. */
    becomeForm(){
        if(this.#parent !== null) throw new Error('Lineage.becomeForm(): the control has a parent');
        this.#setForm(this.control);
    }
    unlimited(){ this.#max = -1; }
    none(){ this.#max = 0; }
    /** value : le nombre d'enfants au plus, -1 pour illimité. Les enfants déjà là restent, même s'ils sont plus nombreux. */
    setMax(value){
        if(!Number.isInteger(value) || value < -1) throw new Error('Lineage.setMax(value): value must be an integer >= -1');
        this.#max = value;
    }
    /**
     * Ce contrôle accepterait-il cet enfant ? Sans aucun effet : add et le
     * glisser-déposer le demandent avant de toucher à quoi que ce soit.
     * Refusé : rien, une fenêtre (Form, l'enfant de personne), lui-même, un de ses
     * ancêtres (ce serait une boucle), ou plus de place (max). Un enfant déjà là est toujours accepté.
     */
    accepts(control){
        if(!control) return false;
        if(control.isForm()) return false;
        if(this.isWithin(control)) return false;
        if(control.parent === this.control) return true;
        if(this.max > -1 && this.max <= this.children.length) return false;
        return true;
    }
    add(control){
        if(!this.accepts(control)) return false;
        if(control.parent === this.control) return true;
        if(control.parent) control.parent.Lineage.remove(control);

        // Un enfant fixe se range derrière les déplaçables, mais devant les fixes déjà là.
        const children = this.children;
        const first = control.canMove ? -1 : children.findIndex(child => child.canMove);
        if(first === -1) children.push(control);
        else children.splice(first, 0, control);
        control.Lineage.#added(this.control);

        return true;
    }
    remove(control){
        if(!control) return false;
        const children = this.children;
        const i = children.indexOf(control);
        if(i === -1) return false;
        children.splice(i, 1);
        control.Lineage.#removed();
        return true;
    }
    /**
     * Appelées une fois ce contrôle ajouté à un parent, ou retiré de son parent. Elles ne font rien :
     * à remplacer pour réagir. Passer d'un parent à un autre appelle onRemoved, puis onAdded.
     * Ne pas y ajouter ni retirer de contrôle : l'arbre n'a pas fini de changer. Pendant un add,
     * onRemoved est appelée avant que le contrôle soit rangé chez son nouveau parent.
     */
    onAdded(){}
    onRemoved(){}
    /** Ce contrôle vient d'arriver chez ce parent : toute sa branche prend la fenêtre du parent, puis il se replace. */
    #added(parent){
        const form = parent.Lineage.form;
        // Il change de bureau : l'ancien ne doit plus pointer vers lui.
        if(form !== null && this.#desktop !== null && this.#desktop !== form.desktop) this.release();
        this.#parent = parent;
        this.#setForm(form);
        // Move.to replace aussi les enfants, et ceux-ci les leurs : un seul appel suffit pour toute la branche.
        this.control.Move.parentMove();
        this.onAdded();
    }
    /** Ce contrôle vient de quitter son parent : plus de parent, ni de fenêtre pour toute sa branche. */
    #removed(){
        this.#parent = null;
        this.#setForm(null);
        this.onRemoved();
    }
    /** Donne cette fenêtre (ou null) au contrôle et à tous ses descendants. */
    #setForm(form){
        this.#form = form;
        if(form !== null) this.#desktop = form.desktop;
        for(let i = 0; i < this.children.length; i++)
            this.children[i].Lineage.#setForm(form);
    }

    /**
     * Met cet enfant au premier plan : à la fin de la liste, il est dessiné en dernier et touché
     * en premier par la souris. Seul un enfant qu'on peut déplacer (canMove) change de place.
     * Le parent fait de même chez le sien, jusqu'à la fenêtre.
     */
    bringToFront(control){
        if(!control) return;
        const children = this.children;
        const i = children.indexOf(control);
        if(i === -1) return;
        if(i < children.length - 1 && control.canMove){
            children.splice(i, 1);
            children.push(control);
        }
        if(this.parent !== null) this.parent.Lineage.bringToFront(this.control);
    }
    /**
     * Libère tout ce qui pointe vers ce contrôle ou l'un de ses descendants :
     * le focus (remis à null), le survol (avec leave), le bouton du milieu
     * (avec middleUp), la transformation en cours, le glisser-déposer
     * (le contrôle glissé revient à sa place). Utilisé par Form.close() et
     * Control.dispose() ; pas par remove(), qui ne fait que déplacer.
     */
    release(){
        const desktop = this.#desktop;
        if(desktop === null) return; // jamais venu dans une fenêtre : rien ne pointe vers lui
        const mine = control => control !== null && control !== undefined && control.Lineage.isWithin(this.control);
        const mouse = desktop.mouse;
        const mousehover = desktop.mousehover;
        const transformation = desktop.transformation;
        const dnd = desktop.dragdrop;

        if(mine(desktop.focus)) desktop.focus = null;
        if(mine(mousehover.control)){
            const hovered = mousehover.control;
            mousehover.control = null;
            mousehover.candidate = null;
            hovered.Mouse.leave();
        }
        if(mine(mouse.leftControl)) mouse.leftControl = null;
        if(mine(mouse.middleControl)){
            const pressed = mouse.middleControl;
            mouse.middleControl = null;
            pressed.Mouse.middleUp();
        }
        if(mine(transformation.control)){
            transformation.control = null;
            transformation.resize = false;
            transformation.lock = false;
        }
        if(mine(dnd.control)) desktop.dragDropManager.restore();
        else if(mine(dnd.target)) dnd.target = null;
    }
    /** Ce contrôle est-il dans container ? Vrai aussi s'il est container lui-même. */
    isWithin(container){
        const parent = this.parent;
        return this.control === container || (parent !== null && parent.Lineage.isWithin(container));
    }
    /**
     * Les descendants où s'arrête la touche Tab, dans l'ordre de lecture : de haut en bas, puis de gauche à droite.
     * L'ordre des enfants ne convient pas : bringToFront le change à chaque clic. Ceux d'un même contrôle restent groupés.
     */
    tabStops(){
        const rest = this.children.filter(child => child.visible && child.enabled).sort((a, b) => a.Absolute.y - b.Absolute.y);
        const stops = [];
        while(rest.length > 0){
            // Une rangée : ceux qui commencent au-dessus du milieu du premier, même décalés de quelques pixels.
            const middle = rest[0].Absolute.y + rest[0].Size.height / 2;
            const count = Math.max(1, rest.filter(child => child.Absolute.y < middle).length);
            const row = rest.splice(0, count).sort((a, b) => a.Absolute.x - b.Absolute.x);
            for(const child of row){
                if(child.tabStop && child.canFocus) stops.push(child);
                stops.push(...child.Lineage.tabStops());
            }
        }
        return stops;
    }
    updateChildren(){
        // Une copie : un enfant qui se retire pendant sa mise à jour ne fait pas sauter le suivant.
        const children = this.children.slice();
        for(let i = 0; i < children.length; i++)
            children[i].update();
    }
}
