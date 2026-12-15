import { supabase } from './supabase';
import { daysIn, pad } from './dates';
import { detectConflicts } from './conflicts';

export type Branch = { id: string; name: string; color: string; is_active: boolean };
export type Emp = { id: string; name: string; is_active: boolean };
export type ShiftRow = { id: string; branch_id: string; start_time: string; end_time: string };
export type Asg = { id: string; work_date: string; shift_id: string; employee_id: string };
export type LeaveRow = { id: string; employee_id: string; start_date: string; end_date: string; leave_type: string };
export type MonthData = { dates: string[]; branches: Branch[]; emps: Emp[]; shifts: ShiftRow[]; asgs: Asg[]; leaves: LeaveRow[] };

export async function loadMonth(y: number, m: number): Promise<{ data?: MonthData; error?: string }> {
  const dates = Array.from({ length: daysIn(y, m) }, (_, i) => `${y}-${pad(m)}-${pad(i + 1)}`);
  const first = dates[0], last = dates[dates.length - 1];
  const [b, e, s, a, l] = await Promise.all([
    supabase.from('branches').select('id,name,color,is_active').order('name'),
    supabase.from('employees').select('id,name,is_active').order('name'),
    supabase.from('shifts').select('id,branch_id,start_time,end_time'),
    supabase.from('assignments').select('*').gte('work_date', first).lte('work_date', last),
    supabase.from('leaves').select('*').lte('start_date', last).gte('end_date', first)]);
  const bad = [b, e, s, a, l].find(r => r.error);
  if (bad?.error) return { error: bad.error.message };
  return { data: { dates, branches: b.data ?? [], emps: e.data ?? [], shifts: s.data ?? [], asgs: a.data ?? [], leaves: l.data ?? [] } };
}

// Only shifts of active branches count as "to be staffed".
export function analyze(d: MonthData) {
  const active = new Set(d.branches.filter(b => b.is_active).map(b => b.id));
  const shifts = d.shifts.filter(s => active.has(s.branch_id));
  const all = detectConflicts(
    d.asgs.map(a => ({ id: a.id, date: a.work_date, shiftId: a.shift_id, employeeId: a.employee_id })),
    shifts.map(s => ({ id: s.id, branchId: s.branch_id, start: s.start_time.slice(0, 5), end: s.end_time.slice(0, 5) })),
    d.leaves.map(l => ({ employeeId: l.employee_id, start: l.start_date, end: l.end_date, type: l.leave_type })), d.dates);
  const unassigned = all.filter(c => c.kind === 'unassigned');
  const problems = all.filter(c => c.kind !== 'unassigned');
  const shiftIds = new Set(shifts.map(s => s.id));
  return { activeShifts: shifts, unassigned, problems, assigned: d.asgs.filter(a => shiftIds.has(a.shift_id)).length };
}
