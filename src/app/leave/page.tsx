'use client';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { addDays, todayBkk } from '@/lib/dates';

type Emp = { id: string; name: string; is_active: boolean };
type Leave = { id: string; employee_id: string; start_date: string; end_date: string; leave_type: string; note: string | null };
const TYPES: Record<string, string> = { day_off: 'Day off / วันหยุด', personal: 'Personal / ลากิจ', sick: 'Sick / ลาป่วย', other: 'Other / อื่นๆ' };
const blank = () => ({ employee_id: '', leave_type: 'day_off', start_date: todayBkk(), end_date: todayBkk(), note: '' });

export default function LeavePage() {
  const today = todayBkk();
  const [emps, setEmps] = useState<Emp[]>([]); const [leaves, setLeaves] = useState<Leave[]>([]);
  const [f, setF] = useState(blank()); const [editId, setEditId] = useState<string | null>(null);
  const [err, setErr] = useState(''); const [loading, setLoading] = useState(true); const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const { data: ses } = await supabase.auth.getSession();
    if (!ses.session) { location.href = '/calendar'; return; }
    setLoading(true);
    const [e, l] = await Promise.all([
      supabase.from('employees').select('id,name,is_active').order('name'),
      supabase.from('leaves').select('*').gte('end_date', addDays(today, -31)).order('start_date')]);
    setErr(e.error?.message ?? l.error?.message ?? ''); setEmps(e.data ?? []); setLeaves(l.data ?? []); setLoading(false);
  }, [today]);
  useEffect(() => { load(); }, [load]);

  const name = (id: string) => emps.find(e => e.id === id)?.name ?? '?';
  const upd = (k: string, v: string) => setF(x => ({ ...x, [k]: v, ...(k === 'start_date' && v > x.end_date ? { end_date: v } : {}) }));

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    if (!f.employee_id) return setErr('Choose an employee / เลือกพนักงาน');
    if (!f.start_date || !f.end_date) return setErr('Choose dates / เลือกวันที่');
    if (f.end_date < f.start_date) return setErr('End date must not be before start date / วันสิ้นสุดต้องไม่ก่อนวันเริ่ม');
    const dup = leaves.find(l => l.id !== editId && l.employee_id === f.employee_id && l.start_date <= f.end_date && l.end_date >= f.start_date);
    if (dup && !window.confirm(`${name(f.employee_id)} already has leave ${dup.start_date} to ${dup.end_date}. Add anyway? / มีวันลาช่วงนี้อยู่แล้ว เพิ่มต่อไหม?`)) return;
    const { data: clash, error: ce } = await supabase.from('assignments').select('work_date').eq('employee_id', f.employee_id).gte('work_date', f.start_date).lte('work_date', f.end_date);
    if (ce) return setErr(ce.message);
    if (clash?.length && !window.confirm(`${name(f.employee_id)} is already scheduled on ${clash.length} shift(s) in this period. They will be flagged in the calendar. Save? / มีเวร ${clash.length} กะในช่วงนี้ จะถูกแจ้งเตือนในปฏิทิน บันทึกไหม?`)) return;
    setSaving(true);
    const row = { employee_id: f.employee_id, leave_type: f.leave_type, start_date: f.start_date, end_date: f.end_date, note: f.note.trim() || null };
    const r = editId ? await supabase.from('leaves').update(row).eq('id', editId) : await supabase.from('leaves').insert(row);
    if (r.error) { setSaving(false); return setErr(r.error.message); }
    const { data: u } = await supabase.auth.getUser();
    await supabase.from('audit_log').insert({ user_id: u.user?.id, action: editId ? 'leave_update' : 'leave_add', details: row });
    setSaving(false); setEditId(null); setF(blank()); load();
  }
  async function del(l: Leave) {
    if (!window.confirm(`Delete ${name(l.employee_id)}'s leave ${l.start_date} to ${l.end_date}? / ลบวันลานี้?`)) return;
    const { error } = await supabase.from('leaves').delete().eq('id', l.id);
    if (error) return setErr(error.message);
    const { data: u } = await supabase.auth.getUser();
    await supabase.from('audit_log').insert({ user_id: u.user?.id, action: 'leave_delete', details: l });
    load();
  }
  function edit(l: Leave) { setEditId(l.id); setF({ employee_id: l.employee_id, leave_type: l.leave_type, start_date: l.start_date, end_date: l.end_date, note: l.note ?? '' }); window.scrollTo(0, 0); }

  return (
    <main className="mx-auto max-w-3xl p-4 md:p-6">
      <h1 className="mb-3 text-xl font-semibold">Leave / วันลา</h1>
      <form onSubmit={submit} className="mb-4 grid gap-2 rounded border border-line bg-white p-3 md:grid-cols-2">
        <select className="rounded border border-line p-2" value={f.employee_id} onChange={e => upd('employee_id', e.target.value)} aria-label="Employee">
          <option value="">Employee / พนักงาน</option>
          {emps.filter(e => e.is_active || e.id === f.employee_id).map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</select>
        <select className="rounded border border-line p-2" value={f.leave_type} onChange={e => upd('leave_type', e.target.value)} aria-label="Type">
          {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <label className="text-sm">From / ตั้งแต่ <input type="date" className="w-full rounded border border-line p-2" value={f.start_date} onChange={e => upd('start_date', e.target.value)} /></label>
        <label className="text-sm">To / ถึง <input type="date" className="w-full rounded border border-line p-2" value={f.end_date} min={f.start_date} onChange={e => upd('end_date', e.target.value)} /></label>
        <input className="rounded border border-line p-2 md:col-span-2" placeholder="Note (optional) / หมายเหตุ" value={f.note} onChange={e => upd('note', e.target.value)} />
        {err && <p role="alert" className="text-sm text-red-600 md:col-span-2">{err}</p>}
        <div className="flex gap-2 md:col-span-2">
          <button disabled={saving} className="rounded bg-ink px-4 py-2 text-white disabled:opacity-50">{saving ? 'Saving…' : editId ? 'Update / อัปเดต' : 'Add leave / เพิ่มวันลา'}</button>
          {editId && <button type="button" onClick={() => { setEditId(null); setF(blank()); }}>Cancel / ยกเลิก</button>}</div>
      </form>
      {loading && <p className="mb-2 text-sm text-neutral-500">Loading…</p>}
      {!loading && !leaves.length && <p className="text-sm text-neutral-500">No leave recorded yet. / ยังไม่มีวันลา</p>}
      <ul className="divide-y divide-line rounded border border-line bg-white">
        {leaves.map(l => <li key={l.id} className={`flex flex-wrap items-center gap-2 p-3 text-sm ${l.end_date < today ? 'text-neutral-400' : ''}`}>
          <span className="font-medium">{name(l.employee_id)}</span>
          <span>{TYPES[l.leave_type]}</span>
          <span>{l.start_date === l.end_date ? l.start_date : `${l.start_date} → ${l.end_date}`}</span>
          {l.note && <span className="text-neutral-500">{l.note}</span>}
          <span className="ml-auto flex gap-3"><button onClick={() => edit(l)}>Edit / แก้ไข</button><button className="text-red-600" onClick={() => del(l)}>Delete / ลบ</button></span>
        </li>)}</ul>
      <p className="mt-2 text-xs text-neutral-500">Showing leave from the past month onward. / แสดงวันลาตั้งแต่ 1 เดือนที่ผ่านมา</p>
    </main>
  );
}
