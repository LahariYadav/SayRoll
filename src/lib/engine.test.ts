import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { RegisterEngine } from './engine';

describe('Voice Register Core Flows', () => {
  it('Flow 1: opens CSE-B Data Structures Internal 2 and asks clarification when class is ambiguous', () => {
    const engine = new RegisterEngine();

    // Ambiguous class query: matches both CSE-A and CSE-B
    const ambiguous = engine.handle('Open Data Structures');
    assert.equal(ambiguous.pendingQuestion?.type, 'class_choice');
    assert.equal(ambiguous.pendingQuestion?.prompt, 'CSE-A or CSE-B?');

    // Resolve clarification
    const resolved = engine.handle('CSE-B');
    assert.equal(resolved.pendingQuestion, null);
    assert.equal(resolved.activeClassId, 'cse-b');

    // Direct full open command
    const direct = engine.handle('Open CSE-B, Data Structures, Internal 2.');
    assert.equal(direct.activeClassId, 'cse-b');
    assert.equal(direct.activeTemplateId, 'internal-2');
    assert.equal(direct.activeView, 'marks');
  });

  it('Flow 2: enters marks with spoken numbers and applies live correction to Long Answers', () => {
    const engine = new RegisterEngine();
    const afterEntry = engine.handle('Roll 2, ten, twenty-three, fifty.');
    assert.deepEqual(afterEntry.draftMarks[2], {
      'short-answers': 10,
      'long-answers': 23,
      'project-lab': 50,
    });

    const afterFix = engine.handle('Actually, change long answers to twenty-one.');
    assert.equal(afterFix.draftMarks[2]['long-answers'], 21);
    assert.ok(afterFix.changedMarkCells.includes('2:long-answers'));
    assert.match(afterFix.feedback.message, /Total 81\/100/);

    // Undo restores 23
    const afterUndo = engine.undo();
    assert.equal(afterUndo.draftMarks[2]['long-answers'], 23);
  });

  it('Flow 3: switches to attendance, drafts exceptions, reads back, and saves only on confirm', () => {
    const engine = new RegisterEngine();
    const drafted = engine.handle('Switch to CSE-B attendance. Everyone present except rolls 4 and 19.');
    assert.equal(drafted.activeView, 'attendance');
    assert.equal(drafted.draftAttendance[4], 'absent');
    assert.equal(drafted.draftAttendance[19], 'absent');
    assert.equal(drafted.draftAttendance[1], 'present');
    assert.equal(drafted.officialAttendance[4], undefined);
    assert.equal(drafted.pendingQuestion?.type, 'confirm_attendance');
    assert.match(drafted.pendingQuestion?.prompt ?? '', /Rolls 4 and 19 absent\. 28 present\. Save attendance\?/);

    const saved = engine.handle('yes');
    assert.equal(saved.officialAttendance[4], 'absent');
    assert.equal(saved.officialAttendance[19], 'absent');
    assert.equal(saved.officialAttendance[1], 'present');
    assert.equal(saved.pendingQuestion, null);
  });

  it('Flow 4: records dated review note and surfaces review gaps on query', () => {
    const engine = new RegisterEngine();
    const drafted = engine.handle('Team 7, review three. Sneha showed the dataset cleanup. Next review is 15 December.');
    assert.equal(drafted.activeView, 'notes');
    const draftNote = drafted.notes.find((n) => n.reviewNumber === 3 && n.teamNumber === 7);
    assert.ok(draftNote);
    assert.equal(draftNote.status, 'draft');
    assert.equal(draftNote.nextReviewDate, '2026-12-15');

    engine.confirmAllDrafts();
    const queried = engine.handle('What has Sneha contributed across reviews?');
    assert.ok(queried.queryResult);
    assert.equal(queried.queryResult.entries.length, 3);
    assert.equal(queried.queryResult.entries[0].found, true);
    assert.equal(queried.queryResult.entries[1].found, false);
    assert.match(queried.queryResult.entries[1].text, /Review 2 has no recorded note about Sneha/);
    assert.equal(queried.queryResult.entries[2].found, true);
  });

  it('Handles homophone rolls, decimals, Romanised Hindi/Telugu attendance, and out-of-range flags', () => {
    const engine = new RegisterEngine();
    const homophone = engine.handle('Roll to, fourteen point five, twenty, fifty');
    assert.equal(homophone.draftMarks[2]['short-answers'], 14.5);

    const outOfRange = engine.handle('Roll 3, twenty, twenty, forty');
    assert.equal(outOfRange.unclearCells.length, 1);
    assert.equal(outOfRange.pendingQuestion?.type, 'out_of_range');

    const hindi = engine.handle('Switch to CSE-B attendance. Baaki sab present, roll 5 chutti');
    assert.equal(hindi.draftAttendance[5], 'absent');
    assert.equal(hindi.draftAttendance[1], 'present');
  });

  it('Handles natural teacher shorthand without rigid keywords', () => {
    const engine = new RegisterEngine();
    const bareMarks = engine.handle('2, 10, 23, 50');
    assert.equal(bareMarks.draftMarks[2]['short-answers'], 10);
    assert.equal(bareMarks.draftMarks[2]['long-answers'], 23);
    assert.equal(bareMarks.draftMarks[2]['project-lab'], 50);

    const shortFix = engine.handle('Long answers 21');
    assert.equal(shortFix.draftMarks[2]['long-answers'], 21);

    const bareView = engine.handle('Attendance');
    assert.equal(bareView.activeView, 'attendance');

    const shortAbsent = engine.handle('4 and 19 absent');
    assert.equal(shortAbsent.draftAttendance[4], 'absent');
    assert.equal(shortAbsent.draftAttendance[19], 'absent');

    const fresh = new RegisterEngine();
    fresh.setView('assistant');
    const politeOpen = fresh.handle('Can you open CSEB data structures');
    assert.equal(politeOpen.activeClassId, 'cse-b');
    assert.equal(politeOpen.activeView, 'marks');

    // Multi-turn slot filling: "roll number four" -> "long answers" -> "20" -> "Can you save it?"
    fresh.handle('Great, let us start with roll number four.');
    fresh.handle('long answers');
    const afterScore = fresh.handle('20');
    assert.equal(afterScore.draftMarks[4]['long-answers'], 20);
    const afterSave = fresh.handle('Can you save it?');
    assert.equal(afterSave.officialMarks[4]['long-answers'], 20);
    assert.equal(afterSave.hasDrafts, false);

    // Custom template creation via voice/text command + custom section correction
    const tplSnap = fresh.handle('Create template Lab Exam with Code 30, Viva 20');
    assert.equal(tplSnap.activeTemplate.name, 'Lab Exam');
    assert.equal(tplSnap.activeTemplate.sections.length, 2);
    assert.equal(tplSnap.activeTemplate.sections[0].maxMarks, 30);
    assert.equal(tplSnap.activeTemplate.sections[1].maxMarks, 20);
    assert.equal(tplSnap.activeView, 'marks');

    const vivaSnap = fresh.handle('Roll 2 Viva 18');
    assert.equal(vivaSnap.draftMarks[2]['viva'], 18);
  });

  it('finds students by name (including >15), creates classes via voice, and parses end_call', () => {
    const engine = new RegisterEngine();
    // Roll 17 is Pooja Bhatia
    const poojaMarks = engine.handle('Pooja 12, 20, 48');
    assert.equal(poojaMarks.draftMarks[17]['short-answers'], 12);
    assert.equal(poojaMarks.draftMarks[17]['long-answers'], 20);
    assert.equal(poojaMarks.draftMarks[17]['project-lab'], 48);

    // Possessive name correction for Arjun Reddy (Roll 4)
    const arjunFix = engine.handle("Change Arjun's long answers to 22");
    assert.equal(arjunFix.draftMarks[4]['long-answers'], 22);

    // Multi-turn student selection by name
    engine.handle('Start with Sneha');
    engine.handle('Short answers');
    const snehaScore = engine.handle('14');
    assert.equal(snehaScore.draftMarks[2]['short-answers'], 14);

    // Create a new class with named students
    const cls1 = engine.handle('Create class Class 5-A Science with Aarav, Diya, Kabir');
    assert.equal(cls1.activeClass.code, 'Class 5-A');
    assert.equal(cls1.activeClass.subject, 'Science');
    assert.equal(cls1.activeClass.students.length, 3);
    assert.equal(cls1.activeClass.students[1].name, 'Diya');

    // Marks by name inside the newly created class
    const diyaMarks = engine.handle('Diya 11, 19, 45');
    assert.equal(diyaMarks.draftMarks[2]['short-answers'], 11);

    // Add students to the active class
    const added = engine.handle('Add students Meera, Dev');
    assert.equal(added.activeClass.students.length, 5);
    assert.equal(added.activeClass.students[4].roll, 5);

    // Create class with count and verify persistence/restore keeps classes
    const cls2 = engine.handle('Create class CSE-C Data Structures with 25 students');
    assert.equal(cls2.activeClass.code, 'CSE-C');
    assert.equal(cls2.activeClass.students.length, 25);

    const blob = engine.persist();
    const restored = new RegisterEngine();
    const restoredSnap = restored.restore(blob);
    assert.ok(restoredSnap.classes.some((c) => c.code === 'CSE-C'));
    const switchedBack = restored.handle('Open Class 5-A');
    assert.equal(switchedBack.activeClass.code, 'Class 5-A');

    // End call command
    const endRes = engine.handle('end call');
    assert.match(endRes.feedback.message, /Ended Live Voice call/i);

    // Create empty class without count/names, then dictate Roll 1 Akhila, rename, import CSV, and guard conversational text
    const freshEngine = new RegisterEngine();
    const emptyCls = freshEngine.handle('Create class CSE-C COA');
    assert.equal(emptyCls.activeClass.code, 'CSE-C');
    assert.equal(emptyCls.activeClass.students.length, 0);

    const setR1 = freshEngine.handle('roll number one Akhila');
    assert.equal(setR1.activeClass.students.length, 1);
    assert.equal(setR1.activeClass.students[0].roll, 1);
    assert.equal(setR1.activeClass.students[0].name, 'Akhila');
    assert.equal(setR1.hasDrafts, false);

    const renameR1 = freshEngine.handle('Can you change student one name to Akhila Verma?');
    assert.equal(renameR1.activeClass.students[0].name, 'Akhila Verma');
    assert.equal(renameR1.hasDrafts, false);

    // Conversational phrases must NEVER enter phantom marks
    const convo1 = freshEngine.handle("let's do like 10 20 at a time");
    assert.equal(convo1.hasDrafts, false);
    const convo2 = freshEngine.handle("Why are you adding marks? I didn't ask you to add marks.");
    assert.equal(convo2.hasDrafts, false);

    // CSV roster import
    const imported = freshEngine.importStudents([
      { roll: 1, name: 'Akhila' },
      { roll: 2, name: 'Rohan' },
    ]);
    assert.equal(imported.activeClass.students.length, 2);
    assert.equal(imported.activeClass.students[1].name, 'Rohan');
  });

  it('keeps untouched saved rows out of draftMarks and creates project group templates of N students', () => {
    const engine = new RegisterEngine();
    // Roll 1 and Roll 3 are already saved in SEED_MARKS; editing Roll 2 must NOT put Roll 1 or Roll 3 in draftMarks
    const afterDraft = engine.setMarkCell(2, 'short-answers', 13);
    assert.ok(afterDraft.draftMarks[2]);
    assert.equal(afterDraft.draftMarks[1], undefined);
    assert.equal(afterDraft.draftMarks[3], undefined);

    // Editing a single cell on already-saved Roll 1 must merge cleanly on confirm without wiping other sections
    const roll1Before = { ...afterDraft.officialMarks[1] };
    const afterRoll1Edit = engine.setMarkCell(1, 'short-answers', 15);
    assert.equal(afterRoll1Edit.draftMarks[1]['short-answers'], 15);
    assert.equal(afterRoll1Edit.draftMarks[1]['long-answers'], undefined);
    const afterConfirm = engine.confirmAllDrafts();
    assert.equal(afterConfirm.officialMarks[1]['short-answers'], 15);
    assert.equal(afterConfirm.officialMarks[1]['long-answers'], roll1Before['long-answers']);
    assert.equal(afterConfirm.hasDrafts, false);

    // Project group template of 4 students
    const grouped = engine.handle('Create project group template of 4 students');
    assert.equal(grouped.activeView, 'notes');
    assert.equal(grouped.activeClass.students[0].team, 1);
    assert.equal(grouped.activeClass.students[3].team, 1);
    assert.equal(grouped.activeClass.students[4].team, 2);

    // Question containing "call" should NOT trigger end_call locally
    const notHangup = engine.handle("Great. What's on the call?");
    assert.doesNotMatch(notHangup.feedback.message, /Ended Live Voice call/i);
  });
});
