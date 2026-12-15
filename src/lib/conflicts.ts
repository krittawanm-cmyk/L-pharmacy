// Shared conflict checker (UI warnings). The DB unique constraint is the final safety net.
export type Shift = { id: string; branchId: string; start: string; end: string }; // "HH:MM"
export type Assignment = { id: string; date: string; shiftId: string; employeeId: string };
export type Leave = { employeeId: string; start: string; end: string; type: string }; // "YYYY-MM-DD"

export type Conflict = {
  kind: 'overlap' | 'leave' | 'duplicate' | 'unassigned' | 'bad_shift_config';
  date?: string; employeeId?: string; shiftIds: string[]; message: string;
};

const mins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const overlaps = (a: Shift, b: Shift) => mins(a.start) < mins(b.end) && mins(b.start) < mins(a.end);

export function detectConflicts(
  assignments: Assignment[], shifts: Shift[], leaves: Leave[], dates: string[],
): Conflict[] {
  const out: Conflict[] = [];
  const shiftById = new Map(shifts.map(s => [s.id, s]));

  // Invalid shift config: start >= end. (Same-branch handover overlap is allowed.)
  for (const s of shifts)
    if (mins(s.start) >= mins(s.end))
      out.push({ kind: 'bad_shift_config', shiftIds: [s.id], message: `Shift ${s.start}-${s.end} ends before it starts.` });

  // Duplicate: same (date, shift) filled more than once.
  const seen = new Map<string, Assignment>();
  for (const a of assignments) {
    const key = `${a.date}|${a.shiftId}`;
    if (seen.has(key)) out.push({ kind: 'duplicate', date: a.date, shiftIds: [a.shiftId], message: `Shift on ${a.date} is assigned more than once.` });
    else seen.set(key, a);
  }

  // Same employee, same day, overlapping times (any branch).
  const byPersonDay = new Map<string, Assignment[]>();
  for (const a of assignments) {
    const k = `${a.employeeId}|${a.date}`;
    byPersonDay.set(k, [...(byPersonDay.get(k) ?? []), a]);
  }
  for (const list of byPersonDay.values())
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const s1 = shiftById.get(list[i].shiftId), s2 = shiftById.get(list[j].shiftId);
      if (s1 && s2 && overlaps(s1, s2))
        out.push({ kind: 'overlap', date: list[i].date, employeeId: list[i].employeeId,
          shiftIds: [s1.id, s2.id], message: `Same employee is booked at overlapping times on ${list[i].date}.` });
    }

  // Assigned during leave.
  for (const a of assignments)
    for (const l of leaves)
      if (l.employeeId === a.employeeId && a.date >= l.start && a.date <= l.end)
        out.push({ kind: 'leave', date: a.date, employeeId: a.employeeId, shiftIds: [a.shiftId],
          message: `Employee is assigned on ${a.date} during ${l.type} leave.` });

  // Unassigned shifts.
  for (const d of dates) for (const s of shifts)
    if (!seen.has(`${d}|${s.id}`))
      out.push({ kind: 'unassigned', date: d, shiftIds: [s.id], message: `No one assigned on ${d}.` });

  return out;
}
