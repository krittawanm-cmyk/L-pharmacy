# L Pharmacy Scheduler / ระบบจัดเวรร้านยา L

Next.js + TypeScript + Tailwind + Supabase (PostgreSQL, Auth, RLS)

## Setup / วิธีตั้งค่า

### 1. Supabase
1. Create a free project at https://supabase.com / สร้างโปรเจกต์ฟรี
2. Open **SQL Editor**, paste all of `supabase/schema.sql`, click **Run**. / วางไฟล์ `supabase/schema.sql` ทั้งไฟล์ แล้วกด Run
3. Go to **Authentication → Users → Add user**, create your owner email and password. / สร้างผู้ใช้เจ้าของร้าน (อีเมลและรหัสผ่าน)
4. Copy that user's UUID, then run in SQL Editor: / คัดลอก UUID ของผู้ใช้ แล้วรัน
   ```sql
   insert into profiles(id) values ('PASTE-USER-UUID-HERE');
   ```
   Without this step you will see empty data (RLS). / ถ้าข้ามขั้นนี้ ข้อมูลจะว่างเปล่า

### 2. Environment / ตัวแปรสภาพแวดล้อม
Copy `.env.example` to `.env.local` and fill in from **Project Settings → API**: / คัดลอกไฟล์แล้วกรอกค่า
```
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-public-key
```
Use only the **anon** key. Never put the service-role key in this project. / ใช้เฉพาะ anon key ห้ามใส่ service-role key

### 3. Run / รันโปรแกรม
Requires Node.js 18+. / ต้องมี Node.js 18 ขึ้นไป
```
npm install
npm run dev
```
Open http://localhost:3000 and sign in. / เปิดเบราว์เซอร์แล้วเข้าสู่ระบบ

### 4. Deploy (optional) / นำขึ้นใช้งานจริง
Push to GitHub, import to Vercel, add the two environment variables above. / อัปขึ้น GitHub แล้วนำเข้า Vercel พร้อมใส่ตัวแปรสองตัว

## Notes / หมายเหตุ
- Timezone: dates use Asia/Bangkok. / เขตเวลา Asia/Bangkok
- Reports: CSV downloads directly; for PDF click "PDF / พิมพ์" and choose Save as PDF. / รายงาน PDF ใช้ปุ่มพิมพ์แล้วเลือก Save as PDF
- Add more roles later by extending the `role` check in `profiles` and the `is_owner()` function. / เพิ่มบทบาทใหม่ภายหลังได้
