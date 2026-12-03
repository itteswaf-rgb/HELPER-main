# Quick guidance content review

Reviewed 30 November 2026 by Codex. Each of the 40 intent/answer pairs has one English and one Bangla version. Thirteen answer texts per language are shared across related questions. All 40 pairs passed source comparison for the limited wording shipped. Zero placeholder answers are displayed. This is a software/content source review. No clinician, HELPER administrator or government agency signed off on the library.

| Approved intents (ID prefix) | Count | Scope |
|---|---:|---|
| road | 5 | Emergency services, ambulance, board report and tip navigation |
| fire | 5 | Fire-service contact and the guide's inability to confirm arrival |
| medical | 5 | Emergency ambulance contact and absence of dispatch information |
| flood | 5 | Emergency contact and advance disaster warnings |
| safety | 5 | Emergency police contact and board tip navigation |
| missing | 5 | Emergency contact, privacy, receipt, directory and lack of location access |
| child | 5 | Child helpline, immediate danger, notice privacy and private sightings |
| helper | 5 | Report, instructions, private tip, receipt and published service directory |

**Emergency references.** Bangladesh Police Telecom identifies 999 as the national contact for urgent police, fire and ambulance assistance. The Bangladesh Police hotline list identifies 1098 for child assistance and 1090 for advance disaster warnings. Neither source establishes that any individual case has received a response. The guide gives contact information and does not supply diagnoses, medication, rescue procedures, service arrival times or live warnings. [National Emergency Service](https://telecom-police.portal.gov.bd/pages/static-pages/695e3b0cc4774958d7b72321) · [Bangladesh Police hotline list](https://www.police.gov.bd/en/hot_line_number)

**HELPER references.** Instructions were compared with the incident button and form in `public/index.html`, the active-notice tip flow, receipt lookup and missing-child instructions in `public/app.js`, and the public search in `public/directory.html`. No general public HELPER support inbox was identified. The guide links to the existing reviewer tip flow only in the context of a relevant notice.

**Maintaining approvals.** In `public/guidance-library.mjs` each row supplies a stable ID and two question patterns. Review the English and Bangla text, keywords, action and source together. Add a reviewed intent/response pair to the approval list only after comparison. Remove affected pairs before editing a shared response, then restore them after review and update the reviewer and date. Run the guidance tests after changes. An unrecognized question receives interface text and topic suggestions. That fallback has no factual procedure or contact claim.
