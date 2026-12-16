import { ThemeImages } from './theme.js';

/** How an image is placed in a rectangle (drawBackgroundImage). */
export const IMAGE_MODES = ['contain', 'cover', 'stretch', 'none'];
/** This way of placing an image, if it is one; an error otherwise. */
export function imageMode(value){
    if(!IMAGE_MODES.includes(value)) throw new TypeError('imageMode must be ' + IMAGE_MODES.map(mode => '"' + mode + '"').join(', ').replace(/, ([^,]*)$/, ' or $1'));
    return value;
}

/**
 * The lines of a text that fit this width, cut between two words: its own line breaks are kept, and the spaces
 * where it is cut are dropped. A word wider than the width is alone on its line, and is not cut. measure(line)
 * gives the width of a line.
 */
export function wrapLines(text, width, measure){
    const lines = [];
    for(const paragraph of String(text).split('\n')){
        let line = null;
        for(const word of paragraph.split(' ')){
            if(line === null) line = word;
            else if(measure(line + ' ' + word) <= width) line += ' ' + word;
            else { lines.push(line); line = word; }
        }
        lines.push(line);
    }
    return lines;
}

export class Draw {
    #paint;
    #clip;
    #control;
    constructor(control){
        this.#control = control;
        this.#paint = null;
        this.#clip = false;
        this.theme = null;
    }
    get control(){ return this.#control; }
    get clip(){ return this.#clip; }
    set clip(value){ this.#clip = value; }

    get paint(){
        if(this.#paint !== null) return this.#paint;
        const control = this.control;
        const form = control && control.form;
        if(form && form.paint !== null) return form.paint;
        if (control && control.parent && control.parent.paint !== null) return control.parent.paint;
        return null;
    }
    set paint(value){ this.#paint = value; }    
    execute(){
        const dnd = this.control.desktop.dragdrop;
        // Tinted only while being dragged: a press without a move changes nothing.
        if(dnd.dragging && dnd.moves && dnd.control === this.control){
            this.drawDrag();
        }else{
            this.draw();
        }
    }
    drawChildren(){
        const control = this.control;
        const children = control.children;
        const dnd = this.control.desktop.dragdrop;

        // The dragged control is not drawn here: its window draws it last, over everything (DrawForm).
        for(let i = 0; i < children.length; i++)
            if ( children[i].visible && !(dnd.dragging && dnd.moves && dnd.control === children[i]) )
                children[i].drawing.execute();
    }
    draw(){
        this.drawBackground();
        this.drawBorder();
        this.drawInside();
    }
    /** The resize handles, then the children, clipped to the frame if clip is set. */
    drawInside(){
        const control = this.control;
        const paint = this.paint;
        const mousehover = this.control.desktop.mousehover;
        const transformation = this.control.desktop.transformation;
        const rect = control.rectangle.rectangleBackground();
        // The handles of the right button: only while the desktop is edited.
        if ( control.canResize && control.desktop.editing && ( mousehover.control === control || transformation.control === control))
            this.drawResize();

        if(this.#clip){
            paint.clipRectangle(rect.x, rect.y, rect.width, rect.height, () => { this.drawChildren(); });
        }else{
            this.drawChildren();
        }
    }
    drawDrag(){
        const control = this.control;
        const paint = this.paint;
        const theme = this.theme.drag;
        paint.withAlpha(theme.alpha, () => {
            this.draw();
            paint.fillRectangle(control.absolute.x, control.absolute.y, control.size.width, control.size.height, theme.color);
        });
    }
    drawBackground(){
        const control = this.control;
        const paint = this.paint;
        const rect = control.rectangle.rectangleBackground();
        const theme = this.theme.background;

        paint.fillRectangle(rect.x, rect.y, rect.width, rect.height, theme.color);
        if(theme.image.url !== ""){
            this.drawBackgroundImage( rect.x, rect.y, rect.width, rect.height, ThemeImages.get(theme.image.url), theme.image.mode);
        }
        if (theme.rectangle.lineWidth > 0){
            paint.strokeRectangleStyled(rect.x, rect.y, rect.width, rect.height, { color: theme.rectangle.color, lineWidth: theme.rectangle.lineWidth });
        }
    }
    /**
     * Draws the image of this address in the rectangle, placed as mode says. Returns false, and draws nothing, if
     * there is no address or while the image is not loaded.
     */
    drawImageAt(url, x, y, w, h, mode = 'contain'){
        if(typeof url !== 'string' || url === '' || w <= 0 || h <= 0) return false;
        const image = ThemeImages.get(url);
        if(!(image.naturalWidth || image.width) || !(image.naturalHeight || image.height)) return false;
        this.drawBackgroundImage(x, y, w, h, image, mode);
        return true;
    }
    drawBackgroundImage(x, y, w, h, image, mode = 'stretch'){
        const paint = this.paint;
        const imgW = image.naturalWidth || image.width;
        const imgH = image.naturalHeight || image.height;
        if(!imgW || !imgH) return;
        if(mode === 'stretch'){
            paint.drawImage(image, x, y, w, h);
            return;
        }
        // none and cover may go past the frame: the image is clipped to it, otherwise it would cover the neighbours.
        if(mode === 'none'){
            paint.clipRectangle(x, y, w, h, () => { paint.drawImage(image, x, y, imgW, imgH); });
            return;
        }
        const ratioImage = imgW / imgH;
        const ratioRect = w / h;
        let dw, dh, dx, dy;
        if(mode === 'cover'){
            if(ratioImage > ratioRect){ dh = h; dw = dh * ratioImage; } else { dw = w; dh = dw / ratioImage; }
        } else {
            if(ratioImage > ratioRect){ dw = w; dh = dw / ratioImage; } else { dh = h; dw = dh * ratioImage; }
        }
        dx = x + (w - dw) / 2;
        dy = y + (h - dh) / 2;
        if(mode === 'cover') paint.clipRectangle(x, y, w, h, () => { paint.drawImage(image, dx, dy, dw, dh); });
        else paint.drawImage(image, dx, dy, dw, dh);
    }
    drawBorder(){
        const control = this.control;
        const paint = this.paint;
        const border = control.border;
        const x = control.absolute.x;
        const y = control.absolute.y;   
        const width = control.size.width;
        const height = control.size.height;
        const theme = this.theme.background;
        paint.fillRectangle(x, y, width, border.top, theme.border.color);
        paint.fillRectangle(x, y, border.left, height, theme.border.color);
        paint.fillRectangle(x+width-border.right, y, border.right, height, theme.border.color);
        paint.fillRectangle(x, y+height-border.bottom, width, border.bottom, theme.border.color);
        if(theme.border.rectangle.lineWidth > 0)
            paint.strokeRectangle(x, y, width, height, theme.border.rectangle.color, theme.border.rectangle.lineWidth);
    }
    drawResize(){
        const control = this.control;
        const paint = this.paint;
        const x = control.absolute.x;
        const y = control.absolute.y;
        const width = control.size.width;
        const height = control.size.height;

        const hs = 8;
        const half = Math.floor(hs/2);
        const left = x;
        const right = x + width;
        const top = y;
        const bottom = y + height;
        const cx = x + Math.floor(width/2);
        const cy = y + Math.floor(height/2);
        const handles = [
            [left, top],           // TL
            [cx, top],             // T
            [right, top],          // TR
            [right, cy],           // R
            [right, bottom],       // BR
            [cx, bottom],          // B
            [left, bottom],        // BL
            [left, cy]             // L
        ];

        paint.withAlpha(0.9, ()=>{
            for(let i=0;i<handles.length;i++){
                const hx = handles[i][0] - half;
                const hy = handles[i][1] - half;
                paint.fillRectangle(hx, hy, hs, hs, "#ffffff");
                paint.strokeRectangle(hx, hy, hs, hs, "#2979ff");
            }
        });
    }
    // === Helpers for the flat drawings, with the colours of Theme.control ===

    /** A filled rectangle, outlined with Theme.control.rectangle. */
    drawPanel(x, y, width, height, color){
        const line = this.theme.control.rectangle;
        this.paint.fillRectangle(x, y, width, height, color);
        // The line is drawn inside, so as not to spill over the neighbours.
        if(line.lineWidth > 0)
            this.paint.strokeRectangle(x + line.lineWidth / 2, y + line.lineWidth / 2, width - line.lineWidth, height - line.lineWidth, line.color, line.lineWidth);
    }
    /** The tint of Theme.control.hover or pressed, over this rectangle. */
    drawTint(x, y, width, height, pressed = false){
        const tint = pressed ? this.theme.control.pressed : this.theme.control.hover;
        this.paint.withAlpha(tint.alpha, () => { this.paint.fillRectangle(x, y, width, height, tint.color); });
    }
    /**
     * Writes text in the rectangle, which clips it, in the font of the theme. align: 'left', 'center' or 'right';
     * it is centred vertically. A text on several lines keeps its line breaks. With wrap, it also goes to the next
     * line between two words to fit the width (wrapLines); if the lines are higher than the rectangle, the first
     * ones are shown. Without wrap, it never goes to the next line by itself.
     */
    drawLabel(text, x, y, width, height, align = 'left', color = this.theme.text.font.color, wrap = false){
        if(width <= 0 || height <= 0 || String(text) === '') return;
        const paint = this.paint;
        const { family, size, style } = this.theme.text.font;
        const font = { family, size, style, color };
        const lines = wrap ? wrapLines(text, width, line => paint.measureText(line, font).width) : String(text).split('\n');
        const lineHeight = Math.round(size * 1.2);
        const centred = y + (height - lines.length * lineHeight) / 2;
        const top = wrap ? Math.max(y, centred) : centred;
        paint.clipRectangle(x, y, width, height, () => {
            for(let i = 0; i < lines.length; i++){
                const free = align === 'left' ? 0 : width - paint.measureText(lines[i], font).width;
                const left = align === 'center' ? free / 2 : free;
                paint.drawText(Math.round(x + left), Math.round(top + i * lineHeight + lineHeight / 2 + size * 0.35), lines[i], font);
            }
        });
    }
    /** Gives this control a shared theme. If it has its own theme, its changes stay, laid on top of this one. */
    setTheme(theme){
        if(theme.customized) throw new Error('Draw.setTheme(theme): this theme belongs to another control');
        if(this.theme.customized) this.theme.setBase(theme);
        else this.theme = theme;
    }
    /**
     * The theme of this control alone: on the first call, a blank theme laid on the shared one.
     * Changing it only changes this control.
     */
    customTheme(){
        if(this.theme.customized){ return this.theme; }
        this.theme = this.theme.derive();
        this.theme.customized = true;
        return this.theme;
    }

}

/**
 * The flat drawing of the basic controls, with the colours of Theme.control: faded when the control is disabled,
 * outlined when it has the focus. For a new control, extend it and override drawFace() and drawContent().
 */
export class DrawFlat extends Draw {
    draw(){
        const control = this.control;
        const theme = this.theme.control;
        const face = () => { this.drawFace(); this.drawContent(); };
        if(control.usable) face();
        else this.paint.withAlpha(theme.disabled.alpha, face);
        if(control.usable && control.desktop.focus === control) this.drawFocus();
        this.drawInside();
    }
    /** The background and its outline. */
    drawFace(){}
    /** What the control shows: its text, its check mark… */
    drawContent(){}
    drawFocus(){
        const { x, y } = this.control.absolute;
        const { width, height } = this.control.size;
        const { color, lineWidth } = this.theme.control.focus;
        if(lineWidth > 0) this.paint.strokeRectangle(x + lineWidth / 2, y + lineWidth / 2, width - lineWidth, height - lineWidth, color, lineWidth);
    }
}

