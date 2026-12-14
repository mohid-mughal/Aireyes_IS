# 1. Navigation structure and interaction flows

## 1.1 Navigation structure

![Navigation structure](diagrams/navigation-structure.png)

The deployed patient interface had **14 items in one flat sidebar**, behind a menu button on phones.
Milestone 1 (F10, pattern "Titled Sections and Global Navigation") asked for five labelled sections.
The prototype now uses five tabs that are always visible at the bottom of a phone screen and in the sidebar on a computer:

| Tab | What it holds | Why it is grouped this way |
| --- | --- | --- |
| Home | Air now, forecast, history, saved places, **Ask AirEyes** (the Assistant) | The Assistant answers questions about the same air data as Home, so it sits under Home (Milestone 1, section 5.2). |
| Journal | Log a symptom, past entries | Second most frequent task for a patient. |
| Plan | Activity planner, Route planner | Both answer "when or where should I go". |
| Community | Reports, forum, polls | Separate social space. |
| More | Titled sections: Track (Air Story, Monitoring), Plan (Routes), Care (Doctors, Reports, Profile), Account (Notifications, Privacy, Security) | Less frequent features stay one tap away without crowding the tabs. |

Design rules applied: recognition rather than recall (labels with icons, never icons alone), a maximum of five
top-level choices, 64 px tall tab targets, the current tab marked by a filled shape and bold text (not colour alone),
and an "Ask AirEyes" button in the desktop sidebar so the main new feature is always one tap away.
Doctor, administrator and moderator navigation is unchanged (out of scope).

## 1.2 Interaction flows for the major tasks

The three major tasks come from Milestone 1, section 4.3.

### T1: Ask about air quality for a place and time and understand the answer

![Flow T1](diagrams/flow-t1-ask.png)

Target (UR1): first answer in 3 interactions or fewer from Home. Measured in the prototype: **1 interaction**
(tap a quick question on Home). Typing a question takes 2 (type, Ask).

### T2: Verify and correct how the question was read

![Flow T2](diagrams/flow-t2-correct.png)

Target (UR1, UR7): correction in 2 interactions or fewer, no retyping, previous reading recoverable.
Measured: **2 interactions** (tap the place box, tap a suggestion). "Not what I meant: go back" restores the
previous reading, one step per tap (multi-level undo).

### T3: Act on an answer (plan or record)

![Flow T3](diagrams/flow-t3-act.png)

Target (FR8, UR8): place and time are carried over and nothing is shared with a doctor without the user's choice.
Measured: Plan an activity opens the planner with the same place and time in **1 interaction**;
Save to journal needs **2** (open, save) and states that the note is private.

## 1.3 How the flows map to screens

| Step | Screen (see `screens/final-mobile/`) |
| --- | --- |
| Home with quick questions and last place | 01-home |
| Answer to a quick question | 02-assistant-preset-now |
| Typed question with interpretation bar | 04-typed-question-answer |
| Editing the place, after the correction | 05-place-editor-open, 06-after-place-correction |
| Exact values table | 07-table-view |
| Not what I meant | 08-after-not-what-i-meant |
| Time editor | 09-time-editor-open, 10-after-time-change |
| Consent dialog | 11-consent-dialog |
| Save to journal | 12-journal-dialog, 13-journal-saved |
| Failures (unsupported, medical, emergency, unknown place, empty question) | 14 to 18 |
| History | 19-history |
| Planner with carried place and time | 20-planner-carried, 21-planner-windows |
| More tab | 22-more |
