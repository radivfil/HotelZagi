/**
 * Admin panel Hotela Zagi. Radi samo na ovom računalu:  npm run admin  →  http://localhost:4500
 * Nema prijave jer sluša isključivo na 127.0.0.1. NE izlagati na mrežu ni na javni poslužitelj.
 *   node admin/server.mjs --status   ispis polja koja treba ažurirati, bez pokretanja panela
 *   node admin/server.mjs --init     početno stanje prijevoda (samo ako admin/prijevodi.json ne postoji)
 */
import { spawn } from 'node:child_process';
import { createReadStream, existsSync, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { UserError, createModel } from './model.mjs';

const REPO = path.resolve(import.meta.dirname, '..');
const MAX_BODY = 40 * 1024 * 1024;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png' };
const UI = { '/': 'index.html', '/app.js': 'app.js', '/style.css': 'style.css' };

/** AVIF i WebP inačice te popis slika, isto kao prije builda. */
const optimizeImages = () =>
  new Promise((resolve, reject) => {
    spawn(process.execPath, [path.join(REPO, 'scripts', 'optimize-images.mjs')], { stdio: 'inherit' })
      .on('error', reject)
      .on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`optimize-images: ${code}`))));
  });

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new UserError('Slike su prevelike. Spremite ih jednu po jednu (do oko 25 MB).', 413);
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (body && typeof body === 'object') return body;
  } catch {}
  throw new UserError('Neispravan zahtjev.');
}

export function createServer({ root = REPO, onImages = optimizeImages } = {}) {
  const model = createModel(root);
  const uploads = path.join(root, 'public', 'uploads');
  let queue = Promise.resolve(); // spremanja idu jedno po jedno

  const sendFile = (res, file) => {
    res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] });
    createReadStream(file).pipe(res);
  };

  async function handle(req, res) {
    const { port } = req.socket.address();
    const hosts = [`localhost:${port}`, `127.0.0.1:${port}`];
    // Druge web-stranice u istom pregledniku ne smiju čitati ni mijenjati sadržaj
    if (!hosts.includes(req.headers.host)) throw new UserError('Zabranjeno.', 403);
    const url = new URL(req.url, `http://${req.headers.host}`);
    const json = (data) => {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(data));
    };

    if (req.method === 'POST') {
      if (req.headers.origin !== url.origin || !req.headers['content-type']?.startsWith('application/json')) throw new UserError('Zabranjeno.', 403);
      const body = await readJson(req);
      const run = async () => {
        if (url.pathname === '/api/offer') return model.createOffer(body);
        if (url.pathname === '/api/news') return model.createNews(body);
        if (url.pathname === '/api/news-delete') return model.deleteNews(url.searchParams.get('id'), body);
        if (url.pathname !== '/api/entry') throw new UserError('Nije pronađeno.', 404);
        const { images } = await model.save(url.searchParams.get('id'), body);
        let warning;
        if (images) {
          await onImages().catch((e) => {
            console.error(e);
            warning = 'Spremljeno, ali priprema slika nije uspjela. Javite programeru prije objave.';
          });
        }
        return { ok: true, warning };
      };
      const result = queue.then(run);
      queue = result.catch(() => {});
      return json(await result);
    }
    if (req.method !== 'GET') throw new UserError('Zabranjeno.', 405);
    if (url.pathname === '/api/overview') return json(model.overview());
    if (url.pathname === '/api/entry') return json(model.entry(url.searchParams.get('id')));
    if (Object.hasOwn(UI, url.pathname)) return sendFile(res, path.join(import.meta.dirname, 'ui', UI[url.pathname]));
    if (url.pathname === '/logo.svg') return sendFile(res, path.join(REPO, 'public', 'logo.svg'));
    if (url.pathname.startsWith('/uploads/')) {
      const file = path.resolve(uploads, decodeURIComponent(url.pathname.slice('/uploads/'.length)));
      if (file.startsWith(uploads + path.sep) && /\.(jpe?g|png)$/i.test(file) && existsSync(file) && statSync(file).isFile()) return sendFile(res, file);
    }
    throw new UserError('Nije pronađeno.', 404);
  }

  return http.createServer((req, res) => {
    res.setHeader('cache-control', 'no-store');
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('content-security-policy', "default-src 'self'; img-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    handle(req, res).catch((e) => {
      if (!(e instanceof UserError)) console.error(e);
      if (res.headersSent) return res.destroy();
      res.writeHead(e instanceof UserError ? e.status : 500, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: e instanceof UserError ? e.message : 'Neočekivana greška. Pojedinosti su u prozoru u kojem je panel pokrenut.' }));
    });
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--init')) {
    createModel(REPO).baseline();
    console.log('Stvoren admin/prijevodi.json.');
  } else if (process.argv.includes('--status')) {
    let total = 0;
    for (const section of createModel(REPO).overview())
      for (const e of section.entries)
        for (const [lang, s] of Object.entries(e.status)) {
          if (s.missing) console.log(`${lang.toUpperCase()}  ${section.title} › ${e.title}: nema prijevoda`);
          for (const f of s.stale) console.log(`${lang.toUpperCase()}  ${section.title} › ${e.title}: ${f.label}`);
          total += s.stale.length + Number(s.missing);
        }
    console.log(total ? `\nTreba ažurirati: ${total}` : 'Svi prijevodi su usklađeni s hrvatskim tekstom.');
  } else {
    const port = Number(process.env.ADMIN_PORT ?? 4500);
    createServer()
      .on('error', (e) => {
        console.error(e.code === 'EADDRINUSE' ? `Port ${port} je zauzet. Panel je možda već pokrenut: http://localhost:${port}` : e);
        process.exitCode = 1;
      })
      .listen(port, '127.0.0.1', () => console.log(`Admin panel: http://localhost:${port}  (zaustavljanje: Ctrl+C)`));
  }
}
