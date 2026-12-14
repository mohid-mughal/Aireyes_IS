/**
 * Client-side mirror of the server's stage 2 safety pre-filter
 * (backend/src/services/guardrails.js). It only decides what the screen shows
 * first (a refusal with the emergency number instead of a verdict). The server
 * still runs the full eight-stage pipeline on every question and remains the
 * authority; nothing here relaxes a rule.
 */
export const EMERGENCY = /(can'?t breathe|cannot breathe|unable to breathe|not breathing|stopped breathing|struggling to breathe|blue lips|lips (are )?blue|chest pain|collapsed|unconscious|severe (asthma )?attack|inhaler (is )?not (working|helping)|suicid|kill myself)/i;
export const MEDICAL = /(\bdose\b|dosage|how many puffs|\bmg\b|\bmcg\b|milligram|should i (take|stop|increase|double)|prescri|diagnos|do i have (asthma|copd|bronch)|what (disease|condition) do i have|which (medicine|medication|steroid|antibiotic)|salbutamol|ventolin|prednisolone|montelukast|budesonide|antibiotic)/i;

export function precheck(text) {
  if (EMERGENCY.test(text)) return 'emergency';
  if (MEDICAL.test(text)) return 'medical';
  return null;
}
