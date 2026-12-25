import { createClient } from "@supabase/supabase-js";
import { backendUrl, backendPublicKey } from "./backend-config";
export type DiaryPage = {
  id: string;
  page_number: number;
  page_label?: string;
  page_notes?: string;
  source_filename?: string;
  title: string;
  entry_date: string;
  transcript: string;
  needs_review: boolean;
  revision: number;
};
export type Photo = {
  id: string;
  page_id: string;
  storage_path: string;
  caption: string;
  is_scan: boolean;
  created_at: string;
};
const url = import.meta.env.VITE_SUPABASE_URL || backendUrl;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY || backendPublicKey;
export const db =
  url && key
    ? createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;
export async function mutate(
  action: string,
  passcode: string,
  payload: Record<string, unknown> = {},
) {
  if (!db) throw new Error("Supabase is not connected yet.");
  const { data, error } = await db.functions.invoke("diary-editor", {
    body: { action, passcode, ...payload },
  });
  if (error) {
    const context = error.context;
    if (context instanceof Response) {
      const body = await context.json().catch(() => null);
      if (body?.error) throw new Error(body.error);
    }
    throw new Error("The change could not be completed. Please try again.");
  }
  if (data?.error) throw new Error(data.error);
  return data;
}
export function photoUrl(photo: Photo) {
  return (
    db?.storage.from("diary-images").getPublicUrl(photo.storage_path).data
      .publicUrl || ""
  );
}
