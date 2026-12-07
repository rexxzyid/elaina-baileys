/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export const mediaInput = value => typeof value === 'string' || value instanceof URL ? { url: value } : value;
