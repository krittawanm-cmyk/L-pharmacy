'use client';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { daysIn, pad, todayBkk } from '@/lib/dates';

type Emp = { id: string; name: string; is_active: boolean };
type Row = { work_date: string; shift_id: string; employee_id: string };
type Shift = { id: string; branch_id: string; start_time: string; end_time: string };
type Branch = { id: string; name: string };
const hm = (t: string) => t.slice(0, 5);

export default function Employees() {
  const t = todayBkk();
  const [ym, setYm] = useState({ y: +t.slice(0, 4), m: +t.slice(5, 7) });
  const [emps, setEmps] = useState<Emp[]>([]); const [rows, setRows] = useState<Row[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]); const [branches, setBranches] = useState<Branch[]>([]);
  const [name, setName] = useState(''); const [err, setErr] = useState(''); const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { data: ses } = await supabase.auth.getSession();
    if (!ses.session) { location.href = '/calendar'; return; }
    setLoading(true);
    const first = `${ym.y}-${pad(ym.m)}-01`, last = `${ym.y}-${pad(ym.m)}-${pad(daysIn(ym.y, ym.m))}`;
    const [e, a, s, b] = await Promise.all([
      supabase.from('employees').select('*').order('name'),
      supabase.from('assignments').select('work_date,shift_id,employee_id').gte('work_date', first).lte('work_date', last),
      supabase.from('shifts').select('id,branch_id,start_time,end_time'),
      supabase.from('branches').select('id,name')]);
    const bad = [e, a, s, b].find(r => r.error); setErr(bad?.error?.message ?? '');
    setEmps(e.data ?? []); setRows(a.data ?? []); setShifts(s.data ?? []); setBranches(b.data ?? []); setLoading(false);
  }, [ym]);
  useEffect(() => { load(); }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault(); const n = name.trim();
    if (!n) return setErr('Enter a name / กรอกชื่อ');
    if (emps.some(x => x.name.toLowerCase() === n.toLowerCase())) return setErr('This name already exists / ชื่อนี้มีอยู่แล้ว');
    const { error } = await supabase.from('employees').insert({ name: n });
    if (error) return setErr(error.message); setName(''); load();
  }
  async function rename(emp: Emp) {
    const n = window.prompt('New name / ชื่อใหม่', emp.name)?.trim();
    if (!n || n === emp.name) return;
    if (emps.some(x => x.id !== emp.id && x.name.toLowerCase() === n.toLowerCase())) return setErr('This name already exists / ชื่อนี้มีอยู่แล้ว');
    const { error } = await supabase.from('employees').update({ name: n }).eq('id', emp.id);
    error ? setErr(error.message) : load();
  }
  async function toggle(emp: Emp) {
    if (emp.is_active && !window.confirm(`Deactivate ${emp.name}? History is kept. / ปิดใช้งาน ${emp.name}? ประวัติจะยังอยู่`)) return;
    const { error } = await supabase.from('employees').update({ is_active: !emp.is_active }).eq('id', emp.id);
    error ? setErr(error.message) : load();
  }
  const go = (d: number) => { const v = ym.y * 12 + ym.m - 1 + d; setYm({ y: Math.floor(v / 12), m: (v % 12) + 1 }); };
  const shiftOf = (id: string) => shifts.find(s => s.id === id);
  const bName = (id?: string) => branches.find(b => b.id === id)?.name ?? '?';

  return (
    <main className="mx-auto max-w-3xl p-4 md:p-6">
      <h1 className="mb-3 text-xl font-semibold">Employees / พนักงาน</h1>
      <form onSubmit={add} className="mb-4 flex gap-2">
        <input className="flex-1 rounded border border-line p-2" placeholder="New employee name / ชื่อพนักงานใหม่" value={name} onChange={e => setName(e.target.value)} />
        <button className="rounded bg-ink px-4 text-white">Add / เพิ่ม</button></form>
      {err && <p role="alert" className="mb-3 rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      <div className="mb-2 flex items-center gap-2 text-sm">
        <button className="rounded border border-line px-2" onClick={() => go(-1)}>‹</button>
        <span>{ym.y}-{pad(ym.m)}</span>
        <button className="rounded border border-line px-2" onClick={() => go(1)}>›</button>
        {loading && <span className="text-neutral-500">Loading…</span>}</div>
      <ul className="divide-y divide-line rounded border border-line bg-white">
        {emps.map(e => {
          const mine = rows.filter(r => r.employee_id === e.id).sort((a, b) => a.work_date.localeCompare(b.work_date));
          const days = new Set(mine.map(r => r.work_date)).size;
          const counts = new Map<string, number>();
          mine.forEach(r => { const n = bName(shiftOf(r.shift_id)?.branch_id); counts.set(n, (counts.get(n) ?? 0) + 1); });
          return (
            <li key={e.id} className="p-3">
              <div className="flex items-center gap-2">
                <span className={`font-medium ${e.is_active ? '' : 'text-neutral-400 line-through'}`}>{e.name}</span>
                <span className="ml-auto flex gap-3 text-sm"><button onClick={() => rename(e)}>Rename / แก้ชื่อ</button>
                  <button onClick={() => toggle(e)}>{e.is_active ? 'Deactivate / ปิด' : 'Activate / เปิด'}</button></span></div>
              <p className="text-sm text-neutral-600">{days} days / วัน · {mine.length} shifts / กะ{counts.size ? ' · ' + [...counts].map(([n, c]) => `${n} ${c}`).join(', ') : ''}</p>
              {mine.length > 0 && <details className="text-sm"><summary className="cursor-pointer text-neutral-500">Schedule / ตารางเวร</summary>
                <ul className="mt-1 columns-2">{mine.map(r => { const s = shiftOf(r.shift_id);
                  return <li key={r.work_date + r.shift_id}>{r.work_date.slice(8)} · {bName(s?.branch_id)} {s && `${hm(s.start_time)}–${hm(s.end_time)}`}</li>; })}</ul></details>}
            </li>);
        })}</ul>
    </main>
  );
}
