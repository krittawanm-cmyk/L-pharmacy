'use client';
import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { addDays, diffDays, daysIn, pad, todayBkk } from '@/lib/dates';

type Kind = 'day' | 'week' | 'month';
export default function CopyDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [kind, setKind] = useState<Kind>('day');
  const [src, setSrc] = useState(todayBkk());
  const [tgt, setTgt] = useState(todayBkk());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const fix = (v: string, k: Kind) => (k === 'month' ? v.slice(0, 7) : v.length === 7 ? v + '-01' : v);
  const changeKind = (k: Kind) => { setKind(k); setSrc(fix(src, k)); setTgt(fix(tgt, k)); };

  async function run() {
    if (!src || !tgt) return setMsg('Pick both dates / เลือกวันที่ให้ครบ');
    setBusy(true); setMsg('');
    let from: string, to: string, map: (d: string) => string | null;
    if (kind === 'month') {
      const [sy, sm] = src.split('-').map(Number), [ty, tm] = tgt.split('-').map(Number);
      from = `${src}-01`; to = `${src}-${pad(daysIn(sy, sm))}`;
      map = d => (+d.slice(8) <= daysIn(ty, tm) ? `${tgt}-${d.slice(8)}` : null);
    } else {
      from = src; to = addDays(src, kind === 'week' ? 6 : 0);
      const off = diffDays(src, tgt); map = d => addDays(d, off);
    }
    const s = await supabase.from('assignments').select('work_date,shift_id,employee_id').gte('work_date', from).lte('work_date', to);
    if (s.error) { setBusy(false); return setMsg(s.error.message); }
    const mapped = (s.data ?? []).map(r => ({ ...r, work_date: map(r.work_date) })).filter(r => r.work_date) as { work_date: string; shift_id: string; employee_id: string }[];
    if (!mapped.length) { setBusy(false); return setMsg('Nothing to copy in that period / ช่วงต้นทางไม่มีเวร'); }
    const dates = mapped.map(r => r.work_date).sort();
    const ex = await supabase.from('assignments').select('work_date,shift_id').gte('work_date', dates[0]).lte('work_date', dates[dates.length - 1]);
    if (ex.error) { setBusy(false); return setMsg(ex.error.message); }
    const taken = new Set((ex.data ?? []).map(r => `${r.work_date}|${r.shift_id}`));
    const rows = mapped.filter(r => !taken.has(`${r.work_date}|${r.shift_id}`));
    const skipped = mapped.length - rows.length;
    if (!rows.length) { setBusy(false); return setMsg(`All ${skipped} target cells are already filled; nothing copied / ช่องปลายทางมีคนแล้วทั้งหมด`); }
    if (!window.confirm(`Copy ${rows.length} assignments${skipped ? ` (${skipped} filled cells will be kept, not overwritten)` : ''}? / คัดลอก ${rows.length} เวร${skipped ? ` (ข้าม ${skipped} ช่องที่มีคนแล้ว)` : ''}?`)) { setBusy(false); return; }
    const ins = await supabase.from('assignments').insert(rows);
    if (ins.error) { setBusy(false); return setMsg(ins.error.message); }
    const { data: u } = await supabase.auth.getUser();
    await supabase.from('audit_log').insert({ user_id: u.user?.id, action: `copy_${kind}`, details: { from: src, to: tgt, copied: rows.length, skipped } });
    setBusy(false); onDone();
  }

  const t = kind === 'month' ? 'month' : 'date';
  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center bg-black/30 md:items-center" onClick={onClose}>
      <div className="w-full max-w-sm space-y-3 rounded-t-xl bg-white p-4 md:rounded-xl" onClick={e => e.stopPropagation()}>
        <h2 className="font-medium">Copy schedule / คัดลอกตารางเวร</h2>
        <div className="flex gap-2">{(['day', 'week', 'month'] as Kind[]).map(k =>
          <button key={k} onClick={() => changeKind(k)} className={`flex-1 rounded border p-2 ${kind === k ? 'border-ink' : 'border-line'}`}>
            {k === 'day' ? 'Day / วัน' : k === 'week' ? 'Week / สัปดาห์' : 'Month / เดือน'}</button>)}</div>
        <label className="block text-sm">Copy from{kind === 'week' ? ' (week starting)' : ''} / จาก
          <input type={t} className="mt-1 w-full rounded border border-line p-2" value={src} onChange={e => setSrc(e.target.value)} /></label>
        <label className="block text-sm">Paste to{kind === 'week' ? ' (week starting)' : ''} / ไปที่
          <input type={t} className="mt-1 w-full rounded border border-line p-2" value={tgt} onChange={e => setTgt(e.target.value)} /></label>
        <p className="text-xs text-neutral-500">Filled cells are never overwritten. Leave and overlap conflicts show in the calendar afterwards. / ช่องที่มีคนแล้วจะไม่ถูกเขียนทับ</p>
        {msg && <p role="alert" className="text-sm text-red-600">{msg}</p>}
        <div className="flex justify-between"><button onClick={onClose}>Cancel / ยกเลิก</button>
          <button disabled={busy} onClick={run} className="rounded bg-ink px-4 py-2 text-white disabled:opacity-50">{busy ? 'Copying…' : 'Copy / คัดลอก'}</button></div>
      </div></div>
  );
}
