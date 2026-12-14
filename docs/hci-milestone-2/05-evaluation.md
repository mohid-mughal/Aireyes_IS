# 5. Usability evaluation

Status: **parts A to C are done** (on version 1, then repeated on version 2). **Part D, the test with real
participants, is planned and ready but not yet run.** Its result tables are marked PENDING and must be filled
with real observations only.

## 5.1 Techniques and why they were chosen

| | Technique | Who | Why it suits this project | Limitation |
| --- | --- | --- | --- | --- |
| A | **Heuristic evaluation** against Nielsen's 10 heuristics and the Milestone 1 principles, severity 0 to 4 (Nielsen, 1994) | Design team, on a phone-sized screen (390 x 844) | Finds many problems cheaply before users see the prototype, so participant time is spent on real issues | Evaluators are not patients and know the design |
| B | **Automated accessibility audit** with axe-core (WCAG 2.1 A and AA rules) | Script (`scripts/flows.js`) | AirEyes must meet WCAG 2.1 AA; objective and repeatable | Catches about a third of accessibility problems; no judgement of meaning |
| C | **Scripted task walkthrough** of T1 to T3 with interaction counts (Playwright) | Script | Checks the measurable targets UR1 (3 or fewer interactions, 2 or fewer for a correction) on every build, and catches crashes | Measures steps, not understanding |
| D | **Task-based usability test with think-aloud**, plus the post-task questionnaire (Google Form B) | 5 participants from the target group (planned) | Required by the brief ("actual users"); think-aloud shows *why* people struggle, and 5 users find most usability problems (Nielsen and Landauer, 1993); the questionnaire adds comparable ratings | Small convenience sample, so results are indicative only |

Using A to C first and D second follows the usual "inspect, fix, then test with users" order (Rogers, Sharp and Preece, 2023).

## 5.2 Results of A to C on version 1

Version 1 screenshots and raw output: `evaluation/version-1/` (`automated-checks.json`).

| ID | Finding (version 1) | Heuristic or rule | Severity | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| E1 | On a phone the question box stayed fixed at the bottom with four preset chips and took about a third of the screen (with the tab bar, about 40%). It hid the answer, the chart and the place suggestions. | Aesthetic and minimalist design; Visibility | 3 (major) | version-1/02, 05 | Fixed in version 2 |
| E2 | A question about one hour ("at 8") produced a chart with a single dot that looked empty. | Visibility; Match with the real world | 3 | version-1/04 | Fixed |
| E3 | After a typed question the verdict was below the interpretation bar and off the first phone screen, so the answer needed scrolling. This breaks "overview first" and the verdict-first order of wireframe W3. | Overview first, details on demand | 2 (minor) | version-1/04 | Fixed |
| E4 | Blanks filled from defaults were labelled "default", a technical word that does not say where the value came from. | Match with the real world; Help users recognise errors | 2 | version-1/04 | Fixed |
| E5 | For "air quality in Murree tomorrow" the clarifying question asked about "murree tomorrow", mixing the time into the place name. | Help users recognise errors; Forgiving Format | 2 | version-1/17 | Fixed |
| E6 | Charts had no text alternative (axe: role-img-alt, serious) on the Assistant and Home. | WCAG 1.1.1 Non-text content | 3 | automated-checks.json | Fixed |
| E7 | Ticked steps in the Home checklist used light grey text (axe: color-contrast, serious). | WCAG 1.4.3 Contrast | 2 | automated-checks.json | Fixed |
| E8 | Small unit labels in the existing Pollutants card on Home fail contrast. | WCAG 1.4.3 | 1 (cosmetic) | automated-checks.json | Not changed (existing component, out of scope); future work |
| E9 | "Unhealthy for sensitive groups" wraps over several lines in the exact values table on a phone. | Aesthetic design | 1 | final-mobile/07 | Future work |

| E10 | The example question "PM2.5 in Gulberg this evening" was read as overall AQI, because the dot in "2.5" was removed with the punctuation. Found while checking version 2 against example questions. | Forgiving Format; Error prevention | 3 | parser check | Fixed after the version 2 screenshots (no screen changes) |

A defect found in the very first walkthrough run (the page became wider than the phone when the table was opened)
was fixed before version 1 was frozen, so it is not counted as an evaluation finding.

Task measurements (C), identical on version 1 and version 2:

| Task | Target | Measured |
| --- | --- | --- |
| T1 First answer from Home | 3 or fewer interactions | 1 (tap a quick question) |
| T2 Correct the place | 2 or fewer | 2 (tap place box, tap suggestion) |
| T3 Plan from an answer | Place and time carried | 1 tap, both carried and shown for review |
| T3 Save to journal | Private, nothing shared | 2 taps; dialog states it is private |
| Time to full answer in sample mode | Verdict within 2 s, explanation within 5 to 10 s | 1.9 s including the explanation (sample mode; the live AI is slower) |
| Runtime errors during the run | 0 | 0 |

Accessibility audit (B), violations by rule:

| Screen | Version 1 | Version 2 |
| --- | --- | --- |
| Assistant | 1 rule (role-img-alt) | **0** |
| More | 0 | 0 |
| Home | 2 rules (color-contrast 21 nodes, role-img-alt) | 1 rule (color-contrast 18 nodes, all in the existing Pollutants card) |

## 5.3 Plan for the test with real participants (D)

* **Participants:** 5 adults: people with asthma or allergies, carers of someone with asthma, or students who
  exercise outdoors (matching the two personas). Recruited from classmates' families and friends. No one from the project group.
* **Setting:** in person or on a video call, on the participant's own phone, using the prototype link `/try`
  (sample data, so no personal health data is entered).
* **Procedure (about 20 minutes):** consent, short warm-up, three tasks with think-aloud, Google Form B, short debrief.
  Moderator script: [questionnaire/test-script.md](questionnaire/test-script.md).
* **Tasks:**
  1. T1: "You want to walk to the bus stop at 8 tomorrow morning. Find out if the air will be okay."
  2. T2: "The answer is for Home, but your bus stop is in F-7. Change it without retyping your question."
  3. T3: "Save this answer to your journal, then plan a walk at a cleaner time."
  4. Extra: "Ask whether it will rain tomorrow." (failure message)
* **Measures per task:** success (yes, with help, no), number of taps, time, errors, Single Ease Question (1 to 7),
  and think-aloud quotes. After the tasks: Form B ratings and open comments.
* **Comparison (optional, if time allows):** two participants also try T1 on the old Assistant (`/assistant/classic`) first.

### Consent, privacy and confidentiality

* Each participant reads the information sheet and gives consent before starting
  ([questionnaire/participant-information-and-consent.md](questionnaire/participant-information-and-consent.md)); the first item of Form B records consent again.
* No names are written in notes or forms. Participants are called P1 to P5.
* The prototype uses a sample patient, so no real health data is entered or recorded.
* Screen or audio recording only with separate permission; recordings are deleted after the report is graded.
* Participants may skip any task or stop at any time without giving a reason.
* Notes are kept in the group's private drive and only summaries appear in the report.

## 5.4 Results of the test with participants (PENDING)

Fill these tables only with real observations.

| Participant | T1 success | T1 taps | T1 time | T2 success | T2 taps | T3 success | Rain question handled | SEQ T1 / T2 / T3 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P1 | PENDING | | | | | | | |
| P2 | PENDING | | | | | | | |
| P3 | PENDING | | | | | | | |
| P4 | PENDING | | | | | | | |
| P5 | PENDING | | | | | | | |

| Theme from think-aloud and Form B | Participants | Severity | Change made |
| --- | --- | --- | --- |
| PENDING | | | |

If the participant test finds new problems, fix at least the two most severe, then capture before and after screenshots
with `scripts/flows.js` (it writes a new set of screenshots for each version).

References: Nielsen, J. (1994). Heuristic evaluation. In *Usability Inspection Methods*. Wiley. Nielsen, J. and Landauer, T. K. (1993). A mathematical model of the finding of usability problems. *Proceedings of INTERCHI '93*. ACM. Rogers, Y., Sharp, H. and Preece, J. (2023). *Interaction Design* (6th ed.). Wiley.
