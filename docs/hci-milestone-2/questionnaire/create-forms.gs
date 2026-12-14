/**
 * Creates the two AirEyes HCI questionnaires in your Google Drive.
 * How to use: paste into a new project at https://script.google.com, save,
 * select createBothForms and click Run. Links appear in the Execution log.
 * Both forms are anonymous: they do not collect e-mail addresses.
 */
function createBothForms() {
  var a = createSurveyForm();
  var b = createFeedbackForm();
  Logger.log('Form A (survey)   edit: ' + a.getEditUrl());
  Logger.log('Form A (survey)   share: ' + a.getPublishedUrl());
  Logger.log('Form B (feedback) edit: ' + b.getEditUrl());
  Logger.log('Form B (feedback) share: ' + b.getPublishedUrl());
}

/** Form A: the Milestone 1 requirement-gathering questionnaire (Appendix A). */
function createSurveyForm() {
  var form = FormApp.create('Air quality apps survey (university HCI project)');
  form.setDescription('This anonymous 5-minute survey is for a university HCI project about air-quality apps. ' +
    'You may skip any question or stop at any time. No names are collected.');
  form.setCollectEmail(false);
  form.setAllowResponseEdits(false);
  form.setLimitOneResponsePerUser(false);

  form.addMultipleChoiceItem().setTitle('1. Do you have asthma, or do you care for someone who does?')
    .setChoiceValues(['Yes, me', 'Yes, someone else', 'No']);
  form.addMultipleChoiceItem().setTitle('2. How often do you check air quality?')
    .setChoiceValues(['Daily', 'Weekly', 'Rarely', 'Never']);
  form.addCheckboxItem().setTitle('3. What do you check it for?')
    .setChoiceValues(['Commute', 'Exercise', 'Travel', 'Symptoms']).showOtherOption(true);
  form.addTextItem().setTitle('4. Which app or website do you use now, if any?');
  form.addParagraphTextItem().setTitle('5. When you use it, what do you find most frustrating or confusing?');
  form.addMultipleChoiceItem().setTitle('6. Would you prefer to type a question (for example, "Is it safe to run at 6 p.m.?") or use menus and filters?')
    .setChoiceValues(['Type a question', 'Menus and filters', 'Both']);
  form.addScaleItem().setTitle('7. If an app answers a typed question, how important is it to see how it understood your question?')
    .setBounds(1, 5).setLabels('Not important', 'Very important');
  form.addMultipleChoiceItem().setTitle('8. Which answer format would you most like?')
    .setChoiceValues(['Short verdict', 'Chart', 'Table of numbers', 'A combination']);
  form.addMultipleChoiceItem().setTitle('9. How quickly do you need an answer when deciding about going out?')
    .setChoiceValues(['Within 5 seconds', 'Within 30 seconds', 'A minute or more']);
  form.addScaleItem().setTitle('10. Would you be comfortable saving air-quality answers to a symptom diary?')
    .setBounds(1, 5).setLabels('Not at all', 'Very comfortable');
  form.addScaleItem().setTitle('11. Would you be comfortable sharing selected answers with your doctor?')
    .setBounds(1, 5).setLabels('Not at all', 'Very comfortable');
  form.addParagraphTextItem().setTitle('12. What would make you trust or distrust an air-quality answer?');
  return form;
}

/** Form B: short feedback after trying the prototype (Milestone 2 usability test). */
function createFeedbackForm() {
  var form = FormApp.create('AirEyes prototype feedback (university HCI project)');
  form.setDescription('Thank you for trying the AirEyes prototype. This form is anonymous and takes 2 minutes. ' +
    'You may skip any question except the consent question.');
  form.setCollectEmail(false);

  var consent = form.addMultipleChoiceItem();
  consent.setTitle('1. Consent: I have read the information sheet, I agree to take part, and I know I can stop at any time.')
    .setRequired(true);
  consent.setChoices([
    consent.createChoice('I agree', FormApp.PageNavigationType.CONTINUE),
    consent.createChoice('I do not agree', FormApp.PageNavigationType.SUBMIT)
  ]);
  form.addPageBreakItem().setTitle('Your experience');

  form.addGridItem().setTitle('2. How easy was each task? (1 = very hard, 7 = very easy)')
    .setRows(['Finding out if the air is okay for a walk at a given time',
      'Changing the place or time of an answer',
      'Saving an answer to the journal or planning a walk'])
    .setColumns(['1', '2', '3', '4', '5', '6', '7']);
  form.addMultipleChoiceItem().setTitle('3. After reading an answer, could you tell which place, time and pollutant it was about?')
    .setChoiceValues(['Always', 'Mostly', 'Sometimes', 'No']);
  form.addScaleItem().setTitle('4. How much would you trust the answers to help you decide about going outside?')
    .setBounds(1, 5).setLabels('Not at all', 'Completely');
  form.addMultipleChoiceItem().setTitle('5. Compared with a normal chatbot, the "How I read your question" sentence was:')
    .setChoiceValues(['Very helpful', 'A little helpful', 'Not needed', 'Confusing']);
  form.addParagraphTextItem().setTitle('6. What was confusing, or what would you change?');
  return form;
}
