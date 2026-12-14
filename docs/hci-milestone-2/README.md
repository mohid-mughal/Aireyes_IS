# HCI Milestone 2: AirEyes Transparent Assistant

CS-261 Human Computer Interaction, Milestone 2 (Interactive Interface Development and Evaluation), BESE-29B.
This folder holds the evidence for the Milestone 2 report. It continues the Milestone 1 report
"Transparent and Correctable Natural Language Answers in AirEyes".

## Try the prototype

* Path: `/try` on any deployment of this branch, for example `https://<deployment>/try`.
* `/try` opens a **sample-data session** in that browser tab. No account is needed, nothing is sent to the
  server and nothing is kept after the tab is closed. It is labelled "Prototype with sample data" on every screen.
* The sign-in page also has a link: "Try the prototype with sample data".
* The old Assistant (before the redesign) is kept at `/assistant/classic` (in the prototype: More, then Prototype)
  so that participants and markers can compare the two.
* Signed-in users get the same screens with real data from the live AirEyes API.

Run it locally: `cd frontend && npm ci && npm run build && npx vite preview`, then open `http://localhost:4173/try`.

## What is in this folder

| File | Milestone 2 requirement |
| --- | --- |
| [01-navigation-and-flows.md](01-navigation-and-flows.md) | Task 1: navigation structure and interaction flows for T1 to T3 |
| [02-wireframes.md](02-wireframes.md) | Task 1: low-fidelity wireframes and why this technique was used |
| [03-prototype.md](03-prototype.md) | Task 2: high-fidelity interactive prototype, screenshots, link, patterns and principles evidence, accessibility |
| [04-comparison.md](04-comparison.md) | Task 2: comparison with the existing system (paper and current AirEyes Assistant) |
| [05-evaluation.md](05-evaluation.md) | Task 3: evaluation techniques, justification, consent, findings (user test results pending) |
| [06-improvements.md](06-improvements.md) | Task 3: improvements after evaluation with before and after screenshots |
| [07-contributions.md](07-contributions.md) | Individual contribution of each member (placeholders) |
| [questionnaire/](questionnaire/) | Consent form, test script and the Google Forms questionnaires (with a script that creates them) |
| `diagrams/`, `wireframes/` | Black and white flow charts, navigation tree and wireframes (SVG and PNG) |
| `screens/` | Final screenshots (phone) and before and after pairs (phone and desktop) |
| `evaluation/version-1/` | Screenshots and automated checks of version 1, the version that was evaluated |
| `improvements/` | Side by side before and after images for each improvement |
| `scripts/` | Scripts that regenerate the diagrams and screenshots |

## Requirement traceability (Milestone 1 to code)

| Requirement | Where it is implemented | Screenshot |
| --- | --- | --- |
| FR1 Interpretation bar | `frontend/src/hci/ui.jsx` (InterpretationBar), `hci/reading.js` | screens/final-mobile/04 |
| FR2 Edit in place, Not what I meant | InterpretationBar editors, `Assistant.jsx` change() and notMeant() | 05, 06, 08, 09, 10 |
| FR3 Consent with purpose text, applied after confirmation | `ConsentDialog` in `hci/ui.jsx` | 11 |
| FR4 Starter prompts and presets | `PresetBar`, STARTERS in `Assistant.jsx`, Home Ask card | 01, 02, after-mobile-assistant-empty |
| FR5 Layered answer | `Verdict`, `LayeredAnswer`, `hci/answer.js` | 04, 07 |
| FR6 Helpful failure messages, one clarifying question | `Failure`, `TurnFailure` | 14, 15, 16, 17, 18 |
| FR7 History with reopen, edit, undo | `useQuestionHistory`, `HistoryPanel` | 19 |
| FR8 Plan an activity, Save to journal (private) | `planFrom()`, `JournalDialog`, Planner carried-over banner | 12, 13, 20, 21 |
| FR9 Legible non-diagnostic notice and 1122 | `SafetyStrip`, refusals | 02, 15, 16 |
| FR10 Last or saved place, autocomplete | `hci/places.js`, Home, `LocationPicker`, `PlaceCombo` | 01, 05 |
| FR11 Monitoring explained before permission | `MonitoringExplainer` on Home | 01 |
| Five labelled tabs | `ui/Layout.jsx`, `ui/nav.js`, `pages/patient/More.jsx` | 22, after-mobile-navigation |

Safety rules, AQI ingestion, planner and route algorithms are unchanged. The only server change is that
`POST /v1/assistant/messages` accepts an optional `focus` object (the reading shown on screen), which is added
to the facts the model sees. Every answer still passes all eight guardrail stages, including the fact verifier.

## What is still pending

1. **Real participant testing.** The test plan, consent form and questionnaires are ready, but no participant
   sessions have been run yet. Results tables in `05-evaluation.md` are marked PENDING and must be filled with real data.
2. **The questionnaire from Milestone 1 (Table 2)** still needs real responses. The Google Form for it is in `questionnaire/`.
3. **Public link.** Preview deployments of the AirEyes project are behind Vercel sign-in, so a public link needs
   either Vercel preview protection turned off or a separate public project for the prototype.
4. Individual contributions (`07-contributions.md`).
