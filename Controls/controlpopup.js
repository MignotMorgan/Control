import { Form, FactoryForm } from '../form.js';

/**
 * ControlPopup: a small window that opens over everything, at a point of the page: a menu, the list of a
 * drop-down list. It can go past the window that opens it. A press elsewhere closes it and goes no further;
 * so does the loss of the focus of the host. Only one is open at a time.
 *   - show(x, y, width, height): opens it there, moved if needed to stay in the area given by the host.
 *   - close()      : closes it; the focus goes back where it was, if nobody took it meanwhile.
 *   - shown (read-only), onHide(): to override; called once it is closed.
 * Create it with new FactoryPopup(desktop).create(): it is created closed, with a line for border.
 * Put controls in it as in any window, and give the focus to one of them after show().
 */
export class ControlPopup extends Form {
    #previous = null; // the control that had the focus before it opened
    /** To override. */
    onHide(){}
    get shown(){ return this.desktop.popup === this; }

    show(x, y, width, height){
        const desktop = this.desktop;
        // Kept in what the host shows, when it tells.
        const area = desktop.area();
        if(area !== null){
            x = Math.max(area.x, Math.min(x, area.x + area.width - width));
            y = Math.max(area.y, Math.min(y, area.y + area.height - height));
        }
        if(desktop.popup !== null && desktop.popup !== this) desktop.popup.close();
        if(!this.shown) this.#previous = desktop.focus;
        this.move.to(x, y);
        this.resize.to(width, height);
        this.open();
        this.toFront();
        desktop.popup = this;
    }
    onClosed(){
        const desktop = this.desktop;
        const previous = this.#previous;
        this.#previous = null;
        if(desktop.popup === this) desktop.popup = null;
        // The focus goes back where it was, if that control is still shown.
        if(desktop.focus === null && previous !== null && previous.form !== null && desktop.controls.includes(previous.form)) desktop.focus = previous;
        this.notify('hide');
    }
}

export class FactoryPopup extends FactoryForm {
    /** Created closed, with a line for border; show() places and sizes it. */
    create(){
        const control = super.create(0, 0, 120, 10, 1);
        control.close();
        return control;
    }
    createControl(){ return new ControlPopup(this.desktop); }
}
