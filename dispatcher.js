import { Core } from './core.js';
import { DragDropManager } from './dragdropmanager.js';

/**
 * Le répartiteur : ce que Control fait d'une souris, d'un clavier et d'une image.
 *
 * Il ne connaît aucun navigateur. runtime.js (l'adaptateur) écoute le support,
 * traduit chaque événement en un appel ci-dessous, et applique la réponse
 * (annuler l'effet du navigateur, changer le curseur). Un autre support
 * (mobile, application) n'a qu'à fournir son propre adaptateur.
 *
 * Conventions de Control :
 *   - x, y : position en coordonnées de page (l'adaptateur ajoute le défilement) ;
 *   - button : 'left', 'middle', 'right', ou 'other' pour tout autre bouton ;
 *   - buttons : les boutons tenus, 1 gauche + 2 droit + 4 milieu, ou null si le support ne le dit pas.
 *
 * Un « champ de texte » est le contrôle qui a le focus, s'il a les méthodes insertAtCursor(text) et
 * paste(text). Deux méthodes facultatives sont lues si le contrôle les a :
 *   - acceptsKey(keys) sur le champ de texte : true s'il se sert de la touche ;
 *   - mouseCursor() sur le contrôle survolé : le curseur à afficher ('text', 'default'...).
 */
export class Dispatcher {

    // === SOURIS ===

    /**
     * La souris bouge. On rattrape d'abord un relâchement perdu, puis on met à
     * jour le survol, le déplacement ou le redimensionnement en cours.
     * Renvoie le curseur à afficher, ou null s'il ne faut pas le changer.
     */
    pointerMove(x, y, buttons){
        if(buttons !== null) this.#releaseLost(buttons);
        return this.#move(x, y);
    }

    /**
     * Un bouton est enfoncé. La position est celle du dernier mouvement.
     * Renvoie true s'il faut annuler l'effet du support (le défilement
     * automatique du bouton du milieu, dans un navigateur).
     */
    pointerDown(button){
        const mouse = Core.mouse;
        mouse.down = Date.now();
        if (button === 'left') mouse.left = true;
        if (button === 'middle') mouse.middle = true;
        if (button === 'right') mouse.right = true;

        if (button === 'middle'){
            this.#downMiddle();
            return true;
        }
        // Un autre bouton ('other') est traité comme le gauche, sans être retenu comme enfoncé.
        if (button === 'right') this.#downRight();
        else this.#downLeft();
        return false;
    }

    /** Un bouton est relâché. */
    pointerUp(button){
        const mouse = Core.mouse;
        mouse.up = Date.now();
        mouse.time = mouse.up - mouse.down;
        if (button === 'left') mouse.left = false;
        if (button === 'middle') mouse.middle = false;
        if (button === 'right') mouse.right = false;

        if (button === 'middle'){ this.#upMiddle(); return; }
        if (button === 'right') this.#upRight();
        else this.#upLeft();
    }

    /**
     * La molette, déjà ramenée à un déplacement (dx, dy). Elle va au contrôle
     * survolé, et à personne hors de tout contrôle : la page défile alors.
     * Renvoie true si le contrôle s'en est servi : la page ne doit pas défiler.
     */
    wheel(dx, dy){
        const target = Core.mousehover.control;
        if(target && target.Input && target.Input.Mouse && typeof target.Input.Mouse.wheel === 'function')
            return target.Input.Mouse.wheel(dx, dy) === true;
        return false;
    }

    /** Le support perd le focus : plus aucun relâchement n'arrivera, on relâche tous les boutons. */
    blur(){
        this.#releaseLost(0);
    }

    // === CLAVIER ===

    /**
     * keys : { key, keyCode, shift, ctrl, alt, meta }.
     * Renvoie true si un champ de texte a le focus et se sert de cette touche : le support ne doit
     * pas s'en servir aussi (Tab qui quitte la page, Espace qui la fait défiler...).
     */
    keyDown(keys){
        const modifiers = Core.modifiers;
        const focus = Core.focus;
        // La réponse est calculée avant d'envoyer la touche : elle peut changer le focus.
        const used = this.#usesKey(keys);

        modifiers.shift = keys.shift;
        modifiers.ctrl = keys.ctrl;
        modifiers.alt = keys.alt;
        modifiers.meta = keys.meta;
        modifiers.keyCode = keys.keyCode;
        if(keys.key === 'CapsLock') modifiers.capslock = !modifiers.capslock;
        modifiers.key = keys.key;
        const parts = [];
        if(modifiers.ctrl) parts.push('Ctrl');
        if(modifiers.shift) parts.push('Shift');
        if(modifiers.alt) parts.push('Alt');
        if(modifiers.meta) parts.push('Meta');
        if(keys.key && keys.key.length > 0) parts.push(keys.key);
        modifiers.shortcut = parts.join('+');

        if(focus !== null){
            focus.Input.Keyboard.keyDown();
        }
        return used;
    }

    /** keys : { key, keyCode, shift, ctrl, alt, meta }. */
    keyUp(keys){
        const modifiers = Core.modifiers;
        const focus = Core.focus;

        modifiers.shift = keys.shift;
        modifiers.ctrl = keys.ctrl;
        modifiers.alt = keys.alt;
        modifiers.meta = keys.meta;
        modifiers.keyCode = keys.keyCode;
        modifiers.key = keys.key;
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

    dropEnter(x, y){
        const cursor = this.#move(x, y);
        DragDropManager.dragenter();
        return cursor;
    }
    dropOver(x, y){
        const cursor = this.#move(x, y);
        DragDropManager.dragover();
        return cursor;
    }
    dropLeave(x, y){
        const cursor = this.#move(x, y);
        DragDropManager.dragleave();
        return cursor;
    }
    /** data : { text, files } lus par le support, ou null s'il n'a rien pu lire. */
    drop(x, y, data){
        const dnd = Core.dragdrop;
        const cursor = this.#move(x, y);
        if(data !== null){
            dnd.data.text = data.text;
            dnd.data.files = data.files;
        }
        DragDropManager.drop();
        return cursor;
    }

    // === IMAGE ===

    /**
     * Une image : effacer, mettre à jour, dessiner chaque fenêtre. Le support décide quand.
     * On parcourt une copie de la liste : une fenêtre peut se fermer pendant sa mise à jour.
     */
    frame(){
        const controls = Core.controls.slice();
        for(let i = 0; i < controls.length; i++){
            controls[i].Paint.clear();
            controls[i].update();
            controls[i].onDraw();
        }
    }

    // === INTERNE ===

    /** Le mouvement lui-même : survol, glisser-déposer, déplacement, redimensionnement, curseur. */
    #move(x, y){
        const mouse = Core.mouse;
        mouse.x = x;
        mouse.y = y;

        const mousehover = Core.mousehover;
        const transformation = Core.transformation;
        const controls = Core.controls;
        const dnd = Core.dragdrop;

        mousehover.selected = null;
        for(let i = controls.length - 1; i >= 0; i--)
            if( controls[i].containMouse() ){
                controls[i].Mouse.hover();
                break;
            }

        if( mousehover.control !== mousehover.selected ){
            if( mousehover.control !== null ){
                mousehover.control.Mouse.leave();
            }
            if( mousehover.selected !== null ){
                mousehover.selected.Mouse.enter();
            }
            mousehover.control = mousehover.selected;
        }

        if(dnd.control){ DragDropManager.move(); }

        // Le contrôle déplacé ou redimensionné a été retiré de sa fenêtre : la transformation s'arrête.
        if(transformation.control !== null && transformation.control.form === null) this.#clear();
        if(transformation.control === null){
            transformation.left = false;
            transformation.right = false;
            transformation.top = false;
            transformation.bottom = false;

            if( mousehover.control !== null && mousehover.control.canResize ){
                if(mouse.x <= mousehover.control.form.Inside.x + mousehover.control.Absolute.x + transformation.border)transformation.left = true;
                if(mouse.y <= mousehover.control.form.Inside.y + mousehover.control.Absolute.y + transformation.border)transformation.top = true;
                if(mouse.x >= mousehover.control.form.Inside.x + mousehover.control.Absolute.x + mousehover.control.Size.width - transformation.border)transformation.right = true;
                if(mouse.y >= mousehover.control.form.Inside.y + mousehover.control.Absolute.y + mousehover.control.Size.height - transformation.border)transformation.bottom = true;
            }
        }
        else if( transformation.resize ){
            // Un redimensionnement est déjà en cours : on s'arrête là, sans toucher au curseur.
            if(transformation.lock)return null;
            transformation.lock = true;
            transformation.control.Resize.on();
            transformation.lock = false;
        }
        else { transformation.control.Move.on(); }

        // Le glisser va au contrôle saisi, même si la souris en sort ; rien si l'appui était hors de tout contrôle.
        if(mouse.middle && mouse.middleControl !== null)
            mouse.middleControl.Mouse.dragMiddle();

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

    /** Le champ de texte qui a le focus, ou null. */
    #textTarget(){
        const focus = Core.focus;
        if(focus === null || focus === undefined) return null;
        return typeof focus.insertAtCursor === 'function' && typeof focus.paste === 'function' ? focus : null;
    }

    /** Le champ de texte se sert-il de cette touche ? Il le dit par acceptsKey ; sinon, les touches d'un champ de texte. */
    #usesKey(keys){
        const target = this.#textTarget();
        if(target === null) return false;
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
     * Relâche les boutons que Control croit enfoncés alors qu'ils ne le sont plus.
     * Le support n'envoie pas le relâchement s'il a perdu le focus pendant
     * l'appui (Alt+Tab, boîte de dialogue...) : sans cela, la fenêtre déplacée
     * ou la carte saisie continueraient de suivre la souris.
     * buttons : l'état réel (1 gauche, 2 droit, 4 milieu). Le relâchement passe par pointerUp, comme un vrai.
     */
    #releaseLost(buttons){
        const mouse = Core.mouse;
        if(mouse.left && (buttons & 1) === 0) this.pointerUp('left');
        if(mouse.right && (buttons & 2) === 0) this.pointerUp('right');
        if(mouse.middle && (buttons & 4) === 0) this.pointerUp('middle');
    }

    #downLeft(){
        const mousehover = Core.mousehover;
        if( mousehover.control !== null){
            mousehover.control.onFocus();
            if(mousehover.control.canDrag){
                DragDropManager.start();
            } else {
                mousehover.control.Mouse.clickLeft();
            }
        } else {
            // Un appui hors de tout contrôle : plus aucun contrôle n'a le focus, et les touches ne vont plus à personne.
            Core.focus = null;
        }
    }

    #upLeft(){
        const dnd = Core.dragdrop;
        const transformation = Core.transformation;
        const mousehover = Core.mousehover;
        transformation.control = null;
        transformation.resize = false;

        if(dnd.armed && !dnd.active && dnd.control){
            dnd.control.Mouse.clickLeft();
            dnd.control.Mouse.clickLeftUp();
            DragDropManager.reset();
        }
        else if(dnd.active && dnd.control){
            DragDropManager.dropControl();
        }
        else if(mousehover.control !== null){
            mousehover.control.Mouse.clickLeftUp();
        }
    }

    #downRight(){
        const mousehover = Core.mousehover;
        if( mousehover.control !== null){
            mousehover.control.onFocus();
            mousehover.control.Transformation.on();
            mousehover.control.Mouse.clickRight();
        } else {
            Core.focus = null;
        }
    }

    #upRight(){
        const mouse = Core.mouse;
        const mousehover = Core.mousehover;

        if( mousehover.control !== null){
            mousehover.control.Mouse.clickRightUp();
        }
        this.#clear();
    }

    #downMiddle(){
        const mousehover = Core.mousehover;
        Core.mouse.middleControl = mousehover.control;
        if( mousehover.control !== null){
            mousehover.control.onFocus();
            mousehover.control.Mouse.clickMiddle();
        }
    }

    #upMiddle(){
        const control = Core.mouse.middleControl;
        Core.mouse.middleControl = null;
        if( control !== null){
            control.Mouse.clickMiddleUp();
        }
    }

    #clear(){
        const transformation = Core.transformation;
        transformation.control = null;
        transformation.resize = false;
        transformation.lock = false;
    }
}
