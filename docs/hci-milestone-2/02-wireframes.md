# 2. Initial wireframes and prototyping technique

## 2.1 Wireframes

| W1 Home | W2 Assistant, first use | W3 Layered answer | W4 Correction and failure |
| --- | --- | --- | --- |
| ![W1](wireframes/wf1-home.png) | ![W2](wireframes/wf2-assistant-start.png) | ![W3](wireframes/wf3-answer.png) | ![W4](wireframes/wf4-correct-and-fail.png) |

Conventions: boxes are content blocks, a box with a cross is a picture or chart, rounded boxes are tappable chips,
dashed boxes are the editable blanks of the interpretation sentence, and the strip at the bottom is the five-tab navigation.

What each wireframe tests:

* **W1** checks that a patient can start a question from Home (UR1) and that the monitoring explanation (FR11) fits above the fold.
* **W2** checks that a first-time user sees what to ask without a tutorial (UR2, Input Prompt and Hints).
* **W3** fixes the order of the layered answer: verdict, reading, chart or table, plain words, details, actions (FR1, FR5, FR8).
* **W4** shows in-place editing and the three kinds of failure message (FR2, FR6, FR9).

## 2.2 Technique and justification

**Technique: low-fidelity digital wireframes** (greyscale box diagrams at phone size), drawn as simple vector
drawings (`scripts/diagrams.py`) and reviewed by the team before any code was written.

Why this technique suits this project:

1. **Structure before style.** The research gap is about information order and control (what the system understood,
   and how to fix it). Black and white boxes keep discussion on layout and flow, not on colours or fonts (Snyder, 2003; Rogers, Sharp and Preece, 2023).
2. **Fast and cheap to change.** Each wireframe takes minutes to redraw, so several orderings of the answer
   (verdict first or reading first) could be compared quickly.
3. **Phone first.** AirEyes patients mostly use a phone, sometimes outdoors and in a hurry, so each wireframe is drawn
   at phone size with 44 px touch targets in mind.
4. **Shared by the whole group.** The SVG files are in the repository, so every member can edit them, and they
   double as figures in the report.

Limitation: low-fidelity wireframes cannot show timing (the 5 to 10 second AI answer) or real data. These are
tested in the high-fidelity prototype (see 03-prototype.md).

## 2.3 From wireframe to prototype

Version 1 of the prototype placed the interpretation bar above the verdict. The evaluation (finding E3) showed that on
a phone this pushed the verdict below the fold, so version 2 returned to the order in W3: verdict first, reading directly after it.

References: Snyder, C. (2003). *Paper Prototyping*. Morgan Kaufmann. Rogers, Y., Sharp, H. and Preece, J. (2023). *Interaction Design: Beyond Human-Computer Interaction* (6th ed.). Wiley.
