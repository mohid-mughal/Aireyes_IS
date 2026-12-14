# Google Forms questionnaires

Two short forms. Both are anonymous (no names or e-mails collected).

* **Form A, "Air quality apps survey"** is the Milestone 1 questionnaire (Appendix A, 12 questions). Its answers
  fill Milestone 1 Table 2 and can be cited in Milestone 2 to justify the design. Share it widely (target 8 to 12 replies).
* **Form B, "AirEyes prototype feedback"** is the short post-test form for usability participants (6 questions).
  Participants fill it right after trying the prototype.

## Fastest way to create them (about 2 minutes)

1. Open https://script.google.com and sign in with the Google account that should own the forms.
2. Click **New project**, delete the sample code, and paste everything from [create-forms.gs](create-forms.gs).
3. Click **Save**, choose `createBothForms` in the function list, then click **Run**.
4. Google asks for permission to create forms in your Drive. Allow it.
5. Open **Execution log**: it prints the edit link and the share link for each form. Send the share links.

To change a question, edit it in Google Forms afterwards, or edit the script and run it again (it creates new copies).

## Form A: Air quality apps survey (Milestone 1, Appendix A)

Description shown to respondents: *This anonymous 5-minute survey is for a university HCI project about air-quality apps.
You may skip any question or stop at any time. No names are collected.*

1. Do you have asthma, or do you care for someone who does? (Yes, me / Yes, someone else / No)
2. How often do you check air quality? (Daily / Weekly / Rarely / Never)
3. What do you check it for? (tick all) Commute, Exercise, Travel, Symptoms, Other
4. Which app or website do you use now, if any? (short answer)
5. When you use it, what do you find most frustrating or confusing? (paragraph)
6. Would you prefer to type a question (for example, "Is it safe to run at 6 p.m.?") or use menus and filters? (Type / Menus / Both)
7. If an app answers a typed question, how important is it to see how it understood your question? (1 not important to 5 very important)
8. Which answer format would you most like? (Short verdict / Chart / Table of numbers / A combination)
9. How quickly do you need an answer when deciding about going out? (Within 5 seconds / 30 seconds / A minute or more)
10. Would you be comfortable saving air-quality answers to a symptom diary? (1 not at all to 5 very)
11. Would you be comfortable sharing selected answers with your doctor? (1 not at all to 5 very)
12. What would make you trust or distrust an air-quality answer? (paragraph)

## Form B: AirEyes prototype feedback (Milestone 2, after the tasks)

Description: *Thank you for trying the AirEyes prototype. This form is anonymous and takes 2 minutes. You may skip any question.*

1. **Consent (required):** I have read the information sheet, I agree to take part, and I know I can stop at any time. (I agree / I do not agree; "I do not agree" ends the form)
2. How easy was each task? (grid, 1 very hard to 7 very easy)
   * Finding out if the air is okay for a walk at a given time
   * Changing the place or time of an answer
   * Saving an answer to the journal or planning a walk
3. After reading an answer, could you tell which place, time and pollutant it was about? (Always / Mostly / Sometimes / No)
4. How much would you trust the answers to help you decide about going outside? (1 not at all to 5 completely)
5. Compared with a normal chatbot, the "How I read your question" sentence was: (Very helpful / A little helpful / Not needed / Confusing)
6. What was confusing, or what would you change? (paragraph)

Optional, if the group wants a standard score: add the 10 System Usability Scale statements (Brooke, 1996) as a 1 to 5 grid.
