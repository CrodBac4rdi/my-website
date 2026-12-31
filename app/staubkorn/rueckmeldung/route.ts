import { checkMemoryRateLimit, ipFromRequest } from '@/lib/rate-limit-memory';
import { datenbank } from '../datenbank';

const MAX = 1500;

/** Nur einfache Angaben, wenige und kurze */
const einfach = (d: unknown) => Object.fromEntries(Object.entries(typeof d === 'object' && d !== null && !Array.isArray(d) ? d : {}).filter(([k, v]) => /^[a-z]{1,16}$/.test(k) && (typeof v === 'number' || (typeof v === 'string' && v.length <= 40))).slice(0, 12));

/** Rückmeldung aus dem Spiel. 204 = angekommen */
export async function POST(request: Request) {
  // Die Adresse dient nur der Bremse und wird nirgends gespeichert
  if (!checkMemoryRateLimit(`staubkorn-meldung:${ipFromRequest(request)}`, 4, 10 * 60_000).allowed) return new Response(null, { status: 429 });
  const roh = await request.text();
  if (roh.length > 8000) return new Response(null, { status: 413 });
  let d: { text?: unknown; dazu?: unknown };
  try {
    d = JSON.parse(roh) ?? {};
  } catch {
    return new Response(null, { status: 400 });
  }
  const text = typeof d.text === 'string' ? d.text.trim() : '';
  if (text.length < 3 || text.length > MAX) return new Response(null, { status: 400 });
  const antwort = await datenbank()?.rpc('staubkorn_melde', { p_text: text, p_dazu: einfach(d.dazu) });
  return new Response(null, { status: antwort?.data === true ? 204 : 503 });
}
