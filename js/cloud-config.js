/**
 * クラウド保存（Supabase）の接続先。空のままなら、記録は端末内だけに保存される。
 * 設定の手順は docs/cloud-setup.md を参照。
 *
 * key には Supabase の「公開用キー（publishable / anon）」を入れる。ブラウザに配る前提の鍵で、
 * 読み書きできる範囲は表の権限設定（supabase/schema.sql の RLS）で本人の行だけに絞ってある。
 * secret / service_role のキーは絶対に入れないこと（全員の記録を読み書きできてしまう）。
 */
window.CLOUD_CONFIG = {
  url: "https://gvoxapvsadubzgbfvier.supabase.co",
  key: "sb_publishable_35iQxcqAy95frG1lCtxq_A_V2eMXzD3",
};
