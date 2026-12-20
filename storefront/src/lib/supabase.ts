import { createBrowserClient } from "@supabase/ssr";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error("Supabase environment variables are missing.");
}

// Browser client သည် Server Route မှ set လုပ်ထားသော Supabase Auth cookies
// ကို ဖတ်/သိမ်းနိုင်ရန် @supabase/ssr ကို အသုံးပြုသည်။
// createClient(@supabase/supabase-js) သုံးပါက localStorage session နှင့်
// server cookie session မတူနိုင်ပြီး login ဝင်ပြီး ပြန်ထွက်သွားနိုင်သည်။
export const supabase = createBrowserClient(supabaseUrl, supabaseKey);
