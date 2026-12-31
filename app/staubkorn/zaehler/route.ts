import { checkMemoryRateLimit, ipFromRequest } from '@/lib/rate-limit-memory';
import { datenbank } from '../datenbank';

/** Ein Strich in der anonymen Liste des Spiels. Antwortet immer gleich: Fürs Spielen ist es egal, ob er ankam */
export async function POST(request: Request) {
  const leer = new Response(null, { status: 204 });
  // Die Adresse dient nur der Bremse und wird nirgends gespeichert
  if (!checkMemoryRateLimit(`staubkorn-strich:${ipFromRequest(request)}`, 30, 60_000).allowed) return leer;
  const was = (await request.text()).slice(0, 40);
  if (!/^[a-z][a-z0-9_]{1,23}$/.test(was)) return leer;
  await datenbank()?.rpc('staubkorn_zaehle', { p_was: was });
  return leer;
}
