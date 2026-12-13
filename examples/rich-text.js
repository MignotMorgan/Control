import '../runtime.js';
import { Core } from '../core.js';
import { FactoryForm } from '../form.js';
import { FactoryRichText } from '../Controls/RichText/factoryrichtext.js';

/**
 * The demo page of the rich text: a window, a rich text field, and a bar of buttons.
 *
 * The bar is made of HTML buttons, outside Control, which call the public
 * methods of the field (toggleBold, setAlign, insertImage…). Each button cancels its mouse press:
 * the field thus keeps the focus, and its selection.
 */
const SAVE_KEY = 'control-richtext-demo';

/** Fills the field with its public methods, as a program would. */
function fill(editor){
    editor.insertAtCursor('Rich text');
    editor.setHeading(1);
    editor.insertParagraph();
    editor.insertAtCursor('This field mixes ');
    editor.toggleBold(); editor.insertAtCursor('bold'); editor.toggleBold();
    editor.insertAtCursor(', ');
    editor.toggleItalic(); editor.insertAtCursor('italic'); editor.toggleItalic();
    editor.insertAtCursor(', ');
    editor.toggleUnderline(); editor.insertAtCursor('underlined'); editor.toggleUnderline();
    editor.insertAtCursor(', ');
    editor.toggleStrike(); editor.insertAtCursor('struck'); editor.toggleStrike();
    editor.insertAtCursor(' text, ');
    editor.setColor('#c0392b'); editor.insertAtCursor('colour'); editor.setColor(null);
    editor.insertAtCursor(' and ');
    editor.setSize(26); editor.insertAtCursor('size'); editor.setSize(null);
    editor.insertAtCursor(' in the same paragraph, which wraps by itself at the edge of the field.');
    editor.insertParagraph();
    editor.insertAtCursor('Lists');
    editor.setHeading(2);
    editor.insertParagraph();
    editor.setList('number');
    editor.insertAtCursor('Enter continues the list');
    editor.insertParagraph();
    editor.insertAtCursor('Tab indents an item');
    editor.insertParagraph();
    editor.indent();
    editor.insertAtCursor('like this one');
    editor.insertParagraph();
    editor.outdent();
    editor.insertAtCursor('Enter on an empty item leaves the list');
    editor.insertParagraph();
    editor.insertParagraph();
    editor.insertAtCursor('An image in the text: ');
    editor.insertImage('background.svg', 96, 54);
    editor.insertAtCursor(' counts as one character.');
    editor.insertParagraph();
    editor.insertAtCursor('A centred paragraph.');
    editor.setAlign('center');
    // Reading the document back empties the history and puts the cursor at the start.
    editor.fromJSON(editor.toJSON());
}

function button(bar, label, title, action){
    const element = document.createElement('button');
    element.textContent = label;
    element.title = title;
    element.style.cssText = 'margin:0 2px 2px 0;padding:4px 8px;font:14px Arial;cursor:pointer';
    // The press must neither take the browser focus, nor reach Control as a click outside the field.
    element.addEventListener('mousedown', e => e.preventDefault());
    element.addEventListener('pointerdown', e => e.stopPropagation());
    element.addEventListener('click', action);
    bar.appendChild(element);
    return element;
}

function toolbar(editor){
    const bar = document.createElement('div');
    bar.id = 'toolbar';
    bar.style.cssText = 'position:absolute;left:20px;top:10px;width:900px';
    document.body.appendChild(bar);
    button(bar, 'B', 'Bold (Ctrl+B)', () => editor.toggleBold()).style.fontWeight = 'bold';
    button(bar, 'I', 'Italic (Ctrl+I)', () => editor.toggleItalic()).style.fontStyle = 'italic';
    button(bar, 'U', 'Underline (Ctrl+U)', () => editor.toggleUnderline()).style.textDecoration = 'underline';
    button(bar, 'S', 'Strike', () => editor.toggleStrike()).style.textDecoration = 'line-through';
    button(bar, 'Red', 'Red text', () => editor.setColor('#c0392b')).style.color = '#c0392b';
    button(bar, 'Blue', 'Blue text', () => editor.setColor('#1f5fbf')).style.color = '#1f5fbf';
    button(bar, 'Theme colour', 'Removes the colour', () => editor.setColor(null));
    button(bar, 'Small', 'Size 12', () => editor.setSize(12));
    button(bar, 'Normal', 'Size of the theme', () => editor.setSize(null));
    button(bar, 'Large', 'Size 26', () => editor.setSize(26));
    button(bar, 'Heading 1', 'Level 1 heading', () => editor.setHeading(1));
    button(bar, 'Heading 2', 'Level 2 heading', () => editor.setHeading(2));
    button(bar, 'Text', 'Normal paragraph', () => editor.setHeading(0));
    button(bar, 'Left', 'Align left', () => editor.setAlign('left'));
    button(bar, 'Centre', 'Align centre', () => editor.setAlign('center'));
    button(bar, 'Right', 'Align right', () => editor.setAlign('right'));
    button(bar, '• Bullets', 'Bulleted list', () => editor.setList(editor.currentParagraphStyle().list === 'bullet' ? 'none' : 'bullet'));
    button(bar, '1. Numbers', 'Numbered list', () => editor.setList(editor.currentParagraphStyle().list === 'number' ? 'none' : 'number'));
    button(bar, '→', 'Increase the indent', () => editor.indent());
    button(bar, '←', 'Decrease the indent', () => editor.outdent());
    button(bar, 'Image', 'Insert an image', () => editor.insertImage('background.svg', 96, 54));
    button(bar, 'Undo', 'Undo (Ctrl+Z)', () => editor.undo());
    button(bar, 'Redo', 'Redo (Ctrl+Y)', () => editor.redo());
    button(bar, 'Save', 'Keeps the document in the browser', () => localStorage.setItem(SAVE_KEY, JSON.stringify(editor.toJSON())));
    button(bar, 'Load', 'Takes the saved document back', () => {
        const saved = localStorage.getItem(SAVE_KEY);
        if(saved !== null) editor.fromJSON(JSON.parse(saved));
    });
}

window.addEventListener('load', () => {
    const form = new FactoryForm().create(20, 90, 900, 600);
    form.id = 'form';
    form.canMove = true;
    form.canResize = true;

    const editor = new FactoryRichText().create(20, 20, 640, 540);
    editor.id = 'editor';
    editor.canResize = true;
    editor.placeholder = 'Write here…';
    form.add(editor);
    fill(editor);
    Core.focus = editor;

    toolbar(editor);
});
