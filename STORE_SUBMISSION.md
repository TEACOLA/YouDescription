# YouDescription — Chrome ウェブストア提出用ドキュメント

## 1. ストア掲載情報（日本語）

**概要（132文字以内）**
扇動的だったり、思わせぶりなサムネイル画像を非表示にして、YouTubeをRSSリーダーのような外見にするChrome拡張です

**詳細説明**
YouTubeを開くと並ぶ大量のサムネイル画像に惑わされず、動画のタイトルと概要文を読んでから観る動画を選べる拡張機能です。

主な機能：
- サムネイル非表示＆RSSリーダー風の1列テキスト表示（トップページ・検索結果ページに対応）
- クリック前に動画の概要文（0 / 約70 / 約140 / 約280文字）を表示し、「もっと見る」で全文展開も可能
- 高評価率（高評価数 ÷ 視聴回数）と動画の長さの表示、およびそれぞれによる絞り込みフィルター
- 右下のアイコンボタンまたは拡張機能ポップアップから、いつでも通常のYouTube表示とワンクリック切り替え
- キーボードショートカット対応（`j` / `k` で動画移動、`o` で概要欄開閉、`Enter` で再生）
- APIキー不要・視聴履歴を汚さないバックグラウンド取得＆ローカルキャッシュ

---

## 2. Store Listing (English)

**Summary (max 132 chars)**
Hide sensational or clickbait thumbnails and turn YouTube into an RSS reader-like text view.

**Detailed Description**
YouDescription transforms YouTube's Home and Search results pages into a clean, text-first RSS reader layout so you can choose videos by their title and description instead of clickbait thumbnails.

Features:
- Hides thumbnails and switches Home & Search feeds to a single-column text-first list
- Displays each video's description snippet (0 / ~70 / ~140 / ~280 chars) with inline "Show more" expansion
- Shows each video's like rate (Likes ÷ Views) and duration, with filters for both
- One-click toggle between YouDescription and standard YouTube via the bottom-right icon or popup
- Keyboard shortcuts: `j` / `k` to navigate videos, `o` to expand/collapse description, `Enter` to watch
- No API key required; fetches metadata without affecting your YouTube watch history

---

## 3. 審査用：権限の使用理由（Permission Justifications）

### `storage`
ユーザーが設定した表示モード（ON/OFF、概要文の文字数、高評価率フィルター、動画の長さフィルター、右下ボタンの表示有無）および取得した動画概要文・メタデータのローカルキャッシュをブラウザ内（`chrome.storage.local`）に保存するために使用します。

*(English)*
Used to store user preferences (toggle state, description snippet length, like rate filter, duration filter, floating button visibility) and local cache of fetched video descriptions/metadata in `chrome.storage.local`.

### `host_permissions` (`https://www.youtube.com/*`)
YouTube のトップページおよび検索結果ページのレイアウトをテキスト主体表示へ変更し、表示された動画の概要文・視聴回数・高評価数・動画長さを `https://www.youtube.com/watch?v=...` から取得するために使用します。YouTube 以外のサイトにはアクセスしません。

*(English)*
Used to inject the text-first layout on YouTube Home and Search pages and to fetch video descriptions, view/like counts, and durations from `https://www.youtube.com/watch?v=...`. No other websites are accessed.

---

## 4. プライバシーポリシー（Privacy Policy）

### 日本語
YouDescription は、ユーザーの個人情報、閲覧履歴、アカウント情報、検索履歴を一切収集・保存・外部送信しません。
動画の概要文や再生時間等の情報は、ユーザーのブラウザから直接 `https://www.youtube.com` に対して取得され、表示高速化のためにユーザーのローカルストレージ（`chrome.storage.local`）内にのみキャッシュされます。外部の開発者サーバーや第三者へのデータ送信は一切行いません。

### English
YouDescription does not collect, store, or transmit any personal information, browsing history, account data, or search queries.
Video descriptions and public metadata are fetched directly from `https://www.youtube.com` by the user's browser and cached locally in `chrome.storage.local` solely to improve display performance. No data is ever sent to developer-operated servers or third parties.
