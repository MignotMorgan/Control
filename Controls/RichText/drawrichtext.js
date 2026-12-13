import { Draw } from '../../draw.js';
import { ThemeImages } from '../../theme.js';

const MARKER_GAP = 6;     // px between the bullet or the number and the text

/**
 * The drawing of a ControlRichText: the background and the children, then, in the text rectangle, the images,
 * the selection, the text with its underlines, the bullets, the cursor, and finally the scroll bar.
 * Only the visible lines are drawn.
 */
export class DrawRichText extends Draw {
    draw(){
        super.draw();
        const control = this.control;
        const paint = control.paint;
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
    /** The numbers of the first and last visible lines, even partly. */
    visibleLines(lines, scroll, height){
        let first = 0;
        while(first < lines.length - 1 && lines[first].top + lines[first].height <= scroll) first++;
        let last = first;
        while(last < lines.length - 1 && lines[last + 1].top < scroll + height) last++;
        return { first, last };
    }
    /** The images of a line, standing on its baseline; a grey frame while the image is not loaded. */
    drawImages(line, x, top){
        const paint = this.control.paint;
        for(const segment of line.segments){
            if(segment.image === null) continue;
            const left = x + segment.x;
            const y = top + line.top + line.ascent - segment.height;
            const image = ThemeImages.get(segment.image.url);
            if(image.complete && image.naturalWidth > 0) paint.drawImage(image, left, y, segment.width, segment.height);
            else {
                paint.fillRectangle(left, y, segment.width, segment.height, "#e0e0e0");
                paint.strokeRectangle(left + 0.5, y + 0.5, segment.width - 1, segment.height - 1, "#9e9e9e", 1);
            }
        }
    }
    /** The background of what is selected, line by line; paler when the field does not have the focus. */
    drawSelection(lines, visible, x, top){
        const control = this.control;
        if(!control.hasSelection()) return;
        const paint = control.paint;
        const text = control.text;
        const start = control.selectionStart;
        const end = control.selectionEnd;
        const alpha = control === this.control.desktop.focus ? control.selectionAlpha : control.selectionAlpha / 2;
        paint.withAlpha(alpha, () => {
            for(let i = visible.first; i <= visible.last; i++){
                const line = lines[i];
                if(start > line.end || end < line.start) continue;
                const left = control.xOf(i, Math.max(start, line.start));
                let right = control.xOf(i, Math.min(end, line.end));
                // The selected line break shows as a small block at the end of the line.
                if(end > line.end && text[line.end] === '\n') right += Math.round(control.font.size * 0.4);
                if(right > left) paint.fillRectangle(x + left, top + line.top, right - left, line.height, control.selectionColor);
            }
        });
    }
    /** The text of a line, segment by segment, with the bullet or the number, the underline and the strike. */
    drawLineText(lines, index, x, top){
        const line = lines[index];
        const control = this.control;
        const paint = control.paint;
        const baseline = top + line.top + line.ascent;
        if(line.marker !== null){
            const document = control.document;
            const font = control.fontFor(document.styleAt(line.start), document.paragraphs[line.paragraph]);
            // The bullet or the number: aligned to the right, just before the text.
            const metrics = paint.measureText(line.marker, font);
            paint.drawText(x + line.x - MARKER_GAP - (metrics ? metrics.width : 0), baseline, line.marker, font);
        }
        for(const segment of line.segments){
            if(segment.image !== null) continue;
            const left = x + segment.x;
            const font = segment.font;
            paint.drawText(left, baseline, segment.text, font);
            const thickness = Math.max(1, Math.round(font.size / 14));
            // The spaces at the end of a line are neither underlined nor struck.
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
    /** The blinking cursor, as high as its line: only if the field has the focus and can be changed. */
    drawCursor(x, top){
        const control = this.control;
        if(control.readonly) return;
        if(control !== this.control.desktop.focus) return;
        if(!control.caretVisible()) return;
        const paint = control.paint;
        const caret = control.caret();
        const cursor = control.theme.text.cursor;
        const left = Math.round(x + caret.x) + 0.5;
        paint.drawLine(left, top + caret.top + 1, left, top + caret.top + caret.height - 1, cursor.color, cursor.lineWidth);
    }
    drawScrollbar(){
        const control = this.control;
        const bar = control.scrollbarRectangle();
        if(bar === null) return;
        const paint = control.paint;
        paint.withAlpha(0.35, () => {
            paint.fillRectangle(control.absolute.x + bar.x, control.absolute.y + bar.thumbY, bar.width, bar.thumbHeight, control.scrollbarColor);
        });
    }
}
