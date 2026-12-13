import { Factory } from '../../factory.js';
import { ControlRichText } from './controlrichtext.js';
import { DrawRichText } from './drawrichtext.js';
import { MouseRichText, KeyboardRichText } from './inputrichtext.js';

/**
 * The entry point of the rich text: the factory, and everything the folder exports.
 *
 *   import { FactoryRichText } from 'Control/Controls/RichText/factoryrichtext.js';
 *   const editor = new FactoryRichText().create(20, 20, 500, 300);
 *   form.add(editor);
 *   editor.insertAtCursor('Hello');
 */
export class FactoryRichText extends Factory {
    static type = 'richText';
    createControl(){ return new ControlRichText(); }
    createDraw(control){ return new DrawRichText(control); }
    createMouse(control){ return new MouseRichText(control); }
    createKeyboard(control){ return new KeyboardRichText(control); }
}

export { ControlRichText } from './controlrichtext.js';
export { DrawRichText } from './drawrichtext.js';
export { MouseRichText, KeyboardRichText } from './inputrichtext.js';
export { RichDocument, OBJECT } from './richdocument.js';
export { RichLayout } from './richlayout.js';
export { CharStyle, ParagraphStyle } from './richstyle.js';
