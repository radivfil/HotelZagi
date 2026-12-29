// Najmanji čitač .xlsx datoteka bez dodatnih paketa: zip (zlib) + XML listova.
// Vraća retke lista kao objekte { nazivStupca: tekst } prema prvom retku.
import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';

function unzip(buf) {
  const end = buf.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  if (end < 0) throw new Error('Datoteka nije ispravan .xlsx');
  const files = new Map();
  let p = buf.readUInt32LE(end + 16);
  for (let i = buf.readUInt16LE(end + 10); i > 0; i--) {
    const [method, size] = [buf.readUInt16LE(p + 10), buf.readUInt32LE(p + 20)];
    const [nameLen, extraLen, commentLen] = [28, 30, 32].map((o) => buf.readUInt16LE(p + o));
    const local = buf.readUInt32LE(p + 42);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + size);
    files.set(buf.toString('utf8', p + 46, p + 46 + nameLen), () => (method === 8 ? inflateRawSync(data) : data).toString('utf8'));
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (m, hex, dec, name) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : (ENTITIES[name] ?? m)));
/** Spaja tekst ćelije i kad je dio podebljan; fonetske upute (rPh) se preskaču. */
const textOf = (xml) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decode(m[1])).join('');
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

export function readSheet(file, sheetName) {
  const zip = unzip(readFileSync(file));
  const sheets = [...zip.get('xl/workbook.xml')().matchAll(/<sheet\s[^>]*>/g)].map((m) => ({ name: decode(attr(m[0], 'name')), id: attr(m[0], 'r:id') }));
  const sheet = sheets.find((s) => s.name === sheetName);
  if (!sheet) throw new Error(`Nema lista „${sheetName}”. Postoje: ${sheets.map((s) => s.name).join(', ')}`);
  const rel = [...zip.get('xl/_rels/workbook.xml.rels')().matchAll(/<Relationship\s[^>]*>/g)].find((m) => attr(m[0], 'Id') === sheet.id)[0];
  const target = attr(rel, 'Target');
  const xml = zip.get(target.startsWith('/') ? target.slice(1) : `xl/${target}`)();
  const shared = [...(zip.get('xl/sharedStrings.xml')?.() ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]));

  const rows = [...xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)].map(([, body = '']) => {
    const cells = {};
    for (const [, attrs, inner = ''] of body.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const type = attr(attrs, 't');
      const value = decode(inner.match(/<v[^>]*>([\s\S]*?)<\/v>/)?.[1] ?? '');
      cells[attr(attrs, 'r').replace(/\d+/, '')] = (type === 's' ? shared[Number(value)] : type === 'inlineStr' ? textOf(inner) : value).trim();
    }
    return cells;
  });
  const [head = {}, ...body] = rows;
  return body.map((r) => Object.fromEntries(Object.entries(head).filter(([, name]) => name).map(([col, name]) => [name, r[col] ?? '']))).filter((r) => Object.values(r).some(Boolean));
}

/** Excel datum (broj dana od 1900.) ili tekst → GGGG-MM-DD, ako je moguće. */
export const excelDate = (v) => (/^\d{5}(\.\d+)?$/.test(v) ? new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(v)) * 864e5).toISOString().slice(0, 10) : v);
