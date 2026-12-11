import { Core } from '../../core.js';
import { Draw } from '../../draw.js';
import { ThemeImages } from '../../theme.js';

const MARKER_GAP = 6;     // px entre la puce ou le numéro et le texte

/**
 * Le dessin d'un ControlRichText : le fond et les enfants, puis, dans le rectangle de texte, les images,
 * la sélection, le texte avec ses soulignements, les puces, le curseur, et enfin la barre de défilement.
 * Seules les lignes visibles sont dessinées.
 */
export class DrawRichText extends Draw {
    constructor(control){
        super(control);
    }
    draw(){
        super.draw();
        const control = this.control;
        const paint = control.Paint;
        if(!paint) return;
        control.layout();
        const rect = control.rectangleText();
        const lines = control.layoutLines;
        const scroll = control.scroll;
        const visible = this.visibleLines(lines, scroll, rect.height);

        paint.clipRectangle(rect.x - 1, rect.y - 2, rect.width + 2, rect.height + 4, () => {
            if(control.document.length === 0 && control.placeholder !== ""){
                const font = control.fontFor(control.currentStyle(), control.currentParagraphStyle());
                paint.drawText(rect.x + lines[0].x, rect.y + lines[0].ascent, control.placeholder, { family: font.family, size: font.size, style: font.style, color: control.placeholderColor });
            }
            const top = rect.y - scroll;
            for(let i = visible.first; i <= visible.last; i++) this.drawImages(lines[i], rect.x, top);
            this.drawSelection(lines, visible, rect.x, top);
            for(let i = visible.first; i <= visible.last; i++) this.drawLineText(lines, i, rect.x, top);
            this.drawCursor(rect.x, top);
        });
        this.drawScrollbar();
    }
    /** Les numéros de la première et de la dernière ligne visibles, même en partie. */
    visibleLines(lines, scroll, height){
        let first = 0;
        while(first < lines.length - 1 && lines[first].top + lines[first].height <= scroll) first++;
        let last = first;
        while(last < lines.length - 1 && lines[last + 1].top < scroll + height) last++;
        return { first, last };
    }
    /** Les images d'une ligne, posées sur sa ligne de base ; un cadre gris tant que l'image n'est pas chargée. */
    drawImages(line, x, top){
        const paint = this.control.Paint;
        for(const segment of line.segments){
            if(segment.image === null) continue;
            const left = x + segment.x;
            const y = top + line.top + line.ascent - segment.height;
            const image = ThemeImages.get(segment.image.url);
            if(image.complete && image.naturalWidth > 0) paint.drawImage(image, left, y, segment.width, segment.height);
            else {
                paint.drawRectangle(left, y, segment.width, segment.height, "#e0e0e0");
                paint.borderRectangle(left + 0.5, y + 0.5, segment.width - 1, segment.height - 1, "#9e9e9e", 1);
            }
        }
    }
    /** Le fond de ce qui est sélectionné, ligne par ligne ; plus pâle quand le champ n'a pas le focus. */
    drawSelection(lines, visible, x, top){
        const control = this.control;
        if(!control.hasSelection()) return;
        const paint = control.Paint;
        const text = control.text;
        const start = control.selectionStart;
        const end = control.selectionEnd;
        const alpha = control === Core.focus ? control.selectionAlpha : control.selectionAlpha / 2;
        paint.withAlpha(alpha, () => {
            for(let i = visible.first; i <= visible.last; i++){
                const line = lines[i];
                if(start > line.end || end < line.start) continue;
                const left = control.xOf(i, Math.max(start, line.start));
                let right = control.xOf(i, Math.min(end, line.end));
                // Le retour à la ligne sélectionné se voit comme un petit bloc en fin de ligne.
                if(end > line.end && text[line.end] === '\n') right += Math.round(control.font.size * 0.4);
                if(right > left) paint.drawRectangle(x + left, top + line.top, right - left, line.height, control.selectionColor);
            }
        });
    }
    /** Le texte d'une ligne, segment par segment, avec la puce ou le numéro, le souligné et le barré. */
    drawLineText(lines, index, x, top){
        const line = lines[index];
        const control = this.control;
        const paint = control.Paint;
        const baseline = top + line.top + line.ascent;
        if(line.marker !== null){
            const document = control.document;
            const font = control.fontFor(document.styleAt(line.start), document.paragraphs[line.paragraph]);
            // La puce ou le numéro : aligné à droite, juste avant le texte.
            const metrics = paint.measureText(line.marker, font);
            paint.drawText(x + line.x - MARKER_GAP - (metrics ? metrics.width : 0), baseline, line.marker, font);
        }
        for(const segment of line.segments){
            if(segment.image !== null) continue;
            const left = x + segment.x;
            const font = segment.font;
            paint.drawText(left, baseline, segment.text, font);
            const thickness = Math.max(1, Math.round(font.size / 14));
            // Les espaces de fin de ligne ne sont ni soulignés ni barrés.
            const width = segment.end === line.end ? control.xOf(index, segment.start + segment.text.trimEnd().length) - segment.x : segment.width;
            if(segment.style.underline){
                const y = Math.round(baseline + Math.max(2, font.size * 0.12)) + 0.5;
                paint.drawLine(left, y, left + width, y, font.color, thickness);
            }
            if(segment.style.strike){
                const y = Math.round(baseline - font.size * 0.28) + 0.5;
                paint.drawLine(left, y, left + width, y, font.color, thickness);
            }
        }
    }
    /** Le curseur clignotant, de la hauteur de sa ligne : seulement si le champ a le focus et peut être modifié. */
    drawCursor(x, top){
        const control = this.control;
        if(control.readonly) return;
        if(control !== Core.focus) return;
        if(!control.caretVisible()) return;
        const paint = control.Paint;
        const caret = control.caret();
        const cursor = control.Theme.text.cursor;
        const left = Math.round(x + caret.x) + 0.5;
        paint.drawLine(left, top + caret.top + 1, left, top + caret.top + caret.height - 1, cursor.color, cursor.lineWidth);
    }
    drawScrollbar(){
        const control = this.control;
        const bar = control.scrollbarRectangle();
        if(bar === null) return;
        const paint = control.Paint;
        paint.withAlpha(0.35, () => {
            paint.drawRectangle(control.Absolute.x + bar.x, control.Absolute.y + bar.thumbY, bar.width, bar.thumbHeight, control.scrollbarColor);
        });
    }
}
