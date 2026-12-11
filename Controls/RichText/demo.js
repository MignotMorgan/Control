import '../../runtime.js';
import { Core } from '../../core.js';
import { FactoryForm } from '../../form.js';
import { FactoryRichText } from './factoryrichtext.js';

/**
 * La page de démonstration du texte enrichi : une fenêtre, un champ enrichi, et une barre de boutons.
 *
 * Control n'a pas encore de bouton : la barre est faite de boutons HTML, qui appellent les méthodes
 * publiques du champ (toggleBold, setAlign, insertImage…). Chaque bouton annule son appui de souris :
 * le champ garde ainsi le focus, et sa sélection.
 */
const SAVE_KEY = 'control-richtext-demo';

/** Remplit le champ par ses méthodes publiques, comme le ferait un programme. */
function fill(editor){
    editor.insertAtCursor('Texte enrichi');
    editor.setHeading(1);
    editor.insertParagraph();
    editor.insertAtCursor('Ce champ mélange le ');
    editor.toggleBold(); editor.insertAtCursor('gras'); editor.toggleBold();
    editor.insertAtCursor(', l\'');
    editor.toggleItalic(); editor.insertAtCursor('italique'); editor.toggleItalic();
    editor.insertAtCursor(', le ');
    editor.toggleUnderline(); editor.insertAtCursor('souligné'); editor.toggleUnderline();
    editor.insertAtCursor(', le ');
    editor.toggleStrike(); editor.insertAtCursor('barré'); editor.toggleStrike();
    editor.insertAtCursor(', la ');
    editor.setColor('#c0392b'); editor.insertAtCursor('couleur'); editor.setColor(null);
    editor.insertAtCursor(' et la ');
    editor.setSize(26); editor.insertAtCursor('taille'); editor.setSize(null);
    editor.insertAtCursor(' dans un même paragraphe, qui se replie tout seul au bord du champ.');
    editor.insertParagraph();
    editor.insertAtCursor('Les listes');
    editor.setHeading(2);
    editor.insertParagraph();
    editor.setList('number');
    editor.insertAtCursor('Entrée continue la liste');
    editor.insertParagraph();
    editor.insertAtCursor('Tab décale un élément');
    editor.insertParagraph();
    editor.indent();
    editor.insertAtCursor('comme celui-ci');
    editor.insertParagraph();
    editor.outdent();
    editor.insertAtCursor('Entrée sur un élément vide sort de la liste');
    editor.insertParagraph();
    editor.insertParagraph();
    editor.insertAtCursor('Une image dans le texte : ');
    editor.insertImage('../../Background.jpg', 96, 54);
    editor.insertAtCursor(' compte pour un caractère.');
    editor.insertParagraph();
    editor.insertAtCursor('Un paragraphe centré.');
    editor.setAlign('center');
    // Relire le document vide l'historique et remet le curseur au début.
    editor.fromJSON(editor.toJSON());
}

function button(bar, label, title, action){
    const element = document.createElement('button');
    element.textContent = label;
    element.title = title;
    element.style.cssText = 'margin:0 2px 2px 0;padding:4px 8px;font:14px Arial;cursor:pointer';
    // L'appui ne doit ni prendre le focus du navigateur, ni arriver à Control comme un clic hors du champ.
    element.addEventListener('mousedown', e => { e.preventDefault(); e.stopPropagation(); });
    element.addEventListener('mouseup', e => e.stopPropagation());
    element.addEventListener('click', action);
    bar.appendChild(element);
    return element;
}

function toolbar(editor){
    const bar = document.createElement('div');
    bar.id = 'toolbar';
    bar.style.cssText = 'position:absolute;left:20px;top:10px;width:900px';
    document.body.appendChild(bar);
    button(bar, 'G', 'Gras (Ctrl+B)', () => editor.toggleBold()).style.fontWeight = 'bold';
    button(bar, 'I', 'Italique (Ctrl+I)', () => editor.toggleItalic()).style.fontStyle = 'italic';
    button(bar, 'S', 'Souligné (Ctrl+U)', () => editor.toggleUnderline()).style.textDecoration = 'underline';
    button(bar, 'B', 'Barré', () => editor.toggleStrike()).style.textDecoration = 'line-through';
    button(bar, 'Rouge', 'Couleur rouge', () => editor.setColor('#c0392b')).style.color = '#c0392b';
    button(bar, 'Bleu', 'Couleur bleue', () => editor.setColor('#1f5fbf')).style.color = '#1f5fbf';
    button(bar, 'Couleur du thème', 'Retire la couleur', () => editor.setColor(null));
    button(bar, 'Petit', 'Taille 12', () => editor.setSize(12));
    button(bar, 'Normal', 'Taille du thème', () => editor.setSize(null));
    button(bar, 'Grand', 'Taille 26', () => editor.setSize(26));
    button(bar, 'Titre 1', 'Titre de niveau 1', () => editor.setHeading(1));
    button(bar, 'Titre 2', 'Titre de niveau 2', () => editor.setHeading(2));
    button(bar, 'Texte', 'Paragraphe normal', () => editor.setHeading(0));
    button(bar, 'Gauche', 'Aligner à gauche', () => editor.setAlign('left'));
    button(bar, 'Centre', 'Centrer', () => editor.setAlign('center'));
    button(bar, 'Droite', 'Aligner à droite', () => editor.setAlign('right'));
    button(bar, '• Puces', 'Liste à puces', () => editor.setList(editor.currentParagraphStyle().list === 'bullet' ? 'none' : 'bullet'));
    button(bar, '1. Numéros', 'Liste numérotée', () => editor.setList(editor.currentParagraphStyle().list === 'number' ? 'none' : 'number'));
    button(bar, '→', 'Augmenter le retrait', () => editor.indent());
    button(bar, '←', 'Diminuer le retrait', () => editor.outdent());
    button(bar, 'Image', 'Insérer une image', () => editor.insertImage('../../Background.jpg', 96, 54));
    button(bar, 'Annuler', 'Annuler (Ctrl+Z)', () => editor.undo());
    button(bar, 'Refaire', 'Refaire (Ctrl+Y)', () => editor.redo());
    button(bar, 'Enregistrer', 'Garde le document dans le navigateur', () => localStorage.setItem(SAVE_KEY, JSON.stringify(editor.toJSON())));
    button(bar, 'Relire', 'Reprend le document enregistré', () => {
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
    editor.placeholder = 'Écrivez ici…';
    form.add(editor);
    fill(editor);
    Core.focus = editor;

    toolbar(editor);
});
