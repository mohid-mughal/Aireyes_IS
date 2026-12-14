# 3. High-fidelity interactive prototype

## 3.1 Tool and why

The prototype is built **inside the real AirEyes web app** (React 19, Tailwind CSS, Chart.js), on branch
`claude/project-thread-5j1tdv` of the Aireyes_IS repository.

* The brief allows any suitable tool and says full backend work is not required. We chose the real codebase over
  a design tool (for example Figma) because the research gap is about **live behaviour**: answers that change when a
  chip is edited, undo, a progress indicator while the answer is prepared, and failure messages. A click-through
  mock-up can only fake these.
* It reuses the existing AirEyes components (chips, provenance block, confirmation dialog, disclaimer), which is
  usability requirement UR9 (consistency).
* A **prototype mode** (`/try`) uses built-in sample data so that anyone can use it through a link without an
  account, and no health data is involved in the usability test. Link: https://aireyes-hci-prototype.vercel.app/try

Decision left open in Milestone 1 (section 2.5): *do presets bypass the language model?* Yes for the verdict, no for
the explanation. The verdict, chart and table are computed straight from the AQI data (about 1 to 2 seconds),
and the written explanation follows from the guarded AI pipeline. This keeps the screen useful while the
5 to 10 second AI answer is prepared (UR4) without weakening any safety check.

## 3.2 Final screens (phone, 390 x 844)

| | | |
| --- | --- | --- |
| ![](screens/final-mobile/01-home.jpg) Home: Ask card, last place, monitoring explained | ![](screens/final-mobile/02-assistant-preset-now.jpg) One-tap answer | ![](screens/final-mobile/04-typed-question-answer.jpg) Typed question: verdict, reading, chart |
| ![](screens/final-mobile/05-place-editor-open.jpg) Editing the place (autocomplete) | ![](screens/final-mobile/06-after-place-correction.jpg) Answer after correction | ![](screens/final-mobile/07-table-view.jpg) Exact values table |
| ![](screens/final-mobile/09-time-editor-open.jpg) Time editor | ![](screens/final-mobile/11-consent-dialog.jpg) Consent with purpose | ![](screens/final-mobile/12-journal-dialog.jpg) Save to journal (private) |
| ![](screens/final-mobile/14-unsupported.jpg) Unsupported topic | ![](screens/final-mobile/15-medical-refusal.jpg) Medical question refused | ![](screens/final-mobile/16-emergency.jpg) Emergency: call 1122 |
| ![](screens/final-mobile/17-clarify-place.jpg) One clarifying question | ![](screens/final-mobile/19-history.jpg) History with undo | ![](screens/final-mobile/20-planner-carried.jpg) Planner with carried place and time |

Desktop versions: `screens/before-after/after-desktop-*.jpg`.

## 3.3 Evidence of the HCI design patterns (Milestone 1, Table 4)

| Pattern (Tidwell et al., 2020) | Where it appears in the prototype | Screen |
| --- | --- | --- |
| Fill-in-the-Blanks | "How I read your question" is a sentence with editable blanks: [pollutant] in [place] for [time], on the US AQI scale. Your personal data: [used / not used]. | 04 |
| Input Prompt and Input Hints | The question box shows rotating examples ("tmrw 6pm in G-9") and a hint line about short forms; the empty Assistant lists four example questions. | after-mobile-assistant-empty |
| Good Defaults | The last place used (or the first saved place) fills the place blank; the time defaults to now; boxes filled by default are marked "assumed". | 02, 04 |
| Autocompletion | The place box and the Home place search suggest saved and known places while typing; the live app also asks the geocoder. | 05, 01 |
| Forgiving Format | "tmrw 8am", "at 6", "this evening", "g9", "pm 2.5", "dust" are all understood, and the parsed value is shown in the bar for checking. | 04, 10 |
| Same-Page Error Messages | Unsupported topics, unknown places, safety refusals and an empty question are answered in place, next to the question, which is kept. | 14 to 18 |
| Multi-Level Undo and Command History | "Not what I meant: go back" steps back through every edit; "Your questions" can be reopened, edited or removed, and Clear all has Undo. | 08, 19 |
| Progressive Disclosure and Overview plus Detail | Verdict, then chart or exact values, then plain words, then Details (sources, update time, safety checks). | 04, 07 |
| Titled Sections and Global Navigation | Five labelled tabs; More is split into Track, Plan, Care and Account. | 22 |
| Escape Hatch | A legible safety strip with a "Call 1122" button on the Assistant; emergency questions show a large Call 1122 button instead of an answer. | 02, 16 |

## 3.4 Evidence of the principles and design rules (Milestone 1, Table 3)

| Principle | How it shows |
| --- | --- |
| Make clear why the system did what it did (Amershi et al., 2019) | Interpretation bar, "assumed" labels, Details with sources and update time. |
| Support efficient correction | Two taps to change place, time or pollutant; the answer re-runs without retyping. |
| Make clear what the system can do | Examples, hint line, the capability line under the examples, and failure messages that list what can be answered instead. |
| Visibility of system status | Three-step progress indicator; "Safety checked" badge; freshness and source in Details. |
| User control and freedom | Not what I meant, history undo, consent only after confirmation, nothing saved to the planner until a time is chosen. |
| Recognition rather than recall | Presets, chips, autocomplete, five labelled tabs. |
| Flexibility and efficiency | Novices tap presets; experienced users type short forms or edit chips. |
| Match with the real world | Category words ("Unhealthy for sensitive groups"), plain tips, pollutants explained in the pollutant editor. |
| Error recovery | Failure messages say what went wrong and offer alternatives; the question is never lost. |
| Error prevention | Autocomplete, the visible reading, private-by-default journal notes. |
| Minimalist design, overview first | One verdict block first; details are collapsed. |
| Consistency | Same bar and buttons on every answer; existing AirEyes components reused. |
| Perceivable content (WCAG 2.1) | Category shown by word, number and icon; table alternative to the chart; labelled chart for screen readers. |

## 3.5 Accessibility and diverse users

* **Text size:** answer text 18 px, other Assistant text 16 px or more (Milestone 1 asks for 18 px body text).
* **Touch targets:** chips, tabs and buttons on the new screens are at least 44 x 44 px (tabs are 64 px tall).
* **Not by colour alone:** each verdict has a word, a number and an icon; the asked or highest hour in the table is marked with text.
* **Screen readers:** the interpretation blanks are buttons named "Place: G-9. Change"; the place box is a combobox with a listbox; the chart has a text description and a table alternative; progress and explanations use live regions.
* **Keyboard:** all controls are native buttons, inputs and selects; arrow keys move through place suggestions.
* **Automated check (axe-core, WCAG 2.1 A and AA rules):** 0 violations on the final Assistant and More screens.
  Home still has a contrast issue in small unit labels of the existing Pollutants card (not part of this milestone; listed as future work).
* **Diverse users:** two personas from Milestone 1 (a careful planner with low chart literacy, a time-pressed student),
  plus older users or low vision (large text, high-contrast safety strip), users in a hurry or short of breath (one-tap presets, no typing needed),
  and users with limited English (short words, examples, icons with labels). Urdu text is future work.
