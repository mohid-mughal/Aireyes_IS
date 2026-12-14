# 6. Improvements after evaluation (version 1 to version 2)

Five improvements were made from the findings in 05-evaluation.md (section 5.2). The brief asks for at least two.
Each one has a before and after picture taken with the same script and the same sample data.
More improvements should be added here after the test with real participants.

## E1: The question box no longer covers the answer on a phone

![E1](improvements/E1-composer-covers-answer.jpg)

* **Problem:** the fixed question box with four preset chips used about a third of a 390 x 844 screen (about 40% with the tab bar) and hid the verdict and chart.
* **Change:** on phones the box now sits in the page flow after the answers, and the presets are one scrollable row.
  On a computer it still stays fixed at the bottom of the conversation, where there is room.
* **Principle:** aesthetic and minimalist design; visibility of the answer.

## E2 and E3: The verdict comes first, and a one-hour question gets a useful chart

![E2 and E3](improvements/E2-E3-one-hour-chart-and-verdict-first.jpg)

* **Problem E3:** the verdict sat below the interpretation bar, off the first screen.
  **Change:** the verdict now appears straight under the question, and the reading follows it, as planned in wireframe W3.
* **Problem E2:** "at 8" gave a chart with one dot. **Change:** the chart and table now show three hours either side,
  the asked hour is marked "(asked)" in the table, and the verdict still refers to the asked hour. The cleanest nearby hour is named.
* **Principle:** overview first, details on demand; match with the real world.

## E4: "assumed" instead of "default"

![E4](improvements/E4-assumed-label.jpg)

* **Problem:** "default" did not tell people that the value was not in their question.
* **Change:** the label now reads "assumed" (amber, with text, not colour alone), and a line under the bar explains:
  "Boxes marked assumed were not in your question, so I used your last place, the current time or the overall AQI."
  After the user edits a box the label disappears.
* **Principle:** match with the real world; make clear why the system did what it did.

## E5: The clarifying question names only the place

![E5](improvements/E5-clarifying-question.jpg)

* **Problem:** "Which place did you mean by murree tomorrow?" mixed the time into the place name.
* **Change:** time words are removed before the question is asked, so it reads "Which place did you mean by murree?",
  and the time the user asked for is kept for the answer.
* **Principle:** help users recognise and recover from errors; Forgiving Format.

## E6 and E7: Accessibility fixes

* Charts now carry a text description for screen readers (and the table view gives the exact values).
* Ticked steps on Home use darker grey text so they meet the 4.5:1 contrast ratio.
* axe-core violations on the Assistant went from 1 to 0 (see 05-evaluation.md, section 5.2).
