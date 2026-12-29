import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  Edit2,
  Trash2,
  X,
  ArrowLeft,
  Sparkles,
  AlertCircle,
  CheckCircle2,
  Check,
  GraduationCap,
  BookOpen,
  Star,
  LayoutList,
  Table2,
  Circle,
} from 'lucide-react';
import {
  AuthUser,
  CourseTimetable,
  SavedStudyPlan,
  StudyPlanSession,
  TimetablePeriod,
} from '../types';
import { apiFetch } from '../utils/api';

interface MyCalendarPageProps {
  user: AuthUser;
  onUserUpdated: (user: AuthUser) => void;
  onBackToChat: () => void;
  onStartPlanInChat: (prompt: string) => void;
  refreshTrigger?: number;
}

const DAY_START = 6 * 60; // 6:00 AM
const DAY_END = 23 * 60; // 11:00 PM
const HOURS = Array.from({ length: 17 }, (_, i) => 6 + i); // 6..22 (slots up to 23:00)

const MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];
const MONTH_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS_FULL = [
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
];
const WEEKDAYS_MON_SUN = [
  'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
];
const WEEKDAYS_SHORT_MON_SUN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

function addDaysIso(iso: string, delta: number): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + delta));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function getWeekdayName(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return 'Monday';
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return WEEKDAYS_FULL[dt.getUTCDay()];
}

function getMondayOfWeek(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const day = dt.getUTCDay(); // 0=Sun..6=Sat
  const offsetToMonday = day === 0 ? -6 : 1 - day;
  return addDaysIso(iso, offsetToMonday);
}

function formatReadableDate(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  return `${getWeekdayName(iso)}, ${d} ${MONTH_FULL[mo - 1]} ${y}`;
}

function formatShortDate(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${Number(m[3])} ${MONTH_SHORT[Number(m[2]) - 1]}`;
}

function formatMinutes12h(totalMins: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, Math.round(totalMins)));
  const h24 = Math.floor(clamped / 60);
  const mins = clamped % 60;
  const period = h24 >= 12 && h24 < 24 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${pad2(mins)} ${period}`;
}

function formatHourTick(hour24: number): string {
  if (hour24 === 12) return '12 PM';
  if (hour24 === 0 || hour24 === 24) return '12 AM';
  return hour24 > 12 ? `${hour24 - 12} PM` : `${hour24} AM`;
}

function minutesToTimeInput(totalMins: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMins)));
  return `${pad2(Math.floor(clamped / 60))}:${pad2(clamped % 60)}`;
}

function parseTimeToMinutes(raw: string): number | null {
  if (!raw) return null;
  const s = raw.trim().toUpperCase().replace(/\./g, ':');
  const m = s.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const mins = m[2] ? Number(m[2]) : 0;
  const ampm = m[3];
  if (!Number.isFinite(h) || !Number.isFinite(mins) || mins < 0 || mins > 59) return null;
  if (ampm) {
    if (h < 1 || h > 12) return null;
    if (ampm === 'AM' && h === 12) h = 0;
    if (ampm === 'PM' && h !== 12) h += 12;
  } else if (h > 23) {
    return null;
  }
  return h * 60 + mins;
}

function formatDuration(minutes: number): string {
  const rounded = Math.max(0, Math.round(minutes));
  const hrs = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs} hr${hrs > 1 ? 's' : ''}`;
  return `${mins} min`;
}

function formatHoursDecimal(minutes: number): string {
  if (minutes <= 0) return '0';
  const hrs = minutes / 60;
  return Number.isInteger(hrs) ? String(hrs) : hrs.toFixed(1).replace(/\.0$/, '');
}

function intervalsOverlap(aS: number, aE: number, bS: number, bE: number): boolean {
  return aS < bE && bS < aE;
}

type TimelineBlock =
  | {
      kind: 'class';
      id: string;
      subject: string;
      startMinutes: number;
      endMinutes: number;
      startTime: string;
      endTime: string;
      durationMinutes: number;
    }
  | {
      kind: 'study';
      id: string;
      subject: string;
      topic: string;
      startMinutes: number;
      endMinutes: number;
      startTime: string;
      endTime: string;
      durationMinutes: number;
      isWeakSubject: boolean;
      completed: boolean;
      session: StudyPlanSession;
    }
  | {
      kind: 'free';
      id: string;
      startMinutes: number;
      endMinutes: number;
      startTime: string;
      endTime: string;
      durationMinutes: number;
    };

interface SessionFormState {
  subject: string;
  topic: string;
  startTime24: string;
  durationMinutes: string;
  isWeakSubject: boolean;
}

interface CourseOption {
  course: string;
  label: string;
}

export const MyCalendarPage: React.FC<MyCalendarPageProps> = ({
  user,
  onUserUpdated,
  onBackToChat,
  onStartPlanInChat,
  refreshTrigger = 0,
}) => {
  const todayIso = useMemo(() => getTodayIso(), []);
  const [viewMode, setViewMode] = useState<'daily' | 'weekly'>('daily');
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [weekStartIso, setWeekStartIso] = useState<string>(() => getMondayOfWeek(todayIso));

  const [plan, setPlan] = useState<SavedStudyPlan | null>(null);
  const [timetable, setTimetable] = useState<CourseTimetable | null>(null);
  const [courseOptions, setCourseOptions] = useState<CourseOption[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Course prompt modal (asked once if user.course is missing, or when editing course)
  const [showCourseModal, setShowCourseModal] = useState<boolean>(false);
  const [selectedCourseInput, setSelectedCourseInput] = useState<string>(user.course || '');
  const [savingCourse, setSavingCourse] = useState<boolean>(false);

  // Add/Edit study block modal
  const [isSessionModalOpen, setIsSessionModalOpen] = useState<boolean>(false);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [sessionForm, setSessionForm] = useState<SessionFormState>({
    subject: '',
    topic: '',
    startTime24: '17:00',
    durationMinutes: '60',
    isWeakSubject: false,
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [savingDay, setSavingDay] = useState<boolean>(false);
  const [togglingSessionId, setTogglingSessionId] = useState<string | null>(null);

  // In-app delete confirmations (no window.confirm)
  const [sessionToDelete, setSessionToDelete] = useState<StudyPlanSession | null>(null);
  const [showDeletePlanModal, setShowDeletePlanModal] = useState<boolean>(false);
  const [deletingPlan, setDeletingPlan] = useState<boolean>(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [planRes, ttRes] = await Promise.all([
        apiFetch('/api/study-plan'),
        apiFetch('/api/timetable'),
      ]);
      const planJson = await planRes.json();
      if (!planRes.ok) {
        throw new Error(planJson.error || `Failed to load study plan (${planRes.status})`);
      }
      setPlan(planJson.plan || null);

      if (ttRes.ok) {
        const ttJson = await ttRes.json();
        setTimetable(ttJson.timetable || null);
        setCourseOptions(Array.isArray(ttJson.courses) ? ttJson.courses : []);
        if (ttJson.course && ttJson.course !== user.course) {
          onUserUpdated({ ...user, course: ttJson.course });
        } else if (!user.course && !ttJson.course) {
          setShowCourseModal(true);
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load calendar data.');
    } finally {
      setLoading(false);
    }
  }, [user.course]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshTrigger]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (sessionToDelete && !savingDay) setSessionToDelete(null);
      if (showDeletePlanModal && !deletingPlan) setShowDeletePlanModal(false);
      if (isSessionModalOpen && !savingDay) setIsSessionModalOpen(false);
      if (showCourseModal && !savingCourse && user.course) setShowCourseModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sessionToDelete, showDeletePlanModal, isSessionModalOpen, showCourseModal, savingDay, deletingPlan, savingCourse, user.course]);

  const showSuccess = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), 3200);
  };

  // Day lookup map from saved plan
  const dayMap = useMemo(() => {
    const map = new Map<string, SavedStudyPlan['days'][number]>();
    for (const d of plan?.days || []) {
      map.set(d.date, d);
    }
    return map;
  }, [plan]);

  const isWeekendDate = useCallback((iso: string) => {
    const name = getWeekdayName(iso);
    return name === 'Saturday' || name === 'Sunday';
  }, []);

  const getClassesForDate = useCallback(
    (iso: string): TimetablePeriod[] => {
      if (!timetable || isWeekendDate(iso)) return [];
      const dayName = getWeekdayName(iso);
      return timetable.days?.[dayName] || [];
    },
    [timetable, isWeekendDate]
  );

  const selectedDayClasses = useMemo(
    () => getClassesForDate(selectedDate),
    [getClassesForDate, selectedDate]
  );
  const selectedDayEntry = dayMap.get(selectedDate) || null;
  const selectedDaySessions = selectedDayEntry?.sessions || [];

  // Build ordered 6 AM - 11 PM timeline blocks (class, study, free)
  const timelineBlocks = useMemo<TimelineBlock[]>(() => {
    const scheduled: Array<TimelineBlock & { kind: 'class' | 'study' }> = [];

    for (let i = 0; i < selectedDayClasses.length; i++) {
      const cls = selectedDayClasses[i];
      const s = Math.max(DAY_START, cls.startMinutes);
      const e = Math.min(DAY_END, cls.endMinutes);
      if (e <= s) continue;
      scheduled.push({
        kind: 'class',
        id: `cls_${selectedDate}_${i}_${s}`,
        subject: cls.subject,
        startMinutes: s,
        endMinutes: e,
        startTime: formatMinutes12h(s),
        endTime: formatMinutes12h(e),
        durationMinutes: e - s,
      });
    }

    for (const sess of selectedDaySessions) {
      const parsedStart = parseTimeToMinutes(sess.startTime);
      if (parsedStart === null) continue;
      const dur = Math.max(15, Number(sess.durationMinutes) || 60);
      const s = Math.max(DAY_START, parsedStart);
      const e = Math.min(DAY_END, parsedStart + dur);
      if (e <= s) continue;
      scheduled.push({
        kind: 'study',
        id: sess.id,
        subject: sess.subject,
        topic: sess.topic,
        startMinutes: s,
        endMinutes: e,
        startTime: formatMinutes12h(s),
        endTime: formatMinutes12h(e),
        durationMinutes: e - s,
        isWeakSubject: Boolean(sess.isWeakSubject),
        completed: Boolean(sess.completed),
        session: sess,
      });
    }

    scheduled.sort((a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes);

    const blocks: TimelineBlock[] = [];
    let cursor = DAY_START;
    for (const item of scheduled) {
      if (item.startMinutes > cursor) {
        blocks.push({
          kind: 'free',
          id: `free_${selectedDate}_${cursor}_${item.startMinutes}`,
          startMinutes: cursor,
          endMinutes: item.startMinutes,
          startTime: formatMinutes12h(cursor),
          endTime: formatMinutes12h(item.startMinutes),
          durationMinutes: item.startMinutes - cursor,
        });
      }
      blocks.push(item);
      cursor = Math.max(cursor, item.endMinutes);
    }

    if (cursor < DAY_END) {
      blocks.push({
        kind: 'free',
        id: `free_${selectedDate}_${cursor}_${DAY_END}`,
        startMinutes: cursor,
        endMinutes: DAY_END,
        startTime: formatMinutes12h(cursor),
        endTime: formatMinutes12h(DAY_END),
        durationMinutes: DAY_END - cursor,
      });
    }

    return blocks;
  }, [selectedDayClasses, selectedDaySessions, selectedDate]);

  // Daily totals (class hours, study hours, free hours)
  const dailyTotals = useMemo(() => {
    let classMins = 0;
    let studyMins = 0;
    let freeMins = 0;
    let doneCount = 0;
    for (const b of timelineBlocks) {
      if (b.kind === 'class') classMins += b.durationMinutes;
      else if (b.kind === 'study') {
        studyMins += b.durationMinutes;
        if (b.completed) doneCount++;
      } else {
        freeMins += b.durationMinutes;
      }
    }
    return {
      classMins,
      studyMins,
      freeMins,
      doneCount,
      studyCount: selectedDaySessions.length,
    };
  }, [timelineBlocks, selectedDaySessions.length]);

  // Live overlap check for Add/Edit Study Block modal
  const liveFormValidation = useMemo(() => {
    const start = parseTimeToMinutes(sessionForm.startTime24);
    const dur = Number(sessionForm.durationMinutes);
    if (start === null) return { valid: false, endText: '', error: 'Choose a valid start time.' };
    if (!Number.isFinite(dur) || dur < 15 || dur > 720) {
      return { valid: false, endText: '', error: 'Duration must be between 15 and 720 minutes.' };
    }
    const end = start + Math.round(dur);
    const endText = formatMinutes12h(end);
    if (start < DAY_START || end > DAY_END) {
      return { valid: false, endText, error: 'Study blocks must stay between 6:00 AM and 11:00 PM.' };
    }
    for (const cls of selectedDayClasses) {
      if (intervalsOverlap(start, end, cls.startMinutes, cls.endMinutes)) {
        return {
          valid: false,
          endText,
          error: `Overlaps with class: ${cls.subject} (${cls.startTime} – ${cls.endTime}).`,
        };
      }
    }
    for (const sess of selectedDaySessions) {
      if (editingSessionId && sess.id === editingSessionId) continue;
      const sStart = parseTimeToMinutes(sess.startTime);
      if (sStart === null) continue;
      const sEnd = sStart + (Number(sess.durationMinutes) || 60);
      if (intervalsOverlap(start, end, sStart, sEnd)) {
        return {
          valid: false,
          endText,
          error: `Overlaps with study block: ${sess.subject} (${formatMinutes12h(sStart)} – ${formatMinutes12h(sEnd)}).`,
        };
      }
    }
    return { valid: true, endText, error: null };
  }, [sessionForm.startTime24, sessionForm.durationMinutes, selectedDayClasses, selectedDaySessions, editingSessionId]);

  // Save student course once
  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = selectedCourseInput.trim();
    if (!trimmed || savingCourse) return;
    setSavingCourse(true);
    setError(null);
    try {
      const res = await apiFetch('/api/auth/course', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ course: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Server returned ${res.status}`);
      if (data.user) onUserUpdated(data.user);
      setTimetable(data.timetable || null);
      if (Array.isArray(data.courses)) setCourseOptions(data.courses);
      setShowCourseModal(false);
      showSuccess(`Saved your course: ${data.user?.course || trimmed}`);
    } catch (err: any) {
      setError(err?.message || 'Could not save your course.');
    } finally {
      setSavingCourse(false);
    }
  };

  // Persist day sessions (single day only)
  const persistDaySessions = async (nextSessions: StudyPlanSession[], successMsg: string): Promise<boolean> => {
    setSavingDay(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/study-plan/days/${encodeURIComponent(selectedDate)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessions: nextSessions,
          theme: selectedDayEntry?.theme || 'Custom Study Day',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Server returned ${res.status}`);
      }
      setPlan(data.plan);
      showSuccess(successMsg);
      return true;
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save changes.');
      setError(err?.message || 'Failed to save changes.');
      return false;
    } finally {
      setSavingDay(false);
    }
  };

  const openAddSession = (prefillStartMins?: number, maxAvailableMins?: number) => {
    if (!plan) {
      onStartPlanInChat('Help me create a study plan for my exams');
      return;
    }
    setEditingSessionId(null);
    setFormError(null);
    let defaultStart = prefillStartMins;
    let defaultDur = 60;

    if (defaultStart === undefined) {
      const firstGoodFree = timelineBlocks.find(
        (b) => b.kind === 'free' && b.durationMinutes >= 60 && b.startMinutes >= 16 * 60
      ) || timelineBlocks.find((b) => b.kind === 'free' && b.durationMinutes >= 30);
      defaultStart = firstGoodFree ? firstGoodFree.startMinutes : 17 * 60;
      if (firstGoodFree) defaultDur = Math.min(60, firstGoodFree.durationMinutes);
    } else if (maxAvailableMins !== undefined) {
      defaultDur = Math.min(60, Math.max(15, maxAvailableMins));
    }

    setSessionForm({
      subject: plan.subjects?.[0] || '',
      topic: '',
      startTime24: minutesToTimeInput(defaultStart),
      durationMinutes: String(defaultDur),
      isWeakSubject: false,
    });
    setIsSessionModalOpen(true);
  };

  const openEditSession = (sess: StudyPlanSession) => {
    setEditingSessionId(sess.id);
    setFormError(null);
    const parsed = parseTimeToMinutes(sess.startTime);
    setSessionForm({
      subject: sess.subject,
      topic: sess.topic,
      startTime24: minutesToTimeInput(parsed ?? 17 * 60),
      durationMinutes: String(sess.durationMinutes || 60),
      isWeakSubject: Boolean(sess.isWeakSubject),
    });
    setIsSessionModalOpen(true);
  };

  const handleSaveSessionForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!sessionForm.subject.trim()) {
      setFormError('Subject is required.');
      return;
    }
    if (!liveFormValidation.valid) {
      setFormError(liveFormValidation.error || 'Please pick a non-overlapping time slot.');
      return;
    }
    const startMins = parseTimeToMinutes(sessionForm.startTime24)!;
    const startTime12 = formatMinutes12h(startMins);
    const duration = Math.round(Number(sessionForm.durationMinutes));

    let nextSessions: StudyPlanSession[];
    if (editingSessionId) {
      nextSessions = selectedDaySessions.map((s) =>
        s.id === editingSessionId
          ? {
              ...s,
              subject: sessionForm.subject.trim(),
              topic: sessionForm.topic.trim() || `Study ${sessionForm.subject.trim()}`,
              startTime: startTime12,
              durationMinutes: duration,
              isWeakSubject: sessionForm.isWeakSubject,
            }
          : s
      );
    } else {
      nextSessions = [
        ...selectedDaySessions,
        {
          id: `sess_${selectedDate}_${Date.now()}`,
          subject: sessionForm.subject.trim(),
          topic: sessionForm.topic.trim() || `Study ${sessionForm.subject.trim()}`,
          startTime: startTime12,
          durationMinutes: duration,
          isWeakSubject: sessionForm.isWeakSubject,
          completed: false,
        },
      ];
    }

    const ok = await persistDaySessions(
      nextSessions,
      editingSessionId ? 'Study block updated.' : 'Study block added.'
    );
    if (ok) {
      setIsSessionModalOpen(false);
      setEditingSessionId(null);
    }
  };

  const handleToggleCompleted = async (sess: StudyPlanSession) => {
    if (togglingSessionId) return;
    setTogglingSessionId(sess.id);
    setError(null);
    try {
      const nextVal = !Boolean(sess.completed);
      const res = await apiFetch(
        `/api/study-plan/days/${encodeURIComponent(selectedDate)}/sessions/${encodeURIComponent(sess.id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ completed: nextVal }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Server returned ${res.status}`);
      setPlan(data.plan);
    } catch (err: any) {
      setError(err?.message || 'Could not update completion status.');
    } finally {
      setTogglingSessionId(null);
    }
  };

  const handleConfirmDeleteSession = async () => {
    if (!sessionToDelete || savingDay) return;
    const nextSessions = selectedDaySessions.filter((s) => s.id !== sessionToDelete.id);
    setSessionToDelete(null);
    await persistDaySessions(nextSessions, 'Study block deleted.');
  };

  const handleConfirmDeletePlan = async () => {
    if (deletingPlan) return;
    setDeletingPlan(true);
    setError(null);
    try {
      const res = await apiFetch('/api/study-plan', { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Server returned ${res.status}`);
      setPlan(null);
      setShowDeletePlanModal(false);
      showSuccess('Your study plan has been deleted.');
    } catch (err: any) {
      setShowDeletePlanModal(false);
      setError(err?.message || 'Failed to delete your study plan.');
    } finally {
      setDeletingPlan(false);
    }
  };

  // Date navigation helpers
  const goPrevDay = () => {
    const next = addDaysIso(selectedDate, -1);
    setSelectedDate(next);
    setWeekStartIso(getMondayOfWeek(next));
  };
  const goNextDay = () => {
    const next = addDaysIso(selectedDate, 1);
    setSelectedDate(next);
    setWeekStartIso(getMondayOfWeek(next));
  };
  const goToday = () => {
    setSelectedDate(todayIso);
    setWeekStartIso(getMondayOfWeek(todayIso));
  };

  // Weekly data (Monday – Sunday)
  const weekDates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDaysIso(weekStartIso, i)),
    [weekStartIso]
  );

  const weakSubjectsSet = useMemo(
    () => new Set((plan?.weakSubjects || []).map((w) => w.trim().toLowerCase())),
    [plan?.weakSubjects]
  );

  const weeklySummary = useMemo(() => {
    const subjectMap = new Map<string, { subject: string; isWeak: boolean; dayMins: number[]; totalMins: number }>();
    const dayTotalsMins = [0, 0, 0, 0, 0, 0, 0];

    for (const s of plan?.subjects || []) {
      const key = s.trim().toLowerCase();
      subjectMap.set(key, {
        subject: s,
        isWeak: weakSubjectsSet.has(key),
        dayMins: [0, 0, 0, 0, 0, 0, 0],
        totalMins: 0,
      });
    }

    weekDates.forEach((iso, dayIdx) => {
      const entry = dayMap.get(iso);
      for (const sess of entry?.sessions || []) {
        const key = sess.subject.trim().toLowerCase();
        const mins = Number(sess.durationMinutes) || 0;
        if (!subjectMap.has(key)) {
          subjectMap.set(key, {
            subject: sess.subject,
            isWeak: Boolean(sess.isWeakSubject) || weakSubjectsSet.has(key),
            dayMins: [0, 0, 0, 0, 0, 0, 0],
            totalMins: 0,
          });
        }
        const row = subjectMap.get(key)!;
        if (sess.isWeakSubject) row.isWeak = true;
        row.dayMins[dayIdx] += mins;
        row.totalMins += mins;
        dayTotalsMins[dayIdx] += mins;
      }
    });

    const rows = Array.from(subjectMap.values()).sort(
      (a, b) => Number(b.isWeak) - Number(a.isWeak) || b.totalMins - a.totalMins
    );
    const grandTotalMins = dayTotalsMins.reduce((sum, m) => sum + m, 0);
    return { rows, dayTotalsMins, grandTotalMins };
  }, [plan?.subjects, weekDates, dayMap, weakSubjectsSet]);

  // Daily timeline visual positioning (64px per hour for crisp mobile + desktop readability)
  const HOUR_PX = 64;
  const TIMELINE_HEIGHT = HOURS.length * HOUR_PX;

  const isSelectedWeekend = isWeekendDate(selectedDate);

  return (
    <div className="relative z-10 flex-1 flex flex-col h-full bg-transparent overflow-y-auto">
      {/* Sticky Header */}
      <header className="sticky top-0 z-20 border-b border-[#FBCFE8]/20 bg-[#171114]/85 backdrop-blur-xl px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onBackToChat}
            className="flex items-center gap-1.5 rounded-xl border border-[#FBCFE8]/25 bg-[#21181C]/90 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#2A1F24] hover:border-[#F472B6]/50 hover:text-white transition-colors shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Back to Chat</span>
          </button>
          <div className="min-w-0">
            <h2 className="font-bold text-base text-white flex items-center gap-2 truncate">
              <CalendarIcon className="h-4 w-4 text-pink-300 shrink-0" />
              My Calendar
            </h2>
            <p className="text-[11px] text-slate-300 truncate">
              {plan ? plan.planTitle : 'Daily & Weekly Study Schedule'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Course Selector Badge */}
          <button
            type="button"
            onClick={() => {
              setSelectedCourseInput(user.course || '');
              setShowCourseModal(true);
            }}
            className="flex items-center gap-1.5 rounded-xl border border-[#FBCFE8]/35 bg-[#32242B]/90 hover:bg-[#3D2C34] hover:border-[#F472B6]/55 px-3 py-1.5 text-xs font-medium text-[#FBCFE8] transition-colors"
            title="Change your course for the class timetable"
          >
            <GraduationCap className="h-3.5 w-3.5 text-pink-300" />
            <span>{user.course || 'Select Course'}</span>
          </button>

          {/* View Switcher */}
          <div className="flex items-center rounded-xl border border-[#FBCFE8]/25 bg-[#21181C]/90 backdrop-blur-md p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('daily')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1 font-semibold transition-all ${
                viewMode === 'daily'
                  ? 'bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] text-[#171114] shadow-md shadow-[#F472B6]/20'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <LayoutList className="h-3.5 w-3.5" />
              Daily
            </button>
            <button
              type="button"
              onClick={() => {
                setWeekStartIso(getMondayOfWeek(selectedDate));
                setViewMode('weekly');
              }}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1 font-semibold transition-all ${
                viewMode === 'weekly'
                  ? 'bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] text-[#171114] shadow-md shadow-[#F472B6]/20'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              Weekly
            </button>
          </div>

          {plan && (
            <button
              type="button"
              onClick={() => setShowDeletePlanModal(true)}
              className="flex items-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-950/45 hover:bg-rose-950/70 text-rose-200 px-3 py-1.5 text-xs font-semibold transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Delete Plan</span>
            </button>
          )}
        </div>
      </header>

      <div className="max-w-6xl mx-auto w-full p-4 sm:p-6 space-y-5">
        {error && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-400/45 bg-rose-950/55 p-3.5 text-xs text-rose-200">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="h-4 w-4 text-rose-300 shrink-0" />
              <span>{error}</span>
            </div>
            <button onClick={() => setError(null)} className="text-rose-300 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {notice && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-pink-300/35 bg-pink-500/15 p-3.5 text-xs text-pink-100">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-pink-200 shrink-0" />
              <span>{notice}</span>
            </div>
            <button onClick={() => setNotice(null)} className="text-pink-200 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {loading ? (
          <div className="py-20 text-center text-xs text-slate-400">
            Loading your saved study calendar and class timetable...
          </div>
        ) : (
          <>
            {/* Empty Plan Banner (still lets students see timetable in Daily view if course is set) */}
            {!plan && (
              <div className="rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/90 backdrop-blur-xl p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-lg">
                <div className="flex items-start gap-3">
                  <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-[#FF6B6B]/25 to-[#F472B6]/25 border border-[#FBCFE8]/30 flex items-center justify-center text-pink-200 shrink-0">
                    <Sparkles className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-white">
                      Ask CampusGenie in chat to create your study plan
                    </h3>
                    <p className="text-xs text-slate-300">
                      Share your subjects, exam date, free hours per day, and weak subjects — we&apos;ll place your study blocks strictly into your free time.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => onStartPlanInChat('Help me create a study plan for my upcoming exams')}
                  className="rounded-xl bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] hover:from-[#FF8080] hover:to-[#F9A8D4] text-[#171114] px-4 py-2 text-xs font-semibold shrink-0 transition-all shadow-md shadow-[#F472B6]/20"
                >
                  Open Chat
                </button>
              </div>
            )}

            {/* ==================== DAILY VIEW ==================== */}
            {viewMode === 'daily' && (
              <div className="space-y-4">
                {/* Date Controls + Add Study Block */}
                <div className="rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/90 backdrop-blur-xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={goPrevDay}
                      className="rounded-lg border border-[#FBCFE8]/25 bg-[#171114]/70 px-2.5 py-1.5 text-xs font-medium text-slate-100 hover:bg-[#2A1F24] hover:border-[#F472B6]/50 flex items-center gap-1"
                      aria-label="Previous day"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      <span className="hidden sm:inline">Previous day</span>
                    </button>
                    <button
                      type="button"
                      onClick={goToday}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all ${
                        selectedDate === todayIso
                          ? 'border-[#F9A8D4]/50 bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] text-[#171114] shadow-sm shadow-[#F472B6]/20'
                          : 'border-[#FBCFE8]/25 bg-[#171114]/70 text-slate-100 hover:bg-[#2A1F24] hover:border-[#F472B6]/50'
                      }`}
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={goNextDay}
                      className="rounded-lg border border-[#FBCFE8]/25 bg-[#171114]/70 px-2.5 py-1.5 text-xs font-medium text-slate-100 hover:bg-[#2A1F24] hover:border-[#F472B6]/50 flex items-center gap-1"
                      aria-label="Next day"
                    >
                      <span className="hidden sm:inline">Next day</span>
                      <ChevronRight className="h-4 w-4" />
                    </button>
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => {
                        if (e.target.value) {
                          setSelectedDate(e.target.value);
                          setWeekStartIso(getMondayOfWeek(e.target.value));
                        }
                      }}
                      className="rounded-lg border border-[#FBCFE8]/25 bg-[#171114]/80 px-2.5 py-1.5 text-xs text-slate-100 focus:border-[#F472B6] focus:outline-none"
                      aria-label="Pick date"
                    />
                  </div>

                  {plan && (
                    <button
                      type="button"
                      onClick={() => openAddSession()}
                      className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] hover:from-[#FF8080] hover:to-[#F9A8D4] px-3.5 py-2 text-xs font-semibold text-[#171114] shadow-md shadow-[#F472B6]/20 transition-all"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Study Block
                    </button>
                  )}
                </div>

                {/* Selected Date Heading & Totals */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                  <div className="lg:col-span-5 rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/90 backdrop-blur-xl p-4 flex flex-col justify-center">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-bold text-white">
                        {formatReadableDate(selectedDate)}
                      </h3>
                      {selectedDate === todayIso && (
                        <span className="rounded bg-gradient-to-r from-[#FF6B6B]/30 to-[#F472B6]/30 text-[#FBF4F7] border border-[#F9A8D4]/45 px-1.5 py-0.5 text-[10px] font-semibold">
                          Today
                        </span>
                      )}
                      {isSelectedWeekend && (
                        <span className="rounded bg-pink-500/15 text-pink-200 border border-pink-300/35 px-1.5 py-0.5 text-[10px] font-semibold">
                          Weekend — no classes
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-300 mt-1">
                      {timetable
                        ? `${timetable.label} • 6:00 AM – 11:00 PM`
                        : user.course
                        ? `${user.course} (no timetable matched uploaded document) • 6:00 AM – 11:00 PM`
                        : 'Select your course to show college classes • 6:00 AM – 11:00 PM'}
                    </p>
                  </div>

                  {/* Totals Strip: Class, Study, Free hours */}
                  <div className="lg:col-span-7 grid grid-cols-3 gap-3">
                    <div className="rounded-2xl border border-[#FBCFE8]/35 bg-[#32242B]/90 backdrop-blur-xl p-3.5">
                      <div className="text-[11px] font-medium text-[#FBCFE8]">Class hours</div>
                      <div className="text-lg sm:text-xl font-bold text-white mt-0.5">
                        {formatHoursDecimal(dailyTotals.classMins)} <span className="text-xs font-normal text-[#FBCFE8]">hrs</span>
                      </div>
                    </div>
                    <div className="rounded-2xl border border-[#F9A8D4]/50 bg-gradient-to-br from-[#FF6B6B]/22 to-[#F472B6]/22 backdrop-blur-xl p-3.5">
                      <div className="text-[11px] font-medium text-pink-200">Study hours</div>
                      <div className="text-lg sm:text-xl font-bold text-white mt-0.5 flex items-baseline gap-1.5 flex-wrap">
                        <span>
                          {formatHoursDecimal(dailyTotals.studyMins)} <span className="text-xs font-normal text-pink-200">hrs</span>
                        </span>
                        {dailyTotals.studyCount > 0 && (
                          <span className="text-[10px] font-normal text-[#FBCFE8]">
                            ({dailyTotals.doneCount}/{dailyTotals.studyCount} done)
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-dashed border-[#FBCFE8]/30 bg-[#1B1417]/85 backdrop-blur-xl p-3.5">
                      <div className="text-[11px] font-medium text-[#E6D6DD]">Free hours</div>
                      <div className="text-lg sm:text-xl font-bold text-white mt-0.5">
                        {formatHoursDecimal(dailyTotals.freeMins)} <span className="text-xs font-normal text-[#E6D6DD]">hrs</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Colour Legend */}
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-200 px-1">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded bg-[#3B2832] border border-[#FBCFE8]/70" />
                    College Class
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] border border-[#FBCFE8]/50" />
                    Study Block
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded bg-[#1B1417] border border-dashed border-[#FBCFE8]/60" />
                    Free
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-slate-300">
                    <CheckCircle2 className="h-3.5 w-3.5 text-pink-200" />
                    Completed
                  </span>
                </div>

                {/* Hour-by-Hour Timeline (6 AM to 11 PM) */}
                <div className="rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/90 backdrop-blur-xl overflow-hidden shadow-2xl shadow-black/25">
                  <div className="p-3 sm:p-5 overflow-x-auto">
                    <div className="relative min-w-[300px]" style={{ height: TIMELINE_HEIGHT + 16 }}>
                      {/* Hour gridlines & labels */}
                      {HOURS.map((hour, idx) => (
                        <div
                          key={hour}
                          className="absolute left-0 right-0 flex items-start pointer-events-none"
                          style={{ top: idx * HOUR_PX }}
                        >
                          <div className="w-14 sm:w-16 pr-2 text-right text-[11px] font-mono text-slate-300/80 -mt-2 shrink-0">
                            {formatHourTick(hour)}
                          </div>
                          <div className="flex-1 border-t border-[#FBCFE8]/12" />
                        </div>
                      ))}
                      {/* Bottom 11 PM line */}
                      <div
                        className="absolute left-0 right-0 flex items-start pointer-events-none"
                        style={{ top: HOURS.length * HOUR_PX }}
                      >
                        <div className="w-14 sm:w-16 pr-2 text-right text-[11px] font-mono text-slate-300/80 -mt-2 shrink-0">
                          11 PM
                        </div>
                        <div className="flex-1 border-t border-[#FBCFE8]/12" />
                      </div>

                      {/* Positioned Blocks */}
                      <div className="absolute top-0 bottom-4 left-14 sm:left-16 right-0">
                        {timelineBlocks.map((block) => {
                          const topPx = ((block.startMinutes - DAY_START) / 60) * HOUR_PX;
                          const heightPx = Math.max(
                            ((block.endMinutes - block.startMinutes) / 60) * HOUR_PX,
                            28
                          );
                          const isCompact = heightPx < 54;

                          if (block.kind === 'class') {
                            return (
                              <div
                                key={block.id}
                                style={{ top: topPx + 2, height: heightPx - 4 }}
                                className="absolute left-1 right-1 rounded-xl border border-[#FBCFE8]/50 bg-[#3B2832]/90 px-3 py-1.5 flex flex-col justify-center overflow-hidden shadow-sm"
                              >
                                <div className="flex items-center justify-between gap-2 min-w-0">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <GraduationCap className="h-3.5 w-3.5 text-pink-200 shrink-0" />
                                    <span className="text-xs font-bold text-[#FBF4F7] truncate">
                                      {block.subject}
                                    </span>
                                    <span className="hidden sm:inline rounded bg-[#FBCFE8]/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-[#FBCFE8]">
                                      Class
                                    </span>
                                  </div>
                                  <span className="text-[10px] font-mono text-[#FBCFE8] shrink-0">
                                    {block.startTime} – {block.endTime} ({formatDuration(block.durationMinutes)})
                                  </span>
                                </div>
                              </div>
                            );
                          }

                          if (block.kind === 'study') {
                            return (
                              <div
                                key={block.id}
                                style={{ top: topPx + 2, height: heightPx - 4 }}
                                className={`absolute left-1 right-1 rounded-xl border px-3 py-1.5 flex flex-col justify-between overflow-hidden shadow-md transition-colors ${
                                  block.completed
                                    ? 'border-[#FBCFE8]/55 bg-[#FBCFE8]/15 backdrop-blur-md'
                                    : block.isWeakSubject
                                    ? 'border-[#FF6B6B]/85 bg-gradient-to-r from-[#FF6B6B]/32 to-[#F472B6]/30 backdrop-blur-md'
                                    : 'border-[#F472B6]/70 bg-gradient-to-r from-[#FF6B6B]/28 to-[#F472B6]/28 backdrop-blur-md'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2 min-w-0">
                                  <div className="flex items-start gap-2 min-w-0">
                                    <button
                                      type="button"
                                      disabled={togglingSessionId === block.id}
                                      onClick={() => handleToggleCompleted(block.session)}
                                      className={`mt-0.5 shrink-0 transition-colors ${
                                        block.completed
                                          ? 'text-pink-200 hover:text-white'
                                          : 'text-pink-200 hover:text-white'
                                      }`}
                                      title={block.completed ? 'Mark as not done' : 'Mark as done'}
                                      aria-label={block.completed ? `Undo ${block.subject}` : `Mark ${block.subject} done`}
                                    >
                                      {block.completed ? (
                                        <CheckCircle2 className="h-4 w-4" />
                                      ) : (
                                        <Circle className="h-4 w-4" />
                                      )}
                                    </button>
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span
                                          className={`text-xs font-bold truncate ${
                                            block.completed ? 'line-through text-[#FBCFE8]' : 'text-white'
                                          }`}
                                        >
                                          {block.subject}
                                        </span>
                                        {block.isWeakSubject && (
                                          <Star className="h-3 w-3 text-[#FF6B6B] fill-[#FF6B6B] shrink-0" />
                                        )}
                                        {block.completed && (
                                          <span className="rounded bg-pink-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-pink-200">
                                            Done
                                          </span>
                                        )}
                                      </div>
                                      {!isCompact && (
                                        <p className="text-[11px] text-[#FBCFE8]/90 truncate mt-0.5">
                                          {block.topic}
                                        </p>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => openEditSession(block.session)}
                                      className="rounded p-1 text-[#FBCFE8] hover:bg-[#171114]/45 hover:text-white"
                                      title="Edit study block"
                                      aria-label={`Edit ${block.subject}`}
                                    >
                                      <Edit2 className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setSessionToDelete(block.session)}
                                      className="rounded p-1 text-[#FBCFE8] hover:bg-rose-950/70 hover:text-rose-200"
                                      title="Delete study block"
                                      aria-label={`Delete ${block.subject}`}
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>

                                {!isCompact && (
                                  <div className="flex items-center gap-2 text-[10px] font-mono text-[#FBCFE8]/90">
                                    <Clock className="h-3 w-3 shrink-0" />
                                    <span>
                                      {block.startTime} – {block.endTime} • {formatDuration(block.durationMinutes)}
                                    </span>
                                  </div>
                                )}
                              </div>
                            );
                          }

                          // Free block (clickable to add study block at this time)
                          return (
                            <button
                              key={block.id}
                              type="button"
                              onClick={() =>
                                plan
                                  ? openAddSession(block.startMinutes, block.durationMinutes)
                                  : onStartPlanInChat('Help me create a study plan for my upcoming exams')
                              }
                              style={{ top: topPx + 2, height: heightPx - 4 }}
                              className="group absolute left-1 right-1 rounded-xl border border-dashed border-[#FBCFE8]/30 bg-[#1B1417]/75 hover:bg-[#2A1F24]/85 hover:border-[#F472B6]/55 px-3 py-1 flex items-center justify-between text-left transition-colors overflow-hidden"
                            >
                              <span className="text-[11px] font-semibold text-[#E6D6DD] group-hover:text-white truncate">
                                Free{' '}
                                <span className="font-normal text-[#C6AAB6]">
                                  • {block.startTime} – {block.endTime} ({formatDuration(block.durationMinutes)})
                                </span>
                              </span>
                              {plan && (
                                <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-medium text-pink-200 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                                  <Plus className="h-3 w-3" /> Add block
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ==================== WEEKLY VIEW ==================== */}
            {viewMode === 'weekly' && (
              <div className="space-y-5">
                {/* Week navigation */}
                <div className="rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/90 backdrop-blur-xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setWeekStartIso((w) => addDaysIso(w, -7))}
                    className="rounded-lg border border-[#FBCFE8]/25 bg-[#171114]/70 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-[#2A1F24] hover:border-[#F472B6]/50 flex items-center gap-1"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Previous week
                  </button>

                  <div className="flex items-center gap-2.5">
                    <span className="text-sm font-bold text-white">
                      {formatShortDate(weekDates[0])} – {formatShortDate(weekDates[6])}
                    </span>
                    <button
                      type="button"
                      onClick={() => setWeekStartIso(getMondayOfWeek(todayIso))}
                      className="rounded-md border border-[#FBCFE8]/30 bg-[#2A1F24] hover:border-[#F472B6]/60 px-2 py-0.5 text-[10px] font-semibold text-[#FBCFE8]"
                    >
                      This Week
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setWeekStartIso((w) => addDaysIso(w, 7))}
                    className="rounded-lg border border-[#FBCFE8]/25 bg-[#171114]/70 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-[#2A1F24] hover:border-[#F472B6]/50 flex items-center gap-1"
                  >
                    Next week
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                {/* Monday – Sunday Day Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5">
                  {weekDates.map((iso, idx) => {
                    const entry = dayMap.get(iso);
                    const sessions = entry?.sessions || [];
                    const classes = getClassesForDate(iso);
                    const studyMins = sessions.reduce((s, x) => s + (Number(x.durationMinutes) || 0), 0);
                    const classMins = classes.reduce((s, c) => s + c.durationMinutes, 0);
                    const isToday = iso === todayIso;
                    const isWeekend = idx >= 5;

                    return (
                      <button
                        key={iso}
                        type="button"
                        onClick={() => {
                          setSelectedDate(iso);
                          setViewMode('daily');
                        }}
                        className={`rounded-2xl border p-3 text-left flex flex-col justify-between gap-2.5 transition-all backdrop-blur-xl hover:border-[#F472B6]/70 hover:bg-[#2A1F24] min-h-[140px] ${
                          isToday
                            ? 'border-[#F472B6]/75 bg-gradient-to-br from-[#FF6B6B]/22 to-[#F472B6]/18 shadow-lg shadow-[#F472B6]/15'
                            : 'border-[#FBCFE8]/25 bg-[#21181C]/90'
                        }`}
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                              {WEEKDAYS_SHORT_MON_SUN[idx]}
                            </span>
                            {isToday && (
                              <span className="h-2 w-2 rounded-full bg-pink-300" title="Today" />
                            )}
                          </div>
                          <div className="text-sm font-bold text-white">{formatShortDate(iso)}</div>
                          <div className="text-[10px] text-slate-400 flex items-center gap-1.5 flex-wrap">
                            <span className="text-pink-200 font-semibold">
                              {formatHoursDecimal(studyMins)}h study
                            </span>
                            {!isWeekend && classMins > 0 && (
                              <span className="text-[#FBCFE8]/85">• {formatHoursDecimal(classMins)}h class</span>
                            )}
                            {isWeekend && <span className="text-[#FFB4B4]/85">• No classes</span>}
                          </div>
                        </div>

                        <div className="space-y-1">
                          {sessions.length === 0 ? (
                            <div className="text-[10px] text-slate-500 italic">No study blocks</div>
                          ) : (
                            sessions.map((sess) => (
                              <div
                                key={sess.id}
                                className={`rounded-lg px-2 py-1 text-[10px] flex items-center justify-between gap-1 border ${
                                  sess.completed
                                    ? 'border-[#FBCFE8]/35 bg-[#FBCFE8]/10 text-[#FBCFE8] line-through'
                                    : sess.isWeakSubject
                                    ? 'border-[#FF6B6B]/45 bg-[#FF6B6B]/15 text-[#FFB4B4]'
                                    : 'border-[#F472B6]/40 bg-[#F472B6]/15 text-pink-100'
                                }`}
                              >
                                <span className="truncate font-medium">{sess.subject}</span>
                                <span className="font-mono shrink-0 opacity-90">
                                  {formatHoursDecimal(sess.durationMinutes)}h
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Weekly Subject Summary Table */}
                <div className="rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/90 backdrop-blur-xl overflow-hidden shadow-2xl shadow-black/25">
                  <div className="px-5 py-3.5 border-b border-[#FBCFE8]/18 flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <BookOpen className="h-4 w-4 text-pink-300" />
                      Weekly Study Hours Summary
                    </h3>
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#FFB4B4]">
                      <Star className="h-3 w-3 fill-[#FF6B6B] text-[#FF6B6B]" />
                      Weak subjects highlighted
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse min-w-[640px]">
                      <thead>
                        <tr className="border-b border-[#FBCFE8]/18 bg-[#171114]/60 text-slate-300 uppercase text-[10px] tracking-wider">
                          <th className="py-3 px-4 font-semibold">Subject</th>
                          {WEEKDAYS_MON_SUN.map((day, idx) => (
                            <th key={day} className="py-3 px-2.5 text-center font-semibold">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedDate(weekDates[idx]);
                                  setViewMode('daily');
                                }}
                                className="hover:text-pink-200 transition-colors"
                              >
                                {WEEKDAYS_SHORT_MON_SUN[idx]}
                              </button>
                            </th>
                          ))}
                          <th className="py-3 px-4 text-right font-semibold text-white">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#FBCFE8]/12">
                        {weeklySummary.rows.length === 0 ? (
                          <tr>
                            <td colSpan={9} className="py-8 text-center text-slate-500">
                              No study hours scheduled for this week yet.
                            </td>
                          </tr>
                        ) : (
                          weeklySummary.rows.map((row) => (
                            <tr
                              key={row.subject}
                              className={row.isWeak ? 'bg-[#FF6B6B]/10' : 'hover:bg-[#2A1F24]/70'}
                            >
                              <td className="py-3 px-4 font-semibold text-white whitespace-nowrap">
                                <div className="flex items-center gap-1.5">
                                  {row.isWeak && (
                                    <Star className="h-3.5 w-3.5 text-[#FF6B6B] fill-[#FF6B6B] shrink-0" />
                                  )}
                                  <span className={row.isWeak ? 'text-[#FFB4B4]' : 'text-slate-100'}>
                                    {row.subject}
                                  </span>
                                  {row.isWeak && (
                                    <span className="rounded bg-[#FF6B6B]/18 border border-[#FF6B6B]/45 px-1.5 py-0.5 text-[9px] font-semibold text-[#FFB4B4]">
                                      Weak
                                    </span>
                                  )}
                                </div>
                              </td>
                              {row.dayMins.map((mins, idx) => (
                                <td
                                  key={idx}
                                  className={`py-3 px-2.5 text-center font-mono ${
                                    mins > 0
                                      ? row.isWeak
                                        ? 'text-[#FFB4B4] font-semibold'
                                        : 'text-pink-200 font-semibold'
                                      : 'text-slate-600'
                                  }`}
                                >
                                  {mins > 0 ? `${formatHoursDecimal(mins)}h` : '—'}
                                </td>
                              ))}
                              <td className="py-3 px-4 text-right font-mono font-bold text-white">
                                {formatHoursDecimal(row.totalMins)}h
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                      {weeklySummary.rows.length > 0 && (
                        <tfoot>
                          <tr className="border-t border-[#FBCFE8]/25 bg-[#171114]/75 font-bold text-white">
                            <td className="py-3 px-4">Daily Total</td>
                            {weeklySummary.dayTotalsMins.map((mins, idx) => (
                              <td key={idx} className="py-3 px-2.5 text-center font-mono text-pink-200">
                                {mins > 0 ? `${formatHoursDecimal(mins)}h` : '0h'}
                              </td>
                            ))}
                            <td className="py-3 px-4 text-right font-mono text-[#FBCFE8]">
                              {formatHoursDecimal(weeklySummary.grandTotalMins)}h
                            </td>
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Course Selection Modal (asked once, persisted in Atlas user profile) */}
      {showCourseModal && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#171114]/80 backdrop-blur-sm animate-fadeIn"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/95 backdrop-blur-2xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#FBCFE8]/18 bg-[#171114]/50 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-pink-500/15 border border-[#FBCFE8]/25 text-pink-200">
                  <GraduationCap className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-semibold text-white text-base">Select Your Course</h3>
                  <p className="text-[11px] text-slate-400">
                    Saved once to show your exact class timetable
                  </p>
                </div>
              </div>
              {user.course && (
                <button
                  type="button"
                  onClick={() => setShowCourseModal(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-[#2A1F24]"
                >
                  <X className="h-5 w-5" />
                </button>
              )}
            </div>

            <form onSubmit={handleSaveCourse} className="p-6 space-y-4 text-xs">
              {courseOptions.length > 0 && (
                <div className="space-y-2">
                  <label className="text-slate-300 font-medium block">
                    Courses from uploaded timetable
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {courseOptions.map((opt) => {
                      const active =
                        selectedCourseInput.trim().toLowerCase() === opt.course.toLowerCase();
                      return (
                        <button
                          key={opt.course}
                          type="button"
                          onClick={() => setSelectedCourseInput(opt.course)}
                          className={`rounded-xl border px-3 py-2 text-left transition-all ${
                            active
                              ? 'border-[#F472B6] bg-gradient-to-r from-[#FF6B6B]/20 to-[#F472B6]/20 text-white font-semibold'
                              : 'border-[#FBCFE8]/20 bg-[#171114]/80 text-slate-300 hover:border-[#F472B6]/50'
                          }`}
                        >
                          <div className="truncate">{opt.course}</div>
                          <div className="text-[10px] text-slate-400 truncate">{opt.label}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-slate-300 font-medium">Course name</label>
                <input
                  type="text"
                  value={selectedCourseInput}
                  onChange={(e) => setSelectedCourseInput(e.target.value)}
                  placeholder="e.g. B.Tech CSE, BCA, BBA"
                  required
                  className="w-full rounded-xl border border-[#FBCFE8]/25 bg-[#171114]/80 px-3.5 py-2 text-white placeholder-slate-500 focus:border-[#F472B6] focus:outline-none"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                {user.course && (
                  <button
                    type="button"
                    onClick={() => setShowCourseModal(false)}
                    className="rounded-xl border border-[#FBCFE8]/25 bg-[#2A1F24] px-4 py-2 text-xs text-slate-200 hover:text-white"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  disabled={savingCourse || !selectedCourseInput.trim()}
                  className="rounded-xl bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] hover:from-[#FF8080] hover:to-[#F9A8D4] px-4 py-2 text-xs font-bold text-[#171114] shadow-md shadow-[#F472B6]/20 disabled:opacity-50"
                >
                  {savingCourse ? 'Saving...' : 'Save Course'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Study Block Modal (with live non-overlap validation) */}
      {isSessionModalOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#171114]/80 backdrop-blur-sm animate-fadeIn"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingDay) setIsSessionModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/95 backdrop-blur-2xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#FBCFE8]/18 bg-[#171114]/50 px-6 py-4">
              <div>
                <h3 className="font-semibold text-white text-base">
                  {editingSessionId ? 'Edit Study Block' : 'Add Study Block'}
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {formatReadableDate(selectedDate)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => !savingDay && setIsSessionModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-[#2A1F24]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSessionForm} className="p-6 space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className="text-slate-300 font-medium">Subject</label>
                <input
                  type="text"
                  value={sessionForm.subject}
                  onChange={(e) => setSessionForm({ ...sessionForm, subject: e.target.value })}
                  placeholder="e.g. DBMS"
                  required
                  className="w-full rounded-xl border border-[#FBCFE8]/25 bg-[#171114]/80 px-3.5 py-2 text-white placeholder-slate-500 focus:border-[#F472B6] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-slate-300 font-medium">Topic</label>
                <input
                  type="text"
                  value={sessionForm.topic}
                  onChange={(e) => setSessionForm({ ...sessionForm, topic: e.target.value })}
                  placeholder="e.g. Normalization & SQL Joins"
                  required
                  className="w-full rounded-xl border border-[#FBCFE8]/25 bg-[#171114]/80 px-3.5 py-2 text-white placeholder-slate-500 focus:border-[#F472B6] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-slate-300 font-medium">Start Time</label>
                  <input
                    type="time"
                    min="06:00"
                    max="22:45"
                    value={sessionForm.startTime24}
                    onChange={(e) => setSessionForm({ ...sessionForm, startTime24: e.target.value })}
                    required
                    className="w-full rounded-xl border border-[#FBCFE8]/25 bg-[#171114]/80 px-3.5 py-2 text-white focus:border-[#F472B6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-slate-300 font-medium">Duration (minutes)</label>
                  <input
                    type="number"
                    min={15}
                    max={720}
                    step={15}
                    value={sessionForm.durationMinutes}
                    onChange={(e) =>
                      setSessionForm({ ...sessionForm, durationMinutes: e.target.value })
                    }
                    required
                    className="w-full rounded-xl border border-[#FBCFE8]/25 bg-[#171114]/80 px-3.5 py-2 text-white focus:border-[#F472B6] focus:outline-none"
                  />
                </div>
              </div>

              {liveFormValidation.endText && (
                <div
                  className={`rounded-xl border px-3 py-2 text-[11px] flex items-center gap-2 ${
                    liveFormValidation.valid
                      ? 'border-pink-300/35 bg-pink-500/15 text-pink-200'
                      : 'border-rose-400/45 bg-rose-950/55 text-rose-200'
                  }`}
                >
                  {liveFormValidation.valid ? (
                    <>
                      <Check className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Free slot available: ends at <strong>{liveFormValidation.endText}</strong>
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-300" />
                      <span>{liveFormValidation.error}</span>
                    </>
                  )}
                </div>
              )}

              {formError && (
                <div className="rounded-xl border border-rose-400/45 bg-rose-950/55 px-3 py-2 text-[11px] text-rose-200">
                  {formError}
                </div>
              )}

              <label className="flex items-center gap-2 text-slate-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={sessionForm.isWeakSubject}
                  onChange={(e) =>
                    setSessionForm({ ...sessionForm, isWeakSubject: e.target.checked })
                  }
                  className="rounded border-[#FBCFE8]/30 bg-[#171114]/80 accent-[#FF6B6B]"
                />
                <span>Weak / priority subject</span>
              </label>

              <div className="pt-3 border-t border-[#FBCFE8]/18 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsSessionModalOpen(false)}
                  disabled={savingDay}
                  className="rounded-xl border border-[#FBCFE8]/25 bg-[#2A1F24] px-4 py-2 text-xs font-medium text-slate-200 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingDay || !liveFormValidation.valid}
                  className="rounded-xl bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] hover:from-[#FF8080] hover:to-[#F9A8D4] px-4 py-2 text-xs font-semibold text-[#171114] shadow-md shadow-[#F472B6]/20 disabled:opacity-50"
                >
                  {savingDay ? 'Saving...' : editingSessionId ? 'Save Changes' : 'Add Block'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Single Study Block Confirmation */}
      {sessionToDelete && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#171114]/80 backdrop-blur-sm animate-fadeIn"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingDay) setSessionToDelete(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/95 backdrop-blur-2xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#FBCFE8]/18 bg-[#171114]/50 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-rose-500/20 text-rose-300">
                  <Trash2 className="h-5 w-5" />
                </div>
                <h3 className="font-semibold text-white text-base">Delete Study Block</h3>
              </div>
              <button
                type="button"
                onClick={() => !savingDay && setSessionToDelete(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-[#2A1F24]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 text-sm text-slate-300 space-y-2">
              <p>
                Remove <span className="font-semibold text-white">{sessionToDelete.subject}</span>{' '}
                ({sessionToDelete.topic}) from{' '}
                <span className="font-semibold text-white">{formatReadableDate(selectedDate)}</span>?
              </p>
              <p className="text-xs text-slate-400">Other days will not be changed.</p>
            </div>
            <div className="border-t border-[#FBCFE8]/18 bg-[#171114]/60 px-6 py-3.5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setSessionToDelete(null)}
                disabled={savingDay}
                className="rounded-xl border border-[#FBCFE8]/25 bg-[#2A1F24] px-4 py-2 text-xs font-medium text-slate-200 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteSession}
                disabled={savingDay}
                className="rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
              >
                {savingDay ? 'Removing...' : 'Delete Block'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Entire Plan Confirmation */}
      {showDeletePlanModal && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#171114]/80 backdrop-blur-sm animate-fadeIn"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deletingPlan) setShowDeletePlanModal(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/95 backdrop-blur-2xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#FBCFE8]/18 bg-[#171114]/50 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-rose-500/20 text-rose-300">
                  <Trash2 className="h-5 w-5" />
                </div>
                <h3 className="font-semibold text-white text-base">Delete Study Plan</h3>
              </div>
              <button
                type="button"
                onClick={() => !deletingPlan && setShowDeletePlanModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-[#2A1F24]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 text-sm text-slate-300 space-y-2">
              <p>
                Delete your entire saved study plan{' '}
                <span className="font-semibold text-white">{plan?.planTitle}</span> from MongoDB Atlas?
              </p>
              <p className="text-xs text-slate-400">This cannot be undone.</p>
            </div>
            <div className="border-t border-[#FBCFE8]/18 bg-[#171114]/60 px-6 py-3.5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowDeletePlanModal(false)}
                disabled={deletingPlan}
                className="rounded-xl border border-[#FBCFE8]/25 bg-[#2A1F24] px-4 py-2 text-xs font-medium text-slate-200 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeletePlan}
                disabled={deletingPlan}
                className="flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {deletingPlan ? 'Deleting...' : 'Delete Plan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
