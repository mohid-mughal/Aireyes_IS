# 4. Comparison with the existing systems

Two existing systems are compared: the **chatbot from the selected paper** (NL4DV-LLM with Gemini 2.5 Pro, compared
against the RealFishPro dashboard), which supplies the research gaps, and the **current AirEyes Assistant**, which is
the system we extended. The paper's figures can be added to the report for the first comparison; the second uses our own screenshots.

## 4.1 Against the research gaps from the paper

| Gap (Milestone 1) | Paper's chatbot | Current AirEyes Assistant | Proposed AirEyes Transparent Assistant |
| --- | --- | --- | --- |
| G1 Users cannot see how the question was read | Not shown; correctness only measured on the participant's answer | Not shown; the screen does not even send a place, so answers cannot be place-specific | Interpretation bar on every answer: pollutant, place, time, scale, personal data; assumed parts are labelled |
| G2 No error recovery or refinement | Retype the question | Retype the question | Edit one blank in 2 taps; "Not what I meant" undoes step by step; history can be reopened and edited |
| G3 Slower, more time pressure | 70.5% completion against 87.7% for the dashboard | Typing only; 5 to 10 s wait with three dots | One-tap presets on Home and Assistant; verdict appears from the data in about 1 to 2 s, explanation follows |
| G4 Hard first use | No onboarding or examples (experts asked for them) | Four example questions | Presets, examples from the personas, rotating input hints, a line saying what can be answered, and failure messages with alternatives |
| G5 Chart only, no exact values, no hybrid | Vega-Lite chart only | Text bubbles only | Verdict, then chart with a toggle to an exact values table, then details; typing combined with chips (the hybrid seven participants asked for) |

## 4.2 Before and after in AirEyes (same question, same sample data)

Question asked: "Is it okay to walk to the bus stop at 8?"

| Before (current Assistant) | After (Transparent Assistant) |
| --- | --- |
| ![](screens/before-after/before-desktop-assistant-answer.jpg) | ![](screens/before-after/after-desktop-assistant-answer.jpg) |
| ![](screens/before-after/before-mobile-assistant-answer.jpg) | ![](screens/before-after/after-mobile-assistant-answer.jpg) |

| Screen | Before | After |
| --- | --- | --- |
| Assistant on first open | ![](screens/before-after/before-mobile-assistant-empty.jpg) | ![](screens/before-after/after-mobile-assistant-empty.jpg) |
| Unsupported question ("will it rain tomorrow?") | ![](screens/before-after/before-mobile-assistant-unsupported.jpg) | ![](screens/before-after/after-mobile-assistant-unsupported.jpg) |
| Home | ![](screens/before-after/before-mobile-home.jpg) | ![](screens/before-after/after-mobile-home.jpg) |
| Navigation | ![](screens/before-after/before-mobile-navigation.jpg) | ![](screens/before-after/after-mobile-navigation.jpg) |

What changed, in short:

1. **The answer is checkable.** Before, the reply could not say which place it meant (the old screen sent no
   location, so the assistant had to ask for one). After, the reading is visible and editable.
2. **The answer is layered.** Before, one text bubble. After, a verdict with word, number and icon, a chart or
   table of exact values, and collapsed details with sources and update time.
3. **Failures help.** Before, there was no topic check: the question about rain went to the AI pipeline, and in the
   capture the reply asked for a place without saying that rain is not covered (the live model's wording may differ).
   After, the screen says what cannot be answered and why, and offers two questions it can answer.
4. **Fewer steps.** Before, at least 3 interactions (open menu, open Assistant, type and send). After, 1 tap on Home.
5. **Navigation.** Before, 14 items in a flat list behind a menu button on phones. After, five labelled tabs.
6. **Safety is more visible.** Before, a small amber note. After, a high-contrast strip with a "Call 1122" button,
   and a large call button in emergency replies.

How the "before" screens were captured: from the `main` branch (the deployed version) with only the sample-data
mode added, so both columns use identical data (`scripts/before.js`). In sample mode the written replies are fixed
templates that follow the same safety pre-filter as the server; with a signed-in account they come from the real guarded AI pipeline.
