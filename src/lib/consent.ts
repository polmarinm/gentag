/** The data notice in force. Changing what is recorded means a new one, and asking again. */
export const CONSENT_VERSION = "2026-12";
export const MIN_AGE = 14;

export const needsConsent = (p: { consent_version: string | null }) => p.consent_version !== CONSENT_VERSION;

export const consent = (yes: boolean) => ({ consent_version: CONSENT_VERSION, consent_at: yes ? new Date().toISOString() : null });
