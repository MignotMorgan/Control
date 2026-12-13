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
        const control = this.control;
        const paint = this.Paint;
        const mousehover = this.control.desktop.mousehover;
        const transformation = this.control.desktop.transformation;
        const rect = control.Rectangle.rectangleBackground();
        this.drawBackground();
        this.drawBorder();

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
