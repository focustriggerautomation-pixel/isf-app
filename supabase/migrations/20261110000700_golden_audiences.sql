-- Phase 7 (HDP-31): golden questions are now written through the api (importGoldenQuestions).
-- R-08 added the jury and speaker audiences to FAQs and Help Desk answers; golden questions get the
-- same list so a jury or speaker answer can be tested too (HDP-22 section 2).
alter table helpdesk.golden_questions drop constraint golden_questions_audience_check;
alter table helpdesk.golden_questions add constraint golden_questions_audience_check
  check (audience in ('public', 'attendee', 'volunteer', 'staff', 'jury', 'speaker'));
