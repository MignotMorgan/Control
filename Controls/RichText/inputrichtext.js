import { Mouse, Keyboard } from '../../input.js';

/** The mouse of a ControlRichText: click, Shift+click, drag, double and triple click, wheel. */
export class MouseRichText extends Mouse {
    leftDown(){
        super.leftDown();
        this.control.mouseDown();
    }
    leftUp(){
        super.leftUp();
        this.control.mouseUp();
    }
    /** During a drag, extends the selection up to the mouse. */
    hover(){
        super.hover();
        this.control.mouseDrag();
    }
    wheel(deltaX, deltaY){
        return this.control.wheelScroll(deltaY);
    }
}

/**
 * The keyboard of a ControlRichText: shortcuts, moves, deletions, then typing.
 * When read-only, only moves, selecting and copying work.
 */
export class KeyboardRichText extends Keyboard {
    keyDown(){
        super.keyDown();
        const control = this.control;
        const modifiers = this.control.desktop.modifiers;
        const key = modifiers.key;
        if(typeof key !== 'string' || key.length === 0) return;

        const shift = modifiers.shift;
        // Ctrl+Alt is AltGr on a Windows keyboard: it types characters (@, €), it is not a shortcut.
        const command = (modifiers.ctrl || modifiers.meta) && !modifiers.alt;
        // Alt alone: the key is a shortcut of the host (Alt+Left: the previous page), not for the field.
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
                if(command || modifiers.alt || !control.acceptsTab) return;
                // In a list, Tab changes the indent; elsewhere, it inserts tabText.
                if(control.currentParagraphStyle().list !== 'none'){ if(shift) control.outdent(); else control.indent(); }
                else if(!shift) control.insertAtCursor(control.tabText);
                return;
        }

        // A character: the key itself. Alt alone and shortcuts type nothing.
        const altGr = modifiers.ctrl && modifiers.alt;
        if(!command && (!modifiers.alt || altGr) && [...key].length === 1) control.insertAtCursor(key);
    }
}
