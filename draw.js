import { ThemeImages } from './theme.js';

export class Draw {
    #Paint;
    #clip;
    #control;
    constructor(control){
        this.#control = control;
        this.#Paint = null;
        this.#clip = false;
        this.Theme = null;
    }
    get control(){ return this.#control; }
    get clip(){ return this.#clip; }
    set clip(value){ this.#clip = value; }

    get Paint(){
        if(this.#Paint !== null) return this.#Paint;
        const control = this.control;
        const form = control && control.form;
        if(form && form.Paint !== null) return form.Paint;
        if (control && control.parent && control.parent.Paint !== null) return control.parent.Paint;
        return null;
    }
    set Paint(value){ this.#Paint = value; }    
    execute(){
        const dnd = this.control.desktop.dragdrop;
        // Teinté seulement pendant le glisser : un appui sans mouvement ne change rien.
        if(dnd.dragging && dnd.control === this.control){
            this.drawDrag();
        }else{
            this.draw();
        }
    }
    drawChildren(){
        const control = this.control;
        const children = control.children;
        const dnd = this.control.desktop.dragdrop;

        // Le contrôle glissé n'est pas dessiné ici : sa fenêtre le dessine en dernier, par-dessus tout (DrawForm).
        for(let i = 0; i < children.length; i++)
            if ( children[i].visible && !(dnd.dragging && dnd.control === children[i]) )
                children[i].Draw.execute();
    }
    draw(){
        this.drawBackground();
        this.drawBorder();
        this.drawInside();
    }
    /** Les poignées de redimensionnement, puis les enfants, coupés au cadre si clip. */
    drawInside(){
        const control = this.control;
        const paint = this.Paint;
        const mousehover = this.control.desktop.mousehover;
        const transformation = this.control.desktop.transformation;
        const rect = control.Rectangle.rectangleBackground();
        if ( control.canResize && ( mousehover.control === control || transformation.control === control))
            this.drawResize();

        if(this.#clip){
            paint.clipRectangle(rect.x, rect.y, rect.width, rect.height, () => { this.drawChildren(); });
        }else{
            this.drawChildren();
        }
    }
    drawDrag(){
        const control = this.control;
        const paint = this.Paint;
        const theme = this.Theme.drag;
        paint.withAlpha(theme.alpha, () => {
            this.draw();
            paint.fillRectangle(control.Absolute.x, control.Absolute.y, control.Size.width, control.Size.height, theme.color);
        });
    }
    drawBackground(){
        const control = this.control;
        const paint = this.Paint;
        const rect = control.Rectangle.rectangleBackground();
        const theme = this.Theme.background;

        paint.fillRectangle(rect.x, rect.y, rect.width, rect.height, theme.color);
        if(theme.image.url !== ""){
            this.drawBackgroundImage( rect.x, rect.y, rect.width, rect.height, ThemeImages.get(theme.image.url), theme.image.mode);
        }
        if (theme.rectangle.lineWidth > 0){
            paint.strokeRectangleStyled(rect.x, rect.y, rect.width, rect.height, { color: theme.rectangle.color, lineWidth: theme.rectangle.lineWidth });
        }
    }
    drawBackgroundImage(x, y, w, h, image, mode = 'stretch'){
        const paint = this.Paint;
        const imgW = image.naturalWidth || image.width;
        const imgH = image.naturalHeight || image.height;
        if(!imgW || !imgH) return;
        if(mode === 'stretch'){
            paint.drawImage(image, x, y, w, h);
            return;
        }
        // none et cover peuvent dépasser du cadre : l'image y est coupée, sinon elle couvrirait les voisins.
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
        const paint = this.Paint;
        const border = control.Border;
        const x = control.Absolute.x;
        const y = control.Absolute.y;   
        const width = control.Size.width;
        const height = control.Size.height;
        const theme = this.Theme.background;
        paint.fillRectangle(x, y, width, border.top, theme.border.color);
        paint.fillRectangle(x, y, border.left, height, theme.border.color);
        paint.fillRectangle(x+width-border.right, y, border.right, height, theme.border.color);
        paint.fillRectangle(x, y+height-border.bottom, width, border.bottom, theme.border.color);
        if(theme.border.rectangle.lineWidth > 0)
            paint.strokeRectangle(x, y, width, height, theme.border.rectangle.color, theme.border.rectangle.lineWidth);
    }
    drawResize(){
        const control = this.control;
        const paint = this.Paint;
        const x = control.Absolute.x;
        const y = control.Absolute.y;
        const width = control.Size.width;
        const height = control.Size.height;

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
    /** Donne un thème partagé à ce contrôle. S'il a un thème propre, ses modifications restent, posées sur ce thème. */
    setTheme(theme){
        if(theme.customized) throw new Error('Draw.setTheme(theme): this theme belongs to another control');
        if(this.Theme.customized) this.Theme.setBase(theme);
        else this.Theme = theme;
    }
    /**
     * Le thème propre à ce contrôle : au premier appel, un thème vierge posé sur le thème partagé.
     * Le modifier ne change que ce contrôle.
     */
    customTheme(){
        if(this.Theme.customized){ return this.Theme; }
        this.Theme = this.Theme.derive();
        this.Theme.customized = true;
        return this.Theme;
    }

}

/**
 * Le dessin à plat des contrôles de base, avec les couleurs de Theme.control : pâli quand le contrôle est désactivé,
 * entouré quand il a le focus. Pour un nouveau contrôle, hériter et remplacer drawFace() et drawContent().
 */
export class DrawFlat extends Draw {
    draw(){
        const control = this.control;
        const theme = this.Theme.control;
        const face = () => { this.drawFace(); this.drawContent(); };
        if(control.usable) face();
        else this.Paint.withAlpha(theme.disabled.alpha, face);
        if(control.usable && control.desktop.focus === control) this.drawFocus();
        this.drawInside();
    }
    /** Le fond et son cadre. */
    drawFace(){}
    /** Ce que le contrôle montre : son texte, sa coche… */
    drawContent(){}
    /** Un rectangle plein, entouré du trait de Theme.control.rectangle. */
    drawPanel(x, y, width, height, color){
        const line = this.Theme.control.rectangle;
        this.Paint.fillRectangle(x, y, width, height, color);
        // Le trait est dessiné à l'intérieur, pour ne pas déborder sur les voisins.
        if(line.lineWidth > 0)
            this.Paint.strokeRectangle(x + line.lineWidth / 2, y + line.lineWidth / 2, width - line.lineWidth, height - line.lineWidth, line.color, line.lineWidth);
    }
    /** Le voile de Theme.control.hover ou pressed, sur ce rectangle. */
    drawTint(x, y, width, height, pressed = false){
        const tint = pressed ? this.Theme.control.pressed : this.Theme.control.hover;
        this.Paint.withAlpha(tint.alpha, () => { this.Paint.fillRectangle(x, y, width, height, tint.color); });
    }
    drawFocus(){
        const { x, y } = this.control.Absolute;
        const { width, height } = this.control.Size;
        const { color, lineWidth } = this.Theme.control.focus;
        if(lineWidth > 0) this.Paint.strokeRectangle(x + lineWidth / 2, y + lineWidth / 2, width - lineWidth, height - lineWidth, color, lineWidth);
    }
    /**
     * Écrit text dans le rectangle, qui le coupe, dans la police du thème. align : 'left', 'center' ou 'right' ;
     * il est centré en hauteur. Un texte sur plusieurs lignes garde ses retours ; il n'est jamais replié.
     */
    drawLabel(text, x, y, width, height, align = 'left', color = this.Theme.text.font.color){
        const lines = String(text).split('\n');
        if(width <= 0 || height <= 0 || (lines.length === 1 && lines[0] === '')) return;
        const paint = this.Paint;
        const { family, size, style } = this.Theme.text.font;
        const font = { family, size, style, color };
        const lineHeight = Math.round(size * 1.2);
        const top = y + (height - lines.length * lineHeight) / 2;
        paint.clipRectangle(x, y, width, height, () => {
            for(let i = 0; i < lines.length; i++){
                const free = align === 'left' ? 0 : width - paint.measureText(lines[i], font).width;
                const left = align === 'center' ? free / 2 : free;
                paint.drawText(Math.round(x + left), Math.round(top + i * lineHeight + lineHeight / 2 + size * 0.35), lines[i], font);
            }
        });
    }
}

