// Gemeinsam für Server (Startseite, Route) und Client (Overlay).
export const WELCOME_COOKIE = 'horizon_welcomed';
export const WELCOME_ENTER_PATH = '/welcome/enter';

// Suchmaschinen und Link-Vorschauen bekommen kein Vollbild-Overlay (Google wertet das als
// störendes Interstitial; der Seiteninhalt ist identisch, nur das Intro entfällt).
// Messwerkzeuge wie Lighthouse/PageSpeed bewusst NICHT ausnehmen: Sie sollen den echten
// Erstbesuch messen, nicht nur den für wiederkehrende Besucher.
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|whatsapp|telegram|discord/i;

export function shouldShowWelcome(hasCookie: boolean, userAgent: string | null) {
  return !hasCookie && !BOT.test(userAgent ?? '');
}
