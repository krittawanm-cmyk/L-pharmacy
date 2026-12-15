'use client';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

type Branch = { id: string; name: string; color: string; open_time: string; close_time: string; is_active: boolean };
type Shift = { id: string; branch_id: string; slot: number; label: string; start_time: string; end_time: string };
const hm = (t: string) => t.slice(0, 5);

export default function Branches() {
  const [branches, setBranches] = useState<Branch[]>([]); const [shifts, setShifts] = useState<Shift[]>([]);
  const [name, setName] = useState(''); const [err, setErr] = useState('');
  const load = useCallback(async () => {
    const { data: ses } = await supabase.auth.getSession();
    if (!ses.session) { location.href = '/calendar'; return; }
    const [b, s] = await Promise.all([supabase.from('branches').select('*').order('name'), supabase.from('shifts').select('*').order('slot')]);
    setErr(b.error?.message ?? s.error?.message ?? ''); setBranches(b.data ?? []); setShifts(s.data ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault(); const n = name.trim();
    if (!n) return setErr('Enter a name / กรอกชื่อสาขา');
    if (branches.some(b => b.name.toLowerCase() === n.toLowerCase())) return setErr('This name already exists / ชื่อนี้มีอยู่แล้ว');
    const { data, error } = await supabase.from('branches').insert({ name: n }).select().single();
    if (error || !data) return setErr(error?.message ?? 'Failed');
    const r = await supabase.from('shifts').insert([
      { branch_id: data.id, slot: 1, label: 'Morning', start_time: '09:00', end_time: '17:00' },
      { branch_id: data.id, slot: 2, label: 'Evening', start_time: '16:00', end_time: '22:00' }]);
    setName(''); setErr(r.error?.message ?? ''); load();
  }
  return (
    <main className="mx-auto max-w-3xl p-4 md:p-6">
      <h1 className="mb-3 text-xl font-semibold">Branches / สาขา</h1>
      <form onSubmit={add} className="mb-4 flex gap-2">
        <input className="flex-1 rounded border border-line p-2" placeholder="New branch name / ชื่อสาขาใหม่" value={name} onChange={e => setName(e.target.value)} />
        <button className="rounded bg-ink px-4 text-white">Add / เพิ่ม</button></form>
      {err && <p role="alert" className="mb-3 rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      <div className="space-y-3">{branches.map(b => <BranchCard key={b.id + b.name} b={b} shifts={shifts.filter(s => s.branch_id === b.id)}
        others={branches.filter(x => x.id !== b.id).map(x => x.name.toLowerCase())} onSaved={load} onError={setErr} />)}</div>
    </main>
  );
}

function BranchCard({ b, shifts, others, onSaved, onError }: { b: Branch; shifts: Shift[]; others: string[]; onSaved: () => void; onError: (m: string) => void }) {
  const [f, setF] = useState({ name: b.name, color: b.color, open: hm(b.open_time), close: hm(b.close_time), active: b.is_active });
  const [sh, setSh] = useState(shifts.map(s => ({ id: s.id, label: s.label, start: hm(s.start_time), end: hm(s.end_time) })));
  const [saving, setSaving] = useState(false);
  async function save() {
    const n = f.name.trim();
    if (!n) return onError('Branch name is required / ต้องมีชื่อสาขา');
    if (others.includes(n.toLowerCase())) return onError('This name already exists / ชื่อนี้มีอยู่แล้ว');
    if (f.open >= f.close) return onError(`${n}: opening time must be before closing / เวลาเปิดต้องก่อนเวลาปิด`);
    for (const s of sh) if (s.start >= s.end) return onError(`${n}: shift ${s.label} must start before it ends / เวลากะไม่ถูกต้อง`);
    if (!f.active && b.is_active && !window.confirm(`Deactivate ${n}? Past schedules are kept. / ปิดสาขา ${n}? ประวัติจะยังอยู่`)) return;
    setSaving(true); onError('');
    const r = await supabase.from('branches').update({ name: n, color: f.color, open_time: f.open, close_time: f.close, is_active: f.active }).eq('id', b.id);
    if (r.error) { setSaving(false); return onError(r.error.message); }
    for (const s of sh) { const x = await supabase.from('shifts').update({ label: s.label, start_time: s.start, end_time: s.end }).eq('id', s.id);
      if (x.error) { setSaving(false); return onError(x.error.message); } }
    setSaving(false); onSaved();
  }
  const set = (k: string, v: string | boolean) => setF({ ...f, [k]: v });
  return (
    <section className="rounded border border-line bg-white p-3" style={{ borderLeft: `4px solid ${f.color}` }}>
      <div className="flex flex-wrap items-center gap-2">
        <input className="rounded border border-line p-1.5" value={f.name} onChange={e => set('name', e.target.value)} aria-label="Branch name" />
        <input type="color" value={f.color} onChange={e => set('color', e.target.value)} aria-label="Branch color" />
        <label className="ml-auto text-sm"><input type="checkbox" checked={f.active} onChange={e => set('active', e.target.checked)} /> Active / ใช้งาน</label></div>
      <div className="mt-2 text-sm">Open / เปิด <input type="time" value={f.open} onChange={e => set('open', e.target.value)} className="rounded border border-line p-1" />
        {' '}Close / ปิด <input type="time" value={f.close} onChange={e => set('close', e.target.value)} className="rounded border border-line p-1" /></div>
      {sh.map((s, i) => <div key={s.id} className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <input className="w-24 rounded border border-line p-1" value={s.label} onChange={e => setSh(sh.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} />
        <input type="time" value={s.start} onChange={e => setSh(sh.map((x, j) => j === i ? { ...x, start: e.target.value } : x))} className="rounded border border-line p-1" />–
        <input type="time" value={s.end} onChange={e => setSh(sh.map((x, j) => j === i ? { ...x, end: e.target.value } : x))} className="rounded border border-line p-1" /></div>)}
      <p className="mt-1 text-xs text-neutral-500">Shifts may overlap for handover. / กะคาบเกี่ยวกันได้ตอนส่งต่องาน</p>
      <button disabled={saving} onClick={save} className="mt-2 rounded bg-ink px-4 py-1.5 text-sm text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save / บันทึก'}</button>
    </section>
  );
}
