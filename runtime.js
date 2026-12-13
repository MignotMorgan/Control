import { start } from './browser.js';

/**
 * Importer ce fichier démarre Control sur toute la page, dès qu'elle est chargée.
 * Pour choisir l'élément de la page, ou pouvoir arrêter Control : start(), dans browser.js.
 */
// La page est peut-être déjà chargée (Control importé plus tard) : l'événement load ne viendrait plus.
if(document.readyState === 'complete') start();
else window.addEventListener('load', () => start());
