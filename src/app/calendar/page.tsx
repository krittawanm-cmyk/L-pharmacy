'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { detectConflicts } from '@/lib/conflicts';
import CopyDialog from '@/components/CopyDialog';

type Branch = { id: string; name: string; color: string };
type Emp = { id: string; name: string; is_active: boolean };
type ShiftRow = { id: string; branch_id: string; slot: number; label: string; start_time: string; end_time: string };
type Asg = { id: string; work_date: string; shift_id: string; employee_id: string };
type LeaveRow = { employee_id: string; start_date: string; end_date: string; leave_type: string };

const pad = (n: number) => String(n).padStart(2, '0');
const hm = (t: string) => t.slice(0, 5);
const monthDates = (y: number, m: number) =>
  Array.from({ length: new Date(Date.UTC(y, m, 0)).getUTCDate() }, (_, i) => `${y}-${pad(m)}-${pad(i + 1)}`);
const dow = (d: string) => new Date(d + 'T00:00:00Z').getUTCDay();
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const todayBkk = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());

export default function CalendarPage() {
  const now = todayBkk();
  const [ym, setYm] = useState({ y: +now.slice(0, 4), m: +now.slice(5, 7) });
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [emps, setEmps] = useState<Emp[]>([]);
  const [shifts, setShifts] = useState<ShiftRow[]>([]);
  const [asgs, setAsgs] = useState<Asg[]>([]);
  const [leaves, setLeaves] = useState<LeaveRow[]>([]);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [pick, setPick] = useState<{ date: string; shift: ShiftRow } | null>(null);
  const [selDay, setSelDay] = useState(now);
  const [copying, setCopying] = useState(false);

  const dates = useMemo(() => monthDates(ym.y, ym.m), [ym]);

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    const [b, e, s, a, l] = await Promise.all([
      supabase.from('branches').select('id,name,color').eq('is_active', true).order('name'),
      supabase.from('employees').select('id,name,is_active').order('name'),
      supabase.from('shifts').select('*').order('slot'),
      supabase.from('assignments').select('*').gte('work_date', dates[0]).lte('work_date', dates[dates.length - 1]),
      supabase.from('leaves').select('*').lte('start_date', dates[dates.length - 1]).gte('end_date', dates[0]),
    ]);
    const bad = [b, e, s, a, l].find(r => r.error);
    if (bad?.error) setErr(bad.error.message);
    setBranches(b.data ?? []); setEmps(e.data ?? []); setShifts(s.data ?? []); setAsgs(a.data ?? []); setLeaves(l.data ?? []);
    setLoading(false);
  }, [dates]);

  useEffect(() => { supabase.auth.getSession().then(({ data }) => setAuthed(!!data.session)); }, []);
  useEffect(() => { if (authed) load(); }, [authed, load]);

  const empName = (id: string) => emps.find(e => e.id === id)?.name ?? '?';
  const cell = (d: string, sid: string) => asgs.find(a => a.work_date === d && a.shift_id === sid);
  const shiftsOf = (bid: string) => shifts.filter(s => s.branch_id === bid).sort((x, y) => x.slot - y.slot);
  const leaveOn = (d: string) => leaves.filter(l => d >= l.start_date && d <= l.end_date);

  const conflictInput = (list: Asg[]) => detectConflicts(
    list.map(a => ({ id: a.id, date: a.work_date, shiftId: a.shift_id, employeeId: a.employee_id })),
    shifts.map(s => ({ id: s.id, branchId: s.branch_id, start: hm(s.start_time), end: hm(s.end_time) })),
    leaves.map(l => ({ employeeId: l.employee_id, start: l.start_date, end: l.end_date, type: l.leave_type })), dates);
  const all = useMemo(() => conflictInput(asgs), [asgs, shifts, leaves, dates]); // eslint-disable-line
  const unassigned = all.filter(c => c.kind === 'unassigned').length;
  const problems = all.filter(c => c.kind !== 'unassigned');

  async function save(date: string, shift: ShiftRow, employeeId: string) {
    const next = [...asgs.filter(a => !(a.work_date === date && a.shift_id === shift.id)),
      { id: 'new', work_date: date, shift_id: shift.id, employee_id: employeeId }];
    const issues = conflictInput(next).filter(c => c.date === date && c.employeeId === employeeId && (c.kind === 'overlap' || c.kind === 'leave'));
    let reason: string | null = null;
    if (issues.length) {
      reason = window.prompt(`Warning / คำเตือน:\n${issues.map(i => '- ' + i.message).join('\n')}\n\nType a reason to override, or Cancel. / พิมพ์เหตุผลเพื่อยืนยัน หรือกดยกเลิก`);
      if (!reason?.trim()) return;
    }
    const { error } = await supabase.from('assignments').upsert(
      { work_date: date, shift_id: shift.id, employee_id: employeeId }, { onConflict: 'work_date,shift_id' });
    if (error) return setErr(error.message);
    const { data: u } = await supabase.auth.getUser();
    await supabase.from('audit_log').insert({ user_id: u.user?.id, action: 'assign',
      details: { date, shift_id: shift.id, employee_id: employeeId }, override_reason: reason?.trim() || null });
    setPick(null); load();
  }
  async function remove(date: string, shift: ShiftRow) {
    if (!window.confirm('Remove this assignment? / ลบการจัดเวรนี้?')) return;
    const { error } = await supabase.from('assignments').delete().eq('work_date', date).eq('shift_id', shift.id);
    if (error) return setErr(error.message);
    const { data: u } = await supabase.auth.getUser();
    await supabase.from('audit_log').insert({ user_id: u.user?.id, action: 'unassign', details: { date, shift_id: shift.id } });
    setPick(null); load();
  }
  const go = (delta: number) => { const t = ym.y * 12 + ym.m - 1 + delta; setYm({ y: Math.floor(t / 12), m: (t % 12) + 1 }); };

  if (authed === null) return <p className="p-6">Loading…</p>;
  if (!authed) return <Login onDone={() => setAuthed(true)} />;

  const Slot = ({ d, s, b }: { d: string; s: ShiftRow; b: Branch }) => {
    const a = cell(d, s.id);
    const bad = a && problems.some(p => p.date === d && p.employeeId === a.employee_id && p.shiftIds.includes(s.id));
    return (
      <button onClick={() => setPick({ date: d, shift: s })} title={`${s.label} ${hm(s.start_time)}-${hm(s.end_time)}`}
        className={`w-full min-h-[2.25rem] rounded px-1.5 py-1 text-left text-sm border ${a ? '' : 'border-dashed text-neutral-400'} ${bad ? 'border-red-500 bg-red-50' : 'border-line'}`}
        style={a && !bad ? { background: b.color + '1f', borderColor: b.color + '66' } : undefined}>
        {a ? empName(a.employee_id) : '+'}
      </button>
    );
  };

  return (
    <main className="mx-auto max-w-[1400px] p-3 md:p-6">
      <header className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">{new Date(Date.UTC(ym.y, ym.m - 1)).toLocaleString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</h1>
        <button className="rounded border border-line px-3 py-1" onClick={() => go(-1)} aria-label="Previous month">‹</button>
        <button className="rounded border border-line px-3 py-1" onClick={() => go(1)} aria-label="Next month">›</button>
        <button className="ml-auto rounded border border-line px-3 py-1 text-sm" onClick={() => setCopying(true)}>Copy / คัดลอก</button>
        <span className="text-sm text-neutral-600">{unassigned} unassigned / ยังไม่จัด · <span className={problems.length ? 'text-red-600 font-medium' : ''}>{problems.length} conflicts / ขัดแย้ง</span></span>
      </header>
      {err && <p role="alert" className="mb-3 rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      {loading && <p className="mb-2 text-sm text-neutral-500">Loading…</p>}

      {/* Desktop / tablet: full month */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-sm">
          <thead><tr><th className="w-20 p-1 text-left font-medium">Date</th>
            {branches.map(b => <th key={b.id} colSpan={2} className="border-b-2 p-1 text-center font-medium" style={{ borderColor: b.color }}>{b.name}</th>)}
            <th className="p-1 text-left font-medium">Leave / วันลา</th></tr></thead>
          <tbody>{dates.map(d => (
            <tr key={d} className={`border-t border-line ${[0, 6].includes(dow(d)) ? 'bg-neutral-100/60' : ''} ${d === now ? 'outline outline-1 outline-neutral-400' : ''}`}>
              <td className="p-1 whitespace-nowrap">{DAYS[dow(d)]} {+d.slice(8)}</td>
              {branches.flatMap(b => shiftsOf(b.id).map(s => <td key={s.id} className="p-0.5 min-w-[5.5rem]"><Slot d={d} s={s} b={b} /></td>))}
              <td className="p-1 text-xs text-amber-700">{leaveOn(d).map(l => `${empName(l.employee_id)} (${l.leave_type})`).join(', ')}</td>
            </tr>))}</tbody>
        </table>
      </div>

      {/* Mobile: one day at a time */}
      <div className="md:hidden">
        <div className="mb-3 flex items-center gap-2">
          <select className="flex-1 rounded border border-line bg-white p-2" value={dates.includes(selDay) ? selDay : dates[0]} onChange={e => setSelDay(e.target.value)}>
            {dates.map(d => <option key={d} value={d}>{DAYS[dow(d)]} {+d.slice(8)}</option>)}</select>
        </div>
        {(() => { const d = dates.includes(selDay) ? selDay : dates[0]; return <>
          {leaveOn(d).length > 0 && <p className="mb-2 text-sm text-amber-700">On leave / ลา: {leaveOn(d).map(l => `${empName(l.employee_id)} (${l.leave_type})`).join(', ')}</p>}
          {branches.map(b => <section key={b.id} className="mb-3 rounded border border-line bg-white p-2" style={{ borderLeft: `4px solid ${b.color}` }}>
            <h2 className="mb-1 font-medium">{b.name}</h2>
            {shiftsOf(b.id).map(s => <div key={s.id} className="mb-1 flex items-center gap-2">
              <span className="w-24 text-xs text-neutral-500">{hm(s.start_time)}–{hm(s.end_time)}</span><div className="flex-1"><Slot d={d} s={s} b={b} /></div></div>)}
          </section>)}</>; })()}
      </div>

      {copying && <CopyDialog onClose={() => setCopying(false)} onDone={() => { setCopying(false); load(); }} />}
      {pick && <div className="fixed inset-0 z-10 flex items-end justify-center bg-black/30 md:items-center" onClick={() => setPick(null)}>
        <div className="w-full max-w-sm rounded-t-xl bg-white p-4 md:rounded-xl" onClick={e => e.stopPropagation()}>
          <h2 className="mb-1 font-medium">{pick.date} · {branches.find(b => b.id === pick.shift.branch_id)?.name} · {hm(pick.shift.start_time)}–{hm(pick.shift.end_time)}</h2>
          <p className="mb-3 text-sm text-neutral-500">Choose an employee / เลือกพนักงาน</p>
          <div className="grid max-h-64 grid-cols-2 gap-2 overflow-y-auto">
            {emps.filter(e => e.is_active || e.id === cell(pick.date, pick.shift.id)?.employee_id).map(e =>
              <button key={e.id} onClick={() => save(pick.date, pick.shift, e.id)}
                className={`rounded border p-2 text-left ${cell(pick.date, pick.shift.id)?.employee_id === e.id ? 'border-ink' : 'border-line'}`}>{e.name}</button>)}
          </div>
          <div className="mt-3 flex justify-between">
            {cell(pick.date, pick.shift.id) ? <button className="text-red-600" onClick={() => remove(pick.date, pick.shift)}>Remove / ลบ</button> : <span />}
            <button onClick={() => setPick(null)}>Close / ปิด</button></div>
        </div></div>}
    </main>
  );
}

function Login({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [err, setErr] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.auth.signInWithPassword({ email, password: pw });
    error ? setErr(error.message) : onDone();
  }
  return (
    <main className="mx-auto mt-24 max-w-xs p-4">
      <h1 className="mb-4 text-xl font-semibold">L Pharmacy</h1>
      <form onSubmit={submit} className="space-y-3">
        <input className="w-full rounded border border-line p-2" type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} required />
        <input className="w-full rounded border border-line p-2" type="password" placeholder="Password / รหัสผ่าน" value={pw} onChange={e => setPw(e.target.value)} required />
        {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
        <button className="w-full rounded bg-ink p-2 text-white">Sign in / เข้าสู่ระบบ</button>
      </form>
    </main>
  );
}
