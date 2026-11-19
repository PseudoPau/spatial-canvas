import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

const root = new URL('../', import.meta.url);
const dist = new URL('dist/', root);
const output = new URL('release/', root);
const pkg = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
const manifest = JSON.parse(await readFile(new URL('manifest.json', dist), 'utf8'));
if (manifest.version !== pkg.version) throw new Error('Package and extension versions must match.');

// An explicit allowlist keeps preview fixtures, source maps and local data out of releases.
const allowed = /^(?:manifest\.json|index\.html|privacy\.html|support\.html|background\.js|icons\/icon(?:16|32|48|128)\.png|assets\/[A-Za-z0-9_.-]+\.(?:js|css|png|jpg|jpeg|svg|webp|woff2?))$/;
async function listFiles(directory, prefix = '') {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const name = `${prefix}${entry.name}`;
    if (entry.isSymbolicLink()) throw new Error(`Refusing a symbolic link: ${name}`);
    if (entry.isDirectory()) files.push(...await listFiles(new URL(`${entry.name}/`, directory), `${name}/`));
    else if (entry.isFile() && allowed.test(name)) files.push(name);
    else throw new Error(`Unexpected build file: ${name}`);
  }
  return files.sort();
}
const files = await listFiles(dist);
for (const required of ['manifest.json', 'index.html', 'privacy.html', 'background.js', 'icons/icon128.png']) {
  if (!files.includes(required)) throw new Error(`Missing build file: ${required}`);
}

// ZIP uses raw DEFLATE and CRC32. Fixed timestamps make identical builds reproducible.
const crcTable = Array.from({ length: 256 }, (_, value) => {
  for (let i = 0; i < 8; i++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
function crc32(bytes) {
  let value = 0xffffffff;
  for (const byte of bytes) value = crcTable[(value ^ byte) & 0xff] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}
const localEntries = [], centralEntries = [];
let offset = 0;
for (const name of files) {
  const filename = Buffer.from(name, 'utf8');
  const content = await readFile(new URL(name, dist));
  const compressed = deflateRawSync(content, { level: 9 });
  const crc = crc32(content);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x800, 6);
  local.writeUInt16LE(8, 8);
  local.writeUInt16LE(33, 12); // 1980-01-01
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(content.length, 22);
  local.writeUInt16LE(filename.length, 26);
  localEntries.push(local, filename, compressed);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  local.copy(central, 8, 6, 28);
  central.writeUInt32LE(offset, 42);
  centralEntries.push(central, filename);
  offset += local.length + filename.length + compressed.length;
}
const central = Buffer.concat(centralEntries);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(central.length, 12);
end.writeUInt32LE(offset, 16);
const archive = Buffer.concat([...localEntries, central, end]);
const filename = `spatial-canvas-${pkg.version}-chromium.zip`;
await mkdir(output, { recursive: true });
await writeFile(new URL(filename, output), archive);
await writeFile(new URL('SHA256SUMS', output), `${createHash('sha256').update(archive).digest('hex')}  ${filename}\n`);
console.log(`Packaged ${files.length} files: ${fileURLToPath(new URL(filename, output))}`);
