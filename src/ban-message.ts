/**
 * Teksten, en deaktiveret bruger ser ved login (Better-Auth admin-pluginets
 * BANNED_USER). Vises først efter korrekt kodeord, så årsagen må gerne stå.
 */
export const DEFAULT_BANNED_MESSAGE =
  "Din konto er deaktiveret. Kontakt din vejleder eller Simulant for at få den åbnet igen.";

export function bannedUserMessage(banReason: string | null | undefined): string {
  const reason = banReason?.trim();
  // Gamle manuelle bans har en engelsk standardtekst; den vises ikke for elever.
  if (!reason || reason === "Disabled by superadmin") return DEFAULT_BANNED_MESSAGE;
  return `Din konto er lukket: ${reason}.`;
}
