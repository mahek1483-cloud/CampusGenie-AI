import { MongoClient, Db } from 'mongodb';
import {
  StoredUser,
  AuthUser,
  hashPassword,
  isEnvAdminConfigured,
  sanitizeUser,
  normalizeEmail,
} from './auth.js';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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
  sources?: any[];
  pendingAction?: any;
  calendarSaved?: boolean;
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
  userId?: string;
  title: string;
  category: string;
  content: string;
  createdAt: string;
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

export interface CampusEvent {
  id: string;
  title: string;
  date: string; // ISO format "YYYY-MM-DD" e.g. "2027-01-08"
  dateLabel: string; // e.g. "8 January 2027"
  time: string; // e.g. "10:00 AM"
  venue: string; // e.g. "Seminar Hall"
  organizer: string; // e.g. "CSE Department"
  category: 'Technical' | 'Cultural' | 'Sports' | 'Career' | 'Academic';
  description: string;
  seatsTotal?: number;
  registeredCount?: number;
  isRegistered?: boolean;
}

export interface StudyPlanSession {
  id: string;
  subject: string;
  topic: string;
  startTime: string;
  durationMinutes: number;
  isWeakSubject?: boolean;
  completed?: boolean;
}

export interface StudyPlanDateEntry {
  date: string;
  dateLabel: string;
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
  examDate: string;
  examDateLabel: string;
  startDate: string;
  freeHoursPerDay: number;
  strategySummary: string;
  days: StudyPlanDateEntry[];
  createdAt: string;
  updatedAt: string;
}

// Extracted exactly from == EVENTS 2027 == section of college handbook
export const INITIAL_EVENTS_2027: CampusEvent[] = [
  {
    id: 'evt-1',
    title: 'AI Workshop',
    date: '2027-01-08',
    dateLabel: '8 January 2027',
    time: '10:00 AM',
    venue: 'Seminar Hall',
    organizer: 'CSE Department',
    category: 'Technical',
    description: 'Hands-on AI & Machine Learning Workshop organized by the CSE Department.',
    seatsTotal: 120,
    registeredCount: 84,
  },
  {
    id: 'evt-2',
    title: 'Coding Contest',
    date: '2027-01-15',
    dateLabel: '15 January 2027',
    time: '2:00 PM',
    venue: 'Computer Lab 2',
    organizer: 'Coding Club',
    category: 'Technical',
    description: 'Competitive programming contest on algorithms and data structures hosted by the Coding Club.',
    seatsTotal: 80,
    registeredCount: 65,
  },
  {
    id: 'evt-3',
    title: 'Career Guidance Talk',
    date: '2027-01-22',
    dateLabel: '22 January 2027',
    time: '11:00 AM',
    venue: 'Auditorium',
    organizer: 'Placement Cell',
    category: 'Career',
    description: 'Career preparation, corporate recruitment roadmap, and resume guidance by the Placement Cell.',
    seatsTotal: 300,
    registeredCount: 210,
  },
  {
    id: 'evt-4',
    title: 'Republic Day Celebration',
    date: '2027-01-26',
    dateLabel: '26 January 2027',
    time: '8:00 AM',
    venue: 'Main Ground',
    organizer: 'Open to all',
    category: 'Cultural',
    description: 'Flag hoisting ceremony, patriotic cultural program, and address by the Principal at Main Ground.',
    seatsTotal: 500,
    registeredCount: 350,
  },
  {
    id: 'evt-5',
    title: 'Debate Competition',
    date: '2027-01-29',
    dateLabel: '29 January 2027',
    time: '1:00 PM',
    venue: 'Seminar Hall',
    organizer: 'Debate Club',
    category: 'Academic',
    description: 'Inter-departmental parliamentary debate competition hosted by the Debate Club.',
    seatsTotal: 150,
    registeredCount: 92,
  },
  {
    id: 'evt-6',
    title: 'Hackathon',
    date: '2027-02-05',
    dateLabel: '5 February 2027',
    time: '9:00 AM',
    venue: 'Innovation Lab',
    organizer: 'Coding Club',
    category: 'Technical',
    description: '24-hour campus hackathon to build tech prototypes and mobile/web solutions with mentor guidance.',
    seatsTotal: 100,
    registeredCount: 95,
  },
  {
    id: 'evt-7',
    title: 'Annual Sports Day',
    date: '2027-02-12',
    dateLabel: '12 February 2027',
    time: '9:00 AM',
    venue: 'Sports Ground',
    organizer: 'Sports Office',
    category: 'Sports',
    description: 'Track and field athletics, cricket, football, basketball, and awards by the Sports Office.',
    seatsTotal: 400,
    registeredCount: 280,
  },
  {
    id: 'evt-8',
    title: 'Business Plan Contest',
    date: '2027-02-19',
    dateLabel: '19 February 2027',
    time: '11:00 AM',
    venue: 'Block D Hall',
    organizer: 'BBA Department',
    category: 'Academic',
    description: 'Startup pitch contest where student teams present business plans to entrepreneurs and alumni judges.',
    seatsTotal: 120,
    registeredCount: 78,
  },
  {
    id: 'evt-9',
    title: 'Science Exhibition',
    date: '2027-02-26',
    dateLabel: '26 February 2027',
    time: '10:00 AM',
    venue: 'Block E',
    organizer: 'B.Sc Department',
    category: 'Academic',
    description: 'Working models, innovative prototypes, physics experiments, and chemical demonstrations by B.Sc students.',
    seatsTotal: 250,
    registeredCount: 160,
  },
  {
    id: 'evt-10',
    title: 'Cultural Fest',
    date: '2027-03-12',
    dateLabel: '12 March 2027',
    time: '10:00 AM',
    venue: 'Auditorium',
    organizer: 'Music and Dance Clubs',
    category: 'Cultural',
    description: 'Annual cultural festival with live music bands, dance competitions, dramatic plays, and food stalls.',
    seatsTotal: 600,
    registeredCount: 520,
  },
];

// In-memory fallback if MONGODB_URI is not set or while connecting
interface InMemoryStore {
  users: Map<string, StoredUser>;
  conversations: Map<string, Conversation>;
  messages: Map<string, ChatMessage[]>;
  notes: Map<string, CampusNote>;
  documents: Map<string, CollegeDocument>;
  chunks: DocumentChunk[];
  events: Map<string, CampusEvent>;
  studyPlans: Map<string, SavedStudyPlan>;
}

const memoryStore: InMemoryStore = {
  users: new Map<string, StoredUser>(),
  conversations: new Map<string, Conversation>(),
  messages: new Map<string, ChatMessage[]>(),
  notes: new Map<string, CampusNote>(),
  documents: new Map<string, CollegeDocument>(),
  chunks: [],
  events: new Map<string, CampusEvent>(INITIAL_EVENTS_2027.map((e) => [e.id, { ...e }])),
  studyPlans: new Map<string, SavedStudyPlan>(),
};

let client: MongoClient | null = null;
let db: Db | null = null;
let isConnected = false;
let lastError: string | null = null;
let lastVerifiedPingAt = 0;
let connectingPromise: Promise<{ success: boolean; error?: string | null }> | null = null;
const PING_CACHE_MS = 30_000;

function maskUriPassword(str: string): string {
  if (!str) return str;
  let sanitized = str.replace(/(\/\/[^:/?#]+:)([^@/?#]+)(@)/g, '$1****$3');
  const uri = process.env.MONGODB_URI;
  if (uri) {
    const match = uri.match(/\/\/[^:/?#]+:([^@/?#]+)@/);
    if (match && match[1]) {
      const encodedPass = match[1];
      sanitized = sanitized.split(encodedPass).join('****');
      try {
        const decodedPass = decodeURIComponent(encodedPass);
        if (decodedPass && decodedPass !== encodedPass) {
          sanitized = sanitized.split(decodedPass).join('****');
        }
      } catch {
        // Ignore malformed URI encoding
      }
    }
  }
  return sanitized;
}

function isTopologyClosedError(err: any): boolean {
  const msg = String(err?.message || '').toLowerCase();
  const name = String(err?.name || '').toLowerCase();
  return name.includes('topologyclosed') || msg.includes('topology is closed') || msg.includes('client must be connected');
}

function handleDbError(context: string, err: any) {
  const cleanMsg = maskUriPassword(err?.message || String(err));
  console.error(`${context}:`, cleanMsg);
  if (isTopologyClosedError(err)) {
    isConnected = false;
    lastError = cleanMsg;
  }
}

export async function connectToDatabase(
  forceReconnect: boolean = false
): Promise<{ success: boolean; error?: string | null }> {
  const uri = process.env.MONGODB_URI;

  if (!uri || !uri.trim()) {
    lastError = 'MONGODB_URI secret is not configured in Settings > Secrets.';
    isConnected = false;
    return { success: false, error: lastError };
  }

  // Avoid concurrent connects closing each other's active client
  if (connectingPromise && !forceReconnect) {
    return connectingPromise;
  }

  // If already connected and not forcing reconnect, skip redundant pings within the cache window
  if (!forceReconnect && isConnected && client && db) {
    if (Date.now() - lastVerifiedPingAt < PING_CACHE_MS) {
      return { success: true };
    }
    try {
      await db.command({ ping: 1 });
      lastVerifiedPingAt = Date.now();
      return { success: true };
    } catch (pingErr: any) {
      // Ping failed on existing client (e.g., Topology is closed) - fall through to clean reconnect
      lastError = maskUriPassword(pingErr?.message || 'Ping failed on existing MongoDB client');
      isConnected = false;
      lastVerifiedPingAt = 0;
    }
  }

  const runConnect = async (): Promise<{ success: boolean; error?: string | null }> => {
    // Never reuse a closed or failed MongoClient: cleanly discard old instance
    const oldClient = client;
    client = null;
    db = null;
    isConnected = false;

    if (oldClient) {
      try {
        await oldClient.close();
      } catch {
        // Ignore errors on stale client cleanup
      }
    }

    let newClient: MongoClient | null = null;
    try {
      newClient = new MongoClient(uri, {
        serverSelectionTimeoutMS: 8000,
        connectTimeoutMS: 10000,
        maxPoolSize: 10,
        minPoolSize: 1,
      });

      // Await connection and ping before assigning to singleton
      await newClient.connect();
      const newDb = newClient.db('campusgenie');
      await newDb.command({ ping: 1 });

      // Keep singleton open and reuse across requests
      client = newClient;
      db = newDb;
      isConnected = true;
      lastVerifiedPingAt = Date.now();
      lastError = null;

      // Ensure indexes for fast lookups
      const usersCol = db.collection('users');
      await usersCol.createIndex({ email: 1 }, { unique: true });
      await usersCol.createIndex({ id: 1 }, { unique: true });
      await usersCol.createIndex({ role: 1 });

      const chatsCol = db.collection('conversations');
      const msgsCol = db.collection('messages');
      await chatsCol.createIndex({ userId: 1, updatedAt: -1 });
      await chatsCol.createIndex({ id: 1 }, { unique: true });
      await msgsCol.createIndex({ chatId: 1, userId: 1, createdAt: 1 });
      await msgsCol.createIndex({ id: 1 }, { unique: true });

      const notesCol = db.collection('notes');
      await notesCol.createIndex({ userId: 1, createdAt: -1 });

      const studyPlansCol = db.collection('study_plans');
      await studyPlansCol.createIndex({ userId: 1 }, { unique: true });
      await studyPlansCol.createIndex({ id: 1 }, { unique: true });

      // Events collection: ensure indexes and seed once from EVENTS 2027
      const eventsCol = db.collection('events');
      await eventsCol.createIndex({ id: 1 }, { unique: true });
      await eventsCol.createIndex({ date: 1 });
      await eventsCol.createIndex({ category: 1 });

      const existingEventsCount = await eventsCol.countDocuments();
      if (existingEventsCount === 0) {
        await eventsCol.insertMany(INITIAL_EVENTS_2027);
        console.log('✅ Seeded events collection in MongoDB Atlas with EVENTS 2027 section (10 events)!');
      }

      // Sync single admin account from ADMIN_EMAIL / ADMIN_PASSWORD secrets if configured
      await syncEnvAdminUser();

      console.log('✅ Successfully connected to MongoDB Atlas (campusgenie)!');
      return { success: true };
    } catch (err: any) {
      // If connection or ping failed, discard the failed client immediately
      if (newClient) {
        try {
          await newClient.close();
        } catch {
          // ignore
        }
      }
      client = null;
      db = null;
      isConnected = false;

      const errName = err?.name ? `${err.name}: ` : '';
      const rawError = err?.message || 'Failed to connect to MongoDB Atlas';
      const causeMsg = err?.cause?.message ? ` (cause: ${err.cause.message})` : '';
      const cleanError = maskUriPassword(`${errName}${rawError}${causeMsg}`);

      lastError = cleanError;
      console.warn('⚠️ MongoDB Atlas connection failed:', lastError);
      return { success: false, error: lastError };
    } finally {
      connectingPromise = null;
    }
  };

  if (connectingPromise) {
    try {
      await connectingPromise;
    } catch {
      // ignore previous failure before forced reconnect
    }
  }

  connectingPromise = runConnect();
  return connectingPromise;
}

function isStrictDbMode(): boolean {
  return Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production');
}

export function getDatabaseStatus() {
  const uri = process.env.MONGODB_URI;
  const strict = isStrictDbMode();
  return {
    isConfigured: Boolean(uri && uri.trim().length > 0),
    isConnected,
    error: lastError ? maskUriPassword(lastError) : null,
    maskedUri: uri ? maskUriPassword(uri) : null,
    storageType: isConnected
      ? 'MongoDB Atlas'
      : strict
      ? 'MongoDB Atlas (Disconnected)'
      : 'In-Memory (Session fallback)',
    stats: {
      conversations: memoryStore.conversations.size,
      messages: Array.from(memoryStore.messages.values()).reduce((acc, m) => acc + m.length, 0),
    },
  };
}

// ==================== USER & AUTH OPERATIONS ====================
export async function syncEnvAdminUser(): Promise<StoredUser | null> {
  if (!isEnvAdminConfigured()) return null;

  const adminEmail = normalizeEmail(process.env.ADMIN_EMAIL);
  const adminPassword = process.env.ADMIN_PASSWORD as string;
  const adminId = 'user_admin_primary';
  const passwordHash = await hashPassword(adminPassword);
  const now = new Date().toISOString();

  const adminDoc: StoredUser = {
    id: adminId,
    name: 'Campus Admin',
    email: adminEmail,
    passwordHash,
    role: 'admin',
    createdAt: now,
    isEnvAdmin: true,
  };

  if (isConnected && db) {
    try {
      const usersCol = db.collection<StoredUser>('users');
      // Keep only the single env-defined admin if another setup admin existed
      await usersCol.deleteMany({ role: 'admin', id: { $ne: adminId } });
      await usersCol.updateOne(
        { id: adminId },
        {
          $set: {
            email: adminEmail,
            passwordHash,
            role: 'admin',
            isEnvAdmin: true,
          },
          $setOnInsert: {
            id: adminId,
            name: 'Campus Admin',
            createdAt: now,
          },
        },
        { upsert: true }
      );
      const saved = await usersCol.findOne({ id: adminId });
      if (saved) {
        memoryStore.users.set(saved.id, saved);
        return saved;
      }
    } catch (err) {
      handleDbError('Error syncing env admin user in MongoDB', err);
      if (isStrictDbMode()) {
        throw new Error('Failed to sync admin account in MongoDB Atlas.');
      }
    }
  } else if (isStrictDbMode()) {
    throw new Error('MongoDB Atlas is not connected.');
  }

  for (const [uid, u] of memoryStore.users.entries()) {
    if (u.role === 'admin' && uid !== adminId) memoryStore.users.delete(uid);
  }
  const existing = memoryStore.users.get(adminId);
  const stored: StoredUser = {
    ...adminDoc,
    createdAt: existing?.createdAt || now,
  };
  memoryStore.users.set(adminId, stored);
  return stored;
}

export async function getUserByEmail(email: string): Promise<StoredUser | null> {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;

  if (isConnected && db) {
    try {
      const user = await db.collection<StoredUser>('users').findOne({ email: normalized });
      return user || null;
    } catch (err) {
      handleDbError('Error fetching user by email from MongoDB', err);
      if (isStrictDbMode()) {
        throw new Error('Database error while looking up user account.');
      }
    }
  } else if (isStrictDbMode()) {
    throw new Error('MongoDB Atlas is not connected.');
  }

  for (const u of memoryStore.users.values()) {
    if (u.email === normalized) return u;
  }
  return null;
}

export async function getUserById(id: string): Promise<StoredUser | null> {
  if (!id) return null;

  if (isConnected && db) {
    try {
      const user = await db.collection<StoredUser>('users').findOne({ id });
      return user || null;
    } catch (err) {
      handleDbError('Error fetching user by id from MongoDB', err);
      if (isStrictDbMode()) {
        throw new Error('Database error while verifying user session.');
      }
    }
  } else if (isStrictDbMode()) {
    throw new Error('MongoDB Atlas is not connected.');
  }

  return memoryStore.users.get(id) || null;
}

export async function hasAnyAdminUser(): Promise<boolean> {
  if (isEnvAdminConfigured()) return true;

  if (isConnected && db) {
    try {
      const count = await db.collection('users').countDocuments({ role: 'admin' });
      return count > 0;
    } catch (err) {
      handleDbError('Error checking admin user in MongoDB', err);
      if (isStrictDbMode()) {
        throw new Error('Database error while checking admin configuration.');
      }
    }
  } else if (isStrictDbMode()) {
    throw new Error('MongoDB Atlas is not connected.');
  }

  for (const u of memoryStore.users.values()) {
    if (u.role === 'admin') return true;
  }
  return false;
}

export async function setupFirstAdminUser({
  name,
  email,
  password,
}: {
  name: string;
  email: string;
  password: string;
}): Promise<StoredUser> {
  if (isEnvAdminConfigured()) {
    throw new Error('Admin account is already configured via ADMIN_EMAIL and ADMIN_PASSWORD secrets.');
  }

  const alreadyExists = await hasAnyAdminUser();
  if (alreadyExists) {
    throw new Error('An admin account already exists. Please use Admin Login.');
  }

  const normalizedEmail = normalizeEmail(email);
  const existingEmail = await getUserByEmail(normalizedEmail);
  if (existingEmail) {
    throw new Error('That email is already registered.');
  }

  const adminUser: StoredUser = {
    id: 'user_admin_primary',
    name: name.trim() || 'Campus Admin',
    email: normalizedEmail,
    passwordHash: await hashPassword(password),
    role: 'admin',
    createdAt: new Date().toISOString(),
    isSetupAdmin: true,
  };

  if (isConnected && db) {
    await db.collection<StoredUser>('users').insertOne({ ...adminUser });
  } else if (isStrictDbMode()) {
    throw new Error('MongoDB Atlas is not connected.');
  }
  memoryStore.users.set(adminUser.id, adminUser);
  return adminUser;
}

export async function createStudentUser({
  name,
  email,
  password,
  course,
}: {
  name: string;
  email: string;
  password: string;
  course?: string;
}): Promise<StoredUser> {
  const normalizedEmail = normalizeEmail(email);
  if (isEnvAdminConfigured() && normalizedEmail === normalizeEmail(process.env.ADMIN_EMAIL)) {
    throw new Error('This email address is reserved.');
  }

  const existing = await getUserByEmail(normalizedEmail);
  if (existing) {
    throw new Error('An account with this email already exists.');
  }

  const studentUser: StoredUser = {
    id: 'user_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8),
    name: name.trim(),
    email: normalizedEmail,
    passwordHash: await hashPassword(password),
    role: 'student', // Always student on public registration
    course: course?.trim() || undefined,
    createdAt: new Date().toISOString(),
  };

  if (isConnected && db) {
    try {
      await db.collection<StoredUser>('users').insertOne({ ...studentUser });
    } catch (err: any) {
      if (err?.code === 11000) {
        throw new Error('An account with this email already exists.');
      }
      handleDbError('Error creating student user in MongoDB', err);
      throw new Error(maskUriPassword(err?.message || 'Failed to register student account.'));
    }
  } else if (isStrictDbMode()) {
    throw new Error('MongoDB Atlas is not connected.');
  }

  memoryStore.users.set(studentUser.id, studentUser);
  return studentUser;
}

export async function getStudentsList(): Promise<AuthUser[]> {
  if (isConnected && db) {
    try {
      const list = await db
        .collection<StoredUser>('users')
        .find({ role: 'student' }, { projection: { passwordHash: 0 } })
        .sort({ createdAt: -1 })
        .toArray();
      return list.map(sanitizeUser);
    } catch (err) {
      handleDbError('Error fetching students from MongoDB', err);
      if (isStrictDbMode()) {
        throw new Error('Database error while loading students.');
      }
    }
  } else if (isStrictDbMode()) {
    throw new Error('MongoDB Atlas is not connected.');
  }

  return Array.from(memoryStore.users.values())
    .filter((u) => u.role === 'student')
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map(sanitizeUser);
}

export async function updateUserCourse(userId: string, course: string): Promise<AuthUser | null> {
  const cleanCourse = course.trim().slice(0, 80);
  if (!userId || !cleanCourse) return null;

  if (isConnected && db) {
    try {
      const res = await db
        .collection<StoredUser>('users')
        .findOneAndUpdate(
          { id: userId },
          { $set: { course: cleanCourse } },
          { returnDocument: 'after', projection: { passwordHash: 0 } }
        );
      if (res) {
        const mem = memoryStore.users.get(userId);
        if (mem) memoryStore.users.set(userId, { ...mem, course: cleanCourse });
        return sanitizeUser(res as StoredUser);
      }
      return null;
    } catch (err: any) {
      handleDbError('Error updating user course in MongoDB', err);
      throw new Error(maskUriPassword(err?.message || 'Failed to save course to MongoDB Atlas'));
    }
  }

  const mem = memoryStore.users.get(userId);
  if (!mem) return null;
  const updated: StoredUser = { ...mem, course: cleanCourse };
  memoryStore.users.set(userId, updated);
  return sanitizeUser(updated);
}

// Conversation operations (strictly scoped by userId)
export async function getConversations(userId: string): Promise<Conversation[]> {
  if (isConnected && db) {
    try {
      return await db
        .collection<Conversation>('conversations')
        .find({ userId })
        .sort({ pinned: -1, updatedAt: -1 })
        .toArray();
    } catch (err) {
      handleDbError('Error fetching conversations from MongoDB', err);
    }
  }

  return Array.from(memoryStore.conversations.values())
    .filter((c) => c.userId === userId)
    .sort((a, b) => {
      if (a.pinned && !b.pinned) return -1;
      if (!a.pinned && b.pinned) return 1;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
}

export async function getConversation(id: string, userId?: string): Promise<Conversation | null> {
  if (isConnected && db) {
    try {
      const query = userId ? { id, userId } : { id };
      const conv = await db.collection<Conversation>('conversations').findOne(query);
      if (conv) return conv;
    } catch (err) {
      handleDbError('Error fetching conversation from MongoDB', err);
    }
  }
  const conv = memoryStore.conversations.get(id) || null;
  if (!conv) return null;
  if (userId && conv.userId !== userId) return null;
  return conv;
}

export async function createConversation(conv: Conversation): Promise<Conversation> {
  memoryStore.conversations.set(conv.id, conv);
  if (!memoryStore.messages.has(conv.id)) {
    memoryStore.messages.set(conv.id, []);
  }

  if (isConnected && db) {
    try {
      await db.collection('conversations').updateOne(
        { id: conv.id },
        { $set: conv },
        { upsert: true }
      );
    } catch (err) {
      handleDbError('Error creating conversation in MongoDB', err);
    }
  }
  return conv;
}

export async function updateConversation(
  id: string,
  updates: Partial<Conversation>,
  userId?: string
): Promise<Conversation | null> {
  const existing = await getConversation(id, userId);
  if (!existing) return null;

  const allowedUpdates: Partial<Conversation> = {};
  if (typeof updates.title === 'string') allowedUpdates.title = updates.title.trim().slice(0, 120);
  if (typeof updates.pinned === 'boolean') allowedUpdates.pinned = updates.pinned;
  if (typeof updates.mode === 'string') allowedUpdates.mode = updates.mode;

  const updated: Conversation = {
    ...existing,
    ...allowedUpdates,
    id: existing.id,
    userId: existing.userId,
    updatedAt: new Date().toISOString(),
  };

  memoryStore.conversations.set(id, updated);

  if (isConnected && db) {
    try {
      const filter = userId ? { id, userId } : { id };
      await db.collection('conversations').updateOne(filter, { $set: updated });
    } catch (err) {
      handleDbError('Error updating conversation in MongoDB', err);
    }
  }

  return updated;
}

export async function deleteConversation(
  id: string,
  userId: string
): Promise<{
  deletedConversation: boolean;
  deletedMessages: number;
}> {
  let deletedConversation = false;
  let deletedMessages = 0;

  if (isConnected && db) {
    try {
      const convResult = await db.collection('conversations').deleteOne({ id, userId });
      if (convResult.deletedCount > 0) {
        deletedConversation = true;
        const msgsResult = await db.collection('messages').deleteMany({ chatId: id });
        deletedMessages = msgsResult.deletedCount || 0;
      } else {
        // Check if conversation exists under someone else — do not touch their messages
        return { deletedConversation: false, deletedMessages: 0 };
      }
    } catch (err: any) {
      handleDbError('Error deleting conversation from MongoDB', err);
      throw new Error(maskUriPassword(err?.message || 'Failed to delete conversation from MongoDB Atlas'));
    }
  }

  const memConv = memoryStore.conversations.get(id);
  let existedInMemory = false;
  let memMsgs = 0;
  if (memConv && memConv.userId === userId) {
    existedInMemory = memoryStore.conversations.delete(id);
    memMsgs = memoryStore.messages.get(id)?.length || 0;
    memoryStore.messages.delete(id);
  }

  return {
    deletedConversation: deletedConversation || existedInMemory,
    deletedMessages: Math.max(deletedMessages, memMsgs),
  };
}

// Message operations (scoped by user ownership of conversation)
export async function getMessages(chatId: string, userId?: string): Promise<ChatMessage[]> {
  if (userId) {
    const conv = await getConversation(chatId, userId);
    if (!conv) return [];
  }

  if (isConnected && db) {
    try {
      const query = userId ? { chatId, $or: [{ userId }, { userId: { $exists: false } }] } : { chatId };
      return await db
        .collection<ChatMessage>('messages')
        .find(query)
        .sort({ createdAt: 1 })
        .toArray();
    } catch (err) {
      handleDbError('Error fetching messages from MongoDB', err);
    }
  }

  return memoryStore.messages.get(chatId) || [];
}

export async function saveMessage(message: ChatMessage): Promise<ChatMessage> {
  const chatMsgs = memoryStore.messages.get(message.chatId) || [];
  chatMsgs.push(message);
  memoryStore.messages.set(message.chatId, chatMsgs);

  // Update conversation message count and updatedAt
  const conv = memoryStore.conversations.get(message.chatId);
  if (conv) {
    conv.messageCount = chatMsgs.length;
    conv.updatedAt = message.createdAt;
    memoryStore.conversations.set(message.chatId, conv);
  }

  if (isConnected && db) {
    try {
      await db.collection('messages').insertOne({ ...message });
      await db.collection('conversations').updateOne(
        { id: message.chatId },
        {
          $set: {
            updatedAt: message.createdAt,
            messageCount: chatMsgs.length,
          },
        }
      );
    } catch (err) {
      handleDbError('Error inserting message into MongoDB', err);
    }
  }

  return message;
}

export async function updateMessagePendingActionStatus(
  chatId: string,
  messageId: string,
  userId: string,
  status: 'confirmed' | 'cancelled'
): Promise<boolean> {
  const memMsgs = memoryStore.messages.get(chatId);
  let updatedMem = false;
  if (memMsgs) {
    const target = memMsgs.find((m) => m.id === messageId && m.userId === userId);
    if (target && target.pendingAction) {
      target.pendingAction = { ...target.pendingAction, status };
      updatedMem = true;
    }
  }

  if (isConnected && db) {
    try {
      const res = await db.collection('messages').updateOne(
        { id: messageId, chatId, userId },
        { $set: { 'pendingAction.status': status } }
      );
      return res.modifiedCount > 0 || updatedMem;
    } catch (err) {
      handleDbError('Error updating message pendingAction in MongoDB', err);
    }
  }

  return updatedMem;
}

export async function findLatestPendingActionMessage(
  chatId: string,
  userId: string
): Promise<ChatMessage | null> {
  const msgs = await getMessages(chatId, userId);
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i].role === 'assistant' && msgs[i].pendingAction?.status === 'pending') {
      return msgs[i];
    }
  }
  return null;
}

// ==================== STUDY PLANS (MongoDB Atlas `study_plans`, strictly per user) ====================
export async function getStudyPlan(userId: string): Promise<SavedStudyPlan | null> {
  if (!userId) return null;

  if (isConnected && db) {
    try {
      const doc = await db.collection<SavedStudyPlan>('study_plans').findOne({ userId });
      if (doc) {
        const clean = { ...doc };
        delete (clean as any)._id;
        memoryStore.studyPlans.set(userId, clean);
        return clean;
      }
      return null;
    } catch (err) {
      handleDbError('Error fetching study plan from MongoDB', err);
    }
  }

  return memoryStore.studyPlans.get(userId) || null;
}

export async function saveStudyPlan(plan: SavedStudyPlan): Promise<SavedStudyPlan> {
  const cleanPlan: SavedStudyPlan = {
    ...plan,
    days: [...plan.days].sort((a, b) => a.date.localeCompare(b.date)),
    updatedAt: new Date().toISOString(),
  };

  if (isConnected && db) {
    try {
      await db.collection<SavedStudyPlan>('study_plans').updateOne(
        { userId: cleanPlan.userId },
        { $set: cleanPlan },
        { upsert: true }
      );
    } catch (err: any) {
      handleDbError('Error saving study plan to MongoDB', err);
      throw new Error(maskUriPassword(err?.message || 'Failed to save study plan to MongoDB Atlas'));
    }
  }

  memoryStore.studyPlans.set(cleanPlan.userId, cleanPlan);
  return cleanPlan;
}

export async function updateStudyPlanDay(
  userId: string,
  date: string,
  dateLabel: string,
  sessions: StudyPlanSession[],
  theme?: string
): Promise<SavedStudyPlan | null> {
  const existing = await getStudyPlan(userId);
  if (!existing) return null;

  let found = false;
  const updatedDays = existing.days.map((d) => {
    if (d.date === date) {
      found = true;
      return {
        ...d,
        dateLabel: d.dateLabel || dateLabel,
        theme: theme !== undefined ? theme : d.theme,
        sessions,
      };
    }
    return d;
  });

  if (!found) {
    updatedDays.push({
      date,
      dateLabel,
      theme: theme || 'Custom Study Day',
      sessions,
    });
  }

  updatedDays.sort((a, b) => a.date.localeCompare(b.date));

  const updatedPlan: SavedStudyPlan = {
    ...existing,
    days: updatedDays,
    updatedAt: new Date().toISOString(),
  };

  if (isConnected && db) {
    try {
      await db.collection<SavedStudyPlan>('study_plans').updateOne(
        { userId },
        { $set: { days: updatedDays, updatedAt: updatedPlan.updatedAt } }
      );
    } catch (err: any) {
      handleDbError('Error updating study plan day in MongoDB', err);
      throw new Error(maskUriPassword(err?.message || 'Failed to update study plan day in MongoDB Atlas'));
    }
  }

  memoryStore.studyPlans.set(userId, updatedPlan);
  return updatedPlan;
}

export async function toggleStudyPlanSessionCompleted(
  userId: string,
  date: string,
  sessionId: string,
  completed: boolean
): Promise<SavedStudyPlan | null> {
  const existing = await getStudyPlan(userId);
  if (!existing) return null;

  let changed = false;
  const updatedDays = existing.days.map((d) => {
    if (d.date !== date) return d;
    const nextSessions = d.sessions.map((s) => {
      if (s.id !== sessionId) return s;
      changed = true;
      return { ...s, completed };
    });
    return { ...d, sessions: nextSessions };
  });

  if (!changed) return null;

  const updatedPlan: SavedStudyPlan = {
    ...existing,
    days: updatedDays,
    updatedAt: new Date().toISOString(),
  };

  if (isConnected && db) {
    try {
      await db.collection<SavedStudyPlan>('study_plans').updateOne(
        { userId },
        { $set: { days: updatedDays, updatedAt: updatedPlan.updatedAt } }
      );
    } catch (err: any) {
      handleDbError('Error toggling session completion in MongoDB', err);
      throw new Error(maskUriPassword(err?.message || 'Failed to update session status in MongoDB Atlas'));
    }
  }

  memoryStore.studyPlans.set(userId, updatedPlan);
  return updatedPlan;
}

export async function deleteStudyPlan(userId: string): Promise<boolean> {
  let deletedMongo = false;
  if (isConnected && db) {
    try {
      const res = await db.collection('study_plans').deleteOne({ userId });
      deletedMongo = res.deletedCount > 0;
    } catch (err: any) {
      handleDbError('Error deleting study plan from MongoDB', err);
      throw new Error(maskUriPassword(err?.message || 'Failed to delete study plan from MongoDB Atlas'));
    }
  }

  const deletedMem = memoryStore.studyPlans.delete(userId);
  return deletedMongo || deletedMem;
}

// Campus Notes operations (scoped by userId)
export async function getNotes(userId: string): Promise<CampusNote[]> {
  if (isConnected && db) {
    try {
      return await db
        .collection<CampusNote>('notes')
        .find({ userId })
        .sort({ createdAt: -1 })
        .toArray();
    } catch (err) {
      handleDbError('Error reading notes from MongoDB', err);
    }
  }
  return Array.from(memoryStore.notes.values())
    .filter((n) => n.userId === userId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function saveNote(note: CampusNote): Promise<CampusNote> {
  memoryStore.notes.set(note.id, note);
  if (isConnected && db) {
    try {
      await db.collection('notes').updateOne({ id: note.id }, { $set: note }, { upsert: true });
    } catch (err) {
      handleDbError('Error saving note to MongoDB', err);
    }
  }
  return note;
}

export async function deleteNote(id: string, userId: string): Promise<boolean> {
  if (isConnected && db) {
    try {
      const res = await db.collection('notes').deleteOne({ id, userId });
      if (res.deletedCount > 0) {
        memoryStore.notes.delete(id);
        return true;
      }
      return false;
    } catch (err) {
      handleDbError('Error deleting note from MongoDB', err);
      throw new Error(maskUriPassword((err as any)?.message || 'Failed to delete note from MongoDB Atlas'));
    }
  }
  const existing = memoryStore.notes.get(id);
  if (existing && existing.userId === userId) {
    memoryStore.notes.delete(id);
    return true;
  }
  return false;
}

// Cosine similarity for query embedding comparison
export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a || !b || a.length !== b.length) return 0;
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

// College Document Operations
export async function getCollegeDocuments(): Promise<CollegeDocument[]> {
  if (isConnected && db) {
    try {
      return await db
        .collection<CollegeDocument>('documents')
        .find({})
        .sort({ uploadedAt: -1 })
        .toArray();
    } catch (err) {
      handleDbError('Error fetching documents from MongoDB', err);
    }
  }
  return Array.from(memoryStore.documents.values()).sort(
    (a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
  );
}

export async function saveCollegeDocument(
  doc: CollegeDocument,
  chunks: DocumentChunk[]
): Promise<CollegeDocument> {
  memoryStore.documents.set(doc.id, doc);
  memoryStore.chunks.push(...chunks);

  if (isConnected && db) {
    try {
      await db.collection('documents').updateOne({ id: doc.id }, { $set: doc }, { upsert: true });
      if (chunks.length > 0) {
        await db.collection('document_chunks').insertMany(chunks);
        // Ensure index for document ID lookups
        await db.collection('document_chunks').createIndex({ documentId: 1 });
      }
    } catch (err) {
      handleDbError('Error saving document to MongoDB', err);
    }
  }
  return doc;
}

export async function deleteCollegeDocument(id: string): Promise<{
  deletedDocument: boolean;
  deletedChunks: number;
}> {
  let deletedDocument = false;
  let deletedChunks = 0;

  if (isConnected && db) {
    try {
      const docResult = await db.collection('documents').deleteOne({ id });
      const chunksResult = await db.collection('document_chunks').deleteMany({ documentId: id });
      deletedDocument = docResult.deletedCount > 0;
      deletedChunks = chunksResult.deletedCount || 0;
    } catch (err: any) {
      handleDbError('Error deleting document from MongoDB', err);
      throw new Error(maskUriPassword(err?.message || 'Failed to delete document from MongoDB Atlas'));
    }
  }

  const existedInMemory = memoryStore.documents.delete(id);
  const beforeChunkLen = memoryStore.chunks.length;
  memoryStore.chunks = memoryStore.chunks.filter((c) => c.documentId !== id);
  const memDeletedChunks = beforeChunkLen - memoryStore.chunks.length;

  return {
    deletedDocument: deletedDocument || existedInMemory,
    deletedChunks: Math.max(deletedChunks, memDeletedChunks),
  };
}

export async function getCollegeChunks(documentId?: string): Promise<DocumentChunk[]> {
  if (isConnected && db) {
    try {
      const query = documentId ? { documentId } : {};
      return await db
        .collection<DocumentChunk>('document_chunks')
        .find(query, { projection: { embedding: 0 } })
        .sort({ chunkIndex: 1 })
        .toArray();
    } catch (err) {
      handleDbError('Error fetching chunks from MongoDB', err);
    }
  }
  if (documentId) {
    return memoryStore.chunks.filter((c) => c.documentId === documentId);
  }
  return memoryStore.chunks;
}

// Legacy Atlas Vector Search helper (kept for compatibility; active document search uses Pinecone)
export async function vectorSearchChunks(
  queryEmbedding: number[],
  limit: number = 4
): Promise<Array<DocumentChunk & { score: number }>> {
  if (isConnected && db) {
    try {
      const allChunks = await db
        .collection<DocumentChunk>('document_chunks')
        .find({ embedding: { $exists: true } })
        .toArray();
      if (allChunks.length > 0) {
        const scored = allChunks
          .filter((c) => Array.isArray(c.embedding))
          .map((chunk) => ({
            ...chunk,
            score: cosineSimilarity(queryEmbedding, chunk.embedding as number[]),
          }));
        scored.sort((a, b) => b.score - a.score);
        return scored.slice(0, limit);
      }
    } catch (e) {
      console.error('Error reading chunks for cosine search:', e);
    }
  }

  const scored = memoryStore.chunks
    .filter((c) => Array.isArray(c.embedding))
    .map((chunk) => ({
      ...chunk,
      score: cosineSimilarity(queryEmbedding, chunk.embedding as number[]),
    }));
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

// ==================== EVENTS (MongoDB Atlas + Memory Fallback) ====================
export async function getEventsFromDb(filter?: {
  category?: string;
  search?: string;
  upcomingOnly?: boolean;
  date?: string;
}): Promise<CampusEvent[]> {
  let list: CampusEvent[] = [];

  if (isConnected && db) {
    try {
      const query: any = {};
      if (filter?.category && filter.category !== 'All') {
        query.category = { $regex: new RegExp(`^${filter.category}$`, 'i') };
      }
      if (filter?.search) {
        const regex = new RegExp(escapeRegex(filter.search), 'i');
        query.$or = [{ title: regex }, { venue: regex }, { organizer: regex }, { description: regex }];
      }
      if (filter?.upcomingOnly) {
        // Reference date is 2026-12-28
        query.date = { $gte: '2026-12-28' };
      }

      list = await db.collection<CampusEvent>('events').find(query).sort({ date: 1 }).toArray();
      return list;
    } catch (err) {
      handleDbError('Error querying events from MongoDB', err);
    }
  }

  // Fallback to in-memory events
  list = Array.from(memoryStore.events.values());
  if (filter?.category && filter.category !== 'All') {
    list = list.filter((e) => e.category.toLowerCase() === filter.category!.toLowerCase());
  }
  if (filter?.search) {
    const s = filter.search.toLowerCase();
    list = list.filter(
      (e) =>
        e.title.toLowerCase().includes(s) ||
        e.venue.toLowerCase().includes(s) ||
        e.organizer.toLowerCase().includes(s) ||
        e.description.toLowerCase().includes(s)
    );
  }
  if (filter?.upcomingOnly) {
    list = list.filter((e) => e.date >= '2026-12-28');
  }

  list.sort((a, b) => a.date.localeCompare(b.date));
  return list;
}

export async function createEvent(event: CampusEvent): Promise<CampusEvent> {
  if (isConnected && db) {
    try {
      await db.collection('events').insertOne({ ...event });
    } catch (err: any) {
      handleDbError('Error creating event in MongoDB', err);
      throw new Error(maskUriPassword(err?.message || 'Failed to create event in MongoDB Atlas'));
    }
  }
  memoryStore.events.set(event.id, { ...event });
  return event;
}

export async function updateEvent(
  id: string,
  updates: Partial<CampusEvent>
): Promise<CampusEvent | null> {
  if (isConnected && db) {
    try {
      const existing = await db.collection<CampusEvent>('events').findOne({ id });
      if (!existing) return null;
      const merged: CampusEvent = {
        ...existing,
        ...updates,
        id: existing.id,
      };
      await db.collection('events').updateOne({ id }, { $set: merged });
      memoryStore.events.set(id, { ...merged });
      return merged;
    } catch (err: any) {
      handleDbError('Error updating event in MongoDB', err);
      throw new Error(maskUriPassword(err?.message || 'Failed to update event in MongoDB Atlas'));
    }
  }

  const memExisting = memoryStore.events.get(id);
  if (!memExisting) return null;
  const merged: CampusEvent = { ...memExisting, ...updates, id: memExisting.id };
  memoryStore.events.set(id, merged);
  return merged;
}

export async function deleteEvent(id: string): Promise<boolean> {
  if (isConnected && db) {
    try {
      const result = await db.collection('events').deleteOne({ id });
      memoryStore.events.delete(id);
      return result.deletedCount > 0;
    } catch (err: any) {
      handleDbError('Error deleting event from MongoDB', err);
      throw new Error(maskUriPassword(err?.message || 'Failed to delete event from MongoDB Atlas'));
    }
  }

  return memoryStore.events.delete(id);
}

export async function seedEventsIfEmpty(): Promise<number> {
  if (isConnected && db) {
    try {
      const col = db.collection('events');
      const count = await col.countDocuments();
      if (count === 0) {
        await col.insertMany(INITIAL_EVENTS_2027);
        return INITIAL_EVENTS_2027.length;
      }
      return count;
    } catch (err) {
      handleDbError('Error seeding events in MongoDB', err);
    }
  }

  INITIAL_EVENTS_2027.forEach((e) => memoryStore.events.set(e.id, { ...e }));
  return memoryStore.events.size;
}

export async function registerForEvent(eventId: string): Promise<CampusEvent | null> {
  if (isConnected && db) {
    try {
      const event = await db.collection<CampusEvent>('events').findOne({ id: eventId });
      if (event) {
        const newCount = (event.registeredCount || 0) + 1;
        await db.collection('events').updateOne({ id: eventId }, { $set: { registeredCount: newCount, isRegistered: true } });
        return { ...event, registeredCount: newCount, isRegistered: true };
      }
    } catch (err) {
      handleDbError('Error updating event registration in MongoDB', err);
    }
  }

  const memEvent = memoryStore.events.get(eventId);
  if (memEvent) {
    memEvent.registeredCount = (memEvent.registeredCount || 0) + 1;
    memEvent.isRegistered = true;
    return { ...memEvent };
  }
  return null;
}

// ==================== ADMIN DATABASE INSPECT ====================
function redactInspectRecord(doc: Record<string, any>): Record<string, any> {
  const clean: Record<string, any> = {};
  for (const [k, v] of Object.entries(doc)) {
    if (k === 'passwordHash' || k === 'password') continue;
    if (k === '_id') {
      clean[k] = String(v);
      continue;
    }
    if (k === 'embedding' && Array.isArray(v)) {
      clean[k] = `[${v.length}-dim vector]`;
      continue;
    }
    if (typeof v === 'string' && v.length > 220) {
      clean[k] = v.slice(0, 220) + '…';
      continue;
    }
    clean[k] = v;
  }
  return clean;
}

export async function getDatabaseInspectData() {
  const status = getDatabaseStatus();

  if (isConnected && db) {
    try {
      const [
        students,
        admins,
        conversations,
        messages,
        documents,
        documentChunks,
        events,
        notes,
        studyPlans,
        userSamples,
        convSamples,
        msgSamples,
        docSamples,
        chunkSamples,
        eventSamples,
        noteSamples,
        studyPlanSamples,
      ] = await Promise.all([
        db.collection('users').countDocuments({ role: 'student' }),
        db.collection('users').countDocuments({ role: 'admin' }),
        db.collection('conversations').countDocuments(),
        db.collection('messages').countDocuments(),
        db.collection('documents').countDocuments(),
        db.collection('document_chunks').countDocuments(),
        db.collection('events').countDocuments(),
        db.collection('notes').countDocuments(),
        db.collection('study_plans').countDocuments(),
        db.collection('users').find({}, { projection: { passwordHash: 0 } }).sort({ createdAt: -1 }).limit(15).toArray(),
        db.collection('conversations').find({}).sort({ updatedAt: -1 }).limit(15).toArray(),
        db.collection('messages').find({}).sort({ createdAt: -1 }).limit(15).toArray(),
        db.collection('documents').find({}).sort({ uploadedAt: -1 }).limit(15).toArray(),
        db.collection('document_chunks').find({}, { projection: { embedding: 0 } }).sort({ createdAt: -1 }).limit(10).toArray(),
        db.collection('events').find({}).sort({ date: 1 }).limit(20).toArray(),
        db.collection('notes').find({}).sort({ createdAt: -1 }).limit(15).toArray(),
        db.collection('study_plans').find({}, { projection: { days: 0 } }).sort({ updatedAt: -1 }).limit(15).toArray(),
      ]);

      return {
        status,
        databaseName: 'campusgenie',
        summary: {
          students,
          admins,
          conversations,
          messages,
          documents,
          documentChunks,
          events,
          notes,
          studyPlans,
        },
        collections: [
          { name: 'users', count: students + admins, samples: userSamples.map(redactInspectRecord) },
          { name: 'conversations', count: conversations, samples: convSamples.map(redactInspectRecord) },
          { name: 'messages', count: messages, samples: msgSamples.map(redactInspectRecord) },
          { name: 'documents', count: documents, samples: docSamples.map(redactInspectRecord) },
          { name: 'document_chunks', count: documentChunks, samples: chunkSamples.map(redactInspectRecord) },
          { name: 'events', count: events, samples: eventSamples.map(redactInspectRecord) },
          { name: 'notes', count: notes, samples: noteSamples.map(redactInspectRecord) },
          { name: 'study_plans', count: studyPlans, samples: studyPlanSamples.map(redactInspectRecord) },
        ],
      };
    } catch (err) {
      handleDbError('Error inspecting MongoDB database', err);
    }
  }

  const memUsers = Array.from(memoryStore.users.values());
  const students = memUsers.filter((u) => u.role === 'student').length;
  const admins = memUsers.filter((u) => u.role === 'admin').length;
  const memConvs = Array.from(memoryStore.conversations.values());
  const memMsgs = Array.from(memoryStore.messages.values()).flat();
  const memDocs = Array.from(memoryStore.documents.values());
  const memEvents = Array.from(memoryStore.events.values());
  const memNotes = Array.from(memoryStore.notes.values());
  const memPlans = Array.from(memoryStore.studyPlans.values()).map(({ days, ...rest }) => ({
    ...rest,
    daysCount: days.length,
  }));

  return {
    status,
    databaseName: 'campusgenie (in-memory)',
    summary: {
      students,
      admins,
      conversations: memConvs.length,
      messages: memMsgs.length,
      documents: memDocs.length,
      documentChunks: memoryStore.chunks.length,
      events: memEvents.length,
      notes: memNotes.length,
      studyPlans: memPlans.length,
    },
    collections: [
      { name: 'users', count: memUsers.length, samples: memUsers.slice(0, 15).map(redactInspectRecord) },
      { name: 'conversations', count: memConvs.length, samples: memConvs.slice(0, 15).map(redactInspectRecord) },
      { name: 'messages', count: memMsgs.length, samples: memMsgs.slice(0, 15).map(redactInspectRecord) },
      { name: 'documents', count: memDocs.length, samples: memDocs.slice(0, 15).map(redactInspectRecord) },
      { name: 'document_chunks', count: memoryStore.chunks.length, samples: memoryStore.chunks.slice(0, 10).map(redactInspectRecord) },
      { name: 'events', count: memEvents.length, samples: memEvents.slice(0, 20).map(redactInspectRecord) },
      { name: 'notes', count: memNotes.length, samples: memNotes.slice(0, 15).map(redactInspectRecord) },
      { name: 'study_plans', count: memPlans.length, samples: memPlans.slice(0, 15).map(redactInspectRecord) },
    ],
  };
}


