# Privacy Policy — Transcript Sidecar

Updated 2026-12-23 for version 0.7.0. This policy covers viewing and exporting captions in Chrome's Side Panel and the floating panel. The bulk and extended export features described here apply starting with version 0.7.0.

Transcript Sidecar does not require a separate account. Tokumaru Labs runs no transcript-processing server and receives no browsing history, video metadata, captions, search terms or exported files from the extension. There are no ads, analytics or tracking.

## Viewing one transcript

When you open or refresh the panel on a video, the extension reads the current YouTube URL, video ID, title, available caption tracks and labels, player state, caption request information and the selected captions and timestamps. It uses the video and track IDs to reject stale or mismatched results. The panel displays and searches captions, seeks to timestamps you choose, and formats text for copying and saving.

The browser contacts YouTube over HTTPS to obtain caption resources and, where necessary, transcript or player data using information supplied by YouTube. The browser can use your current YouTube session. The extension does not read, export or store your login cookies. It does not grant viewing access. If needed, the extension may read the text and timestamps of a transcript panel you already opened when it can check the selected track.

After unsuccessful caption requests, the extension can inspect the current page's recent Resource Timing entries and retry a matching caption request made by the player. If you enable automatic CC recovery, the extension may turn on YouTube's CC control for the current playable video and briefly observe caption requests during that retry. Only a matching request for the selected video and track is used. You can also choose to have CC restored after the attempt. The extension does not run a background network observer. It does not persist signed URLs or authorization parameters or include them in diagnostics.

## Channels, playlists and ZIP exports

When you open or refresh the extension on a supported channel or playlist page, or choose the playlist action on a video, the extension requests a public video list from YouTube. A floating panel may refresh as you move between supported pages. The extension processes channel and playlist identifiers, titles, video IDs and URLs, availability, ordering, and temporary request parameters for loading more results. You can choose additional pages and channel tabs. Filtering a list is local.

Starting a ZIP export requests the selected videos' public page data and available default transcripts from YouTube, one video at a time. Bulk requests omit login credentials. YouTube receives the requested identifiers and the normal connection information associated with these requests. The extension does not play the selected videos, toggle CC in bulk or store a background queue. It keeps selections, progress, individual results and the ZIP in memory to show results and support downloading again. Closing or refreshing the panel discards this working state.

## Storage and output

Video and caption data are processed in the browser for the active session. The extension does not keep browsing, viewing, activity or search history. Search terms and the search index are transient and are not sent to YouTube or Tokumaru Labs. Chrome remembers the panel mode. The extension stores interface language, display theme, floating panel position and CC preferences locally. These preferences do not contain transcript content or video identifiers.

When you request a copy, download or print, the extension formats content on your device. Depending on the format, files may include video titles, public URLs, caption languages, timestamps and transcript text. ZIP files include transcripts plus a CSV inventory and a result report. The inventory includes titles, URLs and results for selected videos even if captions could not be saved. The PDF option opens a print view and uses the browser's print dialog. You choose where to save, print, import or share output. Files, clipboard entries and print jobs remain under your browser, operating system and chosen destination's controls after the panel closes.

Local diagnostics may show methods, status, counts, approximate response sizes and error descriptions. They are not used to record transcript text and are not sent to Tokumaru Labs.

## Permissions

- `scripting` reads video, caption and list information on supported YouTube pages, performs narrowly scoped YouTube requests, supports optional CC recovery, displays the floating panel and seeks to a selected timestamp.
- `sidePanel` displays the caption and export controls in Chrome's Side Panel.
- Host access is limited to HTTPS on `youtube.com`, `www.youtube.com` and `m.youtube.com`. The extension requests no access to all sites.

## Purpose limitation and sharing

The extension uses YouTube data only for these user-facing transcript features. It does not sell data, use it to create profiles, advertise, track users, or share it with an external transcription provider or AI service. No one at Tokumaru Labs reads your transcripts through the extension. YouTube is a separate service governed by its own terms and privacy policy.

Transcript Sidecar's use of data is limited to its disclosed single purpose under the Chrome Web Store User Data Policy, including its Limited Use requirements. All executable extension code is packaged locally. YouTube responses are processed as data. The extension does not execute remotely hosted JavaScript or WebAssembly.

We will update this policy and the store disclosures if the extension's data practices change.
