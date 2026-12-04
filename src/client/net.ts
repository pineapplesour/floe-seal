export async function getJSON<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const j = (await r.json()) as T & { status?: string; message?: string };
  if (!r.ok) throw new Error(j.message ?? `HTTP ${r.status}`);
  return j;
}

export async function postJSON<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = (await r.json()) as T & { status?: string; message?: string };
  if (!r.ok) throw new Error(j.message ?? `HTTP ${r.status}`);
  return j;
}

export const fmtCountdown = (ms: number) => {
  const m = Math.max(0, Math.floor(ms / 60000));
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}h ${m % 60}m` : `${m}m`;
};

export const starStr = (n: number) => '★'.repeat(n) + '☆'.repeat(Math.max(0, 3 - n));
