'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';

function LivePassbookContent() {
  const params = useSearchParams();
  const t = params.get('t') || '';
  const c = params.get('c') || '';
  const sig = params.get('sig') || '';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<any | null>(null);

  useEffect(() => {
    if (!c || !sig) {
      setError('Invalid passbook link. Please request a fresh link from the store.');
      setLoading(false);
      return;
    }
    fetch(`/api/treasury/public-passbook/?t=${encodeURIComponent(t)}&c=${encodeURIComponent(c)}&sig=${encodeURIComponent(sig)}`)
      .then((r) => r.json())
      .then((res) => {
        if (res.ok) setData(res);
        else setError(res.error || 'Unable to load passbook statement.');
      })
      .catch(() => setError('Network error while loading your live passbook.'))
      .finally(() => setLoading(false));
  }, [t, c, sig]);

  const fmtINR = (n: number) =>
    (n < 0 ? '-₹' : '₹') + Math.abs(Number(n || 0)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-200 flex items-center justify-center p-6 font-mono text-xs">
        LOADING VERIFIED LIVE PASSBOOK...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-200 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center space-y-3">
          <div className="font-mono text-xs font-bold text-rose-400 uppercase">ACCESS VERIFICATION FAILED</div>
          <p className="text-sm text-slate-300">{error}</p>
        </div>
      </div>
    );
  }

  const { firmName, party, entries, notices } = data;
  const net = Number(party.netBalance || 0);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-8">
      <div className="max-w-3xl mx-auto space-y-5">
        {/* Store Header */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-emerald-400">
              VERIFIED CUSTOMER DIGITAL PASSBOOK • READ-ONLY
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold mt-0.5">{firmName}</h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Account Holder: <strong className="text-slate-200">{party.name}</strong> ({party.mobile})
            </p>
          </div>
          <button
            onClick={() => window.print()}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold cursor-pointer self-start sm:self-center"
          >
            Print / Save PDF
          </button>
        </div>

        {/* Live Balance Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
            <div className="text-[10px] uppercase text-slate-400">Principal Balance</div>
            <div className={`text-xl font-extrabold mt-1 ${party.principal >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {fmtINR(party.principal)}
            </div>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
            <div className="text-[10px] uppercase text-slate-400">Accrued Interest</div>
            <div className="text-xl font-extrabold text-amber-400 mt-1">{fmtINR(party.accruedInterest)}</div>
            <div className="text-[10px] text-slate-500 mt-0.5">
              +{party.creditRateMonthly}% Cr / -{party.debitRateMonthly}% Dr
            </div>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
            <div className="text-[10px] uppercase text-slate-400">Net Live Balance</div>
            <div className={`text-xl font-extrabold mt-1 ${net >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {fmtINR(net)}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">
              {net < 0 ? `Due • Promise: ${party.promiseDate}` : 'Advance Credit Available'}
            </div>
          </div>
        </div>

        {/* Shop Notice Banners */}
        {notices && notices.length > 0 && (
          <div className="bg-slate-900/80 border border-amber-500/30 rounded-2xl p-4 space-y-2">
            <div className="font-mono text-[10px] font-bold uppercase text-amber-400">STORE ANNOUNCEMENTS & OFFERS</div>
            {notices.map((n: any, idx: number) => (
              <div key={idx} className="text-xs text-slate-300">
                <strong className="text-slate-100">{n.title}:</strong> {n.body}
              </div>
            ))}
          </div>
        )}

        {/* Passbook Ledger Entries */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between font-mono text-xs">
            <span className="font-bold">TRANSACTION HISTORY ({entries.length})</span>
            <span className="text-[10px] text-slate-400">Trust Score: {party.trustScore}/100</span>
          </div>
          <div className="divide-y divide-slate-800 font-mono text-xs">
            {entries.length === 0 ? (
              <div className="p-8 text-center text-slate-500">No ledger entries recorded yet.</div>
            ) : (
              entries.map((row: any, i: number) => (
                <div key={i} className="p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-slate-200">{row.desc}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">{row.date}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={row.cr > 0 ? 'text-emerald-400 font-extrabold' : 'text-rose-400 font-extrabold'}>
                      {row.cr > 0 ? `+₹${Number(row.cr).toLocaleString('en-IN')}` : `-₹${Number(row.dr).toLocaleString('en-IN')}`}
                    </div>
                    <div className="text-[10px] text-slate-400">Bal: {fmtINR(row.bal)}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function PublicLivePassbookPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-950 text-slate-300 p-8 font-mono text-xs">Loading Passbook...</div>}>
      <LivePassbookContent />
    </Suspense>
  );
}
