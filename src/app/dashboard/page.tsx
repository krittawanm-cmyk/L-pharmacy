'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { addDays, todayBkk } from '@/lib/dates';
import { analyze, loadMonth, type MonthData } from '@/lib/monthData';

type UpLeave = { id: string; employee_id: string; start_date: string; end_date: string; leave_type: string };

export default function Dashboard() {
  const today = todayBkk();
  const [d, setD] = useState<MonthData | null>(null); const [up, setUp] = useState<UpLeave[]>([]); const [err, setErr] = useState('');
  useEffect(() => { (async () => {
    const { data: ses } = await supabase.auth.getSession();
    if (!ses.session) { location.href = '/calendar'; return; }
    const [r, l] = await Promise.all([loadMonth(+today.slice(0, 4), +today.slice(5, 7)),
      supabase.from('leaves').select('*').gte('end_date', today).lte('start_date', addDays(today, 30)).order('start_date')]);
    if (r.error) return setErr(r.error); if (l.error) return setErr(l.error.message);
    setD(r.data!); setUp(l.data ?? []);
  })(); }, [today]);

  if (err) return <p role="alert" className="m-6 text-red-700">{err}</p>;
  if (!d) return <p className="p-6">Loading…</p>;
  const a = analyze(d);
  const name = (id: string) => d.emps.find(e => e.id === id)?.name ?? '?';
  const total = a.assigned + a.unassigned.length;
  const Stat = ({ label, v, warn }: { label: string; v: number; warn?: boolean }) =>
    <div className="rounded border border-line bg-white p-3"><div className={`text-2xl font-semibold ${warn && v ? 'text-red-600' : ''}`}>{v}</div><div className="text-sm text-neutral-600">{label}</div></div>;

  return (
    <main className="mx-auto max-w-4xl p-4 md:p-6">
      <h1 className="mb-3 text-xl font-semibold">Dashboard / ภาพรวม · {today.slice(0, 7)}</h1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat label="Active employees / พนักงาน" v={d.emps.filter(e => e.is_active).length} />
        <Stat label="Active branches / สาขา" v={d.branches.filter(b => b.is_active).length} />
        <Stat label="Assigned shifts / กะที่จัดแล้ว" v={a.assigned} />
        <Stat label="Unassigned shifts / กะที่ยังว่าง" v={a.unassigned.length} />
        <Stat label="Conflicts / ความขัดแย้ง" v={a.problems.length} warn />
        <Stat label="Coverage / การครอบคลุม (%)" v={total ? Math.round((a.assigned / total) * 100) : 0} />
      </div>
      <div className="my-4 flex flex-wrap gap-3 text-sm">
        <Link className="rounded border border-line px-3 py-2" href="/calendar">Calendar / ปฏิทิน</Link>
        <Link className="rounded border border-line px-3 py-2" href="/employees">Employees / พนักงาน</Link>
        <Link className="rounded border border-line px-3 py-2" href="/branches">Branches / สาขา</Link>
        <Link className="rounded border border-line px-3 py-2" href="/reports">Reports / รายงาน</Link></div>
      <section className="mb-4"><h2 className="mb-1 font-medium">Coverage by branch / การครอบคลุมรายสาขา</h2>
        <ul className="space-y-2">{d.branches.filter(b => b.is_active).map(b => {
          const ids = new Set(a.activeShifts.filter(s => s.branch_id === b.id).map(s => s.id));
          const filled = d.asgs.filter(x => ids.has(x.shift_id)).length, cap = ids.size * d.dates.length;
          const pct = cap ? Math.round((filled / cap) * 100) : 0;
          return <li key={b.id} className="text-sm"><div className="flex justify-between"><span>{b.name}</span><span>{filled}/{cap} ({pct}%)</span></div>
            <div className="h-2 rounded bg-line"><div className="h-2 rounded" style={{ width: `${pct}%`, background: b.color }} /></div></li>; })}</ul></section>
      <section><h2 className="mb-1 font-medium">Upcoming leave, next 30 days / วันลาที่จะถึง</h2>
        {!up.length ? <p className="text-sm text-neutral-500">None / ไม่มี</p> :
          <ul className="divide-y divide-line rounded border border-line bg-white text-sm">{up.map(l => <li key={l.id} className="p-2">
            <b>{name(l.employee_id)}</b> · {l.leave_type} · {l.start_date === l.end_date ? l.start_date : `${l.start_date} → ${l.end_date}`}</li>)}</ul>}</section>
    </main>
  );
}
