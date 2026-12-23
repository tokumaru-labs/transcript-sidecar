# Transcript Sidecar 0.7.0

Tokumaru Labs · [Chrome Web Store](https://chromewebstore.google.com/detail/flkfcafidkoihgaikkihnaggophndgng)

The short summaries live in `_locales/en/messages.json` and `_locales/ja/messages.json`.

## English

Transcript Sidecar lets you read and save captions that YouTube makes available. Open it beside a video in Chrome’s Side Panel or use a movable floating panel.

Find a passage
• Search across caption breaks and see the surrounding lines.
• Click a timestamp to play that part of the video.
• Switch between available caption tracks. Copy the full text, readable paragraphs, timestamped lines or Markdown.

Save one transcript
Choose All formats to preview a passage and save the entire selected track. Choose plain text, Markdown, an Obsidian note with timestamp links, Word (.docx), CSV, SRT, WebVTT or JSON. For PDF, use Save as PDF in the print dialog. Subtitle end times may be inferred when YouTube supplies only start times.

Save a selection as a ZIP
Open a public YouTube playlist or channel, then open or refresh Transcript Sidecar. Select the videos you want. Searching filters the list without changing your selection. Choose Select matches only to export just the search results.

Choose one of the eight file formats other than PDF. Keep the panel and YouTube tab open. The extension requests available default captions one video at a time, without using sign-in credentials for bulk requests. You can stop and keep partial results. The ZIP includes a CSV inventory and a report covering the selected videos, including skipped or unavailable items.

Appearance
Use the system setting, Dark or Editorial. Switch the interface between English and Japanese.

Privacy and limitations
YouTube receives requests for lists, video pages and captions. Search, formatting and file creation happen locally. No ads, tracking, external AI or developer-operated transcript server.

Single-video retrieval can use your existing YouTube access. If normal retrieval fails, the extension can retry a matching caption request made by the player. Optional CC recovery can turn captions on and briefly observe matching caption requests. You can choose to turn CC back off after recovery.

The extension does not transcribe audio or download videos. Captions may be unavailable. Use it only for content you have permission to use.

## 日本語

Transcript Sidecar は、YouTube が提供する字幕を読み、必要な形で保存できる拡張機能です。Chrome のサイドパネルと、動画ページ上で好きな場所に移動できるフローティングパネルを選べます。

見たい場面を探す
・字幕の区切りをまたいで検索し、前後の文章を確認できます。
・時刻を押すと、その場面から動画を再生できます。
・利用可能な字幕の言語を切り替え、全文、読みやすい段落、時刻付きの文章、Markdown をコピーできます。

動画1本の字幕を保存する
「全形式」を開き、目盛りを動かすと時刻と本文を確認できます。保存するのは、選んだ字幕トラックの全文です。

テキスト、Markdown、時刻リンク付きの Obsidian 用ノート、Word（.docx）、CSV、SRT、WebVTT、JSON に対応しています。PDF は印刷画面で「PDF に保存」を選びます。字幕の終了時刻がない場合は次の字幕の開始時刻などから補います。

チャンネルや再生リストから選んで一括保存する
公開チャンネルや再生リストを開いて、拡張機能を起動するか再読み込みします。タイトル検索だけでは選択状態は変わりません。検索結果だけを保存したいときは「一致分だけ選択」を押します。

PDF 以外の8形式から1つ選んで、ZIP で保存できます。一括保存ではログイン情報を使わず、公開動画の標準の字幕を1本ずつ取得します。処理中はパネルと YouTube のタブを開いたままにしてください。途中で止めても取得済みの分を保存できます。ZIP には、取得できなかった動画も含む選択一覧の CSV と結果レポートが入ります。

表示設定
配色は自動、Dark、Editorial から選べます。表示言語は日本語と英語に対応しています。

プライバシーと制限
動画一覧や字幕の取得時に YouTube と通信します。検索、整形、ファイル作成は端末内で行います。広告やトラッキングはなく、字幕を開発者のサーバーや外部 AI に送信しません。

動画1本の字幕取得には、利用者自身の YouTube の視聴権限が必要です。通常の取得に失敗したときは、動画と選択した字幕に一致するプレーヤーの字幕リクエストを再利用する場合があります。任意の自動復旧を有効にすると、CC をオンにして字幕リクエストを一時的に確認します。復旧後に CC を戻す設定も選べます。

音声の文字起こしや動画本体のダウンロードは行いません。字幕を取得できない動画もあります。利用する権利や許可のあるコンテンツでお使いください。

## 単一用途の説明

YouTubeが提供する字幕をサイドパネルまたはフローティングパネルで閲覧、検索、コピーし、選んだ字幕を端末に保存できるようにします。動画1本の書き出しと、公開チャンネルや再生リストで選択した動画の字幕をまとめるZIP保存に対応します。

## scripting

YouTubeの対象ページで、現在の動画、字幕トラック、チャンネル、再生リストの情報を読み取り、字幕の取得、フローティング表示、選択した時刻への移動を行います。公開一覧の続きや選択した動画の文字起こしをYouTubeに要求する際にも使用します。単体の字幕取得に失敗したときは動画と字幕トラックが一致するプレーヤーの字幕リクエストを再利用します。利用者が有効にした場合のみ自動復旧でCCをオンにして字幕リクエストを一時的に確認し、設定に従ってCCを戻します。操作履歴として保存せず、開発者や外部AIに送信しません。

## sidePanel

YouTubeを開いたまま、Chromeのサイドパネルで字幕の閲覧、検索、コピー、書き出しと、一括保存の動画選択、進行状況、取得結果の確認を行うために使用します。

## YouTube のホスト権限

youtube.com、www.youtube.com、m.youtube.comの対象ページとYouTubeの字幕リソースにアクセスするために必要です。単体では視聴中の動画と選択した字幕を確認し、利用者自身の視聴権限を使います。公開チャンネルや再生リストでは動画一覧を取得し、一括保存の開始後に選択した公開動画のページと標準字幕をログイン情報なしで順に要求します。動画情報、字幕、選択状況は端末内で処理し、開発者サーバーや第三者の文字起こしサービスに送信しません。全サイトへのアクセスや常時のバックグラウンド監視は行いません。

## Data handling

The existing declarations cover web history (YouTube URLs and IDs), user activity (the temporary caption-request check) and website content (lists, titles, timestamps and captions). The extension does not execute remote code. For data flows and local preferences see the [privacy policy](https://github.com/tokumaru-labs/transcript-sidecar/blob/main/PRIVACY.md).
