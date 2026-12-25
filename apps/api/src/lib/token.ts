/**
 * URL-safe random token (base64url, no padding) for one-time invite links.
 * Only the hash of this token is stored (see routers/admin/team.ts).
 */
export function randomToken(bytes = 32): string {
  const buf = crypto.getRandomValues(new Uint8Array(bytes));
  let binary = "";
  for (const b of buf) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
