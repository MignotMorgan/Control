import { start } from './browser.js';

/**
 * Importing this file starts Control on the whole page, as soon as it is loaded.
 * To choose the element of the page, or to be able to stop Control: start(), in browser.js.
 */
// The page may already be loaded (Control imported later): the load event would never come.
if(document.readyState === 'complete') start();
else window.addEventListener('load', () => start());
