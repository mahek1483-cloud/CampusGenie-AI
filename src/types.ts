export type CampusMode =
  | 'concierge'
  | 'tutor'
  | 'planner'
  | 'essay'
  | 'career'
  | 'wellness';

export interface ChatSource {
  fileName: string;
  chunkIndex: number;
  score: number;
  preview: string;
}

export interface ChatMessage {
  id: string;
  chatId: string;
  userId?: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: string;
  mode?: string;
  model?: string;
  tokens?: number;
  suggestions?: string[];
  sources?: ChatSource[];
  pendingAction?: PendingCalendarAction;
  calendarSaved?: boolean;
}

export interface CollegeDocument {
  id: string;
  name: string;
  type: 'txt' | 'pdf';
  size: number;
  chunkCount: number;
  uploadedAt: string;
  description?: string;
}

export interface DocumentChunk {
  id: string;
  documentId: string;
  fileName: string;
  chunkIndex: number;
  text: string;
  embedding?: number[];
  createdAt: string;
}

export interface PineconeIndexInfo {
  configured: boolean;
  connected: boolean;
  indexName: string | null;
  indexSource: 'env' | 'auto-discovered' | 'none';
  host: string | null;
  deploymentType: string | null;
  dimension: number | null;
  model: string | null;
  metric: string | null;
  embedField: string;
  titleField: string;
  writeInputType: string | null;
  readInputType: string | null;
  schemaFields: string[];
  recordCount: number;
  ready: boolean;
  envWarning: string | null;
  error: string | null;
}

export interface VectorIndexConfig {
  database: string;
  collection: string;
  indexName: string;
  indexDefinition: any;
  pinecone?: PineconeIndexInfo;
  steps: string[];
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

export interface Conversation {
  id: string;
  userId?: string;
  title: string;
  mode: string;
  createdAt: string;
  updatedAt: string;
  pinned?: boolean;
  messageCount: number;
}

export interface CampusNote {
  id: string;
  title: string;
  category: string;
  content: string;
  createdAt: string;
}

export interface DatabaseStatus {
  isConfigured: boolean;
  isConnected: boolean;
  error: string | null;
  maskedUri: string | null;
  storageType: string;
  stats: {
    conversations: number;
    messages: number;
  };
}

export interface DiningHall {
  id: string;
  name: string;
  status: string;
  crowd: string;
  featured: string;
  dietary: string[];
}

export interface StudySpace {
  id: string;
  name: string;
  seatsAvailable: number;
  noiseLevel: string;
  amenities: string[];
}

export interface AcademicDeadline {
  id: string;
  title: string;
  date: string;
  type: 'urgent' | 'warning' | 'info';
}

export interface CampusIntel {
  diningHalls: DiningHall[];
  studySpaces: StudySpace[];
  academicDeadlines: AcademicDeadline[];
}

export interface CampusEvent {
  id: string;
  title: string;
  date: string; // ISO date format "YYYY-MM-DD" e.g. "2027-01-08"
  dateLabel: string; // Human readable e.g. "8 January 2027"
  time: string; // e.g. "10:00 AM"
  venue: string; // e.g. "Seminar Hall"
  organizer: string; // e.g. "CSE Department"
  category: 'Technical' | 'Cultural' | 'Sports' | 'Career' | 'Academic';
  description: string;
  seatsTotal?: number;
  registeredCount?: number;
  isRegistered?: boolean;
}

export type UserRole = 'admin' | 'student';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  course?: string;
  createdAt: string;
}

export interface AuthSetupStatus {
  adminConfigured: boolean;
  adminSetupRequired: boolean;
  jwtSecretConfigured: boolean;
}

export interface DbInspectCollection {
  name: string;
  count: number;
  samples: Record<string, any>[];
}

export interface DbInspectData {
  status: DatabaseStatus;
  databaseName: string;
  summary: {
    students: number;
    admins: number;
    conversations: number;
    messages: number;
    documents: number;
    documentChunks: number;
    events: number;
    notes: number;
    studyPlans?: number;
  };
  collections: DbInspectCollection[];
}

export interface StudyPlanSession {
  id: string;
  subject: string;
  topic: string;
  startTime: string; // e.g. "05:00 PM"
  durationMinutes: number;
  isWeakSubject?: boolean;
  completed?: boolean;
}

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

export interface StudyPlanDateEntry {
  date: string; // ISO "YYYY-MM-DD"
  dateLabel: string; // e.g. "28 December 2026"
  theme?: string;
  sessions: StudyPlanSession[];
}

export interface SavedStudyPlan {
  id: string;
  userId: string;
  planTitle: string;
  course?: string;
  subjects: string[];
  weakSubjects: string[];
  examDate: string; // ISO "YYYY-MM-DD"
  examDateLabel: string;
  startDate: string; // ISO "YYYY-MM-DD"
  freeHoursPerDay: number;
  strategySummary: string;
  days: StudyPlanDateEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface PendingCalendarAction {
  id: string;
  type: 'replace_plan' | 'edit_day';
  status: 'pending' | 'confirmed' | 'cancelled';
  summary: string;
  // Used for replace_plan
  planParams?: {
    course?: string;
    subjects: string[];
    weakSubjects: string[];
    examDate: string; // ISO YYYY-MM-DD
    startDate: string; // ISO YYYY-MM-DD
    freeHoursPerDay: number;
  };
  // Used for edit_day
  dayUpdate?: {
    date: string; // ISO YYYY-MM-DD
    dateLabel: string;
    theme?: string;
    sessions: StudyPlanSession[];
    previousSessions: StudyPlanSession[];
  };
}



