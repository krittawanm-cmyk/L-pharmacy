import { createClient } from '@supabase/supabase-js';
// Public anon key only; RLS protects the data. Never put the service-role key here.
export const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
