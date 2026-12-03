# HELPER quick guidance implementation

**Completed locally on Windows, 30 November 2026.** Run `Start HELPER.cmd`, open the community board or emergency directory, and select **Quick guidance · সহায়তা**. The authenticated reporting assistant remains available in the workspace.

## Architecture and scope

The application serves static HTML/CSS and JavaScript modules. The Worker and platform API handle board reports, private tips, receipt lookup, review, account/password/passkey sessions, case authorization, messages, staff roles and dispatch. The local Node launcher supplies SQLite through a D1-compatible adapter, disk assets/evidence, development mail and periodic maintenance. Hosted D1, object storage, live updates, CAPTCHA and delivery providers belong to the existing backend. The widget uses only locally served static modules and ordinary navigation. It requires no provider accounts, migration, authentication change or deployment.

Before editing, the application source and assets were archived to `C:\Users\user\Documents\Codex\2026-11-29\rem\outputs\HELPER-before-quick-guidance.zip`. Worker, schema and both edited HTML files were compared to the archive by hash. This is a source backup. The live database and private records were never used for this work.

## Files

| Files | Change |
|---|---|
| public/index.html, public/directory.html | Load the widget module and scoped stylesheet. |
| public/guidance-library.mjs | Static bilingual questions, keywords, answers, action links, references, priority and approval metadata. |
| public/guidance-match.mjs | Pure bilingual matcher. |
| public/quick-guidance.mjs, public/quick-guidance.css | Launcher, native modal, language selector, topics, questions, emergency link, bounded history and reset. |
| tests/guidance.test.mjs, tests/guidance-browser.mjs | Matching and public-page interaction tests. |
| CHATBOT_CONTENT_REVIEW.md, CHATBOT_IMPLEMENTATION_REPORT.md | Source review and verification record. |

## Matching and privacy

The matcher ignores unapproved entries, normalizes Unicode and case, removes punctuation and folds whitespace. A unique full question or alias wins. A phrase embedded in a longer question can select an answer only when other words are recognized fillers and the candidate category is unambiguous. Otherwise the widget offers topic suggestions. Visitors can also choose an exact reviewed question. The 240-character input limit, 12-turn in-memory history and text-only rendering apply in both languages. Language switching translates the interface and stored answer choices. Clear resets the tab conversation. Closing and reopening preserves it until reset or navigation. The widget never sends the question to the server or reads receipts, location, case records or browser storage.

There are 40 English and 40 Bangla question entries across eight categories. See [the review record](CHATBOT_CONTENT_REVIEW.md) for scope and sources. Free-form wording outside the curated phrases may require choosing a topic.

## Verification

- Existing Node/SQLite regression suites: **19/19 passed** using disposable records.
- Existing main browser suite: **passed** the board, registration, login, directory, report/receipt, case messaging, alerts, settings and staff checks. The authority desk timeout recorded before this task did not recur on this run.
- Existing operations browser suite: **passed at 390 and 1440 px**.
- New matcher suite: **3/3 passed** including all 80 canonical prompts, both scripts, mixed language, spelling, emergency contact, ambiguity, blank/unsupported questions and draft exclusion.
- New Edge browser suite: **passed on the community board and directory at 320 and 1440 px**. Checked keyboard open/Escape and focus return, topic choice, English/Bangla switching, ambiguity, reset, panel fit and zero chat-triggered HTTP requests. Screen-reader behavior was not manually tested.
- No deployment was attempted. Local operation has no external AI or Cloudflare account dependency. Content approval here means comparison by Codex against the cited source. Independent human editorial review remains outstanding.
