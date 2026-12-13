export const COOKIE = 'ft_session';

export async function sessionToken(passcode: string) {
  const data = new TextEncoder().encode(`esther-finance:${passcode}`);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
