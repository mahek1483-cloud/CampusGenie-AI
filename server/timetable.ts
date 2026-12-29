export interface TimetablePeriod {
  subject: string;
  startTime: string;
  endTime: string;
  startMinutes: number;
  endMinutes: number;
  durationMinutes: number;
}

export interface CourseTimetable {
  course: string;
  label: string;
  days: Record<string, TimetablePeriod[]>;
}

export interface TimeInterval {
  startMinutes: number;
  endMinutes: number;
}

export const DAY_START_MINUTES = 6 * 60; // 6:00 AM
export const DAY_END_MINUTES = 23 * 60; // 11:00 PM

const WEEKDAYS_MON_SUN = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

const WEEKDAYS_SUN_SAT = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

/**
 * Stitch overlapping text chunks back into one continuous string
 * so timetable lines split across RAG chunk boundaries are preserved cleanly.
 */
export function stitchDocumentChunks(chunks: Array<{ chunkIndex: number; text: string }>): string {
  const sorted = [...chunks].sort((a, b) => a.chunkIndex - b.chunkIndex);
  let combined = '';
  for (const chunk of sorted) {
    const text = (chunk.text || '').trim();
    if (!text) continue;
    if (!combined) {
      combined = text;
      continue;
    }

    // Look for largest suffix of `combined` that matches a prefix of `text`
    const maxOverlap = Math.min(260, combined.length, text.length);
    let overlapLen = 0;
    for (let len = maxOverlap; len >= 12; len--) {
      if (combined.slice(-len) === text.slice(0, len)) {
        overlapLen = len;
        break;
      }
    }

    if (overlapLen > 0) {
      combined += text.slice(overlapLen);
    } else {
      combined += '\n' + text;
    }
  }
  return combined;
}

export function formatMinutesTo12h(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, Math.round(totalMinutes)));
  const h24 = Math.floor(clamped / 60);
  const mins = clamped % 60;
  const period = h24 >= 12 && h24 < 24 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(mins).padStart(2, '0')} ${period}`;
}

export function parseTimeToMinutes(raw: string): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const s = raw.trim().toUpperCase().replace(/\./g, ':');

  // Matches "05:00 PM", "5:30AM", "5 PM", "17:00", "9:15"
  const m = s.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/);
  if (!m) return null;
  let hours = Number(m[1]);
  const minutes = m[2] ? Number(m[2]) : 0;
  const ampm = m[3];

  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || minutes < 0 || minutes > 59) {
    return null;
  }

  if (ampm) {
    if (hours < 1 || hours > 12) return null;
    if (ampm === 'AM' && hours === 12) hours = 0;
    if (ampm === 'PM' && hours !== 12) hours += 12;
  } else {
    if (hours > 23) return null;
  }

  return hours * 60 + minutes;
}

function parseCollegeClockToken(token: string, prevEndMinutes?: number): number | null {
  const clean = token.trim().toUpperCase();
  const explicit = parseTimeToMinutes(clean);
  if (explicit === null) return null;

  // If AM/PM explicitly provided, keep it
  if (/AM|PM/.test(clean)) return explicit;

  const h = Math.floor(explicit / 60);
  const m = explicit % 60;

  // If already 24h afternoon (13–23)
  if (h >= 13) return explicit;
  // 12:xx is noon (PM)
  if (h === 12) return 12 * 60 + m;

  // College daytime inference: 8–11 are AM unless previous slot already passed noon
  if (h >= 8 && h <= 11) {
    if (prevEndMinutes !== undefined && prevEndMinutes >= 12 * 60 && h + 12 >= Math.floor(prevEndMinutes / 60)) {
      return (h + 12) * 60 + m;
    }
    return h * 60 + m;
  }

  // 1–7 without AM/PM in college timetables means PM
  if (h >= 1 && h <= 7) {
    return (h + 12) * 60 + m;
  }

  return explicit;
}

function parsePeriodSlotsLine(line: string): TimeInterval[] {
  const afterColon = line.includes(':') ? line.slice(line.indexOf(':') + 1) : line;
  const cleaned = afterColon.replace(/\.$/, '').trim();
  const tokens = cleaned.split(',').map((t) => t.trim()).filter(Boolean);
  const intervals: TimeInterval[] = [];
  let prevEnd: number | undefined;

  for (const tok of tokens) {
    const parts = tok.split(/\s*(?:-|–|to)\s*/i);
    if (parts.length !== 2) continue;
    const start = parseCollegeClockToken(parts[0], prevEnd);
    if (start === null) continue;
    let end = parseCollegeClockToken(parts[1], start);
    if (end === null) continue;
    if (end <= start && end + 12 * 60 <= 23 * 60) {
      end += 12 * 60;
    }
    if (end > start) {
      intervals.push({ startMinutes: start, endMinutes: end });
      prevEnd = end;
    }
  }
  return intervals;
}

function normalizeCourseKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\bsemester\s*\d+\b/gi, '')
    .replace(/\bsem\s*\d+\b/gi, '')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Dynamically extracts course timetables from uploaded college documents in MongoDB Atlas.
 */
export function parseTimetablesFromChunks(
  chunks: Array<{ fileName: string; chunkIndex: number; text: string }>
): CourseTimetable[] {
  if (!chunks || chunks.length === 0) return [];

  // Group by fileName and stitch overlapping chunks
  const byFile = new Map<string, Array<{ chunkIndex: number; text: string }>>();
  for (const c of chunks) {
    const list = byFile.get(c.fileName) || [];
    list.push(c);
    byFile.set(c.fileName, list);
  }

  const timetables: CourseTimetable[] = [];

  for (const fileChunks of byFile.values()) {
    const fullText = stitchDocumentChunks(fileChunks);
    const sectionMatch = fullText.match(
      /==\s*CLASS\s+TIMETABLES?\s*==([\s\S]*?)(?=\n==|\s==\s*[A-Z]|$)/i
    );
    if (!sectionMatch) continue;

    let body = sectionMatch[1];
    // Insert line breaks before known day names and course headers if chunks were joined tightly
    body = body
      .replace(/\s+(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s*:/gi, '\n$1:')
      .replace(
        /\s+((?:B\.?\s*Tech|B\.?\s*E\.?|M\.?\s*Tech|BCA|MCA|BBA|MBA|B\.?\s*Com|M\.?\s*Com|B\.?\s*Sc|M\.?\s*Sc|BA|MA)[^\n:]{0,40}Semester\s*\d+)/gi,
        '\n$1'
      );

    const lines = body
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    let slotIntervals: TimeInterval[] = [];
    let currentCourse: CourseTimetable | null = null;

    for (const line of lines) {
      if (/^periods?\s+(in\s+order)?\s*:/i.test(line)) {
        const parsed = parsePeriodSlotsLine(line);
        if (parsed.length > 0) {
          slotIntervals = parsed;
        }
        continue;
      }

      const dayMatch = line.match(/^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s*:\s*(.+)$/i);
      if (dayMatch && currentCourse) {
        const rawDay = dayMatch[1];
        const canonicalDay = rawDay.charAt(0).toUpperCase() + rawDay.slice(1).toLowerCase();
        // Weekends always have no classes
        if (canonicalDay === 'Saturday' || canonicalDay === 'Sunday') {
          currentCourse.days[canonicalDay] = [];
          continue;
        }

        const subjects = dayMatch[2]
          .split(',')
          .map((s) => s.trim().replace(/\.$/, ''))
          .filter(Boolean);

        const periods: TimetablePeriod[] = [];
        for (let i = 0; i < subjects.length; i++) {
          const interval = slotIntervals[i];
          if (!interval) break;
          periods.push({
            subject: subjects[i],
            startTime: formatMinutesTo12h(interval.startMinutes),
            endTime: formatMinutesTo12h(interval.endMinutes),
            startMinutes: interval.startMinutes,
            endMinutes: interval.endMinutes,
            durationMinutes: interval.endMinutes - interval.startMinutes,
          });
        }
        currentCourse.days[canonicalDay] = periods;
        continue;
      }

      // Skip stray header markers
      if (/^==/.test(line)) continue;

      // Otherwise treat as a course timetable heading (e.g., "B.Tech CSE Semester 4", "BCA Semester 2")
      if (line.length <= 60 && !line.includes(':')) {
        if (currentCourse && Object.keys(currentCourse.days).length > 0) {
          timetables.push(currentCourse);
        }
        const shortCourse = line
          .replace(/\s*\(?\s*semester\s*\d+\s*\)?\s*/i, '')
          .replace(/\s*\(?\s*sem\s*\d+\s*\)?\s*/i, '')
          .trim();
        currentCourse = {
          course: shortCourse || line,
          label: line,
          days: {
            Monday: [],
            Tuesday: [],
            Wednesday: [],
            Thursday: [],
            Friday: [],
            Saturday: [],
            Sunday: [],
          },
        };
      }
    }

    if (currentCourse && Object.keys(currentCourse.days).length > 0) {
      timetables.push(currentCourse);
    }
  }

  // Deduplicate by normalized course key
  const seen = new Set<string>();
  return timetables.filter((tt) => {
    const key = normalizeCourseKey(tt.course);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function findCourseTimetable(
  timetables: CourseTimetable[],
  courseQuery?: string
): CourseTimetable | null {
  if (!courseQuery || timetables.length === 0) return null;
  const qNorm = normalizeCourseKey(courseQuery);
  if (!qNorm) return null;

  // 1. Exact normalized match
  const exact = timetables.find((t) => normalizeCourseKey(t.course) === qNorm);
  if (exact) return exact;

  // 2. Partial match (e.g. "CSE" -> "B.Tech CSE", "BSc" -> "B.Sc", "BTech CSE Sem 4" -> "B.Tech CSE")
  const partial = timetables.find((t) => {
    const tNorm = normalizeCourseKey(t.course);
    return tNorm.includes(qNorm) || qNorm.includes(tNorm);
  });
  return partial || null;
}

export function getWeekdayName(isoDate: string): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return 'Monday';
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return WEEKDAYS_SUN_SAT[dt.getUTCDay()];
}

export function getClassesForDate(
  timetable: CourseTimetable | null,
  isoDate: string
): TimetablePeriod[] {
  if (!timetable) return [];
  const weekday = getWeekdayName(isoDate);
  // Weekends always have NO classes
  if (weekday === 'Saturday' || weekday === 'Sunday') return [];
  return timetable.days[weekday] || [];
}

export function intervalsOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number
): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export function computeFreeIntervals(
  busyIntervals: TimeInterval[],
  dayStart: number = DAY_START_MINUTES,
  dayEnd: number = DAY_END_MINUTES
): TimeInterval[] {
  const clamped = busyIntervals
    .map((iv) => ({
      startMinutes: Math.max(dayStart, iv.startMinutes),
      endMinutes: Math.min(dayEnd, iv.endMinutes),
    }))
    .filter((iv) => iv.endMinutes > iv.startMinutes)
    .sort((a, b) => a.startMinutes - b.startMinutes);

  const free: TimeInterval[] = [];
  let cursor = dayStart;
  for (const iv of clamped) {
    if (iv.startMinutes > cursor) {
      free.push({ startMinutes: cursor, endMinutes: iv.startMinutes });
    }
    cursor = Math.max(cursor, iv.endMinutes);
  }
  if (cursor < dayEnd) {
    free.push({ startMinutes: cursor, endMinutes: dayEnd });
  }
  return free;
}

/**
 * Validate that study blocks sit within 6:00 AM - 11:00 PM and do not overlap
 * each other or any college class period on that weekday.
 */
export function validateDayStudyBlocks(
  sessions: Array<{ id?: string; subject: string; startTime: string; durationMinutes: number }>,
  classes: TimetablePeriod[]
): { ok: true } | { ok: false; error: string } {
  const placed: Array<{ subject: string; start: number; end: number }> = [];

  for (const sess of sessions) {
    const start = parseTimeToMinutes(sess.startTime);
    if (start === null) {
      return { ok: false, error: `Invalid start time "${sess.startTime}" for ${sess.subject}.` };
    }
    const dur = Number(sess.durationMinutes);
    if (!Number.isFinite(dur) || dur < 15 || dur > 720) {
      return { ok: false, error: `Duration for ${sess.subject} must be between 15 and 720 minutes.` };
    }
    const end = start + Math.round(dur);

    if (start < DAY_START_MINUTES || end > DAY_END_MINUTES) {
      return {
        ok: false,
        error: `${sess.subject} (${formatMinutesTo12h(start)} – ${formatMinutesTo12h(end)}) must be between 6:00 AM and 11:00 PM.`,
      };
    }

    for (const cls of classes) {
      if (intervalsOverlap(start, end, cls.startMinutes, cls.endMinutes)) {
        return {
          ok: false,
          error: `${sess.subject} (${formatMinutesTo12h(start)} – ${formatMinutesTo12h(end)}) overlaps with class ${cls.subject} (${cls.startTime} – ${cls.endTime}).`,
        };
      }
    }

    for (const prev of placed) {
      if (intervalsOverlap(start, end, prev.start, prev.end)) {
        return {
          ok: false,
          error: `${sess.subject} (${formatMinutesTo12h(start)} – ${formatMinutesTo12h(end)}) overlaps with study block ${prev.subject} (${formatMinutesTo12h(prev.start)} – ${formatMinutesTo12h(prev.end)}).`,
        };
      }
    }

    placed.push({ subject: sess.subject, start, end });
  }

  return { ok: true };
}

/**
 * Deterministically schedules study sessions strictly inside free intervals
 * (between 6 AM and 11 PM, never overlapping classes or each other, capped at maxMinutes).
 */
export function placeStudyBlocksInFreeTime<
  T extends { id: string; subject: string; topic: string; startTime: string; durationMinutes: number; isWeakSubject?: boolean; completed?: boolean }
>(
  sessions: T[],
  classes: TimetablePeriod[],
  maxTotalMinutes: number,
  isWeekend: boolean
): T[] {
  const cap = Math.max(15, Math.round(maxTotalMinutes));
  const classIntervals: TimeInterval[] = classes.map((c) => ({
    startMinutes: c.startMinutes,
    endMinutes: c.endMinutes,
  }));

  // Order candidate free windows so preferred study hours are filled first:
  // Weekdays: evening/late-afternoon (>= 4:30 PM) first, then morning (6–9 AM), then midday gaps
  // Weekends: morning/afternoon (9 AM–9 PM) first, then remaining 6 AM–11 PM
  const allFree = computeFreeIntervals(classIntervals, DAY_START_MINUTES, DAY_END_MINUTES);
  const preferredWindows = isWeekend
    ? [
        ...allFree.filter((w) => w.endMinutes > 9 * 60 && w.startMinutes < 22 * 60).map((w) => ({
          startMinutes: Math.max(w.startMinutes, 9 * 60),
          endMinutes: Math.min(w.endMinutes, 22 * 60),
        })),
        ...allFree,
      ]
    : [
        ...allFree.filter((w) => w.endMinutes > 16 * 60 + 30 && w.startMinutes < 22 * 60 + 30).map((w) => ({
          startMinutes: Math.max(w.startMinutes, 17 * 60),
          endMinutes: Math.min(w.endMinutes, 22 * 60 + 30),
        })),
        ...allFree.filter((w) => w.startMinutes < 9 * 60),
        ...allFree,
      ];

  const busy: TimeInterval[] = [...classIntervals];
  const placed: T[] = [];
  let usedMinutes = 0;

  for (const sess of sessions) {
    if (usedMinutes >= cap) break;
    const remaining = cap - usedMinutes;
    const desiredDur = Math.min(
      Math.max(Math.round(Number(sess.durationMinutes) || 60), 15),
      remaining
    );
    if (desiredDur < 15) break;

    const requestedStart = parseTimeToMinutes(sess.startTime);
    let chosenStart: number | null = null;
    let chosenDur = desiredDur;

    // 1. Try the AI's requested start time if it fits cleanly with no overlap
    if (
      requestedStart !== null &&
      requestedStart >= DAY_START_MINUTES &&
      requestedStart + desiredDur <= DAY_END_MINUTES &&
      busy.every((b) => !intervalsOverlap(requestedStart, requestedStart + desiredDur, b.startMinutes, b.endMinutes))
    ) {
      chosenStart = requestedStart;
    }

    // 2. Otherwise find the first free slot that fits desiredDur inside preferred windows
    if (chosenStart === null) {
      for (const win of preferredWindows) {
        const subFree = computeFreeIntervals(busy, win.startMinutes, win.endMinutes);
        const fit = subFree.find((sf) => sf.endMinutes - sf.startMinutes >= desiredDur);
        if (fit) {
          chosenStart = fit.startMinutes;
          break;
        }
      }
    }

    // 3. Fallback: pick largest remaining free window >= 15 min across the entire 6 AM - 11 PM day
    if (chosenStart === null) {
      const subFree = computeFreeIntervals(busy, DAY_START_MINUTES, DAY_END_MINUTES)
        .filter((sf) => sf.endMinutes - sf.startMinutes >= 15)
        .sort((a, b) => b.endMinutes - b.startMinutes - (a.endMinutes - a.startMinutes));
      if (subFree.length > 0) {
        chosenStart = subFree[0].startMinutes;
        chosenDur = Math.min(desiredDur, subFree[0].endMinutes - subFree[0].startMinutes);
      }
    }

    if (chosenStart === null || chosenDur < 15) continue;

    busy.push({ startMinutes: chosenStart, endMinutes: chosenStart + chosenDur });
    usedMinutes += chosenDur;
    placed.push({
      ...sess,
      startTime: formatMinutesTo12h(chosenStart),
      durationMinutes: chosenDur,
    });
  }

  return placed.sort((a, b) => {
    const am = parseTimeToMinutes(a.startTime) ?? 0;
    const bm = parseTimeToMinutes(b.startTime) ?? 0;
    return am - bm;
  });
}

export { WEEKDAYS_MON_SUN };
