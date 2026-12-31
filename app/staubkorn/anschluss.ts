/** Ein Strich in der anonymen Liste: nur was passiert ist. Wer im Browser „nicht verfolgen“ eingestellt hat, zählt nicht mit */
export function zaehle(was: string) {
  const n = navigator as Navigator & { globalPrivacyControl?: boolean };
  if (n.globalPrivacyControl || n.doNotTrack === '1') return;
  // Ohne Cookies: Die Liste soll nicht wissen, wer spielt
  void fetch('/staubkorn/zaehler', { method: 'POST', body: was, credentials: 'omit', keepalive: true }).catch(() => {});
}

/** Rückmeldung abschicken. false = kam nicht an */
export async function melde(text: string, dazu: Record<string, string | number>) {
  const r = await fetch('/staubkorn/rueckmeldung', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', body: JSON.stringify({ text, dazu }) });
  return r.ok;
}
