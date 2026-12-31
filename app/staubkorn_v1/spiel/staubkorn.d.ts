import type { ComponentType } from 'react';

/** Woran eine Anmeldung scheitert */
export type Refusal = 'login' | 'exists' | 'weak' | 'unconfirmed' | 'limit' | 'net';

export interface CloudSave {
  /** Zählt bei jedem Speichern hoch */
  rev: number;
  save: unknown;
}

/**
 * Konto des Spielers und sein Spielstand im Netz. Was dahintersteckt, weiß nur, wer das Spiel einbettet:
 * auf der Website ist es deren Anmeldung. Ohne Konto fehlt dieser Anschluss, und das Spiel speichert nur auf dem Gerät.
 */
export interface AccountPort {
  /** Wer ist angemeldet? null = niemand. Wirft ohne Netz */
  user(): Promise<{ id: string; name: string } | null>;
  /** null = hat geklappt */
  signIn(email: string, password: string): Promise<Refusal | null>;
  /** `mail`: Erst muss der Link in der E-Mail angeklickt werden */
  signUp(email: string, password: string): Promise<Refusal | 'mail' | null>;
  signOut(): Promise<void>;
  /** Spielstand dieses Kontos, null = noch keiner. Wirft ohne Netz */
  load(user: string): Promise<CloudSave | null>;
  /**
   * Speichert, wenn dort noch Fassung `rev` liegt (null = noch keine). Gibt die neue Fassung zurück, null = ein anderes Gerät war schneller.
   * `backup`: der Stand, der dabei verloren geht. Wirft ohne Netz
   */
  store(user: string, save: object, rev: number | null, backup?: unknown): Promise<number | null>;
  /** Seite für ein vergessenes Passwort */
  forgot?: string;
}

declare const StaubkornApp: ComponentType<{ account?: AccountPort; count?: (what: string) => void; feedback?: (text: string, about: Record<string, string | number>) => Promise<boolean> }>;
export default StaubkornApp;
