// Zips the built site for upload: node scripts/pack.mjs [--no-build-check]
//   dist-full.zip     everything in dist/
//   dist-changed.zip  only files that differ from the previous pack (index.html is always included)
// Upload one zip, extract it over the site folder on the server. No dependencies.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { deflateRawSync } from "node:zlib";

const DIST = "dist";
const MANIFEST = ".local/pack-manifest.json";
if (!existsSync(join(DIST, "index.html"))) {
  console.error("dist/index.html not found. Run `npm run build` first (or use `npm run pack`).");
  process.exit(1);
}

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function zip(files, out) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const data = readFileSync(join(DIST, f));
    const name = Buffer.from(f.split(sep).join("/"));
    const packed = deflateRawSync(data, { level: 9 });
    const useDeflate = packed.length < data.length;
    const body = useDeflate ? packed : data;
    const crc = crc32(data);
    const mt = statSync(join(DIST, f)).mtime;
    const time = (mt.getHours() << 11) | (mt.getMinutes() << 5) | (mt.getSeconds() >> 1);
    const date = (Math.max(0, mt.getFullYear() - 1980) << 9) | ((mt.getMonth() + 1) << 5) | mt.getDate();
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(20, 4);
    h.writeUInt16LE(0x0800, 6); // UTF-8 names
    h.writeUInt16LE(useDeflate ? 8 : 0, 8);
    h.writeUInt16LE(time, 10);
    h.writeUInt16LE(date, 12);
    h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(body.length, 18);
    h.writeUInt32LE(data.length, 22);
    h.writeUInt16LE(name.length, 26);
    parts.push(h, name, body);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(useDeflate ? 8 : 0, 10);
    c.writeUInt16LE(time, 12);
    c.writeUInt16LE(date, 14);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(body.length, 20);
    c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(name.length, 28);
    c.writeUInt32LE(offset, 42);
    central.push(c, name);
    offset += h.length + name.length + body.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  writeFileSync(out, Buffer.concat([...parts, cd, end]));
}

const all = walk(DIST).map((p) => relative(DIST, p));
const hashes = Object.fromEntries(all.map((f) => [f.split(sep).join("/"), createHash("sha1").update(readFileSync(join(DIST, f))).digest("hex")]));
let prev = {};
try {
  prev = JSON.parse(readFileSync(MANIFEST, "utf8"));
} catch {}
// First run on this computer: no record of what the server has. The heavy media (atlas images/audio, books)
// is assumed to be deployed already; only the site code and small files go in the "changed" zip.
const firstRun = Object.keys(prev).length === 0;
const heavy = (k) => (k.startsWith("atlas/") && k !== "atlas/index.json") || k.startsWith("readbook/books/");
const changed = all.filter((f) => {
  const k = f.split(sep).join("/");
  if (k === "index.html") return true;
  return firstRun ? !heavy(k) : prev[k] !== hashes[k];
});

zip(all, "dist-full.zip");
zip(changed, "dist-changed.zip");
try {
  (await import("node:fs")).mkdirSync(".local", { recursive: true });
  writeFileSync(MANIFEST, JSON.stringify(hashes));
} catch {}
const kb = (f) => (statSync(f).size / 1024).toFixed(0) + " KB";
console.log(`dist-full.zip     ${all.length} files, ${kb("dist-full.zip")}  (first deploy or if unsure)`);
if (firstRun) console.log("First pack on this computer: atlas/ media and readbook/books were left out of dist-changed.zip (assumed already on the server).");
console.log(`dist-changed.zip  ${changed.length} files, ${kb("dist-changed.zip")}  (changed since last pack)`);
