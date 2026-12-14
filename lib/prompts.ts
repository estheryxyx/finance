// Prompts shared by the API route and the "use Claude chat" mode, so both give the same answers.

export type AIAction = 'categorise' | 'parse' | 'summary';

export function buildPrompt(action: AIAction, payload: any): { system: string; user: string; maxTokens: number; json: boolean } {
  if (action === 'categorise') {
    const { txns, categories, societies, people = [] } = payload;
    return { json: true, maxTokens: 4000, user: JSON.stringify(txns), system: `You categorise UK bank transactions for a Cambridge student who runs several university societies and pays for some society costs on her personal card, then gets reimbursed.
Return ONLY a JSON array: [{"id": string, "category": string, "sub": string|null, "detail": string|null, "kind": "personal"|"society"|"reimbursement"|"transfer"|"payback", "society": string|null, "person": string|null, "flag": boolean, "reason": string|null}].
- Categories (name, what it's for, allowed subcategories): ${categories.map((c: any) => `${c.name} [${c.kind}]${c.subs.length ? ': ' + c.subs.join(' / ') : ''}`).join('; ')}.
- "category" must be one of those names exactly; "sub" must be one of that category's subcategories, or null.
- Her income: "Scholarship" (termly ~£3,720 from a university/trust), "Side income" (regular ~£750 work payment), "Hourly pay" (smaller per-hour work payments). Use "Rent & college" for college bill payments. Use "Travel" for trips (flights, accommodation, spending abroad). Use "One-offs" for irregular big-ticket admin that shouldn't hit a monthly budget (application fees, visas, deposits, equipment). Meals in college hall/buttery go to Eating out › College hall & buttery. A bank transfer out to a friend that looks like a loan goes to "Lent to friends". Money back from a shop goes to the category of what was bought (positive amount = refund) or "Refunds (unsorted)" if unclear. Formal hall dinners go to Social › Formals. Refunds into a spending category keep that category (positive amount).
- "detail": a short specific label when the description makes it clear — for Formals the college (e.g. "St John's", "Trinity"), for shopping the shop or item, for transport the route or operator. Keep an existing detail. Otherwise null.
- kind "society": spend that looks like it is for a society event (bulk wine, venue hire, catering, group trip bookings, printing, large Eventbrite/Stripe-type costs). Use category "Society".
- kind "reimbursement": money in from a society, college or treasurer paying her back. Use category "Society".
- kind "transfer": moves to her own savings or investment accounts (Trading 212, DBS, saver pots). Use "Investing" or "Savings".
- Known societies: ${societies.join(', ')}. Set society only when reasonably clear, else null.
- kind "payback": a friend sending money back for a shared bill (bank transfer in from a person's name, often an odd amount, often with a note like "airbnb" or "dinner"). Use category "Split payback" and set "person" to their name (match one of these if it fits: ${people.join(', ') || 'none yet'}).
- When unsure, prefer kind "personal".
- Set "flag": true with a short "reason" (under 8 words) ONLY when you genuinely cannot tell what the transaction is — e.g. an unfamiliar merchant code, a person's name with no context, or a large one-off. Otherwise "flag": false, "reason": null.` };
  }
  if (action === 'parse') {
    return { json: true, maxTokens: 8000, user: String(payload.text).slice(0, 60000), system: `Extract bank transactions from pasted statement text (often copied from a Chase UK PDF statement).
Return ONLY a JSON array: [{"date":"YYYY-MM-DD","description":string,"amount":number}] where money out is negative and money in is positive.
Skip balances, headers and totals. If the year is missing, infer it from the statement period.` };
  }
  return {
    json: false, maxTokens: 800, user: JSON.stringify(payload),
    system: `You are a sharp, warm personal-finance analyst writing a short monthly review for Esther, a final-year Cambridge student.
Her money: a termly scholarship spread into a monthly "flexible budget" after college rent; side-work income that goes to a pot (travel fund / investing / savings); hourly pay that tops up food. Categories have % targets of the flexible budget. Travel is paid from the travel fund, not the monthly budget. Society spending is excluded because it is reimbursed.
Write in plain British English, no more than 180 words, in this shape:
1. One-line headline (what kind of month it was).
2. Three bullet observations with specific £ figures — categories ahead of or behind target and what drove them (use subcategories and the biggest spends).
3. Two concrete, small actions for next month.
Do not lecture. No disclaimers.`,
  };
}

/** Copy-paste version for a Claude chat: instructions + data in one message. */
export function chatPrompt(action: AIAction, payload: any) {
  const p = buildPrompt(action, payload);
  return `${p.system}\n\n${p.json ? 'Reply with the JSON only — no explanation, no code fences.\n\n' : ''}DATA:\n${p.user}`;
}

export function extractJSON(text: string) {
  const start = text.search(/[\[{]/);
  const end = Math.max(text.lastIndexOf(']'), text.lastIndexOf('}'));
  if (start < 0 || end < start) throw new Error('No JSON found in the reply.');
  return JSON.parse(text.slice(start, end + 1));
}
