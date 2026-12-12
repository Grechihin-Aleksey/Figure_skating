import { readFileSync } from 'node:fs';

/** Чтение DBF (dBase/FoxPro), как в базах соревнований ISUCalcFS. Текст в cp1251. */
export function readDbf(path: string): Record<string, string>[] {
  const d = readFileSync(path);
  const n = d.readUInt32LE(4);
  const headerLen = d.readUInt16LE(8);
  const recLen = d.readUInt16LE(10);
  const fields: { name: string; off: number; len: number }[] = [];
  let off = 1;
  for (let i = 32; d[i] !== 0x0d; i += 32) {
    const name = d.subarray(i, i + 11).toString('latin1').replace(/\0.*$/, '');
    const len = d[i + 16];
    fields.push({ name, off, len });
    off += len;
  }
  const dec = new TextDecoder('windows-1251');
  const rows: Record<string, string>[] = [];
  for (let r = 0; r < n; r++) {
    const start = headerLen + r * recLen;
    if (d[start] === 0x2a) continue; // запись удалена
    const row: Record<string, string> = {};
    for (const f of fields) row[f.name] = dec.decode(d.subarray(start + f.off, start + f.off + f.len)).replace(/\0/g, '').trim();
    rows.push(row);
  }
  return rows;
}
