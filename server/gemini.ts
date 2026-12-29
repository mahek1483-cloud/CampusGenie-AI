import { GoogleGenAI } from '@google/genai';
import { getEventsFromDb } from './db.js';
import {
  CourseTimetable,
  getClassesForDate,
  getWeekdayName,
  placeStudyBlocksInFreeTime,
} from './timetable.js';

// Initialize Gemini client exclusively on the server
export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export type CampusMode = 'concierge' | 'tutor' | 'planner' | 'essay' | 'career' | 'wellness';

// Campus events tool declaration for live MongoDB Atlas querying
export const campusEventTools = [
  {
    type: 'function' as const,
    name: 'getEvents',
    description:
      "Fetch live college events from the MongoDB database. Can filter by category (Technical, Cultural, Sports, Career, Academic), search keyword (e.g. 'hackathon', 'ai', 'sports', 'fest', 'debate', 'contest'), or upcomingOnly flag relative to today's date (2026-12-28).",
    parameters: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          description: 'Filter by category: Technical, Cultural, Sports, Career, or Academic',
        },
        search: {
          type: 'string',
          description: 'Keyword search in event title, venue, organizer, or description',
        },
        upcomingOnly: {
          type: 'boolean',
          description: "If true, returns only events occurring on or after today's date (2026-12-28)",
        },
      },
    },
  },
];

export function getSystemInstruction(mode: string = 'concierge'): string {
  return `You are CampusGenie, a friendly, concise university campus assistant.
TODAY'S DATE: Monday, December 28, 2026 (2026-12-28).

CRITICAL INSTRUCTIONS:
1. Make answers simple and short. Answer the question directly in 1 to 3 easy sentences.
2. Answer in the same language the user writes in (e.g., if user writes in Hindi or Hinglish or Spanish, reply in that language).
3. For greetings (e.g., "hi", "hello", "hey", "good morning"), reply warmly and normally in 1 short sentence with no source.
4. If asked about college facts or policies that are not known, say ONLY:
"Sorry, I don't have this information."
Do not invent or guess any dates, fees, or facts.
5. If answering from live events or database data, show only one small line underneath:
Source: Live events database
6. Never include chunk lists, chunk numbers, file names, or suggested questions.
7. You have access to the 'getEvents' tool to query live database events.`;
}

export function getDocumentRagSystemInstruction(contextText: string): string {
  return `You are CampusGenie.
TODAY'S DATE: Monday, December 28, 2026 (2026-12-28).

RETRIEVED COLLEGE DOCUMENT EXCERPTS:
"""
${contextText || '(No relevant document excerpts were retrieved.)'}
"""

CRITICAL INSTRUCTIONS:
1. Write your answer ONLY from the retrieved document excerpts above. Never use outside knowledge.
2. Make answers simple and short. Answer the question directly in 1 to 3 easy sentences.
3. Answer in the same language the user writes in.
4. For greetings (e.g., "hi", "hello", "hey"), reply warmly and normally in 1 short sentence with no source.
5. If the answer is not present in the retrieved document excerpts, say ONLY:
"Sorry, I don't have this information."
Do not guess, do not add advice, and do not invent details.
6. Under each college answer, show ONLY one small line:
Source: <section name>
(where <section name> is the matching section from the document, such as:
Source: COURSES
Source: RULES
Source: FACILITIES
Source: EVENTS 2027
Source: CLASS TIMETABLES
Source: EXAM SCHEDULE 2027
Source: SUBJECTS
Source: FEES)
7. NEVER include chunk lists, chunk numbers, file names, or suggested questions.`;
}

export async function createEmbedding(text: string): Promise<number[]> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Please ensure an API key is selected in the Settings > Secrets panel.'
    );
  }
  const res = await ai.models.embedContent({
    model: 'gemini-embedding-2',
    contents: text,
    config: { outputDimensionality: 768 },
  });
  if (!res.embeddings || !res.embeddings[0] || !res.embeddings[0].values) {
    throw new Error('Failed to generate embedding vector from Gemini.');
  }
  return res.embeddings[0].values;
}

export async function generateConversationTitle(firstPrompt: string): Promise<string> {
  const ai = getGeminiClient();
  if (!ai) {
    return firstPrompt.slice(0, 32) + (firstPrompt.length > 32 ? '...' : '');
  }
  try {
    const res = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: `Generate a concise 3 to 5 word topic title for a student conversation that starts with this message: "${firstPrompt}". Respond with ONLY the title. No quotes, no markdown, no punctuation at the end.`,
      generation_config: { thinking_level: 'minimal' },
      store: false,
    });
    const title = res.output_text?.trim().replace(/^["']|["']$/g, '');
    if (title && title.length > 2 && title.length < 50) {
      return title;
    }
  } catch (err) {
    // Fallback if title generation fails
  }
  return firstPrompt.slice(0, 32) + (firstPrompt.length > 32 ? '...' : '');
}

export interface StudyPlanDaySlot {
  time: string;
  subject: string;
  isWeakSubject: boolean;
  activity: string;
  technique: string;
  durationMinutes: number;
}

export interface StudyPlanDay {
  dayName: string;
  theme: string;
  dailyHours: number;
  slots: StudyPlanDaySlot[];
  dailyTip: string;
}

export interface StructuredStudyPlan {
  planTitle: string;
  course: string;
  totalWeeklyHours: number;
  examCountdownDays?: number;
  strategySummary: string;
  weakSubjectStrategy: string;
  days: StudyPlanDay[];
  topTips: string[];
}

export async function generateStudyPlanJson({
  course,
  subjects,
  examDate,
  examDateLabel,
  todayDateLabel,
  examCountdownDays,
  freeHoursPerDay,
  weakSubjects,
}: {
  course: string;
  subjects: string[];
  examDate: string;
  examDateLabel?: string;
  todayDateLabel?: string;
  examCountdownDays?: number;
  freeHoursPerDay: number;
  weakSubjects: string[];
}): Promise<StructuredStudyPlan> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const displayExamDate = examDateLabel ? `${examDate} (${examDateLabel})` : examDate;
  const countdownLine =
    typeof examCountdownDays === 'number'
      ? `- Exact Days Remaining Until Exam: ${examCountdownDays} days (from ${todayDateLabel || 'today'} to ${displayExamDate})`
      : '';

  const prompt = `Create an optimized, personalized Monday to Sunday weekly study schedule for a college student.
Student Details:
- Course: ${course}
- Enrolled Subjects: ${subjects.join(', ')}
${todayDateLabel ? `- Today's Date: ${todayDateLabel}\n` : ''}- Upcoming Exam Date (DD-MM-YYYY): ${displayExamDate}
${countdownLine}
- Free Study Hours Available Per Day: ${freeHoursPerDay} hours
- Challenging / Weak Subjects (allocate extra reinforcement & active recall): ${
    weakSubjects.length > 0 ? weakSubjects.join(', ') : 'None specified (balance evenly)'
  }

Ensure the output contains an entry for EVERY DAY of the week in chronological order: Monday, Tuesday, Wednesday, Thursday, Friday, Saturday, Sunday.
Distribute the ${freeHoursPerDay} study hours each day into realistic 45-90 minute slots with specified learning techniques (such as Feynman Technique, Active Recall, Past Papers, Spaced Repetition, or Pomodoro).
Prioritize the weak subjects with focused problem-solving sessions early in the study blocks when energy is highest.
${typeof examCountdownDays === 'number' ? `Use the exact countdown of ${examCountdownDays} days remaining until the exam.` : ''}`;

  const studyPlanSchema = {
    type: 'object',
    properties: {
      planTitle: { type: 'string', description: 'Inspiring title for the weekly schedule' },
      course: { type: 'string' },
      totalWeeklyHours: { type: 'number', description: 'Calculated total study hours across 7 days' },
      examCountdownDays: { type: 'number', description: 'Exact days remaining until examDate' },
      strategySummary: { type: 'string', description: '2-3 sentence strategic overview of the week' },
      weakSubjectStrategy: { type: 'string', description: 'Specific tactics for mastering the weak subjects' },
      days: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            dayName: { type: 'string', description: 'Monday, Tuesday, Wednesday, Thursday, Friday, Saturday, or Sunday' },
            theme: { type: 'string', description: 'Daily focus theme' },
            dailyHours: { type: 'number' },
            slots: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  time: { type: 'string', description: 'Suggested time range e.g. 5:00 PM - 6:30 PM' },
                  subject: { type: 'string' },
                  isWeakSubject: { type: 'boolean' },
                  activity: { type: 'string', description: 'Concrete study task to accomplish' },
                  technique: { type: 'string', description: 'Active Recall, Feynman Technique, Past Papers, etc.' },
                  durationMinutes: { type: 'number' },
                },
                required: ['time', 'subject', 'isWeakSubject', 'activity', 'technique', 'durationMinutes'],
              },
            },
            dailyTip: { type: 'string' },
          },
          required: ['dayName', 'theme', 'dailyHours', 'slots', 'dailyTip'],
        },
      },
      topTips: {
        type: 'array',
        items: { type: 'string' },
      },
    },
    required: [
      'planTitle',
      'course',
      'totalWeeklyHours',
      'strategySummary',
      'weakSubjectStrategy',
      'days',
      'topTips',
    ],
  };

  const response = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
    input: prompt,
    system_instruction:
      'You are CampusGenie Study Architect, an expert university academic coach. Generate a high-yield, balanced, science-backed weekly timetable adhering strictly to the JSON schema. Dates use DD-MM-YYYY format unless month name is explicitly shown.',
    generation_config: { thinking_level: 'minimal' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: studyPlanSchema,
    },
  });

  const rawJson = response.output_text?.trim() || '{}';
  const parsedPlan: StructuredStudyPlan = JSON.parse(rawJson);
  if (typeof examCountdownDays === 'number') {
    parsedPlan.examCountdownDays = examCountdownDays;
  }
  return parsedPlan;
}

const PLAN_MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function formatIsoDateLabel(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  return `${day} ${PLAN_MONTH_NAMES[month - 1]} ${year}`;
}

function addDaysIso(iso: string, daysToAdd: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + daysToAdd));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function diffDaysIso(startIso: string, endIso: string): number {
  const [y1, m1, d1] = startIso.split('-').map(Number);
  const [y2, m2, d2] = endIso.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86_400_000);
}

export interface GeneratedCalendarSession {
  id: string;
  subject: string;
  topic: string;
  startTime: string;
  durationMinutes: number;
  isWeakSubject: boolean;
}

export interface GeneratedCalendarDay {
  date: string;
  dateLabel: string;
  theme: string;
  sessions: GeneratedCalendarSession[];
}

export async function generateCalendarStudyPlan({
  course,
  subjects,
  weakSubjects,
  startDateIso,
  examDateIso,
  freeHoursPerDay,
  courseTimetable,
}: {
  course?: string;
  subjects: string[];
  weakSubjects: string[];
  startDateIso: string;
  examDateIso: string;
  freeHoursPerDay: number;
  courseTimetable?: CourseTimetable | null;
}): Promise<{
  planTitle: string;
  strategySummary: string;
  examDateLabel: string;
  days: GeneratedCalendarDay[];
}> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const totalDaysRaw = diffDaysIso(startDateIso, examDateIso);
  // Include every date from today through the exam date (cap at 180 days for safety)
  const totalDays = Math.min(Math.max(totalDaysRaw + 1, 1), 180);
  const examDateLabel = formatIsoDateLabel(examDateIso);
  const startDateLabel = formatIsoDateLabel(startDateIso);
  const templateDaysCount = Math.min(totalDays, 14);
  const clampedHours = Math.min(Math.max(Number(freeHoursPerDay) || 2, 0.5), 14);

  const schema = {
    type: 'object',
    properties: {
      planTitle: { type: 'string' },
      strategySummary: { type: 'string' },
      cycleDays: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            theme: { type: 'string' },
            sessions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  subject: { type: 'string' },
                  topic: { type: 'string' },
                  startTime: { type: 'string', description: 'e.g. 05:00 PM' },
                  durationMinutes: { type: 'integer' },
                  isWeakSubject: { type: 'boolean' },
                },
                required: ['subject', 'topic', 'startTime', 'durationMinutes', 'isWeakSubject'],
              },
            },
          },
          required: ['theme', 'sessions'],
        },
      },
    },
    required: ['planTitle', 'strategySummary', 'cycleDays'],
  };

  const timetableSummary = courseTimetable
    ? Object.entries(courseTimetable.days)
        .filter(([day, periods]) => day !== 'Saturday' && day !== 'Sunday' && periods.length > 0)
        .map(([day, periods]) => `  - ${day}: ${periods.map((p) => `${p.subject} (${p.startTime}–${p.endTime})`).join(', ')}`)
        .join('\n')
    : '';

  const prompt = `Create a structured study plan template for a college student preparing for exams.
Details:
- Course: ${course || 'College Exam Preparation'}
- Subjects: ${subjects.join(', ')}
- Weak / High-Priority Subjects: ${weakSubjects.length > 0 ? weakSubjects.join(', ') : 'None specified'}
- Free study hours per day: ${clampedHours} hours (~${Math.round(clampedHours * 60)} minutes per day)
- Start Date (Today): ${startDateLabel} (${startDateIso})
- Exam Date: ${examDateLabel} (${examDateIso})
- Total calendar days in range: ${totalDays}
${timetableSummary ? `- Weekday Class Timetable (DO NOT schedule study blocks during these times):\n${timetableSummary}\n- Weekends (Saturday/Sunday) have NO classes.\n` : ''}
Return EXACTLY ${templateDaysCount} entries in "cycleDays" covering progressive topics across all subjects, giving extra time and earlier slots to weak subjects.
Each day's sessions MUST total at most ${Math.round(clampedHours * 60)} minutes and MUST be placed in free time between 6:00 AM and 11:00 PM (e.g. "05:00 PM", "06:30 PM" on weekdays after classes).
Keep topics concise, concrete, and actionable (e.g., "Normalization & B-Trees", "Graph Traversal & BFS/DFS").`;

  const response = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
    input: prompt,
    system_instruction:
      'You are CampusGenie Study Architect. Respond ONLY with valid JSON adhering strictly to the schema.',
    generation_config: { thinking_level: 'minimal' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
  });

  const raw = response.output_text?.trim() || '{}';
  const parsed = JSON.parse(raw);
  const cycleDays: Array<{ theme: string; sessions: any[] }> =
    Array.isArray(parsed.cycleDays) && parsed.cycleDays.length > 0
      ? parsed.cycleDays
      : subjects.map((s) => ({
          theme: `${s} Focus`,
          sessions: [
            {
              subject: s,
              topic: `Core concepts & practice problems for ${s}`,
              startTime: '05:00 PM',
              durationMinutes: Math.round(clampedHours * 60),
              isWeakSubject: weakSubjects.some((w) => w.toLowerCase() === s.toLowerCase()),
            },
          ],
        }));

  const days: GeneratedCalendarDay[] = [];
  for (let i = 0; i < totalDays; i++) {
    const date = addDaysIso(startDateIso, i);
    const dateLabel = formatIsoDateLabel(date);
    const isExamDay = date === examDateIso;
    const isDayBeforeExam = totalDays > 1 && i === totalDays - 2;
    const template = cycleDays[i % cycleDays.length];

    let theme = template.theme || 'Focused Study Day';
    let sessions: GeneratedCalendarSession[];

    if (isExamDay) {
      theme = 'Exam Day — Light Review & Confidence';
      sessions = [
        {
          id: `sess_${date}_0`,
          subject: subjects[0] || 'Exam Prep',
          topic: 'Quick formula & key summary review (no cramming)',
          startTime: '08:00 AM',
          durationMinutes: 45,
          isWeakSubject: false,
        },
      ];
    } else if (isDayBeforeExam) {
      theme = 'Final Revision & Mock Practice';
      sessions = (template.sessions || []).slice(0, 3).map((s, idx) => ({
        id: `sess_${date}_${idx}`,
        subject: String(s.subject || subjects[idx % subjects.length] || 'Revision'),
        topic: `Final revision: ${String(s.topic || 'Past paper & summary notes')}`,
        startTime: String(s.startTime || '05:00 PM'),
        durationMinutes: Math.min(Math.max(Number(s.durationMinutes) || 60, 15), 240),
        isWeakSubject: Boolean(s.isWeakSubject),
      }));
    } else {
      const round = Math.floor(i / cycleDays.length);
      sessions = (template.sessions || []).map((s, idx) => {
        const baseTopic = String(s.topic || `Study ${s.subject || 'Subject'}`);
        const topic =
          round === 0
            ? baseTopic
            : round % 2 === 1
            ? `Practice & Active Recall: ${baseTopic}`
            : `Revision & Past Questions: ${baseTopic}`;
        return {
          id: `sess_${date}_${idx}`,
          subject: String(s.subject || subjects[idx % subjects.length] || 'Study'),
          topic,
          startTime: String(s.startTime || '05:00 PM'),
          durationMinutes: Math.min(Math.max(Number(s.durationMinutes) || 60, 15), 360),
          isWeakSubject: Boolean(s.isWeakSubject),
        };
      });
    }

    // Enforce zero overlap with college classes & other study blocks, strictly within 6 AM–11 PM and freeHoursPerDay
    const weekday = getWeekdayName(date);
    const isWeekend = weekday === 'Saturday' || weekday === 'Sunday';
    const dayClasses = getClassesForDate(courseTimetable || null, date);
    const maxMinutesForDay = isExamDay ? Math.min(45, Math.round(clampedHours * 60)) : Math.round(clampedHours * 60);
    const placedSessions = placeStudyBlocksInFreeTime(
      sessions.map((s) => ({ ...s, completed: false })),
      dayClasses,
      maxMinutesForDay,
      isWeekend
    );

    days.push({
      date,
      dateLabel,
      theme,
      sessions: placedSessions,
    });
  }

  return {
    planTitle: String(parsed.planTitle || `${course || 'Exam'} Study Plan`),
    strategySummary: String(
      parsed.strategySummary ||
        `Balanced daily plan from ${startDateLabel} to ${examDateLabel} (${clampedHours} hrs/day).`
    ),
    examDateLabel,
    days,
  };
}

export interface StudyPlanIntentResult {
  intent: 'none' | 'create_plan' | 'edit_day' | 'confirm_pending' | 'cancel_pending';
  // For create_plan
  course?: string;
  subjects?: string[];
  weakSubjects?: string[];
  weakSubjectsProvided?: boolean;
  examDateIso?: string;
  freeHoursPerDay?: number;
  missingFields?: string[];
  assistantReply?: string;
  // For edit_day
  targetDateIso?: string;
  editMode?: 'replace' | 'add' | 'delete';
  sessions?: Array<{
    subject: string;
    topic: string;
    startTime: string;
    durationMinutes: number;
    isWeakSubject?: boolean;
  }>;
  deleteSubject?: string;
  changeSummary?: string;
}

export async function analyzeStudyPlanChatIntent({
  prompt,
  history,
  todayIso,
  hasExistingPlan,
  existingPlanSummary,
  hasPendingAction,
  pendingActionSummary,
  studentCourse,
  availableCourses,
}: {
  prompt: string;
  history: ChatTurn[];
  todayIso: string;
  hasExistingPlan: boolean;
  existingPlanSummary?: string;
  hasPendingAction: boolean;
  pendingActionSummary?: string;
  studentCourse?: string;
  availableCourses?: string[];
}): Promise<StudyPlanIntentResult> {
  const ai = getGeminiClient();
  if (!ai) {
    return { intent: 'none' };
  }

  const tomorrowIso = addDaysIso(todayIso, 1);

  const schema = {
    type: 'object',
    properties: {
      intent: {
        type: 'string',
        enum: ['none', 'create_plan', 'edit_day', 'confirm_pending', 'cancel_pending'],
      },
      course: { type: 'string' },
      subjects: { type: 'array', items: { type: 'string' } },
      weakSubjects: { type: 'array', items: { type: 'string' } },
      weakSubjectsProvided: {
        type: 'boolean',
        description: 'True if the user explicitly specified weak subjects OR explicitly said none/no weak subjects',
      },
      examDateIso: {
        type: 'string',
        description: 'Target exam date in YYYY-MM-DD format if provided or inferable. Dates written DD-MM-YYYY must be parsed as Day-Month-Year!',
      },
      freeHoursPerDay: { type: 'number' },
      missingFields: {
        type: 'array',
        items: { type: 'string' },
        description: 'Which of [subjects, examDate, freeHoursPerDay, weakSubjects] are still missing across the conversation',
      },
      assistantReply: {
        type: 'string',
        description: 'Short, friendly 1-3 sentence reply asking for missing details if any are missing (same language as user).',
      },
      targetDateIso: {
        type: 'string',
        description: 'For edit_day: YYYY-MM-DD date to edit. Today=' + todayIso + ', Tomorrow=' + tomorrowIso,
      },
      editMode: {
        type: 'string',
        enum: ['replace', 'add', 'delete'],
      },
      sessions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            subject: { type: 'string' },
            topic: { type: 'string' },
            startTime: { type: 'string' },
            durationMinutes: { type: 'integer' },
            isWeakSubject: { type: 'boolean' },
          },
          required: ['subject', 'topic', 'startTime', 'durationMinutes'],
        },
      },
      deleteSubject: { type: 'string' },
      changeSummary: { type: 'string' },
    },
    required: ['intent'],
  };

  const recentTranscript = history
    .slice(-6)
    .map((h) => `${h.role === 'user' ? 'Student' : 'Assistant'}: ${h.content}`)
    .join('\n');

  const analysisPrompt = `Analyze this student message and recent chat history for study-plan/calendar actions.

Context:
- Today's date: ${todayIso} (${formatIsoDateLabel(todayIso)})
- Tomorrow's date: ${tomorrowIso} (${formatIsoDateLabel(tomorrowIso)})
- Student saved course: ${studentCourse || 'NOT SET YET'}
${availableCourses && availableCourses.length > 0 ? `- Available college timetable courses: ${availableCourses.join(', ')}\n` : ''}- Student already has a saved study plan: ${hasExistingPlan ? 'YES' : 'NO'}
${existingPlanSummary ? `- Current saved plan summary: ${existingPlanSummary}\n` : ''}- There is a pending confirmation waiting for student reply: ${hasPendingAction ? 'YES' : 'NO'}
${pendingActionSummary ? `- Pending confirmation details: ${pendingActionSummary}\n` : ''}
Recent conversation:
${recentTranscript || '(none)'}

Latest student message:
"${prompt}"

Rules:
1. If there is a pending confirmation waiting and the student says yes/confirm/ok/sure/go ahead/replace it/update it/save it -> intent = "confirm_pending". If they say no/cancel/keep old/never mind -> intent = "cancel_pending".
2. If the student wants to CREATE or GENERATE or MAKE a study plan (OR is answering a follow-up question asking for course, subjects, exam date, free hours per day, or weak subjects):
   - Extract ALL details across the recent conversation + latest message: subjects, examDateIso (parse DD-MM-YYYY as day-month-year!), freeHoursPerDay, weakSubjects, weakSubjectsProvided, course.
   - If the student says "no weak subjects" or "none", set weakSubjects = [] and weakSubjectsProvided = true.
   - If student saved course is NOT SET YET and not provided in the conversation, include "course" in missingFields too.
   - List any still-missing fields from [${!studentCourse ? '"course", ' : ''}"subjects", "examDate", "freeHoursPerDay", "weakSubjects"] in missingFields.
   - If missingFields is non-empty, write a short, friendly assistantReply asking ONLY for the missing fields.
3. If the student wants to CHANGE, EDIT, UPDATE, ADD, or REMOVE a specific day's study plan/session (e.g., "Change tomorrow's plan to DBMS for 2 hours", "Add OS for 1 hour on 30-12-2026", "Remove Math from tomorrow"):
   - intent = "edit_day"
   - Resolve targetDateIso relative to today (${todayIso}). Tomorrow is ${tomorrowIso}.
   - Choose editMode: "replace" (change/set the day's plan), "add" (add a session to that day), or "delete" (remove a subject/session or clear that day).
   - Fill sessions array with concrete subject, topic, startTime (default "05:00 PM" if not stated), durationMinutes (convert hours to minutes, e.g. 2 hours = 120).
   - Write a short changeSummary.
4. Otherwise (general college questions, events queries, greetings, homework explanations) -> intent = "none".`;

  const response = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
    input: analysisPrompt,
    system_instruction:
      'You are an exact JSON intent extractor for CampusGenie Study Calendar. Always respond with valid JSON matching the schema.',
    generation_config: { thinking_level: 'minimal' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
  });

  try {
    const raw = response.output_text?.trim() || '{}';
    const parsed = JSON.parse(raw) as StudyPlanIntentResult;
    return parsed;
  } catch {
    return { intent: 'none' };
  }
}

export async function generateGeminiResponse({
  prompt,
  history = [],
  mode = 'concierge',
  model = 'gemini-helium',
  systemInstructionOverride,
}: {
  prompt: string;
  history?: ChatTurn[];
  mode?: string;
  model?: string;
  systemInstructionOverride?: string;
}): Promise<{ text: string; suggestions: string[]; model: string }> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const systemInstruction = systemInstructionOverride || getSystemInstruction(mode);

  const inputBlocks: any[] = [];
  for (const h of history.slice(-4)) {
    if (h.role === 'user') {
      inputBlocks.push({
        type: 'user_input',
        content: [{ type: 'text', text: h.content }],
      });
    } else if (h.role === 'assistant') {
      inputBlocks.push({
        type: 'model_output',
        content: [{ type: 'text', text: h.content }],
      });
    }
  }

  inputBlocks.push({
    type: 'user_input',
    content: [{ type: 'text', text: prompt }],
  });

  const response = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
    input: inputBlocks.length === 1 ? prompt : inputBlocks,
    system_instruction: systemInstruction,
    generation_config: { thinking_level: 'minimal' },
    store: false,
  });

  return {
    text: response.output_text?.trim() || 'No response generated.',
    suggestions: [],
    model: 'gemini-3.5-flash-lite',
  };
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

async function streamTextSmoothly(text: string, onDelta: (chunk: string) => void) {
  const words = text.split(/(\s+)/);
  for (const word of words) {
    if (word) {
      onDelta(word);
      await new Promise((r) => setTimeout(r, 10));
    }
  }
}

export async function streamGeminiResponse({
  prompt,
  history = [],
  mode = 'concierge',
  model = 'gemini-helium',
  systemInstructionOverride,
  onDelta,
  onComplete,
  onError,
}: {
  prompt: string;
  history?: ChatTurn[];
  mode?: string;
  model?: string;
  systemInstructionOverride?: string;
  onDelta: (chunk: string) => void;
  onComplete: (fullText: string, suggestions: string[]) => void;
  onError: (err: any) => void;
}) {
  try {
    const ai = getGeminiClient();
    if (!ai) {
      throw new Error(
        'GEMINI_API_KEY is not configured on the server. Please ensure an API key is selected in the Settings > Secrets panel.'
      );
    }

    const systemInstruction = systemInstructionOverride || getSystemInstruction(mode);

    // Keep history lean (last 4 messages) for lightning-fast processing
    const inputBlocks: any[] = [];
    for (const h of history.slice(-4)) {
      if (h.role === 'user') {
        inputBlocks.push({
          type: 'user_input',
          content: [{ type: 'text', text: h.content }],
        });
      } else if (h.role === 'assistant') {
        inputBlocks.push({
          type: 'model_output',
          content: [{ type: 'text', text: h.content }],
        });
      }
    }

    inputBlocks.push({
      type: 'user_input',
      content: [{ type: 'text', text: prompt }],
    });

    const isEventQuery =
      /event|workshop|hackathon|fest|contest|exhibition|sports|republic|debate|guidance|competition|when is|schedule|calendar|activity|activities|participate|happening|january|february|march|april|may|club/i.test(
        prompt
      );

    const targetModel = 'gemini-3.5-flash-lite';

    // If query is about events, execute tool calling with getEvents
    if (isEventQuery) {
      const turn1 = await ai.interactions.create({
        model: targetModel,
        input: inputBlocks.length === 1 ? prompt : inputBlocks,
        system_instruction: systemInstruction,
        tools: campusEventTools,
        store: false,
      });

      const functionCalls = (turn1.steps ?? []).filter(
        (s): s is Extract<typeof s, { type: 'function_call' }> => s.type === 'function_call'
      );

      if (functionCalls.length > 0) {
        const resultSteps = await Promise.all(
          functionCalls.map(async (call) => {
            let output: any = {};
            if (call.name === 'getEvents') {
              const args = (call.arguments as any) || {};
              const events = await getEventsFromDb({
                category: args.category,
                search: args.search,
                upcomingOnly: args.upcomingOnly !== false,
              });
              output = {
                referenceDate: '2026-12-28',
                totalFound: events.length,
                events: events.map((e) => ({
                  title: e.title,
                  dateLabel: e.dateLabel,
                  date: e.date,
                  time: e.time,
                  venue: e.venue,
                  organizer: e.organizer,
                  category: e.category,
                  description: e.description,
                })),
              };
            }
            return {
              type: 'function_result' as const,
              call_id: call.id,
              name: call.name,
              result: JSON.stringify(output),
            };
          })
        );

        const turn2 = await ai.interactions.create({
          model: targetModel,
          input: [
            ...(inputBlocks.length === 1
              ? [{ type: 'user_input', content: [{ type: 'text', text: prompt }] }]
              : inputBlocks),
            ...(turn1.steps ?? []),
            ...resultSteps,
          ],
          system_instruction: systemInstruction,
          tools: campusEventTools,
          store: false,
        });

        const usedGetEvents = functionCalls.some((call) => call.name === 'getEvents');
        let finalText = turn2.output_text?.trim() || 'No events information found.';
        if (usedGetEvents && finalText !== "Sorry, I don't have this information.") {
          finalText = finalText.replace(/^Source:\s*EVENTS\s*2027\s*$/gim, 'Source: Live events database');
          if (!/^Source:\s*Live events database\s*$/im.test(finalText)) {
            finalText = `${finalText}\nSource: Live events database`;
          }
        }
        await streamTextSmoothly(finalText, onDelta);
        onComplete(finalText, []);
        return;
      } else if (turn1.output_text) {
        const text = turn1.output_text.trim();
        await streamTextSmoothly(text, onDelta);
        onComplete(text, []);
        return;
      }
    }

    // Default fast call for general / document queries
    const response = await ai.interactions.create({
      model: targetModel,
      input: inputBlocks.length === 1 ? prompt : inputBlocks,
      system_instruction: systemInstruction,
      store: false,
    });

    const outputText = response.output_text?.trim() || "Sorry, I don't have this information.";
    await streamTextSmoothly(outputText, onDelta);
    onComplete(outputText, []);
  } catch (err) {
    onError(err);
  }
}
