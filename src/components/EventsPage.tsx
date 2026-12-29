import React, { useState, useEffect } from 'react';
import {
  Calendar,
  Clock,
  MapPin,
  Users,
  Search,
  Sparkles,
  ArrowLeft,
  CheckCircle2,
  Bookmark,
  Plus,
  Edit2,
  Trash2,
  X,
  AlertCircle,
} from 'lucide-react';
import { CampusEvent, UserRole } from '../types';
import { apiFetch } from '../utils/api';

interface EventsPageProps {
  userRole: UserRole;
  onBackToChat: () => void;
  onAskAboutEvent: (prompt: string) => void;
  onSaveNote: (title: string, content: string) => void;
}

interface EventFormState {
  title: string;
  date: string;
  time: string;
  venue: string;
  organizer: string;
  category: CampusEvent['category'];
  description: string;
  seatsTotal: string;
}

const EMPTY_FORM: EventFormState = {
  title: '',
  date: '',
  time: '10:00 AM',
  venue: '',
  organizer: '',
  category: 'Technical',
  description: '',
  seatsTotal: '100',
};

export const EventsPage: React.FC<EventsPageProps> = ({
  userRole,
  onBackToChat,
  onAskAboutEvent,
  onSaveNote,
}) => {
  const isAdmin = userRole === 'admin';
  const [events, setEvents] = useState<CampusEvent[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [savedNoteId, setSavedNoteId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Admin add/edit modal state
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [editingEvent, setEditingEvent] = useState<CampusEvent | null>(null);
  const [form, setForm] = useState<EventFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Admin delete confirmation modal state
  const [eventToDelete, setEventToDelete] = useState<CampusEvent | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);

  const categories: CampusEvent['category'][] = [
    'Technical',
    'Cultural',
    'Sports',
    'Career',
    'Academic',
  ];
  const filterCategories = ['All', ...categories];

  const fetchEvents = async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await apiFetch('/api/events');
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Server returned ${res.status}`);
      }
      if (Array.isArray(data)) {
        setEvents(data);
      }
    } catch (err: any) {
      setErrorMessage('Failed to load events: ' + (err?.message || 'Unknown error'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEvents();
  }, []);

  useEffect(() => {
    if (!eventToDelete && !isFormOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (eventToDelete && !deleting) setEventToDelete(null);
        if (isFormOpen && !saving) setIsFormOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [eventToDelete, deleting, isFormOpen, saving]);

  const openAddModal = () => {
    setEditingEvent(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditModal = (evt: CampusEvent) => {
    setEditingEvent(evt);
    setForm({
      title: evt.title,
      date: evt.date,
      time: evt.time,
      venue: evt.venue,
      organizer: evt.organizer,
      category: evt.category,
      description: evt.description,
      seatsTotal: evt.seatsTotal ? String(evt.seatsTotal) : '100',
    });
    setFormError(null);
    setIsFormOpen(true);
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || saving) return;

    setSaving(true);
    setFormError(null);
    setSuccessMessage(null);
    setErrorMessage(null);

    try {
      const payload = {
        title: form.title.trim(),
        date: form.date.trim(),
        time: form.time.trim(),
        venue: form.venue.trim(),
        organizer: form.organizer.trim(),
        category: form.category,
        description: form.description.trim(),
        seatsTotal: form.seatsTotal ? Number(form.seatsTotal) : 100,
      };

      const url = editingEvent
        ? `/api/events/${encodeURIComponent(editingEvent.id)}`
        : '/api/events';
      const method = editingEvent ? 'PUT' : 'POST';

      const res = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || `Server returned ${res.status}`);
        return;
      }

      setIsFormOpen(false);
      await fetchEvents();
      setSuccessMessage(
        editingEvent
          ? `Updated event "${data.title}".`
          : `Added new event "${data.title}".`
      );
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save event.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!isAdmin || !eventToDelete || deleting) return;
    const { id, title } = eventToDelete;
    setDeleting(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await apiFetch(`/api/events/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      let data: any = {};
      try {
        data = await res.json();
      } catch {
        // non-JSON fallback
      }
      if (!res.ok || data.error) {
        throw new Error(data.error || `Server returned ${res.status}`);
      }
      setEventToDelete(null);
      await fetchEvents();
      setSuccessMessage(`Deleted event "${title}".`);
    } catch (err: any) {
      setEventToDelete(null);
      setErrorMessage(`Failed to delete "${title}": ${err?.message || 'Unknown error'}`);
    } finally {
      setDeleting(false);
    }
  };

  const handleSaveToNotes = (event: CampusEvent) => {
    const md =
      `### ${event.title} (${event.category})\n` +
      `* **Date**: ${event.dateLabel} (${event.date})\n` +
      `* **Time**: ${event.time}\n` +
      `* **Venue**: ${event.venue}\n` +
      `* **Organizer**: ${event.organizer}\n\n` +
      `**Description**:\n${event.description}\n`;

    onSaveNote(`Event: ${event.title}`, md);
    setSavedNoteId(event.id);
    setTimeout(() => setSavedNoteId(null), 2500);
  };

  const filteredEvents = events.filter((e) => {
    const matchesCategory =
      selectedCategory === 'All' ||
      e.category.toLowerCase() === selectedCategory.toLowerCase();
    const matchesSearch =
      searchQuery.trim() === '' ||
      e.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      e.venue.toLowerCase().includes(searchQuery.toLowerCase()) ||
      e.organizer.toLowerCase().includes(searchQuery.toLowerCase()) ||
      e.description.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const getCategoryColor = (cat: string) => {
    switch (cat) {
      case 'Technical':
        return 'border-pink-300/35 bg-pink-500/15 text-pink-200';
      case 'Cultural':
        return 'border-[#FBCFE8]/35 bg-[#32242B]/90 text-[#FBCFE8]';
      case 'Sports':
        return 'border-[#FF6B6B]/45 bg-[#FF6B6B]/15 text-[#FFB4B4]';
      case 'Career':
        return 'border-rose-400/40 bg-rose-950/50 text-rose-200';
      case 'Academic':
      default:
        return 'border-[#F472B6]/40 bg-[#F472B6]/15 text-pink-200';
    }
  };

  return (
    <div className="relative z-10 flex-1 flex flex-col h-full bg-transparent overflow-y-auto">
      {/* Top Header */}
      <header className="h-16 border-b border-[#FBCFE8]/20 bg-[#171114]/85 backdrop-blur-xl px-6 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onBackToChat}
            className="flex items-center gap-1.5 rounded-xl border border-[#FBCFE8]/22 bg-[#21181C]/90 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#2A1F24] hover:text-white transition-colors shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Chat
          </button>
          <div className="min-w-0">
            <h2 className="font-bold text-base text-white flex items-center gap-2 truncate">
              Campus Events
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-mono font-medium border ${
                  isAdmin
                    ? 'bg-[#FF6B6B]/15 text-[#FFB4B4] border-[#FF6B6B]/35'
                    : 'bg-[#F472B6]/15 text-pink-200 border-[#FBCFE8]/25'
                }`}
              >
                {isAdmin ? 'Admin Manage' : 'View Only'}
              </span>
            </h2>
            <p className="text-xs text-slate-300 truncate">
              {isAdmin
                ? 'Add, edit, and delete live campus events stored in MongoDB Atlas'
                : 'Live college events synced from the campus events database'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isAdmin && (
            <button
              onClick={openAddModal}
              className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] hover:from-[#FF8080] hover:to-[#F9A8D4] text-[#171114] px-3.5 py-1.5 text-xs font-bold shadow-md shadow-[#F472B6]/20 transition-all"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Event</span>
            </button>
          )}
          <button
            onClick={() => {
              onAskAboutEvent('What campus events are scheduled?');
              onBackToChat();
            }}
            className="flex items-center gap-1.5 rounded-xl border border-[#FBCFE8]/22 bg-[#21181C]/90 hover:bg-[#2A1F24] text-white px-3.5 py-1.5 text-xs font-semibold shadow-sm transition-colors"
          >
            <Sparkles className="h-3.5 w-3.5 text-pink-300" />
            <span className="hidden sm:inline">Ask Genie in Chat</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="max-w-6xl mx-auto w-full p-6 space-y-6">
        {errorMessage && (
          <div className="flex items-center justify-between rounded-xl border border-rose-400/45 bg-rose-950/55 p-4 text-xs text-rose-200">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button onClick={() => setErrorMessage(null)} className="text-rose-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {successMessage && (
          <div className="flex items-center justify-between rounded-xl border border-pink-300/35 bg-pink-500/15 p-4 text-xs text-pink-200">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-pink-300 shrink-0" />
              <span>{successMessage}</span>
            </div>
            <button onClick={() => setSuccessMessage(null)} className="text-pink-300 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Info Banner */}
        <div className="rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/90 backdrop-blur-xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-lg">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-[#FF6B6B]/25 to-[#F472B6]/25 border border-[#FBCFE8]/25 flex items-center justify-center text-pink-200">
              <Calendar className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-white">
                Upcoming College Schedule &amp; Activities
              </div>
              <div className="text-xs text-slate-300">
                {events.length} event{events.length === 1 ? '' : 's'} in the live campus events database
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="rounded-lg bg-[#171114]/70 border border-[#FBCFE8]/22 px-2.5 py-1 text-slate-200 font-mono">
              Showing: {filteredEvents.length}
            </span>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
            {filterCategories.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-all shrink-0 ${
                  selectedCategory === cat
                    ? 'bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] text-[#171114] shadow-md shadow-[#F472B6]/20'
                    : 'bg-[#21181C]/90 border border-[#FBCFE8]/22 text-slate-300 hover:text-white hover:bg-[#2A1F24]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search event, venue, or club..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-[#FBCFE8]/25 bg-[#171114]/80 pl-9 pr-3.5 py-2 text-xs text-white placeholder-slate-400 focus:border-[#F472B6] focus:outline-none"
            />
          </div>
        </div>

        {/* Events Grid */}
        {loading ? (
          <div className="py-20 text-center text-slate-300 text-xs">
            Loading live events from MongoDB Atlas...
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="py-16 text-center text-slate-300 text-xs rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/90 backdrop-blur-xl">
            No events match your search or filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredEvents.map((evt) => (
              <div
                key={evt.id}
                className="rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/90 backdrop-blur-xl p-5 flex flex-col justify-between shadow-lg hover:border-[#F472B6]/60 hover:bg-[#2A1F24] transition-all"
              >
                <div className="space-y-3">
                  {/* Date and Category Tag */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-lg bg-[#171114]/80 border border-[#FBCFE8]/22 px-2.5 py-1 text-xs font-bold text-white font-mono flex items-center gap-1.5">
                      <Calendar className="h-3 w-3 text-pink-300" />
                      {evt.dateLabel}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-semibold border ${getCategoryColor(
                        evt.category
                      )}`}
                    >
                      {evt.category}
                    </span>
                  </div>

                  {/* Event Title */}
                  <div>
                    <h3 className="font-bold text-sm text-white">{evt.title}</h3>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                      {evt.description}
                    </p>
                  </div>

                  {/* Key Details */}
                  <div className="space-y-1.5 pt-1 text-xs text-slate-400 border-t border-[#FBCFE8]/15">
                    <div className="flex items-center gap-2">
                      <Clock className="h-3.5 w-3.5 text-pink-300 shrink-0" />
                      <span>{evt.time}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <MapPin className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                      <span className="text-slate-200">{evt.venue}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Users className="h-3.5 w-3.5 text-[#FF8585] shrink-0" />
                      <span>
                        Organizer:{' '}
                        <strong className="text-slate-200 font-medium">{evt.organizer}</strong>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Actions Footer */}
                <div className="pt-4 mt-3 border-t border-[#FBCFE8]/15 flex items-center justify-between gap-2">
                  {isAdmin ? (
                    <div className="flex items-center gap-1.5 flex-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(evt)}
                        className="flex-1 rounded-xl border border-[#FBCFE8]/22 bg-[#171114]/70 hover:bg-[#32242B] py-1.5 px-3 text-xs font-semibold text-slate-200 hover:text-white flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Edit2 className="h-3.5 w-3.5 text-[#FF8585]" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setEventToDelete(evt)}
                        className="flex-1 rounded-xl border border-rose-500/35 bg-rose-950/35 hover:bg-rose-950/60 py-1.5 px-3 text-xs font-semibold text-rose-300 hover:text-rose-200 flex items-center justify-center gap-1.5 transition-colors"
                        aria-label={`Delete ${evt.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onAskAboutEvent(
                          `Can you tell me details about the "${evt.title}" on ${evt.dateLabel}?`
                        );
                        onBackToChat();
                      }}
                      className="flex-1 rounded-xl bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] hover:from-[#FF8080] hover:to-[#F9A8D4] py-1.5 px-3 text-xs font-semibold text-[#171114] flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Ask Genie
                    </button>
                  )}

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        onAskAboutEvent(
                          `Can you tell me details about the "${evt.title}" on ${evt.dateLabel}?`
                        );
                        onBackToChat();
                      }}
                      className="rounded-xl border border-[#FBCFE8]/22 bg-[#171114]/70 hover:bg-[#32242B] p-2 text-slate-300 hover:text-white transition-colors"
                      title="Ask Genie about this event in chat"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-pink-300" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleSaveToNotes(evt)}
                    className="rounded-xl border border-[#FBCFE8]/22 bg-[#171114]/70 hover:bg-[#32242B] p-2 text-slate-300 hover:text-white transition-colors"
                    title="Save to Study Notes"
                  >
                    {savedNoteId === evt.id ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-pink-200" />
                    ) : (
                      <Bookmark className="h-3.5 w-3.5 text-pink-300" />
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Admin Add / Edit Event Modal */}
      {isAdmin && isFormOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#171114]/80 backdrop-blur-sm animate-fadeIn"
          role="dialog"
          aria-modal="true"
          aria-labelledby="event-form-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setIsFormOpen(false);
          }}
        >
          <div className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/95 backdrop-blur-2xl shadow-2xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-[#FBCFE8]/18 bg-[#171114]/50 px-6 py-4">
              <h3 id="event-form-title" className="font-semibold text-white text-base">
                {editingEvent ? 'Edit Event' : 'Add New Event'}
              </h3>
              <button
                type="button"
                onClick={() => !saving && setIsFormOpen(false)}
                disabled={saving}
                className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-[#FBCFE8]/10 disabled:opacity-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEvent} className="p-6 space-y-4 overflow-y-auto text-xs">
              {formError && (
                <div className="rounded-xl border border-rose-400/45 bg-rose-950/55 p-3 text-rose-200 flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-slate-300 font-medium">Event Title</label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Annual AI Hackathon 2027"
                  required
                  className="w-full rounded-xl border border-[#FBCFE8]/25 bg-[#171114]/80 px-3.5 py-2 text-white placeholder-slate-500 focus:border-[#F472B6] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-slate-300 font-medium">Date</label>
                  <input
                    type="date"
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                    required
                    className="w-full rounded-xl border border-[#FBCFE8]/25 bg-[#171114]/80 px-3.5 py-2 text-white focus:border-[#F472B6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-slate-300 font-medium">Time</label>
                  <input
                    type="text"
                    value={form.time}
                    onChange={(e) => setForm({ ...form, time: e.target.value })}
                    placeholder="e.g. 10:00 AM"
                    required
                    className="w-full rounded-xl border border-[#FBCFE8]/25 bg-[#171114]/80 px-3.5 py-2 text-white placeholder-slate-500 focus:border-[#F472B6] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-slate-300 font-medium">Venue</label>
                  <input
                    type="text"
                    value={form.venue}
                    onChange={(e) => setForm({ ...form, venue: e.target.value })}
                    placeholder="e.g. Main Auditorium"
                    required
                    className="w-full rounded-xl border border-[#FBCFE8]/25 bg-[#171114]/80 px-3.5 py-2 text-white placeholder-slate-500 focus:border-[#F472B6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-slate-300 font-medium">Organizer</label>
                  <input
                    type="text"
                    value={form.organizer}
                    onChange={(e) => setForm({ ...form, organizer: e.target.value })}
                    placeholder="e.g. CSE Department"
                    required
                    className="w-full rounded-xl border border-[#FBCFE8]/25 bg-[#171114]/80 px-3.5 py-2 text-white placeholder-slate-500 focus:border-[#F472B6] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-slate-300 font-medium">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value as CampusEvent['category'] })
                    }
                    className="w-full rounded-xl border border-[#FBCFE8]/25 bg-[#171114]/80 px-3.5 py-2 text-white focus:border-[#F472B6] focus:outline-none"
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-slate-300 font-medium">Total Seats</label>
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    value={form.seatsTotal}
                    onChange={(e) => setForm({ ...form, seatsTotal: e.target.value })}
                    className="w-full rounded-xl border border-[#FBCFE8]/25 bg-[#171114]/80 px-3.5 py-2 text-white focus:border-[#F472B6] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-slate-300 font-medium">Description</label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Describe the event..."
                  required
                  className="w-full rounded-xl border border-[#FBCFE8]/25 bg-[#171114]/80 px-3.5 py-2 text-white placeholder-slate-500 focus:border-[#F472B6] focus:outline-none"
                />
              </div>

              <div className="pt-3 border-t border-[#FBCFE8]/18 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  disabled={saving}
                  className="rounded-xl border border-[#FBCFE8]/25 bg-[#21181C] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-[#2A1F24] hover:text-white disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] hover:from-[#FF8080] hover:to-[#F9A8D4] px-4 py-2 text-xs font-bold text-[#171114] shadow-md shadow-[#F472B6]/20 disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editingEvent ? 'Save Changes' : 'Create Event'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin In-App Delete Event Confirmation Dialog */}
      {isAdmin && eventToDelete && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#171114]/80 backdrop-blur-sm animate-fadeIn"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-event-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleting) setEventToDelete(null);
          }}
        >
          <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/95 backdrop-blur-2xl shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#FBCFE8]/18 bg-[#171114]/50 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-rose-500/20 text-rose-400">
                  <Trash2 className="h-5 w-5" />
                </div>
                <h3 id="delete-event-title" className="font-semibold text-white text-base">
                  Delete Event
                </h3>
              </div>
              <button
                type="button"
                onClick={() => !deleting && setEventToDelete(null)}
                disabled={deleting}
                className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-[#FBCFE8]/10 disabled:opacity-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-2 text-sm text-slate-300">
              <p>
                Delete <span className="font-semibold text-white">{eventToDelete.title}</span> from MongoDB Atlas?
              </p>
              <p className="text-xs text-slate-400">This action cannot be undone.</p>
            </div>

            <div className="border-t border-[#FBCFE8]/18 bg-[#171114]/60 px-6 py-3.5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEventToDelete(null)}
                disabled={deleting}
                className="rounded-xl border border-[#FBCFE8]/25 bg-[#21181C] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-[#2A1F24] hover:text-white disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {deleting ? 'Deleting...' : 'Delete Event'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
