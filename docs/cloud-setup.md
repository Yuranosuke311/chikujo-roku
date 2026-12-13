# クラウド保存（Google ログイン）の設定手順

`js/cloud-config.js` が空のままなら、アプリは端末内保存だけで動く。
記録をクラウドに預けられるようにするには、次の3つを用意する：Supabase のプロジェクト、Google の OAuth クライアント、`js/cloud-config.js` の記入。
どれも無料枠で足りる。

## 1. Supabase のプロジェクトを作る

1. https://supabase.com にログインし、New project を作る。
   - Region は Northeast Asia (Tokyo) にする。
   - Database Password は自動生成でよい。アプリでは使わない。
2. 左メニューの **SQL Editor** を開き、[supabase/schema.sql](../supabase/schema.sql) の中身を貼って Run する。
   - 表 `castle_saves` と、本人の行しか読み書きできない権限設定（RLS）ができる。
   - 何度実行しても同じ状態になる。
3. **Authentication → Sign In / Providers → Google** を開き、画面に出ている **Callback URL** を控える。
   - 形は `https://<プロジェクトID>.supabase.co/auth/v1/callback`。

## 2. Google の OAuth クライアントを作る

1. https://console.cloud.google.com でプロジェクトを作る（名前は何でもよい）。
2. **Google Auth Platform**（旧「OAuth 同意画面」）を開き、次を設定する。
   - アプリ名（例：築城録）とサポートメールを入れる。
   - 対象は **外部（External）** にする。
   - **ブランディング** で次を入れる（本番にするのに必須）。
     - ホームページ：`https://<GitHubユーザー名>.github.io/chikujo-roku/`
     - プライバシーポリシー：`https://<GitHubユーザー名>.github.io/chikujo-roku/privacy.html`（このリポジトリの [privacy.html](../privacy.html)）
     - 承認済みドメイン：`<プロジェクトID>.supabase.co` と `<GitHubユーザー名>.github.io`
     - ロゴは入れない。入れると Google の審査が必要になる。
   - 公開ステータスを **本番（In production）** にする。
     - テスト中のままだと、登録したテストユーザーしかログインできない。
     - 使うのはメール・プロフィールだけ（機密性の低いスコープ）なので、Google の審査は要らない。
3. **クライアント → クライアントを作成** で、種類を **ウェブ アプリケーション** にする。
   - **承認済みの JavaScript 生成元**：アプリを開く URL の「生成元」だけを書く（パスは含めない）。
     - `http://localhost:8766`（ローカル確認用）
     - `https://<GitHubユーザー名>.github.io`（GitHub Pages で公開する場合）
   - **承認済みのリダイレクト URI**：手順 1-3 で控えた Supabase の Callback URL。
4. 作成後に出る **クライアント ID** と **クライアント シークレット** を控える。

## 3. Supabase に Google ログインを登録する

1. **Authentication → Sign In / Providers → Google** を有効にする。
2. 手順 2-4 のクライアント ID とクライアント シークレットを貼って保存する。
   - シークレットは Supabase の管理画面にだけ入れる。アプリのコードや git には絶対に入れない。
3. **Authentication → URL Configuration** を開く。
   - **Site URL** に公開する URL を書く（例：`https://<GitHubユーザー名>.github.io/chikujo-roku/`）。
   - **Redirect URLs** に、ログイン後に戻ってよい URL をすべて足す。
     - `http://localhost:8766/`
     - `https://<GitHubユーザー名>.github.io/chikujo-roku/`

## 4. `js/cloud-config.js` に接続先を書く

**Project Settings → API Keys** を開き、次の2つを `js/cloud-config.js` に書く。

- **Project URL**：`https://<プロジェクトID>.supabase.co`
- **Publishable key**：公開用キー。`sb_publishable_` で始まる。古い画面では `anon` キー。

```js
window.CLOUD_CONFIG = {
  url: "https://<プロジェクトID>.supabase.co",
  key: "sb_publishable_...",
};
```

公開用キーと secret キーの違い：

- 公開用キーは、ブラウザに配る前提の鍵。読み書きできる範囲は RLS で本人の行に絞ってあるので、公開リポジトリに入れても他人の記録は読めない。
- **secret キー（service_role）は絶対に書かない。** RLS を素通りして、全員の記録を読み書きできてしまう。

## 5. 動作を確かめる

1. `python -m http.server 8766` で起動し、http://localhost:8766/ を開く。
2. 戦績タブの「記録の預け先」で「Google でログインして預ける」を押し、ログインして戻ってくる。
   - 「〜に預けている（最後の同期 …）」と出れば成功。
3. 別のブラウザ（またはシークレットウィンドウ）で同じアカウントでログインし、同じ記録が出ることを確かめる。
4. 他人の記録が読めないことを、別の Google アカウントで確かめる。
   - アカウント B でログインしても、A の記録は出ない（B の新しい記録になる）。
   - Supabase の **Table Editor → castle_saves** では、行が2つに分かれている。

## 知っておくこと

- Supabase の無料プロジェクトは、1週間ほどアクセスがないと一時停止する。
  - 管理画面から再開でき、データは消えない。
  - 毎日だれかが使っていれば止まらない。
- Google のログイン画面には、アプリ名と一緒に `<プロジェクトID>.supabase.co` が表示される。
  - 自分のドメインを出したい場合は、Supabase のカスタムドメイン（有料）が要る。
- 13歳未満は、保護者の管理（ファミリーリンク）がないと Google アカウントを持てない。
- 効果測定の集計は [supabase/measure.sql](../supabase/measure.sql) を SQL Editor で実行する。
