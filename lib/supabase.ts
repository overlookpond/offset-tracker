import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export type Account = {
  id: string;
  balance: number;
  created_at: string;
  updated_at: string;
  user_id: string;
};

export type Category = {
  id: string;
  name: string;
  type: string;
  created_at: string;
  user_id: string;
};

export type Transaction = {
  id: string;
  type: string;
  amount: number;
  date: string;
  description: string;
  created_at: string;
  user_id: string;
  account_id: string;
  category_id: string;
  bucket_id: string | null;
};
