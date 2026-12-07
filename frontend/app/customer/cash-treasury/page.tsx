'use client';

import React, { useEffect, useState } from 'react';
import { readStoredKosiskoLang } from '@/lib/kosiskoAutoTranslator';

const DENOMS = [500, 200, 100, 50, 20, 10, 5, 2, 1];

export default function CashTreasuryPage() {
  const [branch, setBranch] = useState<'HQ-001' | 'RE-001'>('HQ-001');
  const [role, setRole] = useState<'OWNER' | 'MANAGER' | 'CASHIER'>('OWNER');
  const [subTab, setSubTab] = useState<'treasury' | 'khata' | 'banking' | 'recon'>('treasury');
  const [asOnDate, setAsOnDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [clockStr, setClockStr] = useState<string>('');
  const [toast, setToast] = useState<string | null>(null);

  // Live Backend State
  const [tenantSlug, setTenantSlug] = useState<string>('isolated_root');
  const [opening, setOpening] = useState<number>(20385);
  const [zReportLog, setZReportLog] = useState<{ zHash: string; closedAt: string; closingCash: number } | null>(null);
  const [closingDay, setClosingDay] = useState<boolean>(false);
  const [drawerNotes, setDrawerNotes] = useState<Record<string, number>>({
    '500': 28, '200': 20, '100': 9, '50': 24, '20': 4, '10': 5, '5': 1, '2': 43, '1': 64,
  });
  const [vouchers, setVouchers] = useState<any[]>([]);
  const [parties, setParties] = useState<any[]>([]);
  const [notices, setNotices] = useState<any[]>([
    {
      title: '"Your Service, Our Commitment"',
      body: '1. All valued customers are requested to collect a computerized GST invoice at the counter. Any remaining balance is safely credited with monthly interest to your registered mobile number.',
      image: '',
    },
  ]);
  const [noticeIdx, setNoticeIdx] = useState(0);

  // Filters
  const [fltFy, setFltFy] = useState('ALL');
  const [fltCode, setFltCode] = useState('');
  const [fltName, setFltName] = useState('');
  const [fltBill, setFltBill] = useState('');

  // Voucher Modal State
  const [vchOpen, setVchOpen] = useState(false);
  const [vchType, setVchType] = useState('Cash Receipt');
  const [vchPayMode, setVchPayMode] = useState('Physical Cash');
  const [vchPosBill, setVchPosBill] = useState('');
  const [vchCode, setVchCode] = useState('');
  const [vchName, setVchName] = useState('');
  const [vchAmount, setVchAmount] = useState('');
  const [vchSplitUpi, setVchSplitUpi] = useState('0');
  const [vchUtr, setVchUtr] = useState('');
  const [vchRemark, setVchRemark] = useState('');
  const [excessAction, setExcessAction] = useState('KHATA_CREDIT');
  const [inNotes, setInNotes] = useState<Record<number, number>>({});
  const [outNotes, setOutNotes] = useState<Record<number, number>>({});

  // Passbook & Notice Editor Modals
  const [selectedParty, setSelectedParty] = useState<any | null>(null);
  const [pbFilterRange, setPbFilterRange] = useState<'ALL' | '30D' | 'FY'>('ALL');
  const [intCalcDays, setIntCalcDays] = useState<string>('30');
  const [postingPartyInt, setPostingPartyInt] = useState<boolean>(false);
  const [noticeEditOpen, setNoticeEditOpen] = useState(false);
  const [editNoticeTitle, setEditNoticeTitle] = useState('');
  const [editNoticeBody, setEditNoticeBody] = useState('');
  const [editNoticeImg, setEditNoticeImg] = useState('');

  // Global Theme Language Sync (EN | HI)
  const [lang, setLang] = useState<'en' | 'hi'>(() => readStoredKosiskoLang());

  // Party Credit Limit & Interest Terms Editor Modal
  const [termsParty, setTermsParty] = useState<any | null>(null);
  const [editCreditLimit, setEditCreditLimit] = useState('10000');
  const [editCrRate, setEditCrRate] = useState('0.75');
  const [editDrRate, setEditDrRate] = useState('1.50');
  const [editPromiseDate, setEditPromiseDate] = useState('Regular');
  const [savingTerms, setSavingTerms] = useState(false);

  // Phase 1: Khata Search, Filter Chips & Party Role Tags
  const [khataSearch, setKhataSearch] = useState('');
  const [khataFilter, setKhataFilter] = useState<'ALL' | 'DUE' | 'ADVANCE' | 'OVERDUE' | 'CUSTOMER' | 'SUPPLIER'>('ALL');
  const [partyTags, setPartyTags] = useState<Record<string, 'CUSTOMER' | 'SUPPLIER'>>({});

  // Phase 1: Vyapaar Smart Counter Calculator State
  const [calcOpen, setCalcOpen] = useState(false);
  const [calcDisplay, setCalcDisplay] = useState('0');
  const [calcPrev, setCalcPrev] = useState<number | null>(null);
  const [calcOp, setCalcOp] = useState<string | null>(null);
  const [calcResetNext, setCalcResetNext] = useState(false);
  const [calcMemory, setCalcMemory] = useState<number>(0);
  const [calcGrandTotal, setCalcGrandTotal] = useState<number>(0);
  const [calcTape, setCalcTape] = useState<{ expr: string; result: string; time: string }[]>([]);
  const [calcTapeIdx, setCalcTapeIdx] = useState<number>(-1);

  // Field Agents & PDC Cheques State
  const [agents, setAgents] = useState([
    { id: 'AGT-01', agent: 'Deepak (Route Salesman)', shop: 'Verma Kirana, Nainpur', mobile: '9826044120', amount: 3000, notes: '500x6', status: 'Pending Handover' },
    { id: 'AGT-02', agent: 'Deepak (Route Salesman)', shop: 'Shree Ganesh Traders', mobile: '9425118822', amount: 1500, notes: '500x3', status: 'Pending Handover' },
  ]);
  const [newAgentName, setNewAgentName] = useState('');
  const [newAgentShop, setNewAgentShop] = useState('');
  const [newAgentMobile, setNewAgentMobile] = useState('');
  const [newAgentAmount, setNewAgentAmount] = useState('');
  const [newAgentNotes, setNewAgentNotes] = useState('');

  const [cheques, setCheques] = useState<any[]>([]);
  const [chqNo, setChqNo] = useState('');
  const [chqBank, setChqBank] = useState('');
  const [chqParty, setChqParty] = useState('');
  const [chqDate, setChqDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [chqAmount, setChqAmount] = useState('');

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4200);
  };

  const loadTreasuryFromServer = async (targetBranch = branch) => {
    try {
      const res = await fetch(`/api/treasury/state/?branch=${targetBranch}`, { credentials: 'include' });
      const data = await res.json();
      if (data.ok) {
        if (data.tenant) setTenantSlug(data.tenant);
        setOpening(data.opening ?? 20385);
        if (data.drawerNotes) setDrawerNotes(data.drawerNotes);
        setVouchers(data.vouchers || []);
        setParties(data.parties || []);
        setCheques(data.cheques || []);
        if (data.notices && data.notices.length > 0) setNotices(data.notices);
      }
    } catch {}
  };

  useEffect(() => {
    loadTreasuryFromServer(branch);
  }, [branch]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      const attr = document.documentElement.getAttribute('data-kosisko-lang');
      if (attr === 'hi' || attr === 'en') setLang(attr);
    }
    const onLangChange = (e: any) => {
      if (e?.detail === 'hi' || e?.detail === 'en') setLang(e.detail);
    };
    window.addEventListener('kosisko-lang-change', onLangChange);
    return () => window.removeEventListener('kosisko-lang-change', onLangChange);
  }, []);

  const tr = (en: string, hi: string) => (lang === 'hi' ? hi : en);

  useEffect(() => {
    const t = setInterval(() => {
      setClockStr(new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }));
    }, 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (notices.length <= 1) return;
    const t = setInterval(() => setNoticeIdx((i) => (i + 1) % notices.length), 6500);
    return () => clearInterval(t);
  }, [notices.length]);

  const fmtINR = (n: number) => (n < 0 ? '-' : '') + '₹ ' + Math.abs(Math.round(n)).toLocaleString('en-IN');

  // Theme-Bound Inline Styles (100% synced with Kosisko Studio Customizer CSS Variables!)
  const sPrimaryBtn: React.CSSProperties = {
    backgroundColor: 'var(--accent)',
    color: 'var(--accent-contrast, #07090E)',
    fontFamily: 'var(--font-family)',
  };
  const sSecondaryBtn: React.CSSProperties = {
    backgroundColor: 'var(--surface-2)',
    color: 'var(--card-text)',
    border: '1px solid var(--border-strong, var(--border-color))',
    fontFamily: 'var(--font-family)',
  };
  const sInputStyle: React.CSSProperties = {
    backgroundColor: 'var(--surface-input)',
    color: 'var(--text-primary)',
    border: '1px solid var(--border-strong, var(--border-color))',
    fontFamily: 'var(--font-family)',
  };
  const sAccentPill: React.CSSProperties = {
    backgroundColor: 'rgba(var(--accent-rgb, 245, 158, 11), 0.14)',
    color: 'var(--accent)',
    border: '1px solid rgba(var(--accent-rgb, 245, 158, 11), 0.38)',
  };
  const sModalSurface: React.CSSProperties = {
    backgroundColor: 'var(--surface-popover, var(--surface-2))',
    color: 'var(--card-text, var(--text-primary))',
    border: '1px solid var(--border-strong, var(--border-color))',
    fontFamily: 'var(--font-family)',
  };

  // Calculations
  let totalReceiptCash = 0;
  let totalPaymentCash = 0;
  let totalOnlineUpi = 0;
  let totalDrawings = 0;

  vouchers.forEach((v) => {
    if (v.date === asOnDate) {
      if (['Cash Receipt', 'Advance Deposit', 'Change'].includes(v.type)) {
        totalReceiptCash += Number(v.cashPart || 0);
        totalOnlineUpi += Number(v.upiPart || 0);
      } else if (v.type === 'Owner Drawings') {
        totalDrawings += Number(v.amount || 0);
        totalPaymentCash += Number(v.amount || 0);
      } else {
        totalPaymentCash += Number(v.amount || 0);
      }
    }
  });

  const systemClosing = opening + totalReceiptCash - totalPaymentCash;
  const actualDrawerCash = DENOMS.reduce((acc, d) => acc + d * Number(drawerNotes[String(d)] || 0), 0);
  const drawerDiff = actualDrawerCash - systemClosing;

  const totalAdvance = parties.filter((p) => p.principal > 0).reduce((s, p) => s + p.principal, 0);
  const totalUdhaar = parties.filter((p) => p.principal < 0).reduce((s, p) => s + Math.abs(p.principal), 0);
  const netInterest = parties.reduce((s, p) => s + (p.accruedInterest || 0), 0);

  // Voucher Math
  const amtNum = parseFloat(vchAmount) || 0;
  const splitUpiNum = vchPayMode === 'Split (Cash + UPI)' ? parseFloat(vchSplitUpi) || 0 : vchPayMode === 'UPI / QR Online' ? amtNum : 0;
  const cashExpected = Math.max(0, amtNum - splitUpiNum);
  const totIn = DENOMS.reduce((s, d) => s + d * (inNotes[d] || 0), 0);
  const totOut = DENOMS.reduce((s, d) => s + d * (outNotes[d] || 0), 0);
  const isOutflow = ['Cash Payment', 'Owner Drawings', 'Staff Advance'].includes(vchType);
  const netCashHandled = isOutflow ? totOut : totIn - totOut;
  const cashDiff = vchPayMode === 'Physical Cash' || vchPayMode === 'Split (Cash + UPI)' ? netCashHandled - cashExpected : 0;

  const handleLookupParty = (val: string) => {
    setVchCode(val);
    const hit = parties.find((p) => p.mobile === val.trim());
    if (hit) setVchName(hit.name);
  };

  const handleSaveVoucher = async () => {
    if (!vchName.trim() || amtNum <= 0) {
      notify('Please enter Party Name and valid Amount.');
      return;
    }

    let khataDelta = 0;
    let khataNote = vchRemark.trim() || 'Verified Treasury Entry';
    if (vchCode.trim()) {
      if (vchType === 'Advance Deposit') {
        khataDelta = amtNum;
        khataNote = `+${fmtINR(amtNum)} Advance Credited`;
      } else if (vchType === 'Udhaar Sale') {
        khataDelta = -amtNum;
        khataNote = `${fmtINR(amtNum)} Added to Udhaar`;
      } else if (cashDiff > 0 && excessAction === 'KHATA_CREDIT') {
        khataDelta = cashDiff;
        khataNote = `+${fmtINR(cashDiff)} Extra Cash Credited to Khata`;
      } else if (cashDiff < 0 && totIn > 0 && excessAction === 'KHATA_UDHAAR') {
        khataDelta = cashDiff;
        khataNote = `${fmtINR(Math.abs(cashDiff))} Short Added to Udhaar`;
      }
    }

    const finalCashPart =
      vchPayMode === 'Physical Cash' || vchPayMode === 'Split (Cash + UPI)'
        ? totIn > 0
          ? totIn - totOut
          : cashExpected
        : 0;

    const res = await fetch(`/api/treasury/state/?branch=${branch}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        action: 'create_voucher',
        date: asOnDate,
        time: clockStr || new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }),
        code: vchCode.trim() || 'WALK-IN',
        name: vchName.trim(),
        type: vchType,
        payMode: vchPayMode,
        posBill: vchPosBill,
        amount: amtNum,
        cashPart: finalCashPart,
        upiPart: splitUpiNum,
        utr: vchUtr,
        khataNote,
        khataDelta,
        staff: role === 'OWNER' ? 'Arpit (Owner)' : role === 'MANAGER' ? 'Manager' : 'Cashier',
        inNotes,
        outNotes,
      }),
    });
    const data = await res.json();
    if (data.ok) {
      setVchOpen(false);
      setVchCode('');
      setVchName('');
      setVchAmount('');
      setVchSplitUpi('0');
      setVchUtr('');
      setVchRemark('');
      setInNotes({});
      setOutNotes({});
      await loadTreasuryFromServer(branch);
      notify(`Voucher ${data.voucher_no} saved & hash-locked (${data.audit_hash})!`);
    }
  };

  // Load/save local Customer/Supplier tags
  useEffect(() => {
    try {
      const saved = localStorage.getItem('kosisko_khata_party_tags_v1');
      if (saved) setPartyTags(JSON.parse(saved));
    } catch {}
  }, []);

  const togglePartyTag = (mobile: string) => {
    setPartyTags((prev) => {
      const next: Record<string, 'CUSTOMER' | 'SUPPLIER'> = { ...prev, [mobile]: prev[mobile] === 'SUPPLIER' ? 'CUSTOMER' : 'SUPPLIER' };
      try { localStorage.setItem('kosisko_khata_party_tags_v1', JSON.stringify(next)); } catch {}
      return next;
    });
  };

  // Quick Entry from Party Row (Receive Jama or Give Udhaar)
  const openQuickPartyVoucher = (party: any, mode: 'JAMA' | 'UDHAAR') => {
    setVchCode(party.mobile || '');
    setVchName(party.name || '');
    setVchAmount('');
    setVchSplitUpi('0');
    setVchUtr('');
    if (mode === 'JAMA') {
      setVchType('Advance Deposit');
      setVchPayMode('Physical Cash');
      setVchRemark('Quick Khata Jama Receipt');
    } else {
      setVchType('Udhaar Sale');
      setVchPayMode('Khata Credit');
      setVchRemark('Quick Khata Udhaar Entry');
    }
    setVchOpen(true);
  };

  // 1-Click WhatsApp Payment Reminder
  const sendWhatsAppReminder = (party: any) => {
    const net = (party.principal || 0) + (party.accruedInterest || 0);
    const dueAmt = Math.abs(net);
    const rawPhone = String(party.mobile || '').replace(/\D/g, '');
    const waPhone = rawPhone.length === 10 ? `91${rawPhone}` : rawPhone;
    const liveUrl = buildLivePassbookUrl(party);
    const msg =
      `Hello *${party.name}*,\n\n` +
      `This is a friendly payment reminder regarding your account balance of *${fmtINR(dueAmt)}* (Udhaar Due).\n` +
      `Scheduled Promise Date: *${party.promiseDate || 'At your earliest convenience'}*\n\n` +
      (liveUrl ? `View your live digital passbook & statement: ${liveUrl}\n\n` : '') +
      `Thank you for your continued business!`;
    const url = waPhone
      ? `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    notify(`WhatsApp payment reminder opened for ${party.name}`);
  };

  // Vyapaar Smart Calculator Engine
  const calcInputDigit = (d: string) => {
    if (calcResetNext) {
      setCalcDisplay(d === '.' ? '0.' : d);
      setCalcResetNext(false);
      return;
    }
    if (d === '.' && calcDisplay.includes('.')) return;
    setCalcDisplay(calcDisplay === '0' && d !== '.' ? d : calcDisplay + d);
  };

  const calcCompute = (a: number, b: number, op: string): number => {
    if (op === '+') return a + b;
    if (op === '-') return a - b;
    if (op === '×') return a * b;
    if (op === '÷') return b === 0 ? 0 : a / b;
    return b;
  };

  const calcPressOp = (nextOp: string) => {
    const cur = parseFloat(calcDisplay) || 0;
    if (calcPrev !== null && calcOp && !calcResetNext) {
      const res = Number(calcCompute(calcPrev, cur, calcOp).toFixed(4));
      setCalcPrev(res);
      setCalcDisplay(String(res));
    } else {
      setCalcPrev(cur);
    }
    setCalcOp(nextOp);
    setCalcResetNext(true);
  };

  const calcPressEquals = () => {
    const cur = parseFloat(calcDisplay) || 0;
    if (calcPrev === null || !calcOp) return;
    const res = Number(calcCompute(calcPrev, cur, calcOp).toFixed(4));
    const expr = `${calcPrev} ${calcOp} ${cur}`;
    const entry = { expr, result: String(res), time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) };
    setCalcTape((prev) => [entry, ...prev].slice(0, 40));
    setCalcTapeIdx(-1);
    setCalcGrandTotal((gt) => Number((gt + res).toFixed(4)));
    setCalcDisplay(String(res));
    setCalcPrev(null);
    setCalcOp(null);
    setCalcResetNext(true);
  };

  const calcApplyPercent = () => {
    const cur = parseFloat(calcDisplay) || 0;
    if (calcPrev !== null && calcOp) {
      const pctVal = Number(((calcPrev * cur) / 100).toFixed(4));
      setCalcDisplay(String(pctVal));
    } else {
      setCalcDisplay(String(Number((cur / 100).toFixed(4))));
    }
  };

  const calcApplyGst = (rate: number, mode: 'ADD' | 'REMOVE') => {
    const base = parseFloat(calcDisplay) || 0;
    if (base === 0) return;
    const res = mode === 'ADD'
      ? Number((base * (1 + rate / 100)).toFixed(2))
      : Number((base / (1 + rate / 100)).toFixed(2));
    const taxAmt = Number(Math.abs(res - base).toFixed(2));
    const label = mode === 'ADD' ? `${base} + ${rate}% GST (Tax ₹${taxAmt})` : `${base} - ${rate}% GST (Tax ₹${taxAmt})`;
    setCalcTape((prev) => [{ expr: label, result: String(res), time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) }, ...prev].slice(0, 40));
    setCalcDisplay(String(res));
    setCalcResetNext(true);
  };

  const calcClearAll = () => {
    setCalcDisplay('0');
    setCalcPrev(null);
    setCalcOp(null);
    setCalcResetNext(false);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === 'c' || e.key === 'C')) {
        e.preventDefault();
        setCalcOpen((v) => !v);
        return;
      }
      if (!calcOpen) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (/^[0-9.]$/.test(e.key)) { e.preventDefault(); calcInputDigit(e.key); }
      else if (e.key === '+') { e.preventDefault(); calcPressOp('+'); }
      else if (e.key === '-') { e.preventDefault(); calcPressOp('-'); }
      else if (e.key === '*') { e.preventDefault(); calcPressOp('×'); }
      else if (e.key === '/') { e.preventDefault(); calcPressOp('÷'); }
      else if (e.key === '%') { e.preventDefault(); calcApplyPercent(); }
      else if (e.key === 'Enter' || e.key === '=') { e.preventDefault(); calcPressEquals(); }
      else if (e.key === 'Backspace') {
        e.preventDefault();
        setCalcDisplay((d) => (d.length > 1 ? d.slice(0, -1) : '0'));
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setCalcOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Keep selectedParty synced when parties refresh from server
  useEffect(() => {
    if (!selectedParty) return;
    const fresh = parties.find((p) => p.mobile === selectedParty.mobile);
    if (fresh) setSelectedParty(fresh);
  }, [parties]);

  // Post Pro-Rata Interest for a Specific Party
  const handlePostSinglePartyInterest = async (party: any, daysCount: number, computedAmt: number) => {
    if (computedAmt <= 0) {
      notify('Interest amount must be greater than ₹0.');
      return;
    }
    setPostingPartyInt(true);
    try {
      const res = await fetch(`/api/treasury/state/?branch=${branch}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'post_party_interest',
          mobile: party.mobile,
          days: daysCount,
          amount: computedAmt,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        await loadTreasuryFromServer(branch);
        notify(`Posted ${fmtINR(data.posted_amount)} interest to ${party.name}'s passbook!`);
      } else {
        notify(data.error || 'Could not post interest.');
      }
    } catch {
      notify('Network error posting interest.');
    } finally {
      setPostingPartyInt(false);
    }
  };

  // Update Promise Date for Today's Collection Follow-up
  const handleUpdatePromiseDate = async (party: any, promiseDate: string) => {
    try {
      await fetch(`/api/treasury/state/?branch=${branch}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'update_promise_date',
          mobile: party.mobile,
          promiseDate,
        }),
      });
      await loadTreasuryFromServer(branch);
      notify(`Updated follow-up schedule for ${party.name}`);
    } catch {}
  };

  // Print / Save PDF Bank-Style Passbook Statement
  const handlePrintPassbookStatement = (party: any, rows: any[]) => {
    const net = (party.principal || 0) + (party.accruedInterest || 0);
    const win = window.open('', '_blank', 'width=820,height=900');
    if (!win) {
      notify('Please allow pop-ups to print/save PDF statement.');
      return;
    }
    const rowsHtml = rows
      .map(
        (r) => `
        <tr>
          <td style="padding:8px;border-bottom:1px solid #e2e8f0;font-size:12px;">${r.date || ''}</td>
          <td style="padding:8px;border-bottom:1px solid #e2e8f0;font-size:12px;">${r.desc || ''}</td>
          <td style="padding:8px;border-bottom:1px solid #e2e8f0;font-size:12px;text-align:right;color:#059669;font-weight:700;">${r.cr > 0 ? '+₹' + Number(r.cr).toLocaleString('en-IN') : '-'}</td>
          <td style="padding:8px;border-bottom:1px solid #e2e8f0;font-size:12px;text-align:right;color:#e11d48;font-weight:700;">${r.dr > 0 ? '-₹' + Number(r.dr).toLocaleString('en-IN') : '-'}</td>
          <td style="padding:8px;border-bottom:1px solid #e2e8f0;font-size:12px;text-align:right;font-weight:800;">₹${Number(r.bal || 0).toLocaleString('en-IN')}</td>
        </tr>`
      )
      .join('');
    win.document.write(`
      <html>
        <head><title>${party.name} - Khata Statement</title></head>
        <body style="font-family:system-ui,-apple-system,sans-serif;padding:28px;color:#0f172a;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:14px;margin-bottom:18px;">
            <div>
              <div style="font-size:11px;font-weight:700;letter-spacing:1px;color:#475569;">DIGITAL KHATA PASSBOOK STATEMENT</div>
              <h2 style="margin:4px 0;font-size:22px;">${party.name}</h2>
              <div style="font-size:13px;color:#334155;">Mobile / Code: <strong>${party.mobile}</strong> • Trust Score: <strong>${party.trustScore}/100</strong></div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:12px;color:#475569;">Statement Date: ${new Date().toLocaleDateString('en-IN')}</div>
              <div style="font-size:13px;margin-top:4px;">Principal: <strong>₹${Number(party.principal || 0).toLocaleString('en-IN')}</strong></div>
              <div style="font-size:13px;">Accrued Interest: <strong>₹${Number(party.accruedInterest || 0).toLocaleString('en-IN')}</strong></div>
              <div style="font-size:16px;font-weight:800;margin-top:4px;color:${net >= 0 ? '#059669' : '#e11d48'};">
                Net Balance: ₹${Number(net).toLocaleString('en-IN')} (${net < 0 ? 'Udhaar Due' : 'Advance'})
              </div>
            </div>
          </div>
          <table style="width:100%;border-collapse:collapse;">
            <thead>
              <tr style="background:#f1f5f9;text-align:left;font-size:11px;text-transform:uppercase;">
                <th style="padding:8px;">Date & Time</th>
                <th style="padding:8px;">Particulars / Description</th>
                <th style="padding:8px;text-align:right;">Credit (+)</th>
                <th style="padding:8px;text-align:right;">Debit (-)</th>
                <th style="padding:8px;text-align:right;">Running Bal</th>
              </tr>
            </thead>
            <tbody>${rowsHtml || '<tr><td colspan="5" style="padding:16px;text-align:center;">No entries found.</td></tr>'}</tbody>
          </table>
          <div style="margin-top:24px;font-size:11px;color:#64748b;text-align:center;">
            Computer-Generated Verified Digital Passbook • Kosisko Enterprise Ledger
          </div>
          <script>window.onload = function(){ window.print(); };</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  // Feature #4: Customer Self-Service Read-Only Live Passbook URL Builder
  const buildLivePassbookUrl = (party: any) => {
    if (typeof window === 'undefined' || !party?.mobile || !party?.publicSig) return '';
    return `${window.location.origin}/passbook/live?t=${encodeURIComponent(tenantSlug)}&c=${encodeURIComponent(party.mobile)}&sig=${encodeURIComponent(party.publicSig)}`;
  };

  const handleCopyLivePassbookLink = (party: any) => {
    const url = buildLivePassbookUrl(party);
    if (!url) {
      notify('Live passbook link is unavailable for this account.');
      return;
    }
    navigator.clipboard?.writeText(url);
    notify(`Copied live read-only passbook link for ${party.name}!`);
  };

  // Feature #6: End-of-Day Z-Report & Cash Drawer Lock
  const handleCloseDayZReport = async () => {
    setClosingDay(true);
    try {
      const res = await fetch(`/api/treasury/state/?branch=${branch}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'close_day_zreport',
          role,
          actualDrawerCash,
          drawerNotes,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        setZReportLog({
          zHash: data.z_hash,
          closedAt: data.closed_at,
          closingCash: Number(data.new_opening || actualDrawerCash),
        });
        await loadTreasuryFromServer(branch);
        notify(`Day Closed (${data.z_hash})! Tomorrow's Opening Balance locked at ${fmtINR(Number(data.new_opening || actualDrawerCash))}.`);
      } else {
        notify(data.error || 'Only Owner or Manager can close the daily cash drawer.');
      }
    } catch {
      notify('Network error while closing day Z-Report.');
    } finally {
      setClosingDay(false);
    }
  };

  // Add new field collection entry
  const handleAddFieldCollection = () => {
    const amt = parseFloat(newAgentAmount) || 0;
    if (!newAgentName.trim() || !newAgentShop.trim() || amt <= 0) {
      notify('Please enter Salesman Name, Shop/Party Name, and valid Amount.');
      return;
    }
    setAgents((prev) => [
      {
        id: `AGT-${String(prev.length + 1).padStart(2, '0')}`,
        agent: newAgentName.trim(),
        shop: newAgentShop.trim(),
        mobile: newAgentMobile.trim(),
        amount: amt,
        notes: newAgentNotes.trim() || 'Cash Collection',
        status: 'Pending Handover',
      },
      ...prev,
    ]);
    setNewAgentName('');
    setNewAgentShop('');
    setNewAgentMobile('');
    setNewAgentAmount('');
    setNewAgentNotes('');
    notify('Route salesman collection logged for handover verification.');
  };

  // Settle a Field Agent Collection directly into Main Drawer & Party Khata
  const handleSettleAgentHandover = async (entry: any) => {
    if (entry.status === 'Settled in Drawer') return;
    try {
      const res = await fetch(`/api/treasury/state/?branch=${branch}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'create_voucher',
          date: asOnDate,
          time: clockStr || new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }),
          code: entry.mobile || 'WALK-IN',
          name: entry.shop,
          type: 'Cash Receipt',
          payMode: 'Physical Cash',
          amount: entry.amount,
          cashPart: entry.amount,
          upiPart: 0,
          khataNote: `Route Recovery via ${entry.agent} (${entry.notes})`,
          khataDelta: entry.mobile ? entry.amount : 0,
          staff: entry.agent,
          inNotes: {},
          outNotes: {},
        }),
      });
      const data = await res.json();
      if (data.ok) {
        setAgents((prev) => prev.map((a) => (a.id === entry.id ? { ...a, status: 'Settled in Drawer' } : a)));
        await loadTreasuryFromServer(branch);
        notify(`Settled ${fmtINR(entry.amount)} from ${entry.agent} into Main Drawer (${data.voucher_no})!`);
      }
    } catch {
      notify('Network error while settling route collection.');
    }
  };

  // Add PDC Cheque to Vault
  const handleAddPdcCheque = async () => {
    const amt = parseFloat(chqAmount) || 0;
    if (!chqNo.trim() || !chqBank.trim() || !chqParty.trim() || amt <= 0) {
      notify('Please fill Cheque No, Bank Name, Party Name, and Amount.');
      return;
    }
    const res = await fetch(`/api/treasury/state/?branch=${branch}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        action: 'add_pdc_cheque',
        cheque_no: chqNo.trim(),
        bank_name: chqBank.trim(),
        party_name: chqParty.trim(),
        clearing_date: chqDate,
        amount: amt,
        status: 'PDC Vault',
      }),
    });
    const data = await res.json();
    if (data.ok) {
      setChqNo('');
      setChqBank('');
      setChqParty('');
      setChqAmount('');
      await loadTreasuryFromServer(branch);
      notify('PDC Cheque added to Digital Vault!');
    }
  };

  const handleUpdateChequeStatus = async (dbId: number, status: string) => {
    await fetch(`/api/treasury/state/?branch=${branch}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ action: 'update_pdc_status', db_id: dbId, status }),
    });
    await loadTreasuryFromServer(branch);
    notify(`Cheque status updated to ${status}`);
  };

  const openTermsEditor = (party: any) => {
    setTermsParty(party);
    setEditCreditLimit(String(party.creditLimit ?? 10000));
    setEditCrRate(String(party.creditRateMonthly ?? 0.75));
    setEditDrRate(String(party.debitRateMonthly ?? 1.5));
    setEditPromiseDate(String(party.promiseDate || 'Regular'));
  };

  const handleSavePartyTerms = async () => {
    if (!termsParty) return;
    setSavingTerms(true);
    try {
      const res = await fetch(`/api/treasury/state/?branch=${branch}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'update_party_terms',
          mobile: termsParty.mobile,
          creditLimit: parseFloat(editCreditLimit) || 0,
          creditRateMonthly: parseFloat(editCrRate) || 0,
          debitRateMonthly: parseFloat(editDrRate) || 0,
          promiseDate: editPromiseDate,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        setTermsParty(null);
        await loadTreasuryFromServer(branch);
        notify(`Updated Credit Limit & Interest Terms for ${termsParty.name}!`);
      }
    } catch {
      notify('Network error saving party terms.');
    } finally {
      setSavingTerms(false);
    }
  };

  const handlePostInterestCycle = async () => {
    const res = await fetch(`/api/treasury/state/?branch=${branch}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ action: 'post_interest_cycle' }),
    });
    if ((await res.json()).ok) {
      await loadTreasuryFromServer(branch);
      notify('Monthly Dual-Rate Interest posted to Passbooks!');
    }
  };

  const handleDeleteVoucher = async (voucherNo: string) => {
    if (role !== 'OWNER') {
      notify('Only Owner role can delete vouchers.');
      return;
    }
    const res = await fetch(`/api/treasury/state/?branch=${branch}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ action: 'delete_voucher', role, voucher_no: voucherNo }),
    });
    if ((await res.json()).ok) {
      await loadTreasuryFromServer(branch);
      notify(`Voucher ${voucherNo} deleted.`);
    }
  };

  const filteredVouchers = vouchers.filter((v) => {
    if (fltFy !== 'ALL' && v.fy !== fltFy) return false;
    if (fltCode && !String(v.code || '').toLowerCase().includes(fltCode.toLowerCase())) return false;
    if (fltName && !String(v.name || '').toLowerCase().includes(fltName.toLowerCase())) return false;
    if (fltBill && !String(v.id || '').toLowerCase().includes(fltBill.toLowerCase()) && !String(v.posBill || '').toLowerCase().includes(fltBill.toLowerCase())) return false;
    return true;
  });

  const activeNotice = notices[noticeIdx] || notices[0];

  return (
    <div className="workspace-container w-full space-y-4 sm:space-y-5 pb-12 overflow-x-hidden" style={{ fontFamily: 'var(--font-family)', color: 'var(--text-primary)' }}>
      {toast && (
        <div className="os-card p-3.5 text-xs font-bold flex items-center justify-between" style={sAccentPill}>
          <span>{toast}</span>
          <button onClick={() => setToast(null)} className="px-2 cursor-pointer">✕</button>
        </div>
      )}

      {/* Header Strip (Fully Responsive for Mobile & Desktop + 100% Theme-Aligned) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4" style={{ borderBottom: '1px solid var(--border-color)' }}>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-widest" style={{ color: 'var(--accent)' }}>
            <span>OMNICHANNEL TREASURY & AUTO-KHATA</span>
            <span>•</span>
            <span className="text-emerald-500">{clockStr || 'LIVE SYNC'}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold mt-0.5 leading-tight" style={{ color: 'var(--text-primary)' }}>
            {tr('Cash Denomination, Split-Pay & FinTech Ledger', 'नकद तिजोरी, स्प्लिट-पे और स्मार्ट खाता-बही')}
          </h1>
        </div>

        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as any)}
            style={sInputStyle}
            className="w-full sm:w-auto px-3 py-2.5 rounded-xl font-mono text-xs font-bold cursor-pointer"
          >
            <option value="OWNER">Role: Owner (Full Control)</option>
            <option value="MANAGER">Role: Manager (Audit)</option>
            <option value="CASHIER">Role: Cashier (Entry Only • Locked)</option>
          </select>

          <div className="grid grid-cols-3 sm:flex items-center gap-2 w-full sm:w-auto">
            <div className="col-span-1 inline-flex p-1 rounded-xl font-mono text-xs justify-center" style={sSecondaryBtn}>
              {(['HQ-001', 'RE-001'] as const).map((b) => (
                <button
                  key={b}
                  onClick={() => setBranch(b)}
                  style={branch === b ? sPrimaryBtn : { color: 'var(--card-muted)' }}
                  className="px-2 py-1 rounded-lg font-bold cursor-pointer flex-1 text-center"
                >
                  {b.split('-')[0]}
                </button>
              ))}
            </div>

            <input
              type="date"
              value={asOnDate}
              onChange={(e) => setAsOnDate(e.target.value)}
              style={sInputStyle}
              className="col-span-2 px-3 py-2 rounded-xl font-mono text-xs font-bold w-full"
            />
          </div>

          <div className="grid grid-cols-4 sm:flex items-center gap-2 w-full sm:w-auto">
            <button
              onClick={() => setVchOpen(true)}
              style={sPrimaryBtn}
              className="col-span-2 px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer shadow-md text-center"
            >
              {tr('+ New Voucher / Khata', '+ नया वाउचर / खाता एंट्री')}
            </button>

            <button
              onClick={() => setCalcOpen((v) => !v)}
              style={calcOpen ? sPrimaryBtn : sSecondaryBtn}
              title="Vyapaar Counter Calculator (Alt+C)"
              className="col-span-1 px-3 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer text-center"
            >
              🧮 Calc
            </button>

            <button
              onClick={() => window.print()}
              style={sSecondaryBtn}
              className="col-span-1 px-3 py-2.5 rounded-xl text-xs font-bold cursor-pointer text-center"
            >
              Print
            </button>
          </div>
        </div>
      </div>

      {/* 4 Navigation Tabs (Mobile-Friendly Horizontal Scroll / Grid) */}
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
        {[
          { id: 'treasury', label: '1. Cash & Notes' },
          { id: 'khata', label: `2. Khata & Interest (${parties.length})` },
          { id: 'banking', label: '3. Field Agents & PDC' },
          { id: 'recon', label: '4. UPI UTR & CA Pack' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSubTab(t.id as any)}
            style={subTab === t.id ? sPrimaryBtn : sSecondaryBtn}
            className="px-3.5 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer transition-all text-center truncate"
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: TREASURY & DENOMINATION */}
      {subTab === 'treasury' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Denomination Table ₹500 to ₹1 */}
            <div className="lg:col-span-4 os-card p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between pb-2.5" style={{ borderBottom: '1px solid var(--border-color)' }}>
                <div>
                  <div className="font-mono text-[10px] font-bold uppercase" style={{ color: 'var(--accent)' }}>LIVE DRAWER NOTES</div>
                  <h2 className="text-sm font-extrabold" style={{ color: 'var(--card-text)' }}>Denomination As On {asOnDate}</h2>
                </div>
                <span className="px-2 py-0.5 rounded font-mono text-[10px] font-bold" style={sAccentPill}>₹500 – ₹1</span>
              </div>
              <table className="w-full font-mono text-xs">
                <thead>
                  <tr className="text-[10px] uppercase" style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--card-muted)' }}>
                    <th className="py-1.5 text-left">Note</th>
                    <th className="py-1.5 text-center">Nos</th>
                    <th className="py-1.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {DENOMS.map((d) => {
                    const nos = Number(drawerNotes[String(d)] || 0);
                    return (
                      <tr key={d} style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td className="py-1.5 font-bold" style={{ color: 'var(--card-text)' }}>₹ {d}</td>
                        <td className="py-1.5 text-center" style={{ color: 'var(--card-muted)' }}>{nos}</td>
                        <td className="py-1.5 text-right font-bold" style={{ color: 'var(--card-text)' }}>{(d * nos).toLocaleString('en-IN')}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="pt-2 space-y-1.5 font-mono text-xs">
                <div className="flex justify-between">
                  <span style={{ color: 'var(--card-muted)' }}>Actual Physical Cash:</span>
                  <span className="font-extrabold" style={{ color: 'var(--card-text)' }}>{fmtINR(actualDrawerCash)}</span>
                </div>
                <div className="flex justify-between">
                  <span style={{ color: 'var(--card-muted)' }}>Bal As Per System:</span>
                  <span className="font-bold" style={{ color: 'var(--accent)' }}>{fmtINR(systemClosing)}</span>
                </div>
                <div className="flex justify-between pt-1.5" style={{ borderTop: '1px solid var(--border-color)' }}>
                  <span className="font-bold" style={{ color: 'var(--card-text)' }}>Excess / Short:</span>
                  <span className="font-extrabold" style={{ color: drawerDiff === 0 ? '#10B981' : 'var(--accent)' }}>
                    {drawerDiff === 0 ? '₹ 0 (Exact ✓)' : fmtINR(drawerDiff)}
                  </span>
                </div>
              </div>
            </div>

            {/* Omnichannel Cash Balance Pulse (100% Dynamic Studio Theme!) */}
            <div className="lg:col-span-4 os-card conic-beam-hero p-4 sm:p-5 flex flex-col justify-between space-y-3">
              <div className="space-y-2.5">
                <div className="pb-2.5" style={{ borderBottom: '1px solid var(--border-color)' }}>
                  <div className="font-mono text-[10px] font-bold uppercase" style={{ color: 'var(--accent)' }}>TREASURY & KHATA PULSE</div>
                  <h2 className="text-sm font-extrabold" style={{ color: 'var(--card-text)' }}>Balance Sheet ({branch})</h2>
                </div>
                <div className="p-2.5 rounded-xl flex justify-between text-xs" style={{ backgroundColor: 'var(--surface-1)', border: '1px solid var(--border-color)' }}>
                  <span style={{ color: 'var(--card-muted)' }}>Opening Cash Balance</span>
                  <span className="font-mono font-bold" style={{ color: 'var(--card-text)' }}>{fmtINR(opening)}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex justify-between text-xs">
                  <span className="font-bold text-emerald-500">Total Cash Receipt (Inflow)</span>
                  <span className="font-mono font-extrabold text-emerald-500">+ {fmtINR(totalReceiptCash)}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 flex justify-between text-xs">
                  <span className="font-bold text-rose-500">Total Cash Payment (Outflow)</span>
                  <span className="font-mono font-extrabold text-rose-500">- {fmtINR(totalPaymentCash)}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs font-mono">
                  <div className="p-2 rounded-xl" style={{ backgroundColor: 'var(--surface-1)', border: '1px solid var(--border-color)' }}>
                    <div className="text-[9px]" style={{ color: 'var(--card-muted)' }}>UPI / QR</div>
                    <div className="font-extrabold mt-0.5" style={{ color: 'var(--accent)' }}>{fmtINR(totalOnlineUpi)}</div>
                  </div>
                  <div className="p-2 rounded-xl" style={{ backgroundColor: 'var(--surface-1)', border: '1px solid var(--border-color)' }}>
                    <div className="text-[9px]" style={{ color: 'var(--card-muted)' }}>Khata Net</div>
                    <div className="font-extrabold mt-0.5" style={{ color: 'var(--card-text)' }}>{fmtINR(totalAdvance - totalUdhaar)}</div>
                  </div>
                  <div className="p-2 rounded-xl" style={{ backgroundColor: 'var(--surface-1)', border: '1px solid var(--border-color)' }}>
                    <div className="text-[9px]" style={{ color: 'var(--card-muted)' }}>Drawings</div>
                    <div className="font-extrabold mt-0.5" style={{ color: 'var(--card-text)' }}>{fmtINR(totalDrawings)}</div>
                  </div>
                </div>
              </div>

              {/* Closing Physical Cash Box — Uses Studio Theme --accent & --accent-contrast! */}
              <div className="p-4 rounded-2xl flex items-center justify-between shadow-lg transition-colors" style={sPrimaryBtn}>
                <div>
                  <div className="font-mono text-[10px] font-bold uppercase opacity-85">Closing Physical Cash</div>
                  <div className="text-xs font-semibold opacity-95">Drawer Counter</div>
                </div>
                <div className="font-mono text-2xl font-extrabold">{fmtINR(systemClosing)}</div>
              </div>
            </div>

            {/* Animated Notice & Photo Carousel */}
            <div className="lg:col-span-4 os-card p-4 sm:p-5 flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between pb-2.5" style={{ borderBottom: '1px solid var(--border-color)' }}>
                <div>
                  <div className="font-mono text-[10px] font-bold uppercase" style={{ color: 'var(--accent)' }}>ANIMATED DISPLAY BOARD</div>
                  <h2 className="text-sm font-extrabold" style={{ color: 'var(--card-text)' }}>Shop Notice & Offer Photo</h2>
                </div>
                <button
                  onClick={() => {
                    setEditNoticeTitle(activeNotice?.title || '');
                    setEditNoticeBody(activeNotice?.body || '');
                    setEditNoticeImg(activeNotice?.image || '');
                    setNoticeEditOpen(true);
                  }}
                  style={sAccentPill}
                  className="px-2.5 py-1 rounded-lg font-mono text-[10px] font-bold cursor-pointer"
                >
                  + Photo / Edit
                </button>
              </div>
              <div className="flex-1 p-4 rounded-2xl flex flex-col justify-between space-y-2" style={{ backgroundColor: 'var(--surface-1)', border: '1px solid var(--border-color)' }}>
                {activeNotice?.image && (
                  <img src={activeNotice.image} alt="Notice Banner" className="w-full h-28 object-cover rounded-xl" />
                )}
                <h3 className="text-sm font-extrabold" style={{ color: 'var(--card-text)' }}>{activeNotice?.title}</h3>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--card-muted)' }}>{activeNotice?.body}</p>
                <div className="flex items-center justify-between pt-2 font-mono text-[10px]" style={{ borderTop: '1px solid var(--border-color)', color: 'var(--card-muted)' }}>
                  <span>Slide {noticeIdx + 1} / {notices.length}</span>
                  <div className="space-x-1">
                    <button onClick={() => setNoticeIdx((noticeIdx - 1 + notices.length) % notices.length)} style={sSecondaryBtn} className="px-2 py-0.5 rounded cursor-pointer">‹</button>
                    <button onClick={() => setNoticeIdx((noticeIdx + 1) % notices.length)} style={sSecondaryBtn} className="px-2 py-0.5 rounded cursor-pointer">›</button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Multi-Filter Immutable Audit Report */}
          <div className="os-card overflow-hidden">
            <div className="p-4 space-y-3" style={{ borderBottom: '1px solid var(--border-color)' }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-mono text-[10px] font-bold uppercase" style={{ color: 'var(--accent)' }}>ZERO-FRAUD IMMUTABLE AUDIT LEDGER</div>
                  <h2 className="text-base font-extrabold" style={{ color: 'var(--card-text)' }}>Continuous Multi-Year Report</h2>
                </div>
                <select value={fltFy} onChange={(e) => setFltFy(e.target.value)} style={sInputStyle} className="px-3 py-2 rounded-xl font-mono text-xs font-bold">
                  <option value="ALL">All Financial Years (Continuous)</option>
                  <option value="2026-27">FY 2026-27 (Active)</option>
                  <option value="2025-26">FY 2025-26</option>
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input value={fltCode} onChange={(e) => setFltCode(e.target.value)} style={sInputStyle} placeholder="Search Mobile / A/c / Aadhaar..." className="px-3 py-2.5 rounded-xl font-mono text-xs" />
                <input value={fltName} onChange={(e) => setFltName(e.target.value)} style={sInputStyle} placeholder="Search Party Name..." className="px-3 py-2.5 rounded-xl text-xs" />
                <input value={fltBill} onChange={(e) => setFltBill(e.target.value)} style={sInputStyle} placeholder="Search Voucher / POS Bill No..." className="px-3 py-2.5 rounded-xl font-mono text-xs" />
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="font-mono text-[10px] uppercase" style={{ borderBottom: '1px solid var(--border-color)', backgroundColor: 'var(--surface-1)', color: 'var(--card-muted)' }}>
                    <th className="py-3 px-4">Voucher & Hash</th>
                    <th className="py-3 px-4">Date & Time</th>
                    <th className="py-3 px-4">Party & Mobile</th>
                    <th className="py-3 px-4">Mode & Khata Note</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredVouchers.length === 0 ? (
                    <tr><td colSpan={6} className="py-8 text-center" style={{ color: 'var(--card-muted)' }}>No vouchers yet — tap "+ New Voucher / Khata" above to add your first entry!</td></tr>
                  ) : (
                    filteredVouchers.map((v) => {
                      const isRec = ['Cash Receipt', 'Advance Deposit', 'Change'].includes(v.type);
                      return (
                        <tr key={v.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                          <td className="py-3 px-4 font-mono">
                            <div className="font-bold" style={{ color: 'var(--accent)' }}>{v.id} <span className="text-[9px] text-emerald-500">{v.hash}</span></div>
                            <div className="text-[10px]" style={{ color: 'var(--card-muted)' }}>{v.staff}</div>
                          </td>
                          <td className="py-3 px-4 font-mono">
                            <div className="font-bold" style={{ color: 'var(--card-text)' }}>{v.date}</div>
                            <div className="text-[10px] text-emerald-500">{v.time}</div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold" style={{ color: 'var(--card-text)' }}>{v.name}</div>
                            <div className="font-mono text-[10px]" style={{ color: 'var(--card-muted)' }}>{v.code}</div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold" style={{ color: 'var(--card-text)' }}>{v.type} ({v.payMode})</div>
                            <div className="font-mono text-[10px]" style={{ color: 'var(--accent)' }}>{v.khataNote}</div>
                          </td>
                          <td className={`py-3 px-4 text-right font-mono font-extrabold ${isRec ? 'text-emerald-500' : 'text-rose-500'}`}>
                            {isRec ? '+ ' : '- '}{fmtINR(v.amount)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {role === 'OWNER' ? (
                              <button onClick={() => handleDeleteVoucher(v.id)} className="px-2.5 py-1 rounded bg-rose-500/15 text-rose-500 font-mono text-[10px] font-bold cursor-pointer">
                                Delete
                              </button>
                            ) : (
                              <span className="font-mono text-[10px]" style={{ color: 'var(--card-muted)' }}>Locked</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CUSTOMER KHATA & DUAL-RATE INTEREST */}
      {subTab === 'khata' && (() => {
        const filteredParties = parties.filter((p) => {
          const q = khataSearch.trim().toLowerCase();
          if (q && !(String(p.name || '').toLowerCase().includes(q) || String(p.mobile || '').toLowerCase().includes(q))) {
            return false;
          }
          const net = (p.principal || 0) + (p.accruedInterest || 0);
          const roleTag = partyTags[p.mobile] || 'CUSTOMER';
          if (khataFilter === 'DUE') return net < 0;
          if (khataFilter === 'ADVANCE') return net > 0;
          if (khataFilter === 'OVERDUE') return net < 0 && String(p.promiseDate || '').toLowerCase().includes('today');
          if (khataFilter === 'CUSTOMER') return roleTag === 'CUSTOMER';
          if (khataFilter === 'SUPPLIER') return roleTag === 'SUPPLIER';
          return true;
        });

        return (
          <div className="space-y-4">
            {/* 4 Live KPI Command Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              <div className="os-card p-4">
                <div className="font-mono text-[10px] uppercase text-rose-500 font-bold">{tr('Total Receivable (Market Udhaar)', 'कुल बाजार उधार (लेना बाकी)')}</div>
                <div className="font-mono text-2xl font-extrabold text-rose-500 mt-1">{fmtINR(totalUdhaar)}</div>
                <div className="font-mono text-[10px] mt-1" style={{ color: 'var(--card-muted)' }}>
                  {parties.filter((p) => (p.principal || 0) < 0).length} Parties Due
                </div>
              </div>

              <div className="os-card p-4">
                <div className="font-mono text-[10px] uppercase text-emerald-500 font-bold">{tr('Total Advance Deposits', 'कुल एडवांस जमा राशि')}</div>
                <div className="font-mono text-2xl font-extrabold text-emerald-500 mt-1">{fmtINR(totalAdvance)}</div>
                <div className="font-mono text-[10px] mt-1" style={{ color: 'var(--card-muted)' }}>
                  {parties.filter((p) => (p.principal || 0) > 0).length} Advance Accounts
                </div>
              </div>

              <div className="os-card p-4">
                <div className="font-mono text-[10px] uppercase text-sky-400 font-bold">{tr('Live Cash Drawer Balance', 'तिजोरी लाइव नकद बैलेंस')}</div>
                <div className="font-mono text-2xl font-extrabold text-sky-400 mt-1">{fmtINR(actualDrawerCash)}</div>
                <div className="font-mono text-[10px] mt-1" style={{ color: 'var(--card-muted)' }}>
                  Today Inflow: {fmtINR(totalReceiptCash)}
                </div>
              </div>

              <div className="os-card p-4 flex items-center justify-between gap-2">
                <div>
                  <div className="font-mono text-[10px] uppercase font-bold" style={{ color: 'var(--accent)' }}>{tr('Net Accrued Interest', 'कुल संचित ब्याज (Net Interest)')}</div>
                  <div className="font-mono text-2xl font-extrabold mt-1" style={{ color: 'var(--accent)' }}>{fmtINR(netInterest)}</div>
                </div>
                <button onClick={handlePostInterestCycle} style={sPrimaryBtn} className="px-3 py-2 rounded-xl text-xs font-extrabold cursor-pointer">
                  Post Interest
                </button>
              </div>
            </div>

            {/* Feature #5: Today's Promise / Collection Due Board */}
            {(() => {
              const todayStr = new Date().toISOString().slice(0, 10);
              const dueTodayList = parties.filter((p) => {
                const net = (p.principal || 0) + (p.accruedInterest || 0);
                if (net >= 0) return false;
                const pd = String(p.promiseDate || '').toLowerCase();
                if (pd.includes('today') || pd.includes('overdue') || pd.includes('scheduled')) return true;
                if (/^\d{4}-\d{2}-\d{2}$/.test(pd) && pd <= todayStr) return true;
                return false;
              });
              if (dueTodayList.length === 0) return null;
              return (
                <div className="os-card p-3.5 sm:p-4 space-y-2.5" style={{ borderLeft: '4px solid #f43f5e' }}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-mono text-[10px] font-extrabold uppercase text-rose-500">
                        TODAY'S COLLECTION & PROMISE FOLLOW-UP ({dueTodayList.length})
                      </div>
                      <div className="text-xs font-bold" style={{ color: 'var(--card-text)' }}>
                        Priority follow-up list for accounts scheduled today or overdue
                      </div>
                    </div>
                    <div className="font-mono text-xs font-extrabold text-rose-500">
                      Target Recovery: {fmtINR(dueTodayList.reduce((s, p) => s + Math.abs((p.principal || 0) + (p.accruedInterest || 0)), 0))}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                    {dueTodayList.map((dp) => {
                      const dueAmt = Math.abs((dp.principal || 0) + (dp.accruedInterest || 0));
                      return (
                        <div key={`due-${dp.mobile}`} className="p-3 rounded-xl flex items-center justify-between gap-2" style={{ backgroundColor: 'var(--surface-1)', border: '1px solid var(--border-color)' }}>
                          <div className="min-w-0">
                            <div className="font-bold text-xs truncate" style={{ color: 'var(--card-text)' }}>{dp.name}</div>
                            <div className="font-mono text-[10px] text-rose-400 font-extrabold">Due: {fmtINR(dueAmt)}</div>
                            <div className="font-mono text-[9px]" style={{ color: 'var(--card-muted)' }}>{dp.mobile} • {dp.promiseDate}</div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              onClick={() => openQuickPartyVoucher(dp, 'JAMA')}
                              className="px-2 py-1 rounded-lg bg-emerald-500/20 text-emerald-400 font-mono text-[10px] font-extrabold cursor-pointer"
                            >
                              + Receive
                            </button>
                            <button
                              onClick={() => sendWhatsAppReminder(dp)}
                              className="px-2 py-1 rounded-lg bg-green-600 text-white font-mono text-[10px] font-extrabold cursor-pointer"
                            >
                              WA
                            </button>
                            <button
                              onClick={() => handleUpdatePromiseDate(dp, 'Next Week')}
                              title="Reschedule Promise Date"
                              style={sSecondaryBtn}
                              className="px-2 py-1 rounded-lg font-mono text-[10px] font-bold cursor-pointer"
                            >
                              Defer
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* Smart Search & Filter Chips */}
            <div className="os-card p-3 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={khataSearch}
                  onChange={(e) => setKhataSearch(e.target.value)}
                  placeholder="Search by party name, mobile number, or customer code..."
                  style={sInputStyle}
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs font-semibold"
                />
                {khataSearch && (
                  <button
                    onClick={() => setKhataSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold opacity-70 hover:opacity-100 cursor-pointer"
                  >
                    ✕
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] font-bold">
                {(
                  [
                    { id: 'ALL', label: `All (${parties.length})` },
                    { id: 'DUE', label: 'Udhaar Due' },
                    { id: 'ADVANCE', label: 'Advance Credit' },
                    { id: 'OVERDUE', label: "Today's Collection" },
                    { id: 'CUSTOMER', label: 'Customers' },
                    { id: 'SUPPLIER', label: 'Suppliers' },
                  ] as const
                ).map((chip) => (
                  <button
                    key={chip.id}
                    onClick={() => setKhataFilter(chip.id)}
                    style={khataFilter === chip.id ? sPrimaryBtn : sSecondaryBtn}
                    className="px-2.5 py-1.5 rounded-lg cursor-pointer transition"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Party Ledger Table with Quick Jama/Udhaar & 1-Click WhatsApp Reminder */}
            <div className="os-card overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="font-mono text-[10px] uppercase" style={{ borderBottom: '1px solid var(--border-color)', backgroundColor: 'var(--surface-1)', color: 'var(--card-muted)' }}>
                    <th className="py-3 px-4">Party, Tag & Trust</th>
                    <th className="py-3 px-4">Principal</th>
                    <th className="py-3 px-4">Interest (Cr/Dr)</th>
                    <th className="py-3 px-4 text-right">Net Balance</th>
                    <th className="py-3 px-4 text-right">Quick Entry & Recovery</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredParties.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center font-mono text-xs" style={{ color: 'var(--card-muted)' }}>
                        No matching party accounts found. Adjust filters or click "+ New Voucher / Khata".
                      </td>
                    </tr>
                  ) : (
                    filteredParties.map((p) => {
                      const net = (p.principal || 0) + (p.accruedInterest || 0);
                      const roleTag = partyTags[p.mobile] || 'CUSTOMER';
                      return (
                        <tr key={p.mobile} style={{ borderBottom: '1px solid var(--border-color)' }}>
                          <td className="py-3 px-4">
                            <div className="flex flex-wrap items-center gap-1.5 font-bold" style={{ color: 'var(--card-text)' }}>
                              <span>{p.name}</span>
                              <button
                                onClick={() => togglePartyTag(p.mobile)}
                                title="Click to switch Customer / Supplier tag"
                                className={`px-1.5 py-0.5 rounded font-mono text-[9px] font-bold cursor-pointer ${
                                  roleTag === 'SUPPLIER'
                                    ? 'bg-amber-500/20 text-amber-400'
                                    : 'bg-sky-500/20 text-sky-400'
                                }`}
                              >
                                {roleTag}
                              </button>
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500 font-mono text-[9px]">
                                Trust {p.trustScore}/100
                              </span>
                            </div>
                            {(() => {
                              const limit = Number(p.creditLimit || 10000);
                              const used = p.principal < 0 ? Math.abs(p.principal) : 0;
                              const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
                              const overLimit = limit > 0 && used > limit;
                              return (
                                <div className="mt-1 space-y-1">
                                  <div className="font-mono text-[10px] flex flex-wrap items-center gap-1.5" style={{ color: 'var(--card-muted)' }}>
                                    <span>{p.mobile} • {p.promiseDate || 'Regular'}</span>
                                    <span>• Limit: {fmtINR(limit)}</span>
                                    {overLimit && (
                                      <span className="px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-400 font-extrabold">
                                        OVER LIMIT
                                      </span>
                                    )}
                                  </div>
                                  {used > 0 && limit > 0 && (
                                    <div className="w-40 h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--surface-1)' }}>
                                      <div
                                        className={`h-full ${overLimit ? 'bg-rose-500' : pct >= 80 ? 'bg-amber-400' : 'bg-emerald-500'}`}
                                        style={{ width: `${pct}%` }}
                                      />
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                          </td>
                          <td className={`py-3 px-4 font-mono font-bold ${p.principal >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                            {fmtINR(p.principal)}
                          </td>
                          <td className="py-3 px-4 font-mono" style={{ color: 'var(--card-text)' }}>
                            <div className="font-bold" style={{ color: 'var(--accent)' }}>{fmtINR(p.accruedInterest)}</div>
                            <div className="text-[10px]" style={{ color: 'var(--card-muted)' }}>+{p.creditRateMonthly}% / -{p.debitRateMonthly}%</div>
                          </td>
                          <td className={`py-3 px-4 text-right font-mono font-extrabold ${net >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                            {fmtINR(net)}
                            <div className="text-[9px] font-semibold uppercase">
                              {net < 0 ? 'Receivable Due' : net > 0 ? 'Advance Credit' : 'Settled'}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              <button
                                onClick={() => openQuickPartyVoucher(p, 'JAMA')}
                                className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25 font-mono text-[10px] font-extrabold cursor-pointer"
                              >
                                + Receive
                              </button>
                              <button
                                onClick={() => openQuickPartyVoucher(p, 'UDHAAR')}
                                className="px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-500 hover:bg-rose-500/25 font-mono text-[10px] font-extrabold cursor-pointer"
                              >
                                - Give Due
                              </button>
                              {net < 0 && (
                                <button
                                  onClick={() => sendWhatsAppReminder(p)}
                                  className="px-2.5 py-1 rounded-lg bg-green-600 text-white hover:bg-green-500 font-mono text-[10px] font-extrabold cursor-pointer"
                                  title="Send 1-Click WhatsApp Payment Reminder"
                                >
                                  WhatsApp
                                </button>
                              )}
                              <button
                                onClick={() => openTermsEditor(p)}
                                style={sSecondaryBtn}
                                className="px-2 py-1 rounded-lg font-mono text-[10px] font-bold cursor-pointer"
                                title="Edit Credit Limit, Interest Rates & Promise Date"
                              >
                                Terms
                              </button>
                              <button
                                onClick={() => setSelectedParty(p)}
                                style={sAccentPill}
                                className="px-2.5 py-1 rounded-lg font-mono text-[10px] font-bold cursor-pointer"
                              >
                                Passbook
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* TAB 3: FIELD AGENTS & PDC CHEQUES */}
      {subTab === 'banking' && (() => {
        const pendingAgents = agents.filter((a) => a.status !== 'Settled in Drawer');
        const pendingTotal = pendingAgents.reduce((s, a) => s + Number(a.amount || 0), 0);
        const activePdcTotal = cheques.filter((c) => c.status === 'PDC Vault' || c.status === 'Deposited').reduce((s, c) => s + Number(c.amount || 0), 0);

        return (
          <div className="space-y-4">
            {/* Part A: Field Salesman Route Collection & Drawer Handover */}
            <div className="os-card p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3" style={{ borderBottom: '1px solid var(--border-color)' }}>
                <div>
                  <div className="font-mono text-[10px] font-bold uppercase text-emerald-500">
                    FIELD SALESMAN ROUTE COLLECTION • PENDING HANDOVER: {fmtINR(pendingTotal)}
                  </div>
                  <h3 className="text-base font-extrabold" style={{ color: 'var(--card-text)' }}>
                    Live Route Recovery & Agent Cash Handover to Main Drawer
                  </h3>
                </div>
                {pendingAgents.length > 0 && (
                  <button
                    onClick={async () => {
                      for (const item of pendingAgents) {
                        await handleSettleAgentHandover(item);
                      }
                    }}
                    style={sPrimaryBtn}
                    className="px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer"
                  >
                    Settle All Pending ({fmtINR(pendingTotal)})
                  </button>
                )}
              </div>

              {/* Log New Field Collection Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
                <input
                  value={newAgentName}
                  onChange={(e) => setNewAgentName(e.target.value)}
                  placeholder="Salesman Name"
                  style={sInputStyle}
                  className="px-3 py-2 rounded-xl text-xs font-semibold"
                />
                <input
                  value={newAgentShop}
                  onChange={(e) => setNewAgentShop(e.target.value)}
                  placeholder="Party / Shop Name"
                  style={sInputStyle}
                  className="px-3 py-2 rounded-xl text-xs font-semibold"
                />
                <input
                  value={newAgentMobile}
                  onChange={(e) => setNewAgentMobile(e.target.value)}
                  placeholder="Party Mobile (Khata Sync)"
                  style={sInputStyle}
                  className="px-3 py-2 rounded-xl text-xs font-mono"
                />
                <input
                  type="number"
                  value={newAgentAmount}
                  onChange={(e) => setNewAgentAmount(e.target.value)}
                  placeholder="Amount (INR)"
                  style={sInputStyle}
                  className="px-3 py-2 rounded-xl text-xs font-mono font-bold"
                />
                <input
                  value={newAgentNotes}
                  onChange={(e) => setNewAgentNotes(e.target.value)}
                  placeholder="Denomination / Note"
                  style={sInputStyle}
                  className="px-3 py-2 rounded-xl text-xs"
                />
                <button
                  onClick={handleAddFieldCollection}
                  style={sAccentPill}
                  className="px-3 py-2 rounded-xl text-xs font-extrabold cursor-pointer"
                >
                  + Log Route Cash
                </button>
              </div>

              {/* Agent Collection Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {agents.map((a) => {
                  const isSettled = a.status === 'Settled in Drawer';
                  return (
                    <div key={a.id} className="p-3.5 rounded-xl flex items-center justify-between gap-3 font-mono" style={{ backgroundColor: 'var(--surface-1)', border: '1px solid var(--border-color)' }}>
                      <div className="min-w-0">
                        <div className="font-bold truncate" style={{ color: 'var(--card-text)' }}>{a.agent} → {a.shop}</div>
                        <div className="text-[10px] mt-0.5" style={{ color: 'var(--card-muted)' }}>
                          {a.mobile ? `Khata: ${a.mobile} • ` : ''}{a.notes}
                        </div>
                        <div className={`text-[10px] font-bold mt-0.5 ${isSettled ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {a.status}
                        </div>
                      </div>
                      <div className="text-right shrink-0 space-y-1.5">
                        <div className="font-extrabold text-sm text-emerald-500">{fmtINR(a.amount)}</div>
                        {!isSettled && (
                          <button
                            onClick={() => handleSettleAgentHandover(a)}
                            style={sPrimaryBtn}
                            className="px-2.5 py-1 rounded-lg text-[10px] font-extrabold cursor-pointer block ml-auto"
                          >
                            Accept & Post
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Part B: PDC Cheque Clearing Vault */}
            <div className="os-card p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3" style={{ borderBottom: '1px solid var(--border-color)' }}>
                <div>
                  <div className="font-mono text-[10px] font-bold uppercase text-sky-400">
                    POST-DATED CHEQUE (PDC) CLEARING VAULT • ACTIVE PIPELINE: {fmtINR(activePdcTotal)}
                  </div>
                  <h3 className="text-base font-extrabold" style={{ color: 'var(--card-text)' }}>
                    Cheque Custody, Bank Deposit & Clearing Tracker
                  </h3>
                </div>
              </div>

              {/* Add PDC Cheque Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
                <input
                  value={chqNo}
                  onChange={(e) => setChqNo(e.target.value)}
                  placeholder="Cheque No (e.g. 004821)"
                  style={sInputStyle}
                  className="px-3 py-2 rounded-xl text-xs font-mono"
                />
                <input
                  value={chqBank}
                  onChange={(e) => setChqBank(e.target.value)}
                  placeholder="Bank Name (SBI / HDFC)"
                  style={sInputStyle}
                  className="px-3 py-2 rounded-xl text-xs font-semibold"
                />
                <input
                  value={chqParty}
                  onChange={(e) => setChqParty(e.target.value)}
                  placeholder="Party Name"
                  style={sInputStyle}
                  className="px-3 py-2 rounded-xl text-xs font-semibold"
                />
                <input
                  type="date"
                  value={chqDate}
                  onChange={(e) => setChqDate(e.target.value)}
                  style={sInputStyle}
                  className="px-3 py-2 rounded-xl text-xs font-mono"
                />
                <input
                  type="number"
                  value={chqAmount}
                  onChange={(e) => setChqAmount(e.target.value)}
                  placeholder="Cheque Amount (INR)"
                  style={sInputStyle}
                  className="px-3 py-2 rounded-xl text-xs font-mono font-bold"
                />
                <button
                  onClick={handleAddPdcCheque}
                  style={sPrimaryBtn}
                  className="px-3 py-2 rounded-xl text-xs font-extrabold cursor-pointer"
                >
                  + Add PDC Cheque
                </button>
              </div>

              {/* Cheques Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="font-mono text-[10px] uppercase" style={{ borderBottom: '1px solid var(--border-color)', backgroundColor: 'var(--surface-1)', color: 'var(--card-muted)' }}>
                      <th className="py-2.5 px-3">Cheque & Bank</th>
                      <th className="py-2.5 px-3">Party Name</th>
                      <th className="py-2.5 px-3">Clearing Date</th>
                      <th className="py-2.5 px-3 text-right">Amount</th>
                      <th className="py-2.5 px-3 text-right">Status & Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cheques.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center font-mono text-xs" style={{ color: 'var(--card-muted)' }}>
                          No PDC cheques in vault. Add a post-dated cheque above to track clearing dates.
                        </td>
                      </tr>
                    ) : (
                      cheques.map((c) => (
                        <tr key={c.db_id || c.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                          <td className="py-2.5 px-3 font-mono font-bold" style={{ color: 'var(--card-text)' }}>
                            #{c.id} <span className="text-[10px] font-normal" style={{ color: 'var(--card-muted)' }}>• {c.bank}</span>
                          </td>
                          <td className="py-2.5 px-3 font-semibold" style={{ color: 'var(--card-text)' }}>{c.party}</td>
                          <td className="py-2.5 px-3 font-mono" style={{ color: 'var(--card-muted)' }}>{c.dueDate}</td>
                          <td className="py-2.5 px-3 text-right font-mono font-extrabold text-sky-400">{fmtINR(c.amount)}</td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            <div className="inline-flex items-center gap-1.5">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                c.status === 'Cleared' ? 'bg-emerald-500/20 text-emerald-400' :
                                c.status === 'Bounced' ? 'bg-rose-500/20 text-rose-400' :
                                'bg-amber-500/20 text-amber-400'
                              }`}>
                                {c.status}
                              </span>
                              {c.status !== 'Cleared' && (
                                <button
                                  onClick={() => handleUpdateChequeStatus(c.db_id, 'Cleared')}
                                  className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25 text-[10px] font-bold cursor-pointer"
                                >
                                  Clear
                                </button>
                              )}
                              {c.status !== 'Bounced' && c.status !== 'Cleared' && (
                                <button
                                  onClick={() => handleUpdateChequeStatus(c.db_id, 'Bounced')}
                                  className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-400 hover:bg-rose-500/25 text-[10px] font-bold cursor-pointer"
                                >
                                  Bounce
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* TAB 4: UTR RECONCILIATION */}
      {subTab === 'recon' && (
        <div className="space-y-4">
          {/* Feature #6: End-of-Day Z-Report & Cash Drawer Closing Lock */}
          <div className="os-card p-4 sm:p-5 space-y-4" style={{ borderLeft: '4px solid var(--accent)' }}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3" style={{ borderBottom: '1px solid var(--border-color)' }}>
              <div>
                <div className="font-mono text-[10px] font-bold uppercase" style={{ color: 'var(--accent)' }}>
                  END-OF-DAY Z-REPORT & DENOMINATION DRAWER LOCK
                </div>
                <h3 className="text-base font-extrabold" style={{ color: 'var(--card-text)' }}>
                  Daily Cash Closing & Next-Day Opening Balance Carry Forward
                </h3>
              </div>
              <button
                disabled={closingDay}
                onClick={handleCloseDayZReport}
                style={sPrimaryBtn}
                className="px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer shadow-md disabled:opacity-50"
              >
                {closingDay ? 'Locking Drawer...' : 'Close Day & Lock Cash Drawer'}
              </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 font-mono text-xs">
              <div className="p-3 rounded-xl" style={{ backgroundColor: 'var(--surface-1)', border: '1px solid var(--border-color)' }}>
                <div className="text-[10px]" style={{ color: 'var(--card-muted)' }}>Opening Balance</div>
                <div className="text-base font-extrabold mt-0.5" style={{ color: 'var(--card-text)' }}>{fmtINR(opening)}</div>
              </div>
              <div className="p-3 rounded-xl" style={{ backgroundColor: 'var(--surface-1)', border: '1px solid var(--border-color)' }}>
                <div className="text-[10px]" style={{ color: 'var(--card-muted)' }}>Cash Receipts (+)</div>
                <div className="text-base font-extrabold text-emerald-500 mt-0.5">{fmtINR(totalReceiptCash)}</div>
              </div>
              <div className="p-3 rounded-xl" style={{ backgroundColor: 'var(--surface-1)', border: '1px solid var(--border-color)' }}>
                <div className="text-[10px]" style={{ color: 'var(--card-muted)' }}>Cash Payments (-)</div>
                <div className="text-base font-extrabold text-rose-500 mt-0.5">{fmtINR(totalPaymentCash)}</div>
              </div>
              <div className="p-3 rounded-xl" style={{ backgroundColor: 'var(--surface-1)', border: '1px solid var(--border-color)' }}>
                <div className="text-[10px]" style={{ color: 'var(--card-muted)' }}>System Expected</div>
                <div className="text-base font-extrabold text-sky-400 mt-0.5">{fmtINR(systemClosing)}</div>
              </div>
              <div className="p-3 rounded-xl" style={{ backgroundColor: 'var(--surface-1)', border: '1px solid var(--border-color)' }}>
                <div className="text-[10px]" style={{ color: 'var(--card-muted)' }}>Physical Drawer (Diff)</div>
                <div className={`text-base font-extrabold mt-0.5 ${drawerDiff === 0 ? 'text-emerald-500' : 'text-amber-400'}`}>
                  {fmtINR(actualDrawerCash)} ({drawerDiff >= 0 ? `+${fmtINR(drawerDiff)}` : fmtINR(drawerDiff)})
                </div>
              </div>
            </div>

            {zReportLog && (
              <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 font-mono text-xs flex flex-wrap items-center justify-between gap-2">
                <span className="text-emerald-400 font-extrabold">
                  Z-REPORT LOCKED: {zReportLog.zHash} • Closed At: {zReportLog.closedAt}
                </span>
                <span className="font-bold" style={{ color: 'var(--card-text)' }}>
                  Next Opening Balance Set To: {fmtINR(zReportLog.closingCash)}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
      {false && subTab === 'recon' && (
        <div className="os-card p-5 space-y-2">
          <div className="font-mono text-[10px] font-bold uppercase text-emerald-500">UPI BANK RECONCILIATION & CA AUDIT PACK</div>
          <h3 className="text-base font-extrabold" style={{ color: 'var(--card-text)' }}>All UPI QR UTR Settlements & Immutable Voucher Hashes Verified ✓</h3>
          <p className="text-xs" style={{ color: 'var(--card-muted)' }}>Every Cash, Split-Pay, Advance Deposit, and Interest entry is stored continuously in PostgreSQL with SHA-256 tamper-evident signatures.</p>
        </div>
      )}

      {/* NEW VOUCHER MODAL (100% Studio Theme Aware + Mobile Optimized) */}
      {vchOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-4xl rounded-2xl p-4 sm:p-6 space-y-4 my-auto max-h-[92vh] overflow-y-auto shadow-2xl" style={sModalSurface}>
            <div className="flex items-center justify-between pb-3" style={{ borderBottom: '1px solid var(--border-color)' }}>
              <h3 className="text-base sm:text-lg font-extrabold">New 2-in-1 Cash, Split-Pay & Auto-Khata Voucher</h3>
              <button onClick={() => setVchOpen(false)} style={sSecondaryBtn} className="px-2.5 py-1 rounded-lg cursor-pointer">✕</button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-mono text-[10px] mb-1" style={{ color: 'var(--card-muted)' }}>Transaction Type</label>
                <select value={vchType} onChange={(e) => setVchType(e.target.value)} style={sInputStyle} className="w-full px-3 py-2.5 rounded-xl font-bold">
                  <option value="Cash Receipt">Cash Receipt / Sale (Inflow)</option>
                  <option value="Advance Deposit">Advance Deposit (Interest-Bearing)</option>
                  <option value="Udhaar Sale">Credit / Udhaar Sale (Due)</option>
                  <option value="Cash Payment">Cash Payment (Outflow)</option>
                  <option value="Owner Drawings">Owner Drawings (Withdrawal)</option>
                  <option value="Staff Advance">Staff Advance (Salary Loan)</option>
                  <option value="Change">Change / Denomination Exchange</option>
                </select>
              </div>
              <div>
                <label className="block font-mono text-[10px] mb-1" style={{ color: 'var(--card-muted)' }}>Payment Mode</label>
                <select value={vchPayMode} onChange={(e) => setVchPayMode(e.target.value)} style={sInputStyle} className="w-full px-3 py-2.5 rounded-xl font-bold">
                  <option value="Physical Cash">Physical Cash (Drawer)</option>
                  <option value="Split (Cash + UPI)">Split Payment (Cash + UPI)</option>
                  <option value="UPI / QR Online">100% Online UPI / QR</option>
                  <option value="Bank / NEFT">Bank / NEFT</option>
                </select>
              </div>
              <div>
                <label className="block font-mono text-[10px] mb-1" style={{ color: 'var(--card-muted)' }}>Mobile / A/c / Aadhaar</label>
                <input value={vchCode} onChange={(e) => handleLookupParty(e.target.value)} style={sInputStyle} placeholder="e.g. 9826044120" className="w-full px-3 py-2.5 rounded-xl font-mono font-bold" />
              </div>
              <div>
                <label className="block font-mono text-[10px] mb-1" style={{ color: 'var(--card-muted)' }}>Party Name *</label>
                <input value={vchName} onChange={(e) => setVchName(e.target.value)} style={sInputStyle} placeholder="Customer / Party Name" className="w-full px-3 py-2.5 rounded-xl font-bold" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-mono text-[10px] mb-1" style={{ color: 'var(--card-muted)' }}>Total Bill / Voucher Amount (₹) *</label>
                <input type="number" value={vchAmount} onChange={(e) => setVchAmount(e.target.value)} style={sInputStyle} placeholder="e.g. 450" className="w-full px-3 py-2.5 rounded-xl font-mono text-sm font-extrabold" />
              </div>
              <div>
                <label className="block font-mono text-[10px] mb-1" style={{ color: 'var(--card-muted)' }}>POS Invoice Ref (Optional)</label>
                <input value={vchPosBill} onChange={(e) => setVchPosBill(e.target.value)} style={sInputStyle} placeholder="e.g. INV-112" className="w-full px-3 py-2.5 rounded-xl font-mono" />
              </div>
              <div>
                <label className="block font-mono text-[10px] mb-1" style={{ color: 'var(--card-muted)' }}>₹500 Note Serial Last-4 / Remark</label>
                <input value={vchRemark} onChange={(e) => setVchRemark(e.target.value)} style={sInputStyle} placeholder="Narration or note serial" className="w-full px-3 py-2.5 rounded-xl" />
              </div>
            </div>

            {vchPayMode === 'Split (Cash + UPI)' && (
              <div className="p-3 rounded-xl grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs" style={sAccentPill}>
                <div>
                  <label className="block font-mono text-[10px] mb-1">Online UPI Portion (₹)</label>
                  <input type="number" value={vchSplitUpi} onChange={(e) => setVchSplitUpi(e.target.value)} style={sInputStyle} className="w-full px-3 py-2 rounded-lg font-mono font-bold" />
                </div>
                <div>
                  <label className="block font-mono text-[10px] mb-1">UPI UTR No.</label>
                  <input value={vchUtr} onChange={(e) => setVchUtr(e.target.value)} style={sInputStyle} placeholder="UTR Ref" className="w-full px-3 py-2 rounded-lg font-mono" />
                </div>
                <div className="font-mono">
                  <div className="text-[10px]">Cash Portion Due:</div>
                  <div className="text-sm font-extrabold text-emerald-500">{fmtINR(cashExpected)}</div>
                </div>
              </div>
            )}

            {cashDiff !== 0 && vchType === 'Cash Receipt' && (vchPayMode === 'Physical Cash' || vchPayMode === 'Split (Cash + UPI)') && (
              <div className="p-3 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs" style={sAccentPill}>
                <span className="font-bold">
                  {cashDiff > 0
                    ? `${fmtINR(cashDiff)} extra received (no change given). Credit to Customer Khata?`
                    : `${fmtINR(Math.abs(cashDiff))} short paid. Add balance to Udhaar?`}
                </span>
                <select value={excessAction} onChange={(e) => setExcessAction(e.target.value)} style={sInputStyle} className="px-3 py-2 rounded-lg font-mono font-bold">
                  <option value="KHATA_CREDIT">Credit Extra to Customer Khata (+Advance)</option>
                  <option value="KHATA_UDHAAR">Record Short as Receivable Due</option>
                  <option value="IGNORE">Keep as Counter Adjustment</option>
                </select>
              </div>
            )}

            {/* Dual-Side Denomination Grid ₹500 to ₹1 */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-mono text-xs">
              <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-1.5">
                <div className="font-bold text-emerald-500 pb-1 border-b border-emerald-500/25">Cash Receipt Denominations (Inflow Notes)</div>
                {DENOMS.map((d) => (
                  <div key={d} className="grid grid-cols-3 items-center gap-2">
                    <span className="font-bold">₹ {d}</span>
                    <input
                      type="number"
                      min={0}
                      value={inNotes[d] || ''}
                      onChange={(e) => setInNotes({ ...inNotes, [d]: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                      style={sInputStyle}
                      placeholder="0"
                      className="px-2 py-1.5 rounded text-center font-bold"
                    />
                    <span className="text-right text-emerald-500 font-bold">{inNotes[d] ? fmtINR(d * inNotes[d]) : '—'}</span>
                  </div>
                ))}
                <div className="pt-2 border-t border-emerald-500/25 flex justify-between font-extrabold text-emerald-500">
                  <span>Total Receipt Cash:</span>
                  <span>{fmtINR(totIn)}</span>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 space-y-1.5">
                <div className="font-bold text-rose-500 pb-1 border-b border-rose-500/25">Cash Payment / Change Given (Outflow Notes)</div>
                {DENOMS.map((d) => (
                  <div key={d} className="grid grid-cols-4 items-center gap-1.5">
                    <span className="font-bold">₹ {d}</span>
                    <span className="text-[10px]" style={{ color: 'var(--accent)' }}>[{drawerNotes[String(d)] || 0}]</span>
                    <input
                      type="number"
                      min={0}
                      value={outNotes[d] || ''}
                      onChange={(e) => setOutNotes({ ...outNotes, [d]: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                      style={sInputStyle}
                      placeholder="0"
                      className="px-2 py-1.5 rounded text-center font-bold"
                    />
                    <span className="text-right text-rose-500 font-bold">{outNotes[d] ? fmtINR(d * outNotes[d]) : '—'}</span>
                  </div>
                ))}
                <div className="pt-2 border-t border-rose-500/25 flex justify-between font-extrabold text-rose-500">
                  <span>Total Payment / Change Out:</span>
                  <span>{fmtINR(totOut)}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3" style={{ borderTop: '1px solid var(--border-color)' }}>
              <button onClick={() => setVchOpen(false)} style={sSecondaryBtn} className="px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer">Cancel</button>
              <button onClick={handleSaveVoucher} style={sPrimaryBtn} className="px-5 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer">
                Save Voucher & Sync
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VYAPAAR SMART COUNTER CALCULATOR MODAL (WITH TAPE HISTORY, GST & VOUCHER TRANSFER) */}
      {calcOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-2xl rounded-2xl p-4 sm:p-5 shadow-2xl space-y-4" style={sModalSurface}>
            <div className="flex items-center justify-between pb-2.5" style={{ borderBottom: '1px solid var(--border-color)' }}>
              <div>
                <div className="font-mono text-[10px] font-bold uppercase" style={{ color: 'var(--accent)' }}>
                  VYAPAAR SMART COUNTER CALCULATOR • KEYBOARD ENABLED
                </div>
                <h3 className="text-base font-extrabold" style={{ color: 'var(--card-text)' }}>
                  GST, Margin, Grand Total & Calculation Tape
                </h3>
              </div>
              <button onClick={() => setCalcOpen(false)} style={sSecondaryBtn} className="px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer">
                ✕ Close
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              {/* Left: Keypad */}
              <div className="md:col-span-7 space-y-2.5">
                {/* Display Screen */}
                <div className="p-3.5 rounded-2xl text-right font-mono" style={{ backgroundColor: 'var(--surface-1)', border: '1px solid var(--border-color)' }}>
                  <div className="flex items-center justify-between text-[10px]" style={{ color: 'var(--card-muted)' }}>
                    <span>M: {calcMemory} | GT: {calcGrandTotal}</span>
                    <span>{calcPrev !== null && calcOp ? `${calcPrev} ${calcOp}` : 'READY'}</span>
                  </div>
                  <div className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-1 overflow-x-auto" style={{ color: 'var(--card-text)' }}>
                    {calcDisplay}
                  </div>
                </div>

                {/* 1-Click GST Strip */}
                <div className="grid grid-cols-5 gap-1.5 font-mono text-[10px] font-extrabold">
                  {[3, 5, 12, 18, 28].map((rate) => (
                    <button
                      key={`add-${rate}`}
                      onClick={() => calcApplyGst(rate, 'ADD')}
                      className="py-1.5 rounded-lg bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25 cursor-pointer"
                    >
                      +{rate}% GST
                    </button>
                  ))}
                  {[3, 5, 12, 18, 28].map((rate) => (
                    <button
                      key={`rem-${rate}`}
                      onClick={() => calcApplyGst(rate, 'REMOVE')}
                      className="py-1.5 rounded-lg bg-rose-500/15 text-rose-500 hover:bg-rose-500/25 cursor-pointer"
                    >
                      -{rate}% GST
                    </button>
                  ))}
                </div>

                {/* Memory & Check Row */}
                <div className="grid grid-cols-5 gap-1.5 font-mono text-xs font-bold">
                  <button onClick={() => setCalcMemory((m) => Number((m + (parseFloat(calcDisplay) || 0)).toFixed(4)))} style={sSecondaryBtn} className="py-2 rounded-xl cursor-pointer">M+</button>
                  <button onClick={() => setCalcMemory((m) => Number((m - (parseFloat(calcDisplay) || 0)).toFixed(4)))} style={sSecondaryBtn} className="py-2 rounded-xl cursor-pointer">M-</button>
                  <button onClick={() => { setCalcDisplay(String(calcMemory)); setCalcResetNext(true); }} style={sSecondaryBtn} className="py-2 rounded-xl cursor-pointer">MRC</button>
                  <button onClick={() => { setCalcDisplay(String(calcGrandTotal)); setCalcResetNext(true); }} style={sAccentPill} className="py-2 rounded-xl cursor-pointer font-extrabold">GT</button>
                  <button
                    onClick={() => {
                      if (calcTape.length === 0) return;
                      const nextIdx = (calcTapeIdx + 1) % calcTape.length;
                      setCalcTapeIdx(nextIdx);
                      setCalcDisplay(calcTape[nextIdx].result);
                      setCalcResetNext(true);
                    }}
                    style={sSecondaryBtn}
                    className="py-2 rounded-xl cursor-pointer"
                    title="Recall Previous Tape Result"
                  >
                    ◀ HIST
                  </button>
                </div>

                {/* Standard 4x5 Keypad */}
                <div className="grid grid-cols-4 gap-2 font-mono text-sm font-extrabold">
                  <button onClick={calcClearAll} className="py-2.5 rounded-xl bg-rose-500/20 text-rose-400 cursor-pointer">AC</button>
                  <button onClick={() => setCalcDisplay((d) => (d.length > 1 ? d.slice(0, -1) : '0'))} style={sSecondaryBtn} className="py-2.5 rounded-xl cursor-pointer">⌫</button>
                  <button onClick={calcApplyPercent} style={sSecondaryBtn} className="py-2.5 rounded-xl cursor-pointer">%</button>
                  <button onClick={() => calcPressOp('÷')} style={sAccentPill} className="py-2.5 rounded-xl cursor-pointer">÷</button>

                  {['7', '8', '9'].map((d) => (
                    <button key={d} onClick={() => calcInputDigit(d)} style={sSecondaryBtn} className="py-2.5 rounded-xl cursor-pointer">{d}</button>
                  ))}
                  <button onClick={() => calcPressOp('×')} style={sAccentPill} className="py-2.5 rounded-xl cursor-pointer">×</button>

                  {['4', '5', '6'].map((d) => (
                    <button key={d} onClick={() => calcInputDigit(d)} style={sSecondaryBtn} className="py-2.5 rounded-xl cursor-pointer">{d}</button>
                  ))}
                  <button onClick={() => calcPressOp('-')} style={sAccentPill} className="py-2.5 rounded-xl cursor-pointer">-</button>

                  {['1', '2', '3'].map((d) => (
                    <button key={d} onClick={() => calcInputDigit(d)} style={sSecondaryBtn} className="py-2.5 rounded-xl cursor-pointer">{d}</button>
                  ))}
                  <button onClick={() => calcPressOp('+')} style={sAccentPill} className="py-2.5 rounded-xl cursor-pointer">+</button>

                  <button onClick={() => calcInputDigit('00')} style={sSecondaryBtn} className="py-2.5 rounded-xl cursor-pointer">00</button>
                  <button onClick={() => calcInputDigit('0')} style={sSecondaryBtn} className="py-2.5 rounded-xl cursor-pointer">0</button>
                  <button onClick={() => calcInputDigit('.')} style={sSecondaryBtn} className="py-2.5 rounded-xl cursor-pointer">.</button>
                  <button onClick={calcPressEquals} style={sPrimaryBtn} className="py-2.5 rounded-xl cursor-pointer">=</button>
                </div>

                {/* Direct Transfer to Khata Voucher */}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    onClick={() => {
                      const val = Math.abs(parseFloat(calcDisplay) || 0);
                      if (val > 0) setVchAmount(String(val));
                      setCalcOpen(false);
                      setVchOpen(true);
                    }}
                    style={sPrimaryBtn}
                    className="flex-1 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer"
                  >
                    Use {fmtINR(Math.abs(parseFloat(calcDisplay) || 0))} in Voucher →
                  </button>
                  <button
                    onClick={() => {
                      navigator.clipboard?.writeText(calcDisplay);
                      notify(`Copied ${calcDisplay} to clipboard`);
                    }}
                    style={sSecondaryBtn}
                    className="px-3 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Copy
                  </button>
                </div>
              </div>

              {/* Right: Calculation Tape History */}
              <div className="md:col-span-5 flex flex-col rounded-2xl p-3" style={{ backgroundColor: 'var(--surface-1)', border: '1px solid var(--border-color)' }}>
                <div className="flex items-center justify-between pb-2 mb-2" style={{ borderBottom: '1px solid var(--border-color)' }}>
                  <span className="font-mono text-[10px] font-bold uppercase" style={{ color: 'var(--card-muted)' }}>
                    Calculation Tape ({calcTape.length})
                  </span>
                  <button
                    onClick={() => { setCalcTape([]); setCalcGrandTotal(0); }}
                    className="font-mono text-[10px] font-bold text-rose-400 hover:underline cursor-pointer"
                  >
                    Clear Tape
                  </button>
                </div>
                <div className="space-y-1.5 overflow-y-auto max-h-80 font-mono text-xs flex-1">
                  {calcTape.length === 0 ? (
                    <div className="py-12 text-center text-[11px]" style={{ color: 'var(--card-muted)' }}>
                      Every calculation (= or GST) is logged here with timestamps.
                    </div>
                  ) : (
                    calcTape.map((item, idx) => (
                      <div
                        key={idx}
                        onClick={() => { setCalcDisplay(item.result); setCalcResetNext(true); }}
                        className="p-2 rounded-xl cursor-pointer hover:opacity-90 transition"
                        style={{ backgroundColor: 'var(--surface-2)', border: '1px solid var(--border-color)' }}
                      >
                        <div className="flex justify-between text-[10px]" style={{ color: 'var(--card-muted)' }}>
                          <span>{item.expr}</span>
                          <span>{item.time}</span>
                        </div>
                        <div className="text-right font-extrabold text-sm mt-0.5" style={{ color: 'var(--accent)' }}>
                          = {item.result}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PARTY CREDIT LIMIT, INTEREST RATES & PROMISE TERMS MODAL */}
      {termsParty && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl p-5 space-y-4 shadow-2xl" style={sModalSurface}>
            <div className="flex items-center justify-between pb-2.5" style={{ borderBottom: '1px solid var(--border-color)' }}>
              <div>
                <div className="font-mono text-[10px] font-bold uppercase" style={{ color: 'var(--accent)' }}>
                  CREDIT LIMIT & INTEREST ENGINE • TRUST {termsParty.trustScore}/100
                </div>
                <h3 className="text-base font-extrabold" style={{ color: 'var(--card-text)' }}>
                  {termsParty.name} ({termsParty.mobile})
                </h3>
              </div>
              <button onClick={() => setTermsParty(null)} style={sSecondaryBtn} className="px-2.5 py-1 rounded-lg text-xs cursor-pointer">
                ✕
              </button>
            </div>

            <div className="space-y-3 font-mono text-xs">
              <div>
                <label className="block text-[10px] uppercase font-bold mb-1" style={{ color: 'var(--card-muted)' }}>
                  Maximum Credit / Udhaar Limit (INR)
                </label>
                <input
                  type="number"
                  value={editCreditLimit}
                  onChange={(e) => setEditCreditLimit(e.target.value)}
                  style={sInputStyle}
                  className="w-full px-3 py-2 rounded-xl font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] uppercase font-bold mb-1 text-emerald-500">
                    Advance Credit Rate (%/mo)
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    value={editCrRate}
                    onChange={(e) => setEditCrRate(e.target.value)}
                    style={sInputStyle}
                    className="w-full px-3 py-2 rounded-xl font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] uppercase font-bold mb-1 text-rose-500">
                    Udhaar Debit Rate (%/mo)
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    value={editDrRate}
                    onChange={(e) => setEditDrRate(e.target.value)}
                    style={sInputStyle}
                    className="w-full px-3 py-2 rounded-xl font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] uppercase font-bold mb-1" style={{ color: 'var(--card-muted)' }}>
                  Payment Promise / Collection Schedule
                </label>
                <input
                  type="text"
                  value={editPromiseDate}
                  onChange={(e) => setEditPromiseDate(e.target.value)}
                  placeholder="e.g. Today Scheduled, 2026-12-15, Regular"
                  style={sInputStyle}
                  className="w-full px-3 py-2 rounded-xl font-semibold"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setTermsParty(null)} style={sSecondaryBtn} className="px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer">
                Cancel
              </button>
              <button
                disabled={savingTerms}
                onClick={handleSavePartyTerms}
                style={sPrimaryBtn}
                className="px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                {savingTerms ? 'Saving...' : 'Save Limit & Terms'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PASSBOOK MODAL (WITH STATEMENT PDF/PRINT, DATE FILTERS & PRO-RATA INTEREST CALCULATOR) */}
      {selectedParty && (() => {
        const pPrincipal = Number(selectedParty.principal || 0);
        const pInterest = Number(selectedParty.accruedInterest || 0);
        const pNet = pPrincipal + pInterest;
        const appliedRate = pPrincipal >= 0 ? Number(selectedParty.creditRateMonthly || 0.75) : Number(selectedParty.debitRateMonthly || 1.5);
        const daysNum = Math.max(1, parseInt(intCalcDays, 10) || 30);
        const calcProRataInterest = Number(((Math.abs(pPrincipal) * appliedRate * daysNum) / 3000).toFixed(2));

        const allEntries = selectedParty.passbook || [];
        const visibleEntries = pbFilterRange === '30D' ? allEntries.slice(0, 15) : allEntries;

        return (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-4">
            <div className="w-full max-w-2xl rounded-2xl p-4 sm:p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto" style={sModalSurface}>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3" style={{ borderBottom: '1px solid var(--border-color)' }}>
                <div>
                  <div className="font-mono text-[10px] font-bold uppercase" style={{ color: 'var(--accent)' }}>
                    VERIFIED DIGITAL PASSBOOK • {selectedParty.mobile}
                  </div>
                  <h3 className="text-base sm:text-lg font-extrabold" style={{ color: 'var(--card-text)' }}>
                    {selectedParty.name}
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleCopyLivePassbookLink(selectedParty)}
                    style={sAccentPill}
                    className="px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer"
                    title="Copy Customer Self-Service Read-Only Passbook URL"
                  >
                    🔗 Copy Live Link
                  </button>
                  <button
                    onClick={() => handlePrintPassbookStatement(selectedParty, visibleEntries)}
                    style={sPrimaryBtn}
                    className="px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer"
                  >
                    🖨️ Print / PDF
                  </button>
                  <button onClick={() => setSelectedParty(null)} style={sSecondaryBtn} className="px-2.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer">
                    ✕
                  </button>
                </div>
              </div>

              {/* Account Summary Strip */}
              <div className="grid grid-cols-3 gap-2.5 font-mono text-xs">
                <div className="p-2.5 rounded-xl" style={{ backgroundColor: 'var(--surface-1)', border: '1px solid var(--border-color)' }}>
                  <div className="text-[10px]" style={{ color: 'var(--card-muted)' }}>Principal</div>
                  <div className={`font-extrabold text-sm mt-0.5 ${pPrincipal >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>{fmtINR(pPrincipal)}</div>
                </div>
                <div className="p-2.5 rounded-xl" style={{ backgroundColor: 'var(--surface-1)', border: '1px solid var(--border-color)' }}>
                  <div className="text-[10px]" style={{ color: 'var(--card-muted)' }}>Accrued Interest</div>
                  <div className="font-extrabold text-sm mt-0.5" style={{ color: 'var(--accent)' }}>{fmtINR(pInterest)}</div>
                </div>
                <div className="p-2.5 rounded-xl" style={{ backgroundColor: 'var(--surface-1)', border: '1px solid var(--border-color)' }}>
                  <div className="text-[10px]" style={{ color: 'var(--card-muted)' }}>Net Balance</div>
                  <div className={`font-extrabold text-sm mt-0.5 ${pNet >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>{fmtINR(pNet)}</div>
                </div>
              </div>

              {/* Feature #3: Pro-Rata Auto Interest Calculator & 1-Click Posting */}
              <div className="p-3 rounded-xl space-y-2" style={{ backgroundColor: 'var(--surface-1)', border: '1px solid var(--border-color)' }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono text-[10px] font-bold uppercase" style={{ color: 'var(--accent)' }}>
                    AUTO INTEREST CALCULATOR ({pPrincipal >= 0 ? `Advance Credit @ ${appliedRate}%/mo` : `Udhaar Debit @ ${appliedRate}%/mo`})
                  </div>
                  <div className="font-mono text-xs font-extrabold" style={{ color: 'var(--card-text)' }}>
                    Calculated: <span style={{ color: 'var(--accent)' }}>{fmtINR(calcProRataInterest)}</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5 font-mono text-xs">
                    <span style={{ color: 'var(--card-muted)' }}>Days:</span>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={intCalcDays}
                      onChange={(e) => setIntCalcDays(e.target.value)}
                      style={sInputStyle}
                      className="w-20 px-2.5 py-1.5 rounded-lg font-bold text-xs"
                    />
                  </div>
                  {[15, 30, 60, 90].map((dPreset) => (
                    <button
                      key={dPreset}
                      onClick={() => setIntCalcDays(String(dPreset))}
                      style={daysNum === dPreset ? sAccentPill : sSecondaryBtn}
                      className="px-2 py-1 rounded-lg font-mono text-[10px] font-bold cursor-pointer"
                    >
                      {dPreset}d
                    </button>
                  ))}
                  <button
                    disabled={postingPartyInt || calcProRataInterest <= 0}
                    onClick={() => handlePostSinglePartyInterest(selectedParty, daysNum, calcProRataInterest)}
                    style={sPrimaryBtn}
                    className="ml-auto px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50"
                  >
                    {postingPartyInt ? 'Posting...' : `+ Post ${fmtINR(calcProRataInterest)} Interest`}
                  </button>
                </div>
              </div>

              {/* Filter Bar */}
              <div className="flex items-center justify-between font-mono text-[10px]">
                <span style={{ color: 'var(--card-muted)' }}>PASSBOOK ENTRIES ({visibleEntries.length})</span>
                <div className="flex items-center gap-1.5">
                  {(['ALL', '30D', 'FY'] as const).map((rng) => (
                    <button
                      key={rng}
                      onClick={() => setPbFilterRange(rng)}
                      style={pbFilterRange === rng ? sPrimaryBtn : sSecondaryBtn}
                      className="px-2.5 py-1 rounded-lg font-bold cursor-pointer"
                    >
                      {rng === 'ALL' ? 'All Time' : rng === '30D' ? 'Recent 15' : 'FY 2026-27'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Entries List */}
              <div className="space-y-2 font-mono text-xs max-h-64 overflow-y-auto">
                {visibleEntries.length === 0 ? (
                  <div className="py-8 text-center" style={{ color: 'var(--card-muted)' }}>No passbook transactions yet.</div>
                ) : (
                  visibleEntries.map((row: any, i: number) => (
                    <div key={i} className="p-2.5 rounded-xl flex justify-between" style={{ backgroundColor: 'var(--surface-1)', border: '1px solid var(--border-color)' }}>
                      <div>
                        <div className="font-bold">{row.desc}</div>
                        <div className="text-[10px]" style={{ color: 'var(--card-muted)' }}>{row.date}</div>
                      </div>
                      <div className="text-right">
                        <div className={row.cr > 0 ? 'text-emerald-500 font-bold' : 'text-rose-500 font-bold'}>
                          {row.cr > 0 ? `+₹${row.cr}` : `-₹${row.dr}`}
                        </div>
                        <div className="text-[10px]">Bal: {fmtINR(row.bal)}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* NOTICE & PHOTO EDITOR MODAL */}
      {noticeEditOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl p-6 space-y-3 shadow-2xl" style={sModalSurface}>
            <h3 className="text-base font-extrabold">Update Notice & Upload Banner Photo</h3>
            <input value={editNoticeTitle} onChange={(e) => setEditNoticeTitle(e.target.value)} style={sInputStyle} className="w-full px-3 py-2.5 rounded-xl text-xs font-bold" />
            <textarea rows={3} value={editNoticeBody} onChange={(e) => setEditNoticeBody(e.target.value)} style={sInputStyle} className="w-full px-3 py-2.5 rounded-xl text-xs" />
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const r = new FileReader();
                r.onload = (ev) => setEditNoticeImg(String(ev.target?.result || ''));
                r.readAsDataURL(file);
              }}
              className="w-full text-xs"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setNoticeEditOpen(false)} style={sSecondaryBtn} className="px-3 py-2 rounded-xl text-xs cursor-pointer">Cancel</button>
              <button
                onClick={async () => {
                  await fetch(`/api/treasury/state/?branch=${branch}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'include',
                    body: JSON.stringify({
                      action: 'save_notice',
                      id: activeNotice?.id,
                      title: editNoticeTitle,
                      body: editNoticeBody,
                      image: editNoticeImg,
                    }),
                  });
                  setNoticeEditOpen(false);
                  await loadTreasuryFromServer(branch);
                  notify('Notice & Photo published!');
                }}
                style={sPrimaryBtn}
                className="px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer"
              >
                Save & Publish
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
