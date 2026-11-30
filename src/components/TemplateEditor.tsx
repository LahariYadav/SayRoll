import { useState } from 'react';
import { Check, Plus, Trash2, Users } from 'lucide-react';
import type { AssessmentSection, AssessmentTemplate } from '../types/register';

interface TemplateEditorProps {
  templates: AssessmentTemplate[];
  activeTemplateId: string;
  activeClassName: string;
  studentCount: number;
  onSelectTemplate: (id: string) => void;
  onSaveTemplate: (template: AssessmentTemplate) => void;
  onApplyProjectGroupTemplate: (groupSize: number) => void;
}

export function TemplateEditor({
  templates,
  activeTemplateId,
  activeClassName,
  studentCount,
  onSelectTemplate,
  onSaveTemplate,
  onApplyProjectGroupTemplate,
}: TemplateEditorProps) {
  const current = templates.find((t) => t.id === activeTemplateId) ?? templates[0];
  const [name, setName] = useState(current.name);
  const [sections, setSections] = useState<AssessmentSection[]>(current.sections);
  const [editingId, setEditingId] = useState(current.id);
  const [groupSize, setGroupSize] = useState(4);

  const loadTemplate = (tpl: AssessmentTemplate) => {
    setEditingId(tpl.id);
    setName(tpl.name);
    setSections(tpl.sections.map((s) => ({ ...s, aliases: [...s.aliases] })));
    onSelectTemplate(tpl.id);
  };

  const handleCreateNew = () => {
    const newId = `custom-${Date.now()}`;
    setEditingId(newId);
    setName('Internal 3');
    setSections([
      { id: 'part-a', label: 'Part A', maxMarks: 20, aliases: ['part a', 'a'] },
      { id: 'part-b', label: 'Part B', maxMarks: 30, aliases: ['part b', 'b'] },
    ]);
  };

  const updateSection = (idx: number, patch: Partial<AssessmentSection>) => {
    setSections((prev) =>
      prev.map((sec, i) => (i === idx ? { ...sec, ...patch } : sec))
    );
  };

  const addSection = () => {
    const num = sections.length + 1;
    setSections((prev) => [
      ...prev,
      {
        id: `section-${Date.now()}`,
        label: `Section ${num}`,
        maxMarks: 10,
        aliases: [`section ${num}`],
      },
    ]);
  };

  const removeSection = (idx: number) => {
    if (sections.length <= 1) return;
    setSections((prev) => prev.filter((_, i) => i !== idx));
  };

  const totalMarks = sections.reduce((acc, s) => acc + (Number(s.maxMarks) || 0), 0);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveTemplate({
      id: editingId,
      name: name.trim() || 'Untitled Assessment',
      sections: sections.map((s) => ({
        ...s,
        label: s.label.trim() || 'Section',
        maxMarks: Math.max(1, Number(s.maxMarks) || 10),
        aliases: Array.from(new Set([...s.aliases, s.label.toLowerCase().trim()])),
      })),
    });
  };

  const estimatedTeams = studentCount > 0 ? Math.ceil(studentCount / Math.max(2, groupSize)) : 0;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <section aria-label="Saved templates" className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 lg:col-span-4">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Assessment Templates
          </h2>
          <button
            type="button"
            onClick={handleCreateNew}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New</span>
          </button>
        </div>

        <div className="mt-3 space-y-2">
          {templates.map((tpl) => {
            const isSelected = tpl.id === editingId;
            const tplMax = tpl.sections.reduce((acc, s) => acc + s.maxMarks, 0);
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => loadTemplate(tpl)}
                className={`w-full rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                  isSelected
                    ? 'border-blue-700 bg-blue-50/50'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">{tpl.name}</span>
                  <span className="font-mono text-xs text-slate-600 tabular-nums">
                    {tplMax} marks
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500 truncate">
                  {tpl.sections.map((s) => `${s.label} (${s.maxMarks})`).join(' · ')}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      <section aria-label="Edit template sections" className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 lg:col-span-8">
        <form onSubmit={handleSave}>
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Edit Structure
              </h2>
              <p className="text-xs text-slate-500">
                Column labels and max marks update the live register total automatically.
              </p>
            </div>
            <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
              Total: {totalMarks} marks
            </span>
          </div>

          <div className="mt-4">
            <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="tpl-name">
              Assessment Name
            </label>
            <input
              id="tpl-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full max-w-sm rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-900 focus:border-blue-700 focus:outline-none"
            />
          </div>

          <div className="mt-5 space-y-2.5">
            <div className="grid grid-cols-12 gap-3 text-xs font-semibold text-slate-500 px-1">
              <span className="col-span-7">Section Label</span>
              <span className="col-span-3 text-right">Max Marks</span>
              <span className="col-span-2 text-right">Action</span>
            </div>

            {sections.map((sec, idx) => (
              <div key={sec.id} className="grid grid-cols-12 items-center gap-3">
                <input
                  type="text"
                  value={sec.label}
                  onChange={(e) => updateSection(idx, { label: e.target.value })}
                  className="col-span-7 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={sec.maxMarks}
                  onChange={(e) => updateSection(idx, { maxMarks: Number(e.target.value) })}
                  className="col-span-3 rounded-lg border border-slate-300 px-3 py-2 text-right font-mono text-sm text-slate-900 tabular-nums focus:border-blue-700 focus:outline-none"
                />
                <div className="col-span-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => removeSection(idx)}
                    disabled={sections.length <= 1}
                    aria-label={`Remove ${sec.label}`}
                    className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-40"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={addSection}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Section</span>
            </button>

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Save Template</span>
            </button>
          </div>
        </form>
      </section>
      </div>

      {/* Project Group Template */}
      <section aria-label="Project group template" className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <Users className="h-4 w-4 text-blue-700" aria-hidden="true" />
              <span>Project Group Template</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Group {activeClassName} students into project teams of fixed size and open Review Notes to record team reviews.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="tpl-group-size" className="text-xs font-medium text-slate-700">
              Students per group
            </label>
            <input
              id="tpl-group-size"
              type="number"
              min={2}
              max={20}
              value={groupSize}
              onChange={(e) => setGroupSize(Math.max(2, Math.min(20, Number(e.target.value) || 4)))}
              className="w-20 rounded-lg border border-slate-300 px-3 py-1.5 text-center font-mono text-sm text-slate-900 tabular-nums focus:border-blue-700 focus:outline-none"
            />
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {studentCount > 0 ? `${studentCount} students -> ${estimatedTeams} team(s)` : 'No students yet'}
            </span>
            <button
              type="button"
              onClick={() => onApplyProjectGroupTemplate(groupSize)}
              disabled={studentCount === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Group Class &amp; Open Reviews</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
