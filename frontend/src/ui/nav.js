import { Activity, Bell, CalendarClock, ChartLine, Ellipsis, FileText, HeartPulse, House, KeyRound, NotebookPen, Route, ShieldCheck, Stethoscope, Users } from 'lucide-react';

/**
 * Patient navigation (HCI Milestone 2, F10): five labelled tabs instead of a
 * flat list of 14 items (Titled Sections and Global Navigation pattern).
 * The Assistant sits under Home; everything else is grouped under More.
 */
export const PATIENT_TABS = [
  ['/', 'Home', House, ['/', '/assistant', '/assistant/classic']],
  ['/journal', 'Journal', NotebookPen, ['/journal']],
  ['/planner', 'Plan', CalendarClock, ['/planner', '/routes']],
  ['/community', 'Community', Users, ['/community']],
  ['/more', 'More', Ellipsis, ['/more', '/story', '/monitoring', '/doctors', '/reports', '/profile', '/privacy', '/notifications', '/security']],
];
export const MORE_SECTIONS = [
  ['Track', [['/story', 'Air Story', 'Your symptoms next to the air', ChartLine], ['/monitoring', 'Personal monitoring', 'Hourly record of the air where you are', Activity]]],
  ['Plan', [['/routes', 'Route planner', 'Compare routes by exposure', Route]]],
  ['Care', [['/doctors', 'My doctors', 'Link a doctor and choose what to share', Stethoscope], ['/reports', 'Consultation reports', 'Prepare a report for a visit', FileText], ['/profile', 'Health profile', 'Triggers and action plan', HeartPulse]]],
  ['Account', [['/notifications', 'Notifications', 'Alerts and quiet hours', Bell], ['/privacy', 'Privacy & data', 'Permissions, download, delete', ShieldCheck], ['/security', 'Account security', 'Password and two-step verification', KeyRound]]],
];
