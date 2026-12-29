import React, { useState, useEffect } from 'react';
import { Bookmark, Trash2, Copy, Check, Plus, X, Download } from 'lucide-react';
import { CampusNote } from '../types';
import { apiFetch } from '../utils/api';

interface StudyNotesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const StudyNotesModal: React.FC<StudyNotesModalProps> = ({ isOpen, onClose }) => {
  const [notes, setNotes] = useState<CampusNote[]>([]);
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('Academics');
  const [newContent, setNewContent] = useState('');

  const fetchNotes = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/notes');
      const data = await res.json();
      setNotes(data || []);
    } catch (err) {
      console.error('Failed to load notes:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchNotes();
    }
  }, [isOpen]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch (err) {
      console.error('Copy failed:', err);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/notes/${id}`, { method: 'DELETE' });
      setNotes((prev) => prev.filter((n) => n.id !== id));
    } catch (err) {
      console.error('Delete failed:', err);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newContent.trim()) return;

    try {
      const res = await apiFetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTitle,
          category: newCategory,
          content: newContent,
        }),
      });
      const saved = await res.json();
      setNotes((prev) => [saved, ...prev]);
      setNewTitle('');
      setNewContent('');
      setIsAdding(false);
    } catch (err) {
      console.error('Save failed:', err);
    }
  };

  const handleExportAll = () => {
    const md = notes
      .map(
        (n) =>
          `# ${n.title} (${n.category})\n*Created: ${new Date(n.createdAt).toLocaleDateString()}*\n\n${n.content}\n\n---\n`
      )
      .join('\n');
    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `CampusGenie-Notes-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#171114]/80 backdrop-blur-sm animate-fadeIn">
      <div className="relative w-full max-w-2xl overflow-hidden rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/95 backdrop-blur-2xl shadow-2xl flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#FBCFE8]/18 bg-[#171114]/50 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-gradient-to-tr from-[#FF6B6B]/25 to-[#F472B6]/25 border border-[#FBCFE8]/25 text-pink-200">
              <Bookmark className="h-6 w-6" />
            </div>
            <div>
              <h3 className="font-semibold text-lg text-white">Saved Campus Notes & Cheat Sheets</h3>
              <p className="text-xs text-slate-300">Saved explanations, formulas, and study aids</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-[#FBCFE8]/10 hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="flex items-center justify-between border-b border-[#FBCFE8]/18 bg-[#171114]/35 px-6 py-2.5">
          <span className="text-xs text-slate-300">
            {notes.length} note{notes.length === 1 ? '' : 's'} saved
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsAdding(!isAdding)}
              className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] hover:from-[#FF8080] hover:to-[#F9A8D4] px-3 py-1.5 text-xs font-semibold text-[#171114] shadow-md shadow-[#F472B6]/20 transition-all"
            >
              <Plus className="h-3.5 w-3.5" />
              {isAdding ? 'Cancel' : 'New Note'}
            </button>
            {notes.length > 0 && (
              <button
                onClick={handleExportAll}
                className="flex items-center gap-1.5 rounded-lg border border-[#FBCFE8]/22 bg-[#171114]/70 px-3 py-1.5 text-xs font-medium text-slate-200 hover:text-white transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                Export Markdown
              </button>
            )}
          </div>
        </div>

        {/* New Note Form */}
        {isAdding && (
          <form onSubmit={handleAddNote} className="border-b border-[#FBCFE8]/18 bg-[#171114]/55 p-4 space-y-3">
            <div className="grid grid-cols-3 gap-3">
              <input
                type="text"
                placeholder="Note title (e.g. CS101 Quick Sort cheat sheet)"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                className="col-span-2 rounded-lg border border-[#FBCFE8]/25 bg-[#21181C] px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-[#F472B6] focus:outline-none"
                required
              />
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="rounded-lg border border-[#FBCFE8]/25 bg-[#21181C] px-3 py-1.5 text-xs text-white focus:border-[#F472B6] focus:outline-none"
              >
                <option value="Academics">Academics</option>
                <option value="STEM">STEM</option>
                <option value="Career">Career</option>
                <option value="Campus Life">Campus Life</option>
              </select>
            </div>
            <textarea
              placeholder="Write or paste note content..."
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              rows={4}
              className="w-full rounded-lg border border-[#FBCFE8]/25 bg-[#21181C] p-3 text-xs text-white placeholder-slate-500 focus:border-[#F472B6] focus:outline-none font-mono"
              required
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsAdding(false)}
                className="rounded-lg border border-[#FBCFE8]/25 bg-[#21181C] px-3 py-1.5 text-xs text-slate-200 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] hover:from-[#FF8080] hover:to-[#F9A8D4] px-3 py-1.5 text-xs font-semibold text-[#171114]"
              >
                Save Note
              </button>
            </div>
          </form>
        )}

        {/* Content list */}
        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {loading ? (
            <div className="py-12 text-center text-slate-400 text-sm">Loading saved notes...</div>
          ) : notes.length === 0 ? (
            <div className="py-12 text-center text-slate-400">
              <Bookmark className="h-8 w-8 mx-auto text-slate-600 mb-2" />
              <p className="text-sm font-medium text-slate-300">No saved notes yet</p>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                Click the bookmark icon on any assistant response in chat to quickly save helpful solutions, outlines, or study reminders!
              </p>
            </div>
          ) : (
            notes.map((note) => (
              <div
                key={note.id}
                className="rounded-xl border border-[#FBCFE8]/20 bg-[#171114]/65 p-4 transition-all hover:border-[#F472B6]/45"
              >
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div>
                    <h4 className="font-semibold text-slate-100 text-sm">{note.title}</h4>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="rounded-md bg-[#F472B6]/15 border border-[#FBCFE8]/25 px-2 py-0.5 text-[10px] font-medium text-pink-200">
                        {note.category}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {new Date(note.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleCopy(note.id, note.content)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-[#FBCFE8]/10 hover:text-white transition-colors"
                      title="Copy note text"
                    >
                      {copiedId === note.id ? (
                        <Check className="h-4 w-4 text-pink-200" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </button>
                    <button
                      onClick={() => handleDelete(note.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-950/60 hover:text-rose-400 transition-colors"
                      title="Delete note"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div className="rounded-lg bg-[#140E11] p-3 font-mono text-xs text-slate-300 whitespace-pre-wrap max-h-40 overflow-y-auto border border-[#FBCFE8]/15">
                  {note.content}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-[#FBCFE8]/18 bg-[#171114]/60 px-6 py-3.5 flex justify-end">
          <button
            onClick={onClose}
            className="rounded-xl border border-[#FBCFE8]/25 bg-[#21181C] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-[#2A1F24] hover:text-white transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
