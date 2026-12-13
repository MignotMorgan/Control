/** Sert le dossier du projet aux essais dans un navigateur, sur cet ordinateur seulement. */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const types = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.svg': 'image/svg+xml', '.ico': 'image/x-icon'
};

createServer(async (request, response) => {
    try{
        // new URL retire les « .. » : on ne sort pas du dossier du projet.
        const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
        const file = join(root, path.endsWith('/') ? path + 'index.html' : path);
        if(!file.startsWith(root)) throw new Error('outside the project');
        const body = await readFile(file);
        response.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' }).end(body);
    } catch {
        response.writeHead(404).end();
    }
}).listen(5502, '127.0.0.1');
