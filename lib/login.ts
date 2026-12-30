/** Staff sign in with a short name. Accounts need an email, so a short name gets an address nobody can receive mail at. */
export function loginToEmail(login: string) {
  const value = login.trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return value;
  return /^[a-z0-9._-]{2,30}$/.test(value) ? `${value}@staff.pbmcatalogue.example.com` : null;
}
