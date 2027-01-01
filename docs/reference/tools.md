# Reference: Ministry Tools (PPT, Live Translation, Bible)

Current-state architecture for the tool subsystems under `app/api/tools/` and `components/tools/`. Forward-looking specs: `docs/features/ppt-generation.md`, `google-slides-automation.md`, `live-translation.md`, `bible-lookup.md`.

## Google APIs (shared)
`lib/google-slides.ts` and `lib/google-drive.ts` each build their own Google client from a **service account** (`GOOGLE_SERVICE_ACCOUNT_CREDENTIALS` JSON, or a path in `GOOGLE_APPLICATION_CREDENTIALS`). Scopes: Drive + Presentations + Sheets (read-only). All Drive calls pass `supportsAllDrives` because the output/template folders live on a Shared Drive. `google-slides.ts` is the home for all Slides/Sheets API logic; `google-drive.ts` holds Drive file ops.

## PPT Generation Tool
Generates the Sunday worship Google Slides deck from pasted worship-order text. All routes require `ppt.generate`.

**UI flow** (`app/[locale]/admin/ppt/page.tsx`, client component, 3 steps `input → review → result`):
- `components/tools/ppt/WorshipTextInput.tsx` — paste worship order + pick service date; POSTs to `parse-worship-order`.
- `components/tools/ppt/WorshipOrderReviewForm.tsx` — edit parsed fields; POSTs to `generate-slides`. Each of the five scripture fields (宣召 / 认罪祷告 / 宣告赦免 / 经文 / 金句, listed once in `SCRIPTURE_FIELDS` in `lib/parse-worship-order.ts`) shows the resolved passage beneath its input — title plus full Chinese and English text — via `VersePreviewPanel.tsx` (`useVersePreview` 500 ms-debounced batch POST to `preview-verses`; stale responses are discarded). An invalid reference shows inline and disables 生成幻灯片. 宣召自定义文字 suppresses the 宣召 lookup. Also mounts `HymnLyricsPanel.tsx`, which POSTs `check-hymns` (debounced) and shows a per-hymn status badge: ✓诗歌库 (indexed bank slides) / ✓数据库歌词 (stored lyrics) / ⚠缺少歌词. Missing hymns get a 查找歌词 flow: POST `fetch-lyrics` (web preview, nothing persisted) → operator edits → POST `save-hymn-lyrics` (upsert `Hymn` by number).
- `components/tools/ppt/SlideGenerationResult.tsx` — "Open in Google Slides" link + missing-hymn warnings + the full program the deck was built from, via `WorshipOrderSummary.tsx`. `page.tsx` keeps the verbatim step-1 paste (`rawText`, the second arg of `WorshipTextInput`'s `onParsed`) and, on success, adopts the review form's edited copy (`setParsed(data)`) so the summary shows what was actually generated, not the pre-edit parse.
- `components/tools/ppt/WorshipOrderSummary.tsx` — read-only render of a `WorshipOrderData`: service date / sermon title+subtitle / speaker / 圣餐, hymns with 回应诗歌 and YouTube badges, the five scripture refs labelled from `SCRIPTURE_FIELDS` (宣召 replaced by its custom text when set, empty refs skipped), `otherLines`, and the raw paste in a `<details>`. Shared by step 3 and the generated-decks list; tolerates a `data` blob straight out of the Json column.
- `app/[locale]/admin/ppt/generated/page.tsx` — separate read-only page listing decks already in the output folder (sidebar key `generatedPpt`). A deck with a stored program renders its title as a toggle button (chevron, `aria-expanded`/`aria-controls`) that expands `WorshipOrderSummary` inline; decks generated before programs were persisted keep a plain title with no affordance.

**Parsing** (`POST /api/tools/ppt/parse-worship-order`):
- Primary: Gemini LLM (`GEMINI_API_KEY`, model `GEMINI_MODEL`, default `gemini-2.5-flash-lite`) with a fixed prompt that normalizes Bible references.
- Fallback: `lib/parse-worship-order.ts` `parseWorshipOrder()` — client-safe rule-based parser keyed on Chinese prefixes (诗歌/经文/金句/宣召/认罪祷告/宣告赦免; 圣餐 → communion). Both return `WorshipOrderData` (defined in that file; also exports `HymnEntry`, `DEFAULT_WORSHIP_ORDER_TEMPLATE`).

**Generation** (`POST /api/tools/ppt/generate-slides`) — orchestrates `lib/google-slides.ts`:
0. **Pre-validates every scripture reference** (`collectScriptureRefs` + `resolveReference`) *before* touching Drive; any failure returns 400 `{ error: "经文引用无效", invalidRefs: [{ field, ref, reason }] }` so no orphaned deck is left in the output folder. Skipped when `GOOGLE_BIBLE_SHEET_ID` is unset.
1. `copyTemplatePresentation(title, TEMPLATE_ID, OUTPUT_FOLDER_ID)` — title = compact Sunday date (`lib/service-date.ts`: `getComingSunday`, `parseServiceDate`, `formatCompact`, `isFirstSundayOfMonth`).
2. Build `{XN}` placeholder map (cell refs mirroring the legacy Apps Script "summary" sheet: `{J1}` date, `{B31}`/`{A32}` sermon title, rows 22–25 hymns A=number/B=zh title/C=en title, `{H2}` communion flag, B/C columns = this-week/next-week roles) → `replacePlaceholders()`.
3. `fetchServiceRoles(sunday)` (`lib/service-schedule-source.ts`), called once each for this and next Sunday, pulls the duty roster (non-fatal; `{}` when unavailable). See [Service schedule](#service-schedule). English hymn titles come from the `Hymn` table.
4. `replaceVerseContent()` fills per-slide scripture sections (`[verse]`/`[vetitle]`) from `BIBLE_SHEET_ID`; joint-service English verses appended when the schedule marks "joint". Entries are `VerseEntry`; `literal: true` (used for 宣召自定义文字) prints the text verbatim instead of parsing it as a reference — as do empty fields.
5. `handleCommunionSlides()` deletes communion slides when `hasCommunion` is false.
6. `copyHymnSlides(presentationId, HYMN_BANK_ID, hymns)` inserts lyric slides after each hymn's title slide. Per-hymn source priority: `youtubeUrl` → video slide (16:9, fitted and centered on the deck's real page size — this template is 4:3) · indexed DB slide range (`Hymn.slidesUrl` + `slideStartIndex`/`slideEndIndex`, copied by page index; source presentations cached per call) · legacy fuzzy title-scan of the bank · stored `Hymn.lyricsZh`/`lyricsEn` → `createLyricsSlides()` generates bilingual stanza slides (one per blank-line-separated stanza) · else `missingHymns`. `createLyricsSlides()` builds each slide by **duplicating the hymn's own title slide** (`duplicateObject` with a pre-declared `objectIds` map) and swapping its text, so the slide inherits the deck's layout, master background, translucent card, font and color — the slide's own `pageBackgroundFill` reads `INHERIT` and must never be used as the style source. The cloned card and text box are resized to the bank's lyrics geometry (page inset by 381000 × 449225 EMU), the `颂诗 HYMN` title placeholder is deleted, and text is centered at 150% line spacing. One type size is chosen per hymn from a ladder (24/20 → 20/16 → 16/13 pt zh/en) — the largest at which every stanza still fits the card. Stanzas are emitted in reverse because each duplicate lands directly after the source slide. If the title slide's card/text box can't be identified, a fallback builds the slide on the title slide's own layout and leaves background and text color to the theme. The route feeds the DB fields by widening the same hymn query used for `{C22}–{C25}`.
7. Saves the program the deck was built from: one `WorshipOrder` row with `presentationId`/`presentationUrl`, `date` = the service Sunday, `name` = the compact-date title, `rawText` = the operator's paste, and `data` = the `WorshipOrderData` snapshot (`items` stays empty — these rows are snapshots, not the item-based rows the `worship-orders` CRUD routes create). Best-effort: the deck already exists, so a DB failure is logged and the request still succeeds.
8. Audit-logs (`resourceType: "GoogleSlides"`) and returns `{ presentationUrl, presentationId, missingHymns }`.

**Hymn lyrics workflow** (all gated `ppt.generate`):
- `POST /api/tools/ppt/check-hymns` — DB-only availability check per hymn number: `bank` (indexed slide range) / `db` (stored `lyricsZh`) / `missing`.
- `POST /api/tools/ppt/fetch-lyrics` — `lib/hymn-lyrics.ts`: `fetchChineseLyrics(number)` scrapes `christianstudy.com/data/hymns/text/life{NNN}.html` (生命聖詩, Big5 → `TextDecoder("big5")`, Traditional Chinese kept as-is); `fetchEnglishLyrics(titleEn)` searches hymnary.org and parses the text authority page's "Representative Text". Preview only — nothing persisted; both return `null` on failure.
- `POST /api/tools/ppt/save-hymn-lyrics` — upserts `Hymn` by `number` (`SaveHymnLyricsSchema`); deliberately not gated by admin `hymns.*` keys so PPT operators can save.
- `POST /api/admin/hymns/index-bank` (gated `hymns.edit`) — `indexHymnBank()` in `google-slides.ts` scans the bank: title slides are the ones containing the "颂诗 HYMN" marker, formatted `"<number>\n<zh title>[\n<en title>]"`; slides between titles are that hymn's lyrics. Upserts each numbered hymn's `slidesUrl` + slide range (+ fills empty titles; unnumbered one-off songs are skipped). Triggered from the admin hymns page. Re-run after reordering/adding bank slides — stored page indexes go stale.

**Listing generated decks** (`GET /api/admin/ppt/generated`): `lib/google-drive.ts` `listGeneratedPresentations(folderId)` lists presentations in `GOOGLE_SLIDES_OUTPUT_FOLDER_ID` via the Drive API — **Drive is still the source of truth for which decks exist.** Each file is then joined against `WorshipOrder.presentationId` (one `findMany`) and returned as `{ ...file, program: { serviceDate, rawText, data } | null }`; `program` is null for decks with no stored snapshot.

## Service schedule
The Sunday duty roster lives in a Google Sheet with one tab per year. It feeds the PPT role placeholders and the public `/schedule` page.
- **Setting**: `SystemConfig` key `schedule_sheet_url`, edited at `/admin/settings` (`components/admin/settings/ScheduleSettings.tsx`, API `GET`/`PUT /api/admin/settings/schedule`, permission `settings.manage`). Falls back to `GOOGLE_SCHEDULE_SHEET_ID` when unset. `PUT` reads the sheet first and returns 422 (`unreadable` / `noTab` / `noDates`) instead of saving one that doesn't work; slide roles with no column are returned as `missingRoles` warnings.
- **`lib/service-schedule.ts`** — pure, unit-tested: `parseScheduleUrl`, `pickScheduleTab`, `parseScheduleRows`, `rolesForDate`, `missingSlideRoles`. `pickScheduleTab` uses the tab in the URL unless its title names a different year, then the tab titled exactly `YYYY`. So a new year's tab is picked up without touching the setting, and the wrong year's roster is never served.
- **`lib/service-schedule-source.ts`** — Sheets/DB I/O: `getScheduleUrl`, `loadSchedule` (throws when unreadable, null when there is no tab), `loadScheduleCached` (5 min, tag `service-schedule`, expired on save), `fetchServiceRoles`.
- **Page**: `app/[locale]/schedule` — no sign-in, `noindex`. This/next Sunday cards plus the full year; `?year=` switches to next year once its tab exists. "Today" is New York time (`getChurchToday()`).

## Live Translation
Real-time translation feed for services. Permission `translation.operate` (legacy alias `tools.translation.operate`).
- **Models**: `TranslationSession` (status ACTIVE|ENDED) + `TranslationEntry`.
- **API**: `app/api/tools/translation/sessions` (+ `[id]`, `[id]/entries`, `[id]/stream`). The operator POSTs entries (gated by `translation.operate`); `[id]/stream` is an **unauthenticated SSE endpoint** (`ReadableStream`, `text/event-stream`) that emits an `initial` batch then polls every 1s for new entries until the session is `ENDED`.
- **Pages**: `app/[locale]/tools/live-translation` — `operate` (operator), `display` (audience SSE view), `history`. Components `components/tools/TranslationOperator.tsx`, `TranslationViewer.tsx`.

## Bible references (shared by the Bible tool and PPT generation)

`lib/bible-reference.ts` is the **single** reference parser — pure, no I/O, no `server-only`, and unit-tested (`bible-reference.test.ts`, run with `pnpm test` from `apps/sccny`). `lib/google-slides.ts` used to carry a near-verbatim copy; it now imports this one, so the PPT preview and the generated deck always agree.

**Accepted forms** — `约3:16` · `约翰福音1:1-2:2` (cross-chapter) · `约翰福音1-2` (chapter range) · `诗篇51` (whole chapter) · `哥林多前书第七章1-40` · `约翰福音1章1节-2章2节` · `林前1:18-25, 2:1-8` (multi-range; the book carries over) · Traditional and formal-numeral variants (`約翰福音`, `约翰壹书`, `啟示錄`, `林後`) · English names and abbreviations (`John 1:1-2:2`, `1 Cor 1:18-25`, `Ps 23`, `Jn. 3:16`). Range separators: `-` `~` `–` `—` `至`.

Pipeline: `normalizeBookVariants` (Traditional→Simplified over a bounded char map + 壹/貳/叁 → 一/二/三) → `normalizeChapterRef` (第五章 → 5, `7章1` → `7:1`, 节/篇 markers) → `expandBookAbbreviation` → book match (Chinese full name, then the sheet's English column, then `EN_ALIASES`) → `TAIL_RE` → bounds check.

**Invalid references throw `BibleReferenceError`** (`code`, `ref`, `params`, ready-to-show Chinese `message`) instead of silently clamping or dropping segments as the old parser did: `UNKNOWN_BOOK`, `CHAPTER_OUT_OF_RANGE`, `VERSE_OUT_OF_RANGE`, `REVERSED_RANGE`, `UNPARSEABLE`. Resolution is all-or-nothing per input string.

`lib/bible-lookup.ts` holds the Sheets I/O: `loadBibleIndex(sheetId)` (book list + `bibleData!A:A` key column + `BibleBounds`, cached per sheet id as an in-flight promise), `fetchSegments`, `resolveReference` (validate without fetching text), and `lookupBibleVerses(ref)`. Verse labels come from the key column, not a running counter, and carry the chapter (`2:1`) once a range crosses a chapter boundary.

## Bible Lookup
Two independent lookups (no auth):
- `app/api/tools/bible/search` — proxies the external FHL Bible API (`bible.fhl.net`) via `axios`; params `q`, `version` (default `unv`).
- `app/api/tools/bible/sheets-search` — `lookupBibleVerses(ref)` against the Google Bible Sheet (`GOOGLE_BIBLE_SHEET_ID`); returns `VerseSegment[]`. Same source as the PPT scripture slides. A `BibleReferenceError` becomes **400** `{ status: "invalid_reference", ref, error: { code, message, params } }`; the page reports it via `Tools.bible.errors.*` and does **not** fall back to the FHL API (a fallback would answer with different, equally wrong verses).
- **Page**: `app/[locale]/tools/bible`.
