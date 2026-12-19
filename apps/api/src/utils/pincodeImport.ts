// Turns the official India Post "All India Pincode Directory" (CSV from data.gov.in) into rows for the pincodes
// table: one row per pincode, with its city, district, state and main post-office names. Pure functions (tested).

/** Districts that make up our listing cities; every other district is named after itself ("New Delhi", …). */
const CITY_OF_DISTRICT: Record<string, string> = {
  PUNE: 'Pune',
  MUMBAI: 'Mumbai',
  'MUMBAI SUBURBAN': 'Mumbai',
  'BENGALURU URBAN': 'Bengaluru',
  'BANGALORE URBAN': 'Bengaluru',
  BANGALORE: 'Bengaluru',
};

const titleCase = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const cleanOffice = (n: string) => n.replace(/\s+(S\.O|B\.O|H\.O|G\.P\.O)\.?\s*$/i, '').replace(/\s+/g, ' ').trim();

/** Minimal CSV reader: commas, double-quoted fields with "" escapes, CRLF or LF line ends. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((f) => f !== '')) rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    if (row.some((f) => f !== '')) rows.push(row);
  }
  return rows;
}

export interface PincodeRow {
  pincode: string;
  city: string;
  district: string;
  state: string;
  postOffices: string;
}

/**
 * Groups post-office lines by pincode. Needs the columns officename, pincode, officetype, district and statename
 * (any letter case). Head and sub offices are listed before branch offices; at most 6 names per pincode.
 */
export function pincodeRowsFromCsv(text: string): PincodeRow[] {
  const [header, ...lines] = parseCsv(text.replace(/^﻿/, ''));
  if (!header) throw new Error('The file is empty.');
  const col = (name: string) => header.findIndex((h) => h.trim().toLowerCase() === name);
  const idx = { office: col('officename'), pin: col('pincode'), type: col('officetype'), district: col('district'), state: col('statename') };
  const missing = Object.entries(idx).filter(([, i]) => i < 0).map(([k]) => k);
  if (missing.length) throw new Error(`Missing columns: ${missing.join(', ')} (is this the India Post pincode directory CSV?)`);

  const order: Record<string, number> = { HO: 0, PO: 1, SO: 1, BO: 2 };
  const byPin = new Map<string, { district: string; state: string; offices: { name: string; rank: number }[] }>();
  for (const line of lines) {
    const pin = (line[idx.pin] ?? '').trim().replace(/\.0$/, '');
    if (!/^\d{6}$/.test(pin)) continue;
    const district = (line[idx.district] ?? '').trim().toUpperCase();
    const state = (line[idx.state] ?? '').trim().toUpperCase();
    const e = byPin.get(pin) ?? { district, state, offices: [] };
    e.offices.push({ name: cleanOffice(line[idx.office] ?? ''), rank: order[(line[idx.type] ?? '').trim().toUpperCase()] ?? 3 });
    byPin.set(pin, e);
  }
  return [...byPin.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([pincode, e]) => ({
    pincode,
    city: CITY_OF_DISTRICT[e.district] ?? titleCase(e.district),
    district: e.district.slice(0, 80),
    state: e.state.slice(0, 80),
    postOffices: [...new Set(e.offices.sort((x, y) => x.rank - y.rank).map((o) => o.name).filter(Boolean))].slice(0, 6).join(', ').slice(0, 500),
  }));
}
