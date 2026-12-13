import { Core } from './core.js';

/**
 * Le répartiteur : ce que Control fait d'une souris, d'un clavier et d'une image.
 *
 * Il ne connaît aucun navigateur. browser.js (l'adaptateur) écoute le support,
 * traduit chaque événement en un appel ci-dessous, et applique la réponse
 * (annuler l'effet du navigateur, changer le curseur). Un autre support
 * (mobile, application) n'a qu'à fournir son propre adaptateur.
 *
 * Conventions de Control :
 *   - x, y : position depuis le coin de ce qui contient les fenêtres : la page, ou un de ses éléments
 *     (l'adaptateur ajoute le défilement) ;
 *   - un doigt ou un stylet qui touche l'écran vaut le bouton gauche ; après un appui long, le droit (longPress) ;
 *   - button : 'left', 'middle', 'right', ou 'other' pour tout autre bouton, qui ne fait rien ;
 *   - buttons : les boutons tenus, 1 gauche + 2 droit + 4 milieu, ou null si le support ne le dit pas.
 *
 * Un « champ de texte » est le contrôle qui a le focus, s'il a les méthodes insertAtCursor(text) et
 * paste(text). Deux méthodes facultatives sont lues si le contrôle les a :
 *   - acceptsKey(keys) sur le champ de texte : true s'il se sert de la touche ;
 *   - mouseCursor() sur le contrôle survolé : le curseur à afficher ('text', 'default'...).
 */
export class Dispatcher {
    #desktop;           // le bureau que ce répartiteur sert (core.js)
    #outside = true;    // la souris est hors de tout contrôle, et le curseur a été rendu au support

    #touching = false;  // un appui long commence : les bords se saisissent de plus loin

    constructor(desktop = Core){ this.#desktop = desktop; }
    get desktop(){ return this.#desktop; }

    // === SOURIS, DOIGT OU STYLET ===

    /**
     * La souris bouge. On rattrape d'abord un relâchement perdu, puis on met à
     * jour le survol, le déplacement ou le redimensionnement en cours.
     * Renvoie le curseur à afficher ; "" : rendre le curseur au support, la souris vient de quitter
     * les contrôles ; null : ne pas le changer.
     */
    pointerMove(x, y, buttons){
        if(buttons !== null) this.#releaseLost(buttons);
        return this.#move(x, y);
    }

    /**
     * Un bouton est enfoncé en (x, y). Le survol est refait d'abord : un contrôle apparu sous une souris
     * immobile, ou un toucher sans mouvement avant lui, reçoit bien l'appui. Sans position, celle du dernier
     * mouvement sert. Un autre bouton que les trois connus ('other') ne fait rien.
     * Renvoie true s'il faut annuler l'effet du support (le défilement
     * automatique du bouton du milieu, dans un navigateur).
     */
    pointerDown(button, x = null, y = null){
        const mouse = this.#desktop.mouse;
        if(button !== 'left' && button !== 'middle' && button !== 'right') return false;
        if( x != null && y != null ) this.#move(x, y);
        mouse.downTime = Date.now();
        if (button === 'left') mouse.left = true;
        if (button === 'middle') mouse.middle = true;
        if (button === 'right') mouse.right = true;

        if (button === 'middle'){
            this.#downMiddle();
            return true;
        }
        if (button === 'right') this.#downRight();
        else this.#downLeft();
        return false;
    }

    /** Un bouton est relâché en (x, y) ; sans position, celle du dernier mouvement sert. */
    pointerUp(button, x = null, y = null){
        const mouse = this.#desktop.mouse;
        if(button !== 'left' && button !== 'middle' && button !== 'right') return;
        if( x != null && y != null ) this.#move(x, y);
        mouse.upTime = Date.now();
        mouse.duration = mouse.upTime - mouse.downTime;
        if (button === 'left') mouse.left = false;
        if (button === 'middle') mouse.middle = false;
        if (button === 'right') mouse.right = false;

        if (button === 'middle'){ this.#upMiddle(); return; }
        if (button === 'right') this.#upRight();
        else this.#upLeft();
    }

    /**
     * Le doigt est resté posé sans bouger : il lâche le bouton gauche et tient le droit, qui déplace et
     * redimensionne. Les bords se saisissent alors de plus loin (desktop.transformation.touchGrip).
     * Renvoie false si rien n'a changé : aucun contrôle sous le doigt, ou un contrôle déjà glissé. Sinon true :
     * jusqu'à la fin du geste, le support annonce le bouton droit au lieu du gauche.
     */
    longPress(){
        const mouse = this.#desktop.mouse;
        const transformation = this.#desktop.transformation;
        if(!mouse.left || this.#desktop.mousehover.control === null || this.#desktop.dragdrop.dragging) return false;
        this.#abandonLeft();
        this.#touching = true;
        try{ this.pointerDown('right', mouse.x, mouse.y); }
        finally{ this.#touching = false; }
        // Le bord saisi garde sa distance au doigt : il ne saute pas sous lui.
        const control = transformation.control;
        if(control !== null && transformation.resize){
            const x = control.form.Inside.x + control.Absolute.x;
            const y = control.form.Inside.y + control.Absolute.y;
            if(transformation.left) transformation.grabX = mouse.x - x;
            if(transformation.right) transformation.grabX = mouse.x - x - control.Size.width;
            if(transformation.top) transformation.grabY = mouse.y - y;
            if(transformation.bottom) transformation.grabY = mouse.y - y - control.Size.height;
        }
        return true;
    }

    /** Le support a interrompu le geste : tout est relâché, sans clic ni dépôt. Un contrôle glissé revient à sa place. */
    pointerCancel(){
        this.#abandonLeft();
        this.#releaseLost(0);
    }

    /** Le pointeur n'est plus nulle part (un doigt levé) : le contrôle survolé ne l'est plus. */
    pointerLeave(){
        const mousehover = this.#desktop.mousehover;
        const left = mousehover.control;
        mousehover.control = null;
        mousehover.candidate = null;
        if(left !== null) left.Mouse.leave();
    }

    /**
     * La molette, déjà ramenée à un déplacement (dx, dy). Elle va au contrôle
     * survolé, et à personne hors de tout contrôle : la page défile alors.
     * Renvoie true si le contrôle s'en est servi : la page ne doit pas défiler.
     */
    wheel(dx, dy){
        const target = this.#desktop.mousehover.control;
        if(target && target.Input && target.Input.Mouse && typeof target.Input.Mouse.wheel === 'function')
            return target.Input.Mouse.wheel(dx, dy) === true;
        return false;
    }

    /** Le support perd le focus : plus aucun relâchement n'arrivera, on relâche tous les boutons et les modificateurs. */
    blur(){
        const modifiers = this.#desktop.modifiers;
        this.#releaseLost(0);
        modifiers.shift = false;
        modifiers.ctrl = false;
        modifiers.alt = false;
        modifiers.meta = false;
        modifiers.shortcut = "";
    }

    // === CLAVIER ===

    /**
     * keys : { key, keyCode, shift, ctrl, alt, meta, capslock, repeat }. capslock : l'état du verrouillage des
     * majuscules, ou null si le support ne le dit pas. repeat : la touche est tenue, elle se répète.
     * Un contrôle désactivé (usable) ne reçoit aucune touche.
     * Tab et Maj+Tab, si le contrôle ne s'en sert pas, passent au contrôle suivant ou précédent de la fenêtre.
     * Renvoie true si le contrôle qui a le focus se sert de cette touche : le support ne doit
     * pas s'en servir aussi (Tab qui quitte la page, Espace qui la fait défiler...).
     */
    keyDown(keys){
        const focus = this.#focused();
        // La réponse est calculée avant d'envoyer la touche : elle peut changer le focus.
        const used = this.#usesKey(keys);

        this.#readKeys(keys);
        const next = used ? null : this.#tabTarget(keys);
        if(next !== null){
            next.focus();
            return true;
        }
        if(focus !== null){
            focus.Input.Keyboard.keyDown();
        }
        return used;
    }

    /** Control se servirait-il de cette touche : le contrôle qui a le focus, ou Tab pour en changer ? Comme la réponse de keyDown, sans l'envoyer. */
    acceptsKey(keys){ return this.#usesKey(keys) || this.#tabTarget(keys) !== null; }

    /** keys : { key, keyCode, shift, ctrl, alt, meta, capslock }. */
    keyUp(keys){
        const focus = this.#focused();

        this.#readKeys(keys);
        if(focus !== null){
            focus.Input.Keyboard.keyUp();
        }
    }

    // === TEXTE ET PRESSE-PAPIERS VENUS DU SUPPORT ===
    // Ce que les touches seules ne donnent pas : les caractères composés par le support (accents à
    // touche morte, méthodes de saisie, émojis) et son presse-papiers.

    /** Un champ de texte a-t-il le focus ? Le support peut alors lui envoyer du texte et son presse-papiers. */
    acceptsText(){
        return this.#textTarget() !== null;
    }

    /** Du texte écrit par le support. Renvoie true si un champ de texte l'a reçu. */
    text(text){
        const target = this.#textTarget();
        if(target === null) return false;
        target.insertAtCursor(text);
        return true;
    }

    /** Le texte que le champ copie, à mettre dans le presse-papiers du support ; "" s'il n'y a rien à copier. */
    copy(){
        const target = this.#textTarget();
        if(target === null || typeof target.copy !== 'function') return "";
        const text = target.copy();
        return typeof text === 'string' ? text : "";
    }

    /** Comme copy, et le champ retire ce qu'il a copié. */
    cut(){
        const target = this.#textTarget();
        if(target === null || typeof target.cut !== 'function') return "";
        const text = target.cut();
        return typeof text === 'string' ? text : "";
    }

    /** Le texte du presse-papiers du support. Renvoie true si un champ de texte a le focus : le support ne doit pas le coller en plus. */
    paste(text){
        const target = this.#textTarget();
        if(target === null) return false;
        if(text !== "") target.paste(text);
        return true;
    }

    // === DÉPÔT DE FICHIERS OU DE TEXTE VENUS DU SUPPORT ===
    // Ils renvoient, comme pointerMove, le curseur à afficher ou null.

    // La cible est le contrôle sous la souris, ou son premier ancêtre qui accepte les dépôts (canDrop). Elle est
    // prévenue par ses crochets Drop.enter, over, leave et drop (dragdrop.js). Rien de tout cela pendant qu'un
    // contrôle de Control est lui-même glissé.

    /** Ce qui est glissé arrive au-dessus du support. */
    dropEnter(x, y){
        return this.dropOver(x, y);
    }
    /** Ce qui est glissé bouge au-dessus du support. */
    dropOver(x, y){
        const cursor = this.#move(x, y);
        if(this.#desktop.dragdrop.control === null){
            this.#desktop.dragDropManager.retarget();
            this.#desktop.dragDropManager.over();
        }
        return cursor;
    }
    /** Ce qui est glissé quitte le support, sans être déposé. */
    dropLeave(){
        if(this.#desktop.dragdrop.control === null) this.#desktop.dragDropManager.leaveTarget();
        return null;
    }
    /** Le dépôt. data : { text, files } lus par le support, ou null s'il n'a rien pu lire. */
    drop(x, y, data){
        const dnd = this.#desktop.dragdrop;
        const cursor = this.#move(x, y);
        if(dnd.control !== null) return cursor;
        this.#desktop.dragDropManager.retarget();
        if(data !== null){
            dnd.data.text = data.text;
            dnd.data.files = data.files;
        }
        this.#desktop.dragDropManager.dropData();
        return cursor;
    }

    // === IMAGE ===

    /**
     * Une image : effacer, mettre à jour, dessiner chaque fenêtre. Le support décide quand.
     * On parcourt une copie de la liste : une fenêtre peut se fermer pendant une mise à jour. Fermée ou
     * détruite, elle n'est plus dessinée.
     */
    frame(){
        const controls = this.#desktop.controls.slice();
        for(let i = 0; i < controls.length; i++){
            if(!this.#desktop.controls.includes(controls[i])) continue;
            // Le pinceau note l'image et ne la peint, à end(), que si elle diffère de la précédente.
            const paint = controls[i].Paint;
            paint.begin();
            try{
                paint.clear();
                controls[i].update();
                if(this.#desktop.controls.includes(controls[i])) controls[i].draw();
            } finally {
                paint.end();
            }
        }
    }

    // === INTERNE ===

    /** Le mouvement lui-même : survol, glisser-déposer, déplacement, redimensionnement, curseur. */
    #move(x, y){
        const mouse = this.#desktop.mouse;
        mouse.x = x;
        mouse.y = y;

        const mousehover = this.#desktop.mousehover;
        const transformation = this.#desktop.transformation;
        const controls = this.#desktop.controls;
        const dnd = this.#desktop.dragdrop;

        mousehover.candidate = null;
        for(let i = controls.length - 1; i >= 0; i--)
            if( controls[i].containsMouse() ){
                controls[i].Mouse.hover();
                break;
            }

        if( mousehover.control !== mousehover.candidate ){
            if( mousehover.control !== null ){
                mousehover.control.Mouse.leave();
            }
            if( mousehover.candidate !== null ){
                mousehover.candidate.Mouse.enter();
            }
            mousehover.control = mousehover.candidate;
        }

        if(dnd.control){ this.#desktop.dragDropManager.move(); }

        // Le contrôle déplacé ou redimensionné a été retiré de sa fenêtre : la transformation s'arrête.
        if(transformation.control !== null && transformation.control.form === null) this.#clear();
        if(transformation.control === null){
            transformation.left = false;
            transformation.right = false;
            transformation.top = false;
            transformation.bottom = false;

            if( mousehover.control !== null && mousehover.control.canResize ){
                const control = mousehover.control;
                const x = control.form.Inside.x + control.Absolute.x;
                const y = control.form.Inside.y + control.Absolute.y;
                const gripX = this.#grip(control.Size.width);
                const gripY = this.#grip(control.Size.height);
                if(mouse.x <= x + gripX)transformation.left = true;
                if(mouse.y <= y + gripY)transformation.top = true;
                if(mouse.x >= x + control.Size.width - gripX)transformation.right = true;
                if(mouse.y >= y + control.Size.height - gripY)transformation.bottom = true;
            }
        }
        else if( transformation.resize ){
            // Un redimensionnement est déjà en cours : on s'arrête là, sans toucher au curseur.
            if(transformation.lock)return null;
            transformation.lock = true;
            transformation.control.Resize.toMouse();
            transformation.lock = false;
        }
        else { transformation.control.Move.toMouse(); }

        // Le glisser va au contrôle saisi, même si la souris en sort ; rien si l'appui était hors de tout contrôle.
        if(mouse.middle && mouse.middleControl !== null)
            mouse.middleControl.Mouse.dragMiddle();

        // Hors de tout contrôle, le curseur appartient au support : on le lui rend une fois, puis on n'y touche plus.
        if(mousehover.control === null && transformation.control === null){
            const outside = this.#outside;
            this.#outside = true;
            return outside ? null : "";
        }
        this.#outside = false;

        let cursor = "default";
        if(transformation.control === null && mousehover.control && mousehover.control.canResize){
            const L = transformation.left, R = transformation.right, T = transformation.top, B = transformation.bottom;
            if((L && T) || (R && B)) cursor = "nwse-resize";
            else if((R && T) || (L && B)) cursor = "nesw-resize";
            else if(L || R) cursor = "ew-resize";
            else if(T || B) cursor = "ns-resize";
        }
        // Quand Control ne demande rien de particulier, le contrôle survolé peut choisir son curseur.
        if(cursor === "default" && transformation.control === null && mousehover.control && typeof mousehover.control.mouseCursor === 'function')
            cursor = mousehover.control.mouseCursor();
        return cursor;
    }

    /** L'épaisseur du bord à saisir. Au doigt, au plus un quart du contrôle : il reste de quoi le déplacer. */
    #grip(size){
        const { grip, touchGrip } = this.#desktop.transformation;
        return this.#touching ? Math.max(grip, Math.min(touchGrip, size / 4)) : grip;
    }

    /** Recopie dans desktop.modifiers la touche et les modificateurs d'un événement du clavier. */
    #readKeys(keys){
        const modifiers = this.#desktop.modifiers;
        modifiers.shift = keys.shift;
        modifiers.ctrl = keys.ctrl;
        modifiers.alt = keys.alt;
        modifiers.meta = keys.meta;
        modifiers.keyCode = keys.keyCode;
        if( keys.capslock != null ) modifiers.capslock = keys.capslock;
        modifiers.key = keys.key;
        modifiers.repeat = keys.repeat === true;
        // Le raccourci en texte (« Ctrl+Shift+a ») : une touche qui est elle-même un modificateur n'y est pas répétée.
        const parts = [];
        if(modifiers.ctrl) parts.push('Ctrl');
        if(modifiers.shift) parts.push('Shift');
        if(modifiers.alt) parts.push('Alt');
        if(modifiers.meta) parts.push('Meta');
        if(keys.key && keys.key.length > 0 && !['Shift', 'Control', 'Alt', 'AltGraph', 'Meta'].includes(keys.key)) parts.push(keys.key);
        modifiers.shortcut = parts.join('+');
    }

    /** Le contrôle à qui vont les touches : celui qui a le focus, ou null s'il n'y en a pas ou s'il est désactivé. */
    #focused(){
        const focus = this.#desktop.focus;
        return focus === null || focus === undefined || focus.usable === false ? null : focus;
    }

    /** Le champ de texte qui a le focus, ou null. */
    #textTarget(){
        const focus = this.#focused();
        if(focus === null) return null;
        return typeof focus.insertAtCursor === 'function' && typeof focus.paste === 'function' ? focus : null;
    }

    /**
     * Le contrôle qui a le focus se sert-il de cette touche ? Il le dit par Keyboard.accepts ; un champ de texte,
     * par acceptsKey ; sinon, les touches d'un champ de texte.
     */
    #usesKey(keys){
        const target = this.#textTarget();
        if(target === null){
            const focus = this.#focused();
            return focus !== null && focus.Input.Keyboard.accepts(keys) === true;
        }
        if(typeof target.acceptsKey === 'function') return target.acceptsKey(keys) === true;
        const key = keys.key;
        if(typeof key !== 'string' || key.length === 0) return false;
        if((keys.ctrl || keys.meta) && !keys.alt)
            return ['a', 'z', 'y'].includes(key.toLowerCase()) || ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Backspace', 'Delete'].includes(key);
        if(keys.alt && !keys.ctrl) return false;
        return [...key].length === 1
            || ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', 'Backspace', 'Delete', 'Enter', 'Tab'].includes(key);
    }

    /**
     * Le contrôle où mène Tab (ou Maj+Tab), ou null si la touche n'est pas celle-là, si rien n'a le focus, ou si la
     * fenêtre n'a pas d'autre contrôle où s'arrêter. Après le dernier vient le premier.
     */
    #tabTarget(keys){
        const focus = this.#desktop.focus;
        if(keys.key !== 'Tab' || keys.ctrl || keys.alt || keys.meta) return null;
        if(focus === null || focus === undefined || !focus.form) return null;
        const stops = focus.form.Lineage.tabStops();
        const index = stops.indexOf(focus);
        const last = stops.length - 1;
        let next;
        if(keys.shift) next = index <= 0 ? last : index - 1;
        else next = index === last ? 0 : index + 1;
        return last < 0 || next === index ? null : stops[next];
    }

    /**
     * Relâche les boutons que Control croit enfoncés alors qu'ils ne le sont plus.
     * Le support n'envoie pas le relâchement s'il a perdu le focus pendant
     * l'appui (Alt+Tab, boîte de dialogue...) : sans cela, la fenêtre déplacée
     * ou la carte saisie continueraient de suivre la souris.
     * buttons : l'état réel (1 gauche, 2 droit, 4 milieu). Le relâchement passe par pointerUp, comme un vrai.
     */
    #releaseLost(buttons){
        const mouse = this.#desktop.mouse;
        // Un relâchement rattrapé n'est pas un clic : on ne sait ni où ni quand il a eu lieu.
        if(mouse.left && (buttons & 1) === 0){ mouse.leftControl = null; this.pointerUp('left'); }
        if(mouse.right && (buttons & 2) === 0) this.pointerUp('right');
        if(mouse.middle && (buttons & 4) === 0) this.pointerUp('middle');
    }

    /**
     * Le bouton gauche est lâché sans que ce soit un clic ni un dépôt. Un contrôle saisi pour un glisser-déposer
     * n'a pas encore reçu leftDown : il ne reçoit rien. Les autres l'ont reçu : leftUp le termine.
     */
    #abandonLeft(){
        const dnd = this.#desktop.dragdrop;
        if(!this.#desktop.mouse.left) return;
        this.#desktop.mouse.leftControl = null;
        if(dnd.control === null){ this.pointerUp('left'); return; }
        this.#desktop.mouse.left = false;
        if(dnd.dragging && dnd.control.form !== null) this.#desktop.dragDropManager.restore();
        else this.#desktop.dragDropManager.reset();
    }

    #downLeft(){
        const mousehover = this.#desktop.mousehover;
        this.#desktop.mouse.leftControl = mousehover.control;
        if( mousehover.control !== null){
            mousehover.control.focus();
            if(mousehover.control.canDrag){
                this.#desktop.dragDropManager.start();
            } else {
                mousehover.control.Mouse.leftDown();
            }
        } else {
            // Un appui hors de tout contrôle : plus aucun contrôle n'a le focus, et les touches ne vont plus à personne.
            this.#desktop.focus = null;
        }
    }

    #upLeft(){
        const dnd = this.#desktop.dragdrop;
        const mousehover = this.#desktop.mousehover;
        const mouse = this.#desktop.mouse;
        const pressed = mouse.leftControl;

        if(dnd.armed && !dnd.dragging && dnd.control){
            const control = dnd.control;
            control.Mouse.leftDown();
            control.Mouse.leftUp();
            this.#desktop.dragDropManager.reset();
            this.#click(pressed, control);
        }
        else if(dnd.dragging && dnd.control){
            this.#desktop.dragDropManager.dropControl();
        }
        else if(mousehover.control !== null){
            const control = mousehover.control;
            control.Mouse.leftUp();
            this.#click(pressed, control);
        }
        mouse.leftControl = null;
    }

    /** Le bouton gauche est relâché sur released : un clic s'il avait été appuyé sur lui, et que leftUp ne l'a pas retiré. */
    #click(pressed, released){
        this.#desktop.mouse.leftControl = null;
        if(pressed !== null && pressed === released && released.desktop === this.#desktop) released.Mouse.click();
    }

    #downRight(){
        const mousehover = this.#desktop.mousehover;
        if( mousehover.control !== null){
            mousehover.control.focus();
            mousehover.control.Transformation.start();
            mousehover.control.Mouse.rightDown();
        } else {
            this.#desktop.focus = null;
        }
    }

    #upRight(){
        const mousehover = this.#desktop.mousehover;

        if( mousehover.control !== null){
            mousehover.control.Mouse.rightUp();
        }
        this.#clear();
    }

    #downMiddle(){
        const mousehover = this.#desktop.mousehover;
        this.#desktop.mouse.middleControl = mousehover.control;
        if( mousehover.control !== null){
            mousehover.control.focus();
            mousehover.control.Mouse.middleDown();
        }
    }

    #upMiddle(){
        const control = this.#desktop.mouse.middleControl;
        this.#desktop.mouse.middleControl = null;
        if( control !== null){
            control.Mouse.middleUp();
        }
    }

    #clear(){
        const transformation = this.#desktop.transformation;
        transformation.control = null;
        transformation.resize = false;
        transformation.lock = false;
        transformation.grabX = 0;
        transformation.grabY = 0;
    }
}
