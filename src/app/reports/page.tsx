'use client';
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { diffDays, pad, todayBkk } from '@/lib/dates';
import { analyze, loadMonth, type MonthData } from '@/lib/monthData';

const TYPES = ['day_off', 'personal', 'sick', 'other'];

export default function Reports() {
  const t = todayBkk();
  const [ym, setYm] = useState({ y: +t.slice(0, 4), m: +t.slice(5, 7) });
  const [d, setD] = useState<MonthData | null>(null); const [err, setErr] = useState('');
  useEffect(() => { (async () => {
    const { data: ses } = await supabase.auth.getSession();
    if (!ses.session) { location.href = '/calendar'; return; }
    setD(null); const r = await loadMonth(ym.y, ym.m); r.error ? setErr(r.error) : (setErr(''), setD(r.data!));
  })(); }, [ym]);

  const rep = useMemo(() => {
    if (!d) return null;
    const a = analyze(d); const first = d.dates[0], last = d.dates[d.dates.length - 1];
    const branchOf = new Map(d.shifts.map(s => [s.id, s.branch_id]));
    const ab = d.branches.filter(b => b.is_active || d.asgs.some(x => branchOf.get(x.shift_id) === b.id));
    const people = d.emps.filter(e => e.is_active || d.asgs.some(x => x.employee_id === e.id));
    const rows = people.map(e => {
      const mine = d.asgs.filter(x => x.employee_id === e.id);
      const perBranch = ab.map(b => mine.filter(x => branchOf.get(x.shift_id) === b.id).length);
      const lv: Record<string, number> = {};
      d.leaves.filter(l => l.employee_id === e.id).forEach(l => {
        const s = l.start_date < first ? first : l.start_date, en = l.end_date > last ? last : l.end_date;
        lv[l.leave_type] = (lv[l.leave_type] ?? 0) + diffDays(s, en) + 1; });
      return { name: e.name, days: new Set(mine.map(x => x.work_date)).size, shifts: mine.length, perBranch, lv };
    });
    const nm = (id?: string) => d.emps.find(e => e.id === id)?.name ?? '';
    const bn = (sid: string) => d.branches.find(b => b.id === branchOf.get(sid))?.name ?? '';
    const issues = a.problems.map(c => [c.date ?? '', nm(c.employeeId), c.shiftIds.map(bn).join(' / '), c.message]);
    return { a, ab, rows, issues };
  }, [d]);

  function csv() {
    if (!d || !rep) return;
    const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines: (string | number)[][] = [
      [`L Pharmacy report ${ym.y}-${pad(ym.m)}`], [],
      ['Employee', 'Working days', 'Shifts', ...rep.ab.map(b => `Shifts at ${b.name}`), ...TYPES.map(x => `Leave days: ${x}`)],
      ...rep.rows.map(r => [r.name, r.days, r.shifts, ...r.perBranch, ...TYPES.map(x => r.lv[x] ?? 0)]), [],
      ['Unassigned shifts', rep.a.unassigned.length], [], ['Conflicts'], ['Date', 'Employee', 'Branch', 'Detail'], ...rep.issues];
    const blob = new Blob(['\uFEFF' + lines.map(l => l.map(q).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `l-pharmacy-${ym.y}-${pad(ym.m)}.csv`; a.click(); URL.revokeObjectURL(a.href);
  }
  const go = (n: number) => { const v = ym.y * 12 + ym.m - 1 + n; setYm({ y: Math.floor(v / 12), m: (v % 12) + 1 }); };
  const th = 'border-b border-line p-1.5 text-left font-medium'; const td = 'p-1.5';

  return (
    <main className="mx-auto max-w-5xl p-4 md:p-6">
      <div className="mb-3 flex flex-wrap items-center gap-2 print:hidden">
        <h1 className="mr-2 text-xl font-semibold">Reports / รายงาน</h1>
        <button className="rounded border border-line px-3 py-1" onClick={() => go(-1)}>‹</button>
        <span>{ym.y}-{pad(ym.m)}</span>
        <button className="rounded border border-line px-3 py-1" onClick={() => go(1)}>›</button>
        <span className="ml-auto flex gap-2"><button disabled={!rep} onClick={csv} className="rounded border border-line px-3 py-1 disabled:opacity-50">CSV (Excel)</button>
          <button disabled={!rep} onClick={() => window.print()} className="rounded border border-line px-3 py-1 disabled:opacity-50">PDF / พิมพ์</button></span></div>
      <p className="mb-2 hidden text-lg font-semibold print:block">L Pharmacy · {ym.y}-{pad(ym.m)}</p>
      {err && <p role="alert" className="mb-3 rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      {!rep && !err && <p className="text-sm text-neutral-500">Loading…</p>}
      {rep && <>
        <div className="overflow-x-auto"><table className="w-full border-collapse text-sm">
          <thead><tr><th className={th}>Employee / พนักงาน</th><th className={th}>Days / วัน</th><th className={th}>Shifts / กะ</th>
            {rep.ab.map(b => <th key={b.id} className={th}>{b.name}</th>)}{TYPES.map(x => <th key={x} className={th}>Leave: {x}</th>)}</tr></thead>
          <tbody>{rep.rows.map(r => <tr key={r.name} className="border-b border-line">
            <td className={td}>{r.name}</td><td className={td}>{r.days}</td><td className={td}>{r.shifts}</td>
            {r.perBranch.map((n, i) => <td key={i} className={td}>{n}</td>)}{TYPES.map(x => <td key={x} className={td}>{r.lv[x] ?? 0}</td>)}</tr>)}</tbody></table></div>
        <p className="mt-3 text-sm">Unassigned shifts / กะที่ยังว่าง: <b>{rep.a.unassigned.length}</b></p>
        <h2 className="mb-1 mt-3 font-medium">Conflicts / ความขัดแย้ง ({rep.issues.length})</h2>
        {!rep.issues.length ? <p className="text-sm text-neutral-500">None / ไม่มี</p> :
          <ul className="text-sm">{rep.issues.map((r, i) => <li key={i} className="border-b border-line py-1">{r[0]} · {r[1]} · {r[2]} — {r[3]}</li>)}</ul>}
      </>}
    </main>
  );
}
