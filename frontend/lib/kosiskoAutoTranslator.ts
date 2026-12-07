'use client';
export type KosiskoLang = 'en' | 'hi';
const K = 'kosisko_auto_hi_v20';
const BASE_HI: Record<string, string> = {
  'Cash Treasury & Khata': 'नकद तिजोरी व खाता-बही',
  'Cash Treasury': 'नकद तिजोरी',
  'Khata': 'खाता-बही',
  'Accent': 'मुख्य रंग (एक्सेंट)', 'accent': 'मुख्य रंग (एक्सेंट)', 'sidebar': 'साइडबार', 'cards': 'कार्ड्स', 'borders': 'बॉर्डर', 'Carbon Fiber': 'कार्बन फाइबर',
  'Canvas Bg': 'बैकग्राउंड रंग',
  'Sidebar': 'साइडबार',
  'Top Bar': 'ऊपरी पट्टी',
  'Cards': 'कार्ड्स',
  'Borders': 'बॉर्डर',
  'Studio Customizer': 'स्टूडियो कस्टमाइज़र',
  'Carbon Fiber Weave': 'कार्बन फाइबर बुनावट',
  'Clean Solid': 'सादा ठोस रंग',
  'Architectural Grid': 'आर्किटेक्चरल ग्रिड',
  'Micro Dot Matrix': 'माइक्रो डॉट मैट्रिक्स',
  'Cyber Diagonal Mesh': 'साइबर विकर्ण जाली',
  'Isometric Hex Mesh': 'आइसोमेट्रिक हेक्स जाली',
  'Circuit Board Traces': 'सर्किट बोर्ड रेखाएं',
  'Topographic Waves': 'स्थलाकृतिक लहरें',
  'Blueprint Crosshairs': 'ब्लूप्रिंट क्रॉसहेयर',
  'Architectural Pinstripe': 'आर्किटेक्चरल धारीदार',
  'Command Dashboard': 'कमांड डैशबोर्ड',
  'App Marketplace': 'ऐप बाज़ार',
  'Profile Settings': 'प्रोफ़ाइल सेटिंग्स',
  'Security Hub': 'सुरक्षा केंद्र',
  'Security Hub (FIDO2)': 'सुरक्षा केंद्र (FIDO2)',
  'Workspace': 'कार्यस्थान',
};
let d: Record<string, string> = { ...BASE_HI }, ld = false, busy = false;
const load = () => { if (!ld && typeof window !== 'undefined') { ld = true; try { d = { ...JSON.parse(localStorage.getItem(K) || '{}'), ...BASE_HI }; } catch {} } };
const save = () => { try { localStorage.setItem(K, JSON.stringify({ ...d, ...BASE_HI })); } catch {} };
export const hasExplicitStoredKosiskoLang = (): KosiskoLang | null => {
  if (typeof window === 'undefined') return null;
  const v = localStorage.getItem('kosisko_global_lang') || document.cookie.match(/kosisko_global_lang=(hi|en)/)?.[1];
  return v === 'hi' || v === 'en' ? v : null;
};
export const readStoredKosiskoLang = (): KosiskoLang => hasExplicitStoredKosiskoLang() || 'en';
export const persistKosiskoLang = (l: KosiskoLang) => {
  if (typeof window === 'undefined') return;
  localStorage.setItem('kosisko_global_lang', l);
  document.cookie = `kosisko_global_lang=${l}; path=/; max-age=31536000; SameSite=Lax`;
  document.documentElement.setAttribute('data-kosisko-lang', l);
  window.dispatchEvent(new CustomEvent('kosisko-lang-change', { detail: l }));
  applyAutomaticDomLanguage(l);
};
const tm = new WeakMap<Text, string>(), am = new WeakMap<HTMLElement, any>(), fly = new Set<string>();
const norm = (t: string) => (t.length > 3 && t === t.toUpperCase() && /[A-Z]{3,}/.test(t)) ? t.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : t;
const skip = (t: string) => t === 'स्टूडियो' || !t || t.length < 2 || t.length > 360 || !/[A-Za-z]{2,}/.test(t) || /^(₹|\$|€|AC|GT|MRC|M\+|M-|GST|UPI|POS|CA|PDC|UTR|SHA#|Z-|AGT-|FY\d|HQ-|DS-|RE-|INV-|http|www\.|[\d\s.,:%+\-\/()•|✓]+$)/i.test(t) || /\.kosisko\.com$/i.test(t) || t === 'EN' || t === 'HI' || t === 'हिंदी';
function lookupHi(en: string, miss: string[]): string | null {
  if (BASE_HI[en]) return BASE_HI[en];
  if (d[en]) return d[en];
  const n = norm(en); const lo = en.toLowerCase(); for (const [bk, bv] of Object.entries(BASE_HI)) { if (bk.toLowerCase() === lo) return bv; }
  if (BASE_HI[n]) return BASE_HI[n];
  if (d[n]) return d[n];
  if (!/[\d₹$]/.test(en) && en.length <= 120) { miss.push(n); return null; }
  let changed = false, needFetch = false;
  const res = en.replace(/[A-Za-z][A-Za-z0-9\s&\/'()-]{1,80}[A-Za-z)]/g, (seg) => {
    const s = seg.trim(); if (skip(s)) return seg;
    const hit = BASE_HI[s] || d[s] || BASE_HI[norm(s)] || d[norm(s)];
    if (hit) { changed = true; return seg.replace(s, hit); }
    miss.push(s); needFetch = true; return seg;
  });
  if (changed && !needFetch) { d[en] = res; return res; }
  miss.push(en);
  return null;
}
async function pull(items: string[]) {
  const u = Array.from(new Set(items)).filter((s) => !BASE_HI[s] && !d[s] && !fly.has(s)).slice(0, 250);
  if (!u.length) return;
  u.forEach((s) => fly.add(s));
  try {
    const m: Record<string, string> = {}, texts = u.map((r) => { const n = norm(r); m[n] = r; return n; });
    const r = await fetch('/api/auth/translate-hi', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texts }) });
    const tr = (await r.json())?.translations || {};
    let add = 0;
    for (const [k, v] of Object.entries(tr)) {
      if (typeof v === 'string' && v && /[\u0900-\u097F]/.test(v) && !BASE_HI[k]) {
        d[m[k] || k] = v; d[k] = v; add++;
      }
    }
    if (add) { save(); if (readStoredKosiskoLang() === 'hi') applyAutomaticDomLanguage('hi'); }
  } catch {} finally { u.forEach((s) => fly.delete(s)); }
}
export function applyAutomaticDomLanguage(lang: KosiskoLang) {
  if (typeof document === 'undefined' || !document.body || busy) return;
  busy = true;
  try {
    load(); const miss: string[] = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n: Node | null;
    while ((n = w.nextNode())) {
      const tn = n as Text, p = tn.parentElement;
      if (!p || ['SCRIPT','STYLE','TEXTAREA','INPUT'].includes(p.tagName) || p.closest('[data-no-translate="true"]')) continue;
      const raw = tn.nodeValue || '', trm = raw.trim(); if (!trm) continue;
      if (!tm.has(tn)) { if (skip(trm)) continue; tm.set(tn, trm); }
      const en = tm.get(tn)!;
      if (lang === 'en') { if (trm !== en) tn.nodeValue = raw.replace(trm, en); lookupHi(en, miss); }
      else { const hi = lookupHi(en, miss); if (hi && trm !== hi) tn.nodeValue = raw.replace(trm, hi); }
    }
    document.querySelectorAll<HTMLElement>('input[placeholder],textarea[placeholder],[title]').forEach((el) => {
      if (el.closest('[data-no-translate="true"]')) return;
      const st = am.get(el) || {}, ph = el.getAttribute('placeholder'), ttl = el.getAttribute('title');
      if (ph && !st.ph && !skip(ph.trim())) st.ph = ph.trim();
      if (ttl && !st.ttl && !skip(ttl.trim())) st.ttl = ttl.trim();
      am.set(el, st);
      if (st.ph) { if (lang === 'en') el.setAttribute('placeholder', st.ph); else { const h = lookupHi(st.ph, miss); if (h) el.setAttribute('placeholder', h); } }
      if (st.ttl) { if (lang === 'en') el.setAttribute('title', st.ttl); else { const h = lookupHi(st.ttl, miss); if (h) el.setAttribute('title', h); } }
    });
    if (miss.length) pull(miss);
  } finally { busy = false; }
}
