import './globals.css';
import Link from 'next/link';
export const metadata = { title: 'L Pharmacy Scheduler' };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>
    <nav className="flex flex-wrap gap-4 border-b border-line px-4 py-2 text-sm print:hidden">
      <Link href="/dashboard">Dashboard / ภาพรวม</Link><Link href="/calendar">Calendar / ปฏิทิน</Link><Link href="/leave">Leave / วันลา</Link><Link href="/employees">Employees / พนักงาน</Link><Link href="/branches">Branches / สาขา</Link><Link href="/reports">Reports / รายงาน</Link></nav>
    {children}</body></html>;
}
