import { Core } from '../../core.js';
import { Mouse, Keyboard } from '../../input.js';

/** La souris d'un ControlRichText : clic, Maj+clic, glisser, double et triple clic, molette. */
export class MouseRichText extends Mouse {
    constructor(control){
        super(control);
    }
    clickLeft(){
        super.clickLeft();
        this.control.mouseDown();
    }
    clickLeftUp(){
        super.clickLeftUp();
        this.control.mouseUp();
    }
    /** Pendant un glisser, étend la sélection jusqu'à la souris. */
    hover(){
        super.hover();
        this.control.mouseDrag();
    }
    wheel(deltaX, deltaY){
        return this.control.wheelScroll(deltaY);
    }
}

/**
 * Le clavier d'un ControlRichText : raccourcis, déplacements, suppressions, puis saisie.
 * En lecture seule, seuls les déplacements, la sélection et la copie agissent.
 */
export class KeyboardRichText extends Keyboard {
    constructor(control){
        super(control);
    }
    keyDown(){
        super.keyDown();
        const control = this.control;
        const modifiers = Core.modifiers;
        const key = modifiers.key;
        if(typeof key !== 'string' || key.length === 0) return;

        const shift = modifiers.shift;
        // Ctrl+Alt est AltGr sur un clavier Windows : il tape des caractères (@, €), ce n'est pas un raccourci.
        const command = (modifiers.ctrl || modifiers.meta) && !modifiers.alt;
        // Alt seul : la touche est un raccourci du support (Alt+flèche gauche : la page précédente), pas pour le champ.
        if(modifiers.alt && !modifiers.ctrl) return;

        if(command){
            switch(key.toLowerCase()){
                case 'a': control.selectAll(); return;
                case 'c': control.copy(); return;
                case 'insert': control.copy(); return;
                case 'x': control.cut(); return;
                case 'v': control.paste(); return;
                case 'z': if(shift) control.redo(); else control.undo(); return;
                case 'y': control.redo(); return;
                case 'b': control.toggleBold(); return;
                case 'i': control.toggleItalic(); return;
                case 'u': control.toggleUnderline(); return;
            }
        }

        switch(key){
            case 'ArrowLeft': control.moveColumn(-1, shift, command); return;
            case 'ArrowRight': control.moveColumn(1, shift, command); return;
            case 'ArrowUp': control.moveLine(-1, shift); return;
            case 'ArrowDown': control.moveLine(1, shift); return;
            case 'PageUp': control.movePage(-1, shift); return;
            case 'PageDown': control.movePage(1, shift); return;
            case 'Home': control.moveHome(shift, command); return;
            case 'End': control.moveEnd(shift, command); return;
            case 'Escape': control.select(control.position); return;
            case 'Backspace': control.deleteAtCursor(false, command); return;
            case 'Delete':
                if(shift && !command) control.cut();
                else control.deleteAtCursor(true, command);
                return;
            case 'Insert': if(shift) control.paste(); return;
            case 'Enter': control.insertParagraph(); return;
            case 'Tab':
                if(command || modifiers.alt) return;
                // Dans une liste, Tab change le retrait ; ailleurs, il insère tabText.
                if(control.currentParagraphStyle().list !== 'none'){ if(shift) control.outdent(); else control.indent(); }
                else if(!shift) control.insertAtCursor(control.tabText);
                return;
        }

        // Un caractère : la touche elle-même. Alt seul et les raccourcis ne tapent rien.
        const altGr = modifiers.ctrl && modifiers.alt;
        if(!command && (!modifiers.alt || altGr) && [...key].length === 1) control.insertAtCursor(key);
    }
}
