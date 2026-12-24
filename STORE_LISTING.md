# Transcript Sidecar 0.7.1

Tokumaru Labs · [Chrome Web Store](https://chromewebstore.google.com/detail/flkfcafidkoihgaikkihnaggophndgng)

The short summaries live in `_locales/en/messages.json` and `_locales/ja/messages.json`.

## English

Want to revisit a phrase you heard in a lecture? Search the captions in Transcript Sidecar and click a timestamp to play that part of the video. Read the surrounding lines and copy them into your notes from Chrome’s Side Panel or a floating panel you can move.

Save one transcript

Open All formats and move the marker to preview a passage and its timestamp. Choose a document for reading or a format that keeps the timing. The saved file includes the entire selected track. To create a PDF, use the print dialog. If end times are missing, the extension estimates them from the available timing information.

Save several transcripts together

Open the extension on a public YouTube channel or playlist and choose the videos you want. Filtering by title keeps your selection intact. To include just the search results, click Select matches only.

Keep the panel and the YouTube tab open while the extension retrieves the default captions for each public video, one at a time, without sign-in credentials. You can stop at any point and save what is ready. The ZIP includes a list of your selections and a report showing which requests succeeded.

Appearance and privacy

Follow your device’s appearance or choose a theme manually. The interface supports English and Japanese.

The extension contacts YouTube for video lists, pages and captions. For a single video, it uses your existing viewing access. If retrieval fails, it may retry a matching request from the player. Optional recovery turns on CC and briefly checks for matching requests. You can have it turn CC back off afterward.

Search and file creation run on your device. The extension does not send transcripts to the developer or an external AI service. It does not transcribe audio or download video files. Use it only with content you have permission to use.

## 日本語

講義で聞いた言葉を、もう一度確かめたいときに。Transcript Sidecar で YouTube の字幕を検索し、見つかった時刻をクリックすると、その場面から再生できます。動画の横や、好きな場所に動かせるパネルで前後の文を読み、ノートにコピーできます。

動画1本の字幕を保存する

「全形式」を開き、目盛りを動かすと、時刻とその場面の文章を確認できます。読み返すための文書や、再生時刻を残せる形式を選んで、選択した字幕の全文を保存できます。PDF は印刷画面から保存します。終了時刻がない場合は、次の行の開始時刻などから補います。

複数の動画から選んで一括保存する

公開チャンネルや再生リストで拡張機能を開き、必要な動画を選びます。検索で一覧を絞っても選択は変わりません。表示中の動画だけを対象にするには「一致分だけ選択」を押してください。

一括保存ではログイン情報を使わず、公開動画の標準字幕を1本ずつ取得します。処理中はパネルと YouTube のタブを開いたままにしてください。途中で止めても、取得済みのファイルを一覧と結果レポートと一緒に ZIP で保存できます。

表示とプライバシー

画面の配色は端末の設定に合わせるか、手動で選べます。表示言語は日本語と英語です。

一覧や本文の取得時に YouTube と通信します。動画1本の取得には利用者の視聴権限を使い、取得に失敗した場合はプレーヤーの該当リクエストを再利用することがあります。任意の自動復旧を有効にすると、CC をオンにしてリクエストを一時的に確認します。復旧後に CC を戻す設定もあります。

検索やファイル作成は端末内で行い、内容を開発者のサーバーや外部 AI に送りません。音声の文字起こしや動画本体の保存は行いません。利用する権利や許可のあるコンテンツでお使いください。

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
