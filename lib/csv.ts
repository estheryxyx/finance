// Tolerant bank-CSV importer. Works with Chase UK exports and most other UK bank formats:
// a date column, a description column, and either one signed Amount column or Paid in / Paid out columns.

export function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

export function parseDate(s: string): string | null {
  s = s.trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/); // UK order DD/MM/YYYY
  if (m) {
    const y = m[3].length === 2 ? '20' + m[3] : m[3];
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  m = s.match(/^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})/);
  if (m && MONTHS[m[2].toLowerCase()]) return `${m[3]}-${String(MONTHS[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}

const num = (s: string | undefined) => {
  if (!s) return 0;
  const neg = /^\(.*\)$/.test(s.trim()) || /^-|−/.test(s.trim());
  const v = parseFloat(s.replace(/[£$,\s()−+-]/g, ''));
  return isNaN(v) ? 0 : neg ? -v : v;
};

export interface ParsedRow { date: string; description: string; amount: number }

export function importBankCSV(text: string): { rows: ParsedRow[]; skipped: number; error?: string } {
  const all = parseCSV(text);
  const headerIdx = all.findIndex((r) => r.some((c) => /date/i.test(c)) && r.some((c) => /amount|paid|money|debit|credit|out|in/i.test(c)));
  if (headerIdx < 0) return { rows: [], skipped: 0, error: 'Could not find a header row with a Date and an Amount column.' };
  const h = all[headerIdx].map((c) => c.trim().toLowerCase());
  const find = (re: RegExp) => h.findIndex((c) => re.test(c));
  const iDate = find(/^(transaction |posting |posted )?date|^date/);
  const iDesc = find(/description|details|merchant|narrative|payee|name|reference/);
  const iAmt = find(/^amount|^value|amount \(gbp\)/);
  const iIn = find(/paid in|money in|credit|^in$/);
  const iOut = find(/paid out|money out|debit|^out$/);
  const iType = find(/^type|transaction type/);
  if (iDate < 0 || (iAmt < 0 && iIn < 0 && iOut < 0)) return { rows: [], skipped: 0, error: 'Missing Date or Amount columns.' };

  const rows: ParsedRow[] = [];
  let skipped = 0;
  for (const r of all.slice(headerIdx + 1)) {
    const date = parseDate(r[iDate] ?? '');
    if (!date) { skipped++; continue; }
    let amount = iAmt >= 0 ? num(r[iAmt]) : Math.abs(num(r[iIn])) - Math.abs(num(r[iOut]));
    const type = iType >= 0 ? (r[iType] ?? '').toLowerCase() : '';
    // Some exports give unsigned amounts with a Debit/Credit type column
    if (iAmt >= 0 && amount > 0 && /debit|purchase|payment out|card/.test(type)) amount = -amount;
    const description = [iDesc >= 0 ? r[iDesc] : '', iType >= 0 && iDesc < 0 ? r[iType] : ''].join(' ').trim() || '(no description)';
    if (!amount) { skipped++; continue; }
    rows.push({ date, description, amount: Math.round(amount * 100) / 100 });
  }
  return { rows, skipped };
}

export const txnKey = (t: { date: string; amount: number; description: string }) =>
  `${t.date}|${t.amount.toFixed(2)}|${t.description.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 40)}`;
