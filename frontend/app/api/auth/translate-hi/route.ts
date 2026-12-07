import { NextRequest, NextResponse } from 'next/server';
const c = new Map<string, string>();
async function tr(t: string): Promise<string> {
  if (c.has(t)) return c.get(t)!;
  try {
    const r = await fetch(`https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=en&tl=hi&q=${encodeURIComponent(t)}`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    const d = await r.json();
    const h = Array.isArray(d) ? (typeof d[0] === 'string' ? d[0] : Array.isArray(d[0]) ? d[0][0] : '') : '';
    if (h && h !== t) { c.set(t, h); return h; }
  } catch {}
  return t;
}
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  const u = Array.from(new Set<string>(Array.isArray(b?.texts) ? b.texts.map(String) : [])).slice(0, 100);
  const translations: Record<string, string> = {};
  await Promise.all(u.map(async (k: string) => { const v = await tr(k); if (v !== k) translations[k] = v; }));
  return NextResponse.json({ ok: true, translations });
}
