import express from 'express';
import http from 'http';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  connectToDatabase,
  getDatabaseStatus,
  getConversations,
  getConversation,
  createConversation,
  updateConversation,
  deleteConversation,
  getMessages,
  saveMessage,
  getNotes,
  saveNote,
  deleteNote,
  getCollegeDocuments,
  saveCollegeDocument,
  deleteCollegeDocument,
  getCollegeChunks,
  getEventsFromDb,
  createEvent,
  updateEvent,
  deleteEvent,
  seedEventsIfEmpty,
  registerForEvent,
  syncEnvAdminUser,
  getUserByEmail,
  getUserById,
  hasAnyAdminUser,
  setupFirstAdminUser,
  createStudentUser,
  getStudentsList,
  updateUserCourse,
  getDatabaseInspectData,
  getStudyPlan,
  saveStudyPlan,
  updateStudyPlanDay,
  toggleStudyPlanSessionCompleted,
  deleteStudyPlan,
  updateMessagePendingActionStatus,
  findLatestPendingActionMessage,
  CampusEvent,
  ChatMessage,
  Conversation,
  CollegeDocument,
  DocumentChunk,
  SavedStudyPlan,
  StudyPlanSession,
} from './server/db.js';
import {
  CourseTimetable,
  parseTimetablesFromChunks,
  findCourseTimetable,
  getClassesForDate,
  getWeekdayName,
  validateDayStudyBlocks,
  placeStudyBlocksInFreeTime,
  parseTimeToMinutes,
  formatMinutesTo12h,
} from './server/timetable.js';
import {
  isEnvAdminConfigured,
  isJwtSecretConfigured,
  verifyPassword,
  signAuthToken,
  sanitizeUser,
  requireAuth,
  requireRole,
  normalizeEmail,
  isValidEmail,
} from './server/auth.js';
import {
  generateGeminiResponse,
  streamGeminiResponse,
  generateConversationTitle,
  getDocumentRagSystemInstruction,
  generateCalendarStudyPlan,
  analyzeStudyPlanChatIntent,
  ChatTurn,
} from './server/gemini.js';
import {
  isPineconeConfigured,
  getPineconeStatus,
  getPineconeRecordCount,
  upsertDocumentChunksToPinecone,
  searchPineconeChunks,
  deleteDocumentChunksFromPinecone,
  syncAtlasChunksToPinecone,
} from './server/pinecone.js';
import {
  processDocumentAndGenerateEmbeddings,
  extractTextFromPdf,
} from './server/documentProcessor.js';
import fs from 'fs';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = Number(process.env.PORT) || 3000;
const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

app.use(express.json({ limit: '10mb' }));

// Origin-allowlisted CORS for optional split frontend/backend deployments (never wildcard '*' on auth routes)
function getAllowedOrigins(): Set<string> {
  const origins = new Set<string>();
  const rawList = [process.env.ALLOWED_ORIGINS || '', process.env.APP_URL || ''].join(',');
  for (const entry of rawList.split(',')) {
    const trimmed = entry.trim().replace(/\/+$/, '');
    if (trimmed && /^https?:\/\//i.test(trimmed)) {
      origins.add(trimmed);
    }
  }
  return origins;
}

app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.length > 0) {
    const normalizedOrigin = origin.replace(/\/+$/, '');
    const allowed = getAllowedOrigins();
    let isAllowed = allowed.has(normalizedOrigin);

    if (!isAllowed) {
      try {
        const originHost = new URL(normalizedOrigin).host;
        const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
        const requestHost = forwardedHost || String(req.headers.host || '').trim();
        if (requestHost && originHost === requestHost) {
          isAllowed = true;
        }
      } catch {
        // Ignore malformed Origin header
      }
    }

    if (isAllowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

// Ensure MongoDB connection is attempted & ready on cold starts before handling API routes
app.use('/api', async (req, res, next) => {
  if (req.path === '/health') return next();
  try {
    await connectToDatabase();
  } catch {
    // Error details are captured safely in getDatabaseStatus()
  }
  next();
});

function ensureAuthDbAvailable(res: express.Response, requireJwtSecret: boolean = false): boolean {
  const dbStatus = getDatabaseStatus();
  const mustHaveDb =
    dbStatus.isConfigured || Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';
  if (mustHaveDb && !dbStatus.isConnected) {
    res.status(503).json({
      error: dbStatus.isConfigured
        ? 'Database connection is currently unavailable. Please verify MONGODB_URI and MongoDB Atlas network access.'
        : 'MONGODB_URI is not configured in the production environment.',
    });
    return false;
  }
  if (requireJwtSecret && isServerless && !isJwtSecretConfigured()) {
    res.status(503).json({
      error: 'JWT_SECRET is not configured in the production environment.',
    });
    return false;
  }
  return true;
}

// Initial MongoDB Atlas connection & sample sync for long-running server processes (skipped on serverless cold-start import)
if (!isServerless) {
  connectToDatabase()
    .then(() => initSampleHandbookIfEmpty())
    .catch((err) => {
      console.warn('Initial MongoDB Atlas connect warning:', err.message);
      initSampleHandbookIfEmpty();
    });
}

async function initSampleHandbookIfEmpty() {
  try {
    const existing = await getCollegeDocuments();
    if (existing.length === 0) {
      const samplePath = path.resolve(__dirname, 'public/assets/aistudio/college_full_data_c906eed1.txt');
      if (fs.existsSync(samplePath)) {
        const text = fs.readFileSync(samplePath, 'utf-8');
        const docId = 'doc_sits_handbook_initial';
        const fileName = 'college_full_data_c906eed1.txt';
        const chunks = await processDocumentAndGenerateEmbeddings({
          documentId: docId,
          fileName,
          rawText: text,
        });
        if (isPineconeConfigured()) {
          const pcRes = await upsertDocumentChunksToPinecone(chunks);
          console.log(`✅ Indexed ${pcRes.upsertedCount} initial SITS handbook chunks into Pinecone.`);
        }
        await saveCollegeDocument(
          {
            id: docId,
            name: fileName,
            type: 'txt',
            size: Buffer.byteLength(text, 'utf-8'),
            chunkCount: chunks.length,
            uploadedAt: new Date().toISOString(),
            description: 'Sunrise Institute of Technology and Science (SITS) College Handbook',
          },
          chunks
        );
        console.log('✅ Auto-indexed initial SITS handbook chunks on startup!');
      }
    } else if (isPineconeConfigured()) {
      const recordCount = await getPineconeRecordCount();
      if (recordCount === 0) {
        const existingChunks = await getCollegeChunks();
        if (existingChunks.length > 0) {
          const syncRes = await syncAtlasChunksToPinecone(existingChunks);
          console.log(
            `✅ Synced ${syncRes.upsertedCount} existing MongoDB Atlas document chunks into Pinecone (llama-text-embed-v2).`
          );
        }
      } else {
        console.log(`✅ Pinecone index ready with ${recordCount} document chunks.`);
      }
    }
  } catch (err: any) {
    console.warn('Auto-seed / Pinecone sync notice:', err.message);
  }
}

// ==================== AUTHENTICATION APIS ====================
app.get('/api/auth/setup-status', async (req, res) => {
  if (!ensureAuthDbAvailable(res, false)) return;
  try {
    const envConfigured = isEnvAdminConfigured();
    const hasAdmin = await hasAnyAdminUser();
    res.json({
      adminConfigured: envConfigured || hasAdmin,
      adminSetupRequired: !envConfigured && !hasAdmin,
      jwtSecretConfigured: isJwtSecretConfigured(),
    });
  } catch (err: any) {
    res.status(503).json({ error: err.message || 'Failed to check auth setup status' });
  }
});

// One-time admin claim ONLY when ADMIN_EMAIL / ADMIN_PASSWORD are not set and no admin exists yet
app.post('/api/auth/admin-setup', async (req, res) => {
  if (!ensureAuthDbAvailable(res, true)) return;
  try {
    const { name, email, password } = req.body || {};
    const normalized = normalizeEmail(email);

    if (!isValidEmail(normalized)) {
      return res.status(400).json({ error: 'Please enter a valid admin email address.' });
    }
    if (typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ error: 'Admin password must be at least 8 characters long.' });
    }

    const admin = await setupFirstAdminUser({
      name: typeof name === 'string' && name.trim() ? name.trim() : 'Campus Admin',
      email: normalized,
      password,
    });
    const safeUser = sanitizeUser(admin);
    const token = signAuthToken(safeUser);
    res.status(201).json({ token, user: safeUser });
  } catch (err: any) {
    const msg = err.message || 'Failed to complete admin setup';
    const status = msg.includes('already') ? 409 : 400;
    res.status(status).json({ error: msg });
  }
});

// Student Registration (ALWAYS creates role: 'student')
app.post('/api/auth/register', async (req, res) => {
  if (!ensureAuthDbAvailable(res, true)) return;
  try {
    const { name, email, password, course } = req.body || {};
    const normalized = normalizeEmail(email);

    if (typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
    }
    if (!isValidEmail(normalized)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }

    const user = await createStudentUser({
      name: name.trim(),
      email: normalized,
      password,
      course: typeof course === 'string' ? course.trim().slice(0, 100) : undefined,
    });

    const safeUser = sanitizeUser(user);
    const token = signAuthToken(safeUser);
    res.status(201).json({ token, user: safeUser });
  } catch (err: any) {
    const msg = err.message || 'Failed to register student account';
    const status = msg.includes('exists') || msg.includes('reserved') ? 409 : 400;
    res.status(status).json({ error: msg });
  }
});

// Student Login (auto-creates a new student account if the email is not yet registered)
app.post('/api/auth/student-login', async (req, res) => {
  if (!ensureAuthDbAvailable(res, true)) return;
  try {
    const { email, password } = req.body || {};
    const normalized = normalizeEmail(email);

    if (
      !isValidEmail(normalized) ||
      normalized.length > 254 ||
      typeof password !== 'string' ||
      !password
    ) {
      return res.status(400).json({ error: 'Please enter a valid email and password.' });
    }

    // Never allow student sign-in or auto-creation with the configured admin email
    if (isEnvAdminConfigured() && normalized === normalizeEmail(process.env.ADMIN_EMAIL)) {
      return res.status(401).json({ error: 'Invalid student email or password.' });
    }

    let user = await getUserByEmail(normalized);

    if (!user) {
      if (password.length < 6) {
        return res.status(400).json({
          error: 'Password must be at least 6 characters long to create a new student account.',
        });
      }

      const localPart = normalized.split('@')[0] || '';
      const cleanedName = localPart
        .replace(/[._-]+/g, ' ')
        .replace(/[^a-zA-Z0-9 ]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80);
      const displayName =
        cleanedName.length >= 2
          ? cleanedName.replace(/\b\w/g, (ch) => ch.toUpperCase())
          : 'Student';

      try {
        user = await createStudentUser({
          name: displayName,
          email: normalized,
          password,
        });
        const safeUser = sanitizeUser(user);
        const token = signAuthToken(safeUser);
        return res.json({ token, user: safeUser });
      } catch (createErr: any) {
        const msg = createErr?.message || '';
        if (msg.includes('reserved')) {
          return res.status(401).json({ error: 'Invalid student email or password.' });
        }
        if (msg.includes('exists')) {
          // Concurrent request created the account first; fall through to normal verification
          user = await getUserByEmail(normalized);
        } else {
          throw createErr;
        }
      }
    }

    if (!user || user.role !== 'student') {
      return res.status(401).json({ error: 'Invalid student email or password.' });
    }

    const matches = await verifyPassword(password, user.passwordHash);
    if (!matches) {
      return res.status(401).json({ error: 'Invalid student email or password.' });
    }

    const safeUser = sanitizeUser(user);
    const token = signAuthToken(safeUser);
    res.json({ token, user: safeUser });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Student login failed' });
  }
});

// Admin Login (only single admin account allowed on this route)
app.post('/api/auth/admin-login', async (req, res) => {
  if (!ensureAuthDbAvailable(res, true)) return;
  try {
    const { email, password } = req.body || {};
    const normalized = normalizeEmail(email);

    if (!isValidEmail(normalized) || typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'Please enter your admin email and password.' });
    }

    // Ensure env admin is synced if configured
    if (isEnvAdminConfigured()) {
      await syncEnvAdminUser();
    }

    const user = await getUserByEmail(normalized);
    if (!user || user.role !== 'admin') {
      return res.status(401).json({ error: 'Invalid admin email or password.' });
    }

    const matches = await verifyPassword(password, user.passwordHash);
    if (!matches) {
      return res.status(401).json({ error: 'Invalid admin email or password.' });
    }

    const safeUser = sanitizeUser(user);
    const token = signAuthToken(safeUser);
    res.json({ token, user: safeUser });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Admin login failed' });
  }
});

// Current authenticated user info
app.get('/api/auth/me', requireAuth, async (req, res) => {
  if (!ensureAuthDbAvailable(res, true)) return;
  try {
    const user = await getUserById(req.user!.sub);
    if (!user || user.role !== req.user!.role) {
      return res.status(401).json({ error: 'Session is no longer valid. Please log in again.' });
    }
    res.json({ user: sanitizeUser(user) });
  } catch (err: any) {
    res.status(503).json({ error: err.message || 'Failed to verify session' });
  }
});

app.post('/api/auth/logout', requireAuth, (req, res) => {
  res.json({ success: true });
});

// Database & Health APIs
app.get('/api/health', (req, res) => {
  const dbStatus = getDatabaseStatus();
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'CampusGenie Server',
    runtime: isServerless ? 'serverless' : 'server',
    databaseConfigured: dbStatus.isConfigured,
    databaseConnected: dbStatus.isConnected,
    pineconeConfigured: isPineconeConfigured(),
    jwtSecretConfigured: isJwtSecretConfigured(),
    adminConfigured: isEnvAdminConfigured(),
  });
});

app.get('/api/db/status', requireAuth, requireRole('admin'), (req, res) => {
  const status = getDatabaseStatus();
  res.json(status);
});

app.post('/api/db/reconnect', requireAuth, requireRole('admin'), async (req, res) => {
  const result = await connectToDatabase(true);
  const status = getDatabaseStatus();
  res.json({ ...result, status });
});

// Admin-only Students Directory & Database Inspect Panel
app.get('/api/admin/students', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const students = await getStudentsList();
    res.json({ students, count: students.length });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch students' });
  }
});

app.get('/api/admin/db-inspect', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const data = await getDatabaseInspectData();
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to inspect database' });
  }
});

// Conversation APIs (authenticated, strictly scoped to logged-in user)
app.get('/api/conversations', requireAuth, async (req, res) => {
  try {
    const list = await getConversations(req.user!.sub);
    res.json(list);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch conversations' });
  }
});

app.post('/api/conversations', requireAuth, async (req, res) => {
  try {
    const { title, mode } = req.body || {};
    const newConv: Conversation = {
      id: 'chat_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8),
      userId: req.user!.sub,
      title: typeof title === 'string' && title.trim() ? title.trim().slice(0, 120) : 'New Conversation',
      mode: typeof mode === 'string' ? mode : 'concierge',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      pinned: false,
      messageCount: 0,
    };
    const saved = await createConversation(newConv);
    res.status(201).json(saved);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to create conversation' });
  }
});

app.get('/api/conversations/:id', requireAuth, async (req, res) => {
  try {
    const conv = await getConversation(req.params.id, req.user!.sub);
    if (!conv) {
      return res.status(404).json({ error: 'Conversation not found' });
    }
    const messages = await getMessages(req.params.id, req.user!.sub);
    res.json({ ...conv, messages });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch conversation' });
  }
});

app.patch('/api/conversations/:id', requireAuth, async (req, res) => {
  try {
    const updated = await updateConversation(req.params.id, req.body || {}, req.user!.sub);
    if (!updated) {
      return res.status(404).json({ error: 'Conversation not found' });
    }
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to update conversation' });
  }
});

app.delete('/api/conversations/:id', requireAuth, async (req, res) => {
  try {
    const result = await deleteConversation(req.params.id, req.user!.sub);
    if (!result.deletedConversation && result.deletedMessages === 0) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    res.json({
      success: true,
      id: req.params.id,
      deletedMessages: result.deletedMessages,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to delete conversation from MongoDB Atlas' });
  }
});

app.get('/api/conversations/:id/messages', requireAuth, async (req, res) => {
  try {
    const conv = await getConversation(req.params.id, req.user!.sub);
    if (!conv) {
      return res.status(404).json({ error: 'Conversation not found' });
    }
    const messages = await getMessages(req.params.id, req.user!.sub);
    res.json(messages);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch messages' });
  }
});

// Non-streaming chat endpoint (authenticated, per-user ownership check)
app.post('/api/chat', requireAuth, async (req, res) => {
  const { chatId, prompt, mode, model } = req.body || {};
  if (!prompt || typeof prompt !== 'string') {
    return res.status(400).json({ error: 'Prompt is required' });
  }

  const userId = req.user!.sub;
  const activeChatId =
    chatId && typeof chatId === 'string'
      ? chatId
      : 'chat_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8);

  try {
    // Reject if chatId belongs to another user
    const anyExisting = chatId ? await getConversation(activeChatId) : null;
    if (anyExisting && anyExisting.userId && anyExisting.userId !== userId) {
      return res.status(403).json({ error: 'Access denied to this conversation.' });
    }

    let conv = await getConversation(activeChatId, userId);
    if (!conv) {
      conv = await createConversation({
        id: activeChatId,
        userId,
        title: prompt.slice(0, 36) + (prompt.length > 36 ? '...' : ''),
        mode: mode || 'concierge',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        messageCount: 0,
      });
    }

    // Save user message
    const userMessage: ChatMessage = {
      id: 'msg_' + Date.now() + '_user',
      chatId: activeChatId,
      userId,
      role: 'user',
      content: prompt,
      createdAt: new Date().toISOString(),
      mode: mode || conv.mode,
    };
    await saveMessage(userMessage);

    // Fetch prior turn history for context
    const existingMessages = await getMessages(activeChatId, userId);
    const history: ChatTurn[] = existingMessages.slice(-8, -1).map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }));

    // Call Gemini on the server
    const aiResult = await generateGeminiResponse({
      prompt,
      history,
      mode: mode || conv.mode,
      model: model || 'gemini-helium',
    });

    // Save assistant message
    const assistantMessage: ChatMessage = {
      id: 'msg_' + Date.now() + '_assistant',
      chatId: activeChatId,
      userId,
      role: 'assistant',
      content: aiResult.text,
      createdAt: new Date().toISOString(),
      mode: mode || conv.mode,
      model: aiResult.model,
      suggestions: aiResult.suggestions,
    };
    await saveMessage(assistantMessage);

    res.json({
      chatId: activeChatId,
      userMessage,
      assistantMessage,
      conversation: await getConversation(activeChatId, userId),
    });
  } catch (err: any) {
    console.error('Chat error:', err);
    res.status(500).json({
      error: err.message || 'Error communicating with Gemini model',
      chatId: activeChatId,
    });
  }
});

// Server-Sent Events (SSE) Streaming chat endpoint (authenticated, per-user ownership check)
function getSafeTodayIso(clientToday?: unknown): string {
  if (typeof clientToday === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(clientToday.trim())) {
    const parsed = parsePlannerDate(clientToday.trim());
    if (parsed) {
      return `${parsed.year}-${String(parsed.month).padStart(2, '0')}-${String(parsed.day).padStart(2, '0')}`;
    }
  }
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function formatDateLabelIso(iso: string): string {
  const parsed = parsePlannerDate(iso);
  return parsed ? parsed.label : iso;
}

function formatSessionsListForChat(sessions: StudyPlanSession[]): string {
  if (!sessions || sessions.length === 0) return '_No sessions scheduled_';
  return sessions
    .map((s) => {
      const hrs = s.durationMinutes >= 60 ? `${(s.durationMinutes / 60).toFixed(s.durationMinutes % 60 === 0 ? 0 : 1)}h` : `${s.durationMinutes}m`;
      return `- **${s.subject}** (${s.startTime}, ${hrs}): ${s.topic}`;
    })
    .join('\n');
}

async function loadTimetablesFromAtlas(): Promise<CourseTimetable[]> {
  try {
    const chunks = await getCollegeChunks();
    return parseTimetablesFromChunks(chunks);
  } catch (err) {
    console.error('Failed to load timetables from Atlas chunks:', err);
    return [];
  }
}

async function getCourseTimetableForUser(
  userId: string,
  overrideCourse?: string
): Promise<{
  course: string | undefined;
  timetables: CourseTimetable[];
  timetable: CourseTimetable | null;
}> {
  const timetables = await loadTimetablesFromAtlas();
  const user = await getUserById(userId);
  const course = overrideCourse?.trim() || user?.course?.trim() || undefined;
  const timetable = course ? findCourseTimetable(timetables, course) : null;
  return { course, timetables, timetable };
}

function sanitizeSessionsInput(rawSessions: any[], fallbackPrefix = 'sess'): StudyPlanSession[] {
  const result: StudyPlanSession[] = [];
  for (let i = 0; i < rawSessions.length; i++) {
    const s = rawSessions[i];
    if (!s || typeof s !== 'object') continue;
    const subject = typeof s.subject === 'string' ? s.subject.trim().slice(0, 80) : '';
    if (!subject) continue;
    const topic = typeof s.topic === 'string' && s.topic.trim() ? s.topic.trim().slice(0, 200) : `Study ${subject}`;
    const rawTime = typeof s.startTime === 'string' && s.startTime.trim() ? s.startTime.trim().slice(0, 30) : '05:00 PM';
    const parsedMins = parseTimeToMinutes(rawTime);
    const startTime = parsedMins !== null ? formatMinutesTo12h(parsedMins) : rawTime;
    const durRaw = Number(s.durationMinutes);
    const durationMinutes = Number.isFinite(durRaw) ? Math.min(Math.max(Math.round(durRaw), 15), 720) : 60;
    const id =
      typeof s.id === 'string' && s.id.trim()
        ? s.id.trim().slice(0, 80)
        : `${fallbackPrefix}_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`;
    result.push({
      id,
      subject,
      topic,
      startTime,
      durationMinutes,
      isWeakSubject: Boolean(s.isWeakSubject),
      completed: Boolean(s.completed),
    });
  }
  return result.sort((a, b) => (parseTimeToMinutes(a.startTime) ?? 0) - (parseTimeToMinutes(b.startTime) ?? 0));
}

async function executePendingStudyPlanAction(
  userId: string,
  pendingAction: any
): Promise<{ plan: SavedStudyPlan; replyText: string }> {
  if (pendingAction.type === 'replace_plan' && pendingAction.planParams) {
    const params = pendingAction.planParams;
    const { course: savedCourse, timetable } = await getCourseTimetableForUser(userId, params.course);
    if (params.course && params.course.trim()) {
      await updateUserCourse(userId, params.course.trim()).catch(() => {});
    }
    const generated = await generateCalendarStudyPlan({
      course: savedCourse || params.course,
      subjects: params.subjects,
      weakSubjects: params.weakSubjects || [],
      startDateIso: params.startDate,
      examDateIso: params.examDate,
      freeHoursPerDay: params.freeHoursPerDay,
      courseTimetable: timetable,
    });
    const nowIso = new Date().toISOString();
    const newPlan: SavedStudyPlan = {
      id: 'plan_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      userId,
      planTitle: generated.planTitle,
      course: params.course || 'Exam Preparation',
      subjects: params.subjects,
      weakSubjects: params.weakSubjects || [],
      examDate: params.examDate,
      examDateLabel: generated.examDateLabel,
      startDate: params.startDate,
      freeHoursPerDay: params.freeHoursPerDay,
      strategySummary: generated.strategySummary,
      days: generated.days,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const saved = await saveStudyPlan(newPlan);
    const replyText =
      `Plan saved to your calendar! ✅\n\n` +
      `**${saved.planTitle}**\n` +
      `- Dates: ${formatDateLabelIso(saved.startDate)} to ${saved.examDateLabel} (${saved.days.length} days)\n` +
      `- Daily pace: ${saved.freeHoursPerDay} hrs/day\n` +
      `- Subjects: ${saved.subjects.join(', ')}\n\n` +
      `Open **My Calendar** in the sidebar to view or edit any day.`;
    return { plan: saved, replyText };
  }

  if (pendingAction.type === 'edit_day' && pendingAction.dayUpdate) {
    const du = pendingAction.dayUpdate;
    const updated = await updateStudyPlanDay(
      userId,
      du.date,
      du.dateLabel || formatDateLabelIso(du.date),
      du.sessions || [],
      du.theme
    );
    if (!updated) {
      throw new Error('You do not have an active study plan yet.');
    }
    const replyText =
      `Plan saved to your calendar! ✅ Updated **${du.dateLabel || formatDateLabelIso(du.date)}** without changing other days:\n\n` +
      `${formatSessionsListForChat(du.sessions || [])}`;
    return { plan: updated, replyText };
  }

  throw new Error('Unsupported pending calendar action.');
}

app.post('/api/chat/stream', requireAuth, async (req, res) => {
  const { chatId, prompt, mode, model, todayDate } = req.body || {};
  if (!prompt || typeof prompt !== 'string') {
    return res.status(400).json({ error: 'Prompt is required' });
  }

  const userId = req.user!.sub;
  const activeChatId =
    chatId && typeof chatId === 'string'
      ? chatId
      : 'chat_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8);

  if (chatId) {
    const anyExisting = await getConversation(activeChatId);
    if (anyExisting && anyExisting.userId && anyExisting.userId !== userId) {
      return res.status(403).json({ error: 'Access denied to this conversation.' });
    }
  }

  // Set SSE Headers
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  const sendEvent = (event: string, data: any) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    if (typeof (res as any).flush === 'function') {
      (res as any).flush();
    }
  };

  try {
    // If chat doesn't exist, create it owned by req.user.sub
    let conv = await getConversation(activeChatId, userId);
    const isNewChat = !conv;
    if (!conv) {
      conv = await createConversation({
        id: activeChatId,
        userId,
        title: prompt.slice(0, 36) + (prompt.length > 36 ? '...' : ''),
        mode: mode || 'concierge',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        messageCount: 0,
      });
    }

    sendEvent('init', {
      chatId: activeChatId,
      isNewChat,
      conversation: conv,
    });

    // Save user message
    const userMessage: ChatMessage = {
      id: 'msg_' + Date.now() + '_user',
      chatId: activeChatId,
      userId,
      role: 'user',
      content: prompt,
      createdAt: new Date().toISOString(),
      mode: mode || conv.mode,
    };
    await saveMessage(userMessage);

    sendEvent('user_message', userMessage);

    // Fetch prior turn history - send only recent messages (last 4) to minimize token latency
    const existingMessages = await getMessages(activeChatId, userId);
    const history: ChatTurn[] = existingMessages.slice(-5, -1).map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }));

    const isGreeting = /^(hi|hello|hey|good\s*(morning|afternoon|evening)|namaste|greetings)[\s!.]*$/i.test(prompt.trim());
    const isEventQuery = /event|workshop|hackathon|fest|contest|exhibition|sports|republic|debate|guidance|competition|happening|campus\s+calendar|annual\s+day|club/i.test(prompt);

    const finishWithCustomReply = async (
      replyText: string,
      opts?: { pendingAction?: any; calendarSaved?: boolean; updatedPlan?: SavedStudyPlan | null; resolvedMessageId?: string; resolvedStatus?: 'confirmed' | 'cancelled' }
    ) => {
      const assistantMessage: ChatMessage = {
        id: 'msg_' + Date.now() + '_assistant',
        chatId: activeChatId,
        userId,
        role: 'assistant',
        content: replyText,
        createdAt: new Date().toISOString(),
        mode: mode || conv?.mode,
        model: 'gemini-3.5-flash-lite',
        ...(opts?.pendingAction ? { pendingAction: opts.pendingAction } : {}),
        ...(opts?.calendarSaved ? { calendarSaved: true } : {}),
      };
      await saveMessage(assistantMessage);

      // Stream text smoothly for crisp ChatGPT feel
      for (const word of replyText.split(/(\s+)/)) {
        if (word) {
          sendEvent('delta', { text: word });
        }
      }

      if (opts?.resolvedMessageId && opts?.resolvedStatus) {
        sendEvent('pending_action_resolved', {
          messageId: opts.resolvedMessageId,
          status: opts.resolvedStatus,
        });
      }

      if (opts?.calendarSaved) {
        sendEvent('study_plan_updated', {
          plan: opts.updatedPlan || null,
        });
      }

      sendEvent('complete', {
        message: assistantMessage,
        chatId: activeChatId,
        title: conv?.title,
      });

      if (conv && (!conv.title || conv.title === 'New Conversation' || conv.messageCount <= 1)) {
        generateConversationTitle(prompt)
          .then(async (smartTitle) => {
            if (smartTitle) {
              await updateConversation(activeChatId, { title: smartTitle }, userId);
              sendEvent('title_update', { chatId: activeChatId, title: smartTitle });
            }
          })
          .catch(() => {});
      }

      res.end();
    };

    // Check if this message relates to creating or editing the student's Study Planner Calendar
    const pendingMsg = await findLatestPendingActionMessage(activeChatId, userId);
    const lastAssistantMsg = [...history].reverse().find((h) => h.role === 'assistant');
    const inStudyPlanFollowUp = Boolean(
      lastAssistantMsg &&
        /exam\s*date|free\s*(study\s*)?hours|weak\s*subjects|which\s*subjects|subjects\s+are\s+you|study\s*plan|which\s*(college\s*)?course|course\s+are\s+you|enrolled\s+in|your\s+course/i.test(
          lastAssistantMsg.content
        )
    );
    const studyPlanKeywordHit =
      /study\s*plan|study\s*schedule|timetable|my\s*calendar|revision\s*plan|prep\s*plan|exam\s*plan|plan\s+for\s+(my\s+)?exam|create\s+(a\s+|my\s+)?plan|make\s+(a\s+|my\s+)?plan|build\s+(a\s+|my\s+)?plan|tomorrow'?s?\s+plan|today'?s?\s+plan|change\s+(today|tomorrow|my|\d)|edit\s+(today|tomorrow|my|\d)|update\s+(today|tomorrow|my|\d)|replace\s+(my\s+)?plan|add\s+.+\s+(to|on)\s+(today|tomorrow|my\s*plan|calendar|\d)|remove\s+.+\s+from\s+(today|tomorrow|my\s*plan|calendar|\d)/i.test(
        prompt
      );

    if (!isGreeting && (pendingMsg || inStudyPlanFollowUp || studyPlanKeywordHit)) {
      const todayIso = getSafeTodayIso(todayDate);
      const existingPlan = await getStudyPlan(userId);
      const { course: savedCourse, timetables, timetable: userTimetable } = await getCourseTimetableForUser(userId);
      const availableCourses = timetables.map((t) => t.course);
      const intentResult = await analyzeStudyPlanChatIntent({
        prompt,
        history,
        todayIso,
        hasExistingPlan: Boolean(existingPlan),
        existingPlanSummary: existingPlan
          ? `"${existingPlan.planTitle}" (${existingPlan.startDate} to ${existingPlan.examDate}, ${existingPlan.freeHoursPerDay}h/day, subjects: ${existingPlan.subjects.join(', ')})`
          : undefined,
        hasPendingAction: Boolean(pendingMsg?.pendingAction),
        pendingActionSummary: pendingMsg?.pendingAction?.summary,
        studentCourse: savedCourse,
        availableCourses,
      });

      if (intentResult.intent === 'confirm_pending' && pendingMsg?.pendingAction) {
        const exec = await executePendingStudyPlanAction(userId, pendingMsg.pendingAction);
        await updateMessagePendingActionStatus(activeChatId, pendingMsg.id, userId, 'confirmed');
        await finishWithCustomReply(exec.replyText, {
          calendarSaved: true,
          updatedPlan: exec.plan,
          resolvedMessageId: pendingMsg.id,
          resolvedStatus: 'confirmed',
        });
        return;
      }

      if (intentResult.intent === 'cancel_pending' && pendingMsg?.pendingAction) {
        await updateMessagePendingActionStatus(activeChatId, pendingMsg.id, userId, 'cancelled');
        await finishWithCustomReply('No problem — I cancelled that change and kept your current calendar as it is.', {
          resolvedMessageId: pendingMsg.id,
          resolvedStatus: 'cancelled',
        });
        return;
      }

      if (intentResult.intent === 'create_plan') {
        const subjects = Array.isArray(intentResult.subjects)
          ? intentResult.subjects.map((s) => String(s).trim()).filter(Boolean)
          : [];
        const examDateParsed =
          typeof intentResult.examDateIso === 'string'
            ? parsePlannerDate(intentResult.examDateIso)
            : null;
        const examDateIso = examDateParsed
          ? `${examDateParsed.year}-${String(examDateParsed.month).padStart(2, '0')}-${String(examDateParsed.day).padStart(2, '0')}`
          : null;
        const freeHours = Number(intentResult.freeHoursPerDay);
        const hasValidHours = Number.isFinite(freeHours) && freeHours > 0 && freeHours <= 16;
        const hasWeakInfo =
          Boolean(intentResult.weakSubjectsProvided) ||
          (Array.isArray(intentResult.weakSubjects) && intentResult.weakSubjects.length > 0);

        const extractedCourse = intentResult.course?.trim() || savedCourse || undefined;
        const missing: string[] = [];
        if (!extractedCourse) missing.push(availableCourses.length > 0 ? `your course (${availableCourses.join(', ')})` : 'your course');
        if (subjects.length === 0) missing.push('subjects');
        if (!examDateIso) missing.push('exam date (e.g. DD-MM-YYYY)');
        if (!hasValidHours) missing.push('free hours per day');
        if (!hasWeakInfo) missing.push('weak subjects (or say "none")');

        if (missing.length > 0) {
          const reply =
            intentResult.assistantReply?.trim() ||
            `I'd love to build your study calendar! Please share: **${missing.join(', ')}**.`;
          await finishWithCustomReply(reply);
          return;
        }

        if (examDateIso! < todayIso) {
          await finishWithCustomReply(
            `That exam date (**${formatDateLabelIso(examDateIso!)}**) is in the past. Please share a date on or after today (**${formatDateLabelIso(todayIso)}**).`
          );
          return;
        }

        // Persist student's course once they provide it
        const matchedTimetable = extractedCourse
          ? findCourseTimetable(timetables, extractedCourse) || userTimetable
          : userTimetable;
        const canonicalCourse = matchedTimetable?.course || extractedCourse;
        if (canonicalCourse && canonicalCourse !== savedCourse) {
          await updateUserCourse(userId, canonicalCourse).catch(() => {});
        }

        const weakSubjects = Array.isArray(intentResult.weakSubjects)
          ? intentResult.weakSubjects.map((s) => String(s).trim()).filter(Boolean)
          : [];
        const planParams = {
          course: canonicalCourse,
          subjects,
          weakSubjects,
          examDate: examDateIso!,
          startDate: todayIso,
          freeHoursPerDay: Math.min(Math.max(freeHours, 0.5), 14),
        };

        // If a plan already exists, ALWAYS ask before replacing it!
        if (existingPlan) {
          const pendingAction = {
            id: 'pa_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            type: 'replace_plan',
            status: 'pending',
            summary: `Replace "${existingPlan.planTitle}" with a new plan from ${formatDateLabelIso(todayIso)} to ${formatDateLabelIso(examDateIso!)} (${planParams.freeHoursPerDay} hrs/day, subjects: ${subjects.join(', ')}).`,
            planParams,
          };
          const reply =
            `You already have a saved study plan (**${existingPlan.planTitle}**, until ${existingPlan.examDateLabel}).\n\n` +
            `Do you want to **replace** it with a new plan for **${subjects.join(', ')}** from ${formatDateLabelIso(todayIso)} to **${formatDateLabelIso(examDateIso!)}** (${planParams.freeHoursPerDay} hrs/day)?`;
          await finishWithCustomReply(reply, { pendingAction });
          return;
        }

        // No existing plan: generate with Gemini structured JSON placed strictly in free time
        const generated = await generateCalendarStudyPlan({
          course: planParams.course,
          subjects: planParams.subjects,
          weakSubjects: planParams.weakSubjects,
          startDateIso: planParams.startDate,
          examDateIso: planParams.examDate,
          freeHoursPerDay: planParams.freeHoursPerDay,
          courseTimetable: matchedTimetable,
        });
        const nowIso = new Date().toISOString();
        const newPlan: SavedStudyPlan = {
          id: 'plan_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
          userId,
          planTitle: generated.planTitle,
          course: planParams.course || 'Exam Preparation',
          subjects: planParams.subjects,
          weakSubjects: planParams.weakSubjects,
          examDate: planParams.examDate,
          examDateLabel: generated.examDateLabel,
          startDate: planParams.startDate,
          freeHoursPerDay: planParams.freeHoursPerDay,
          strategySummary: generated.strategySummary,
          days: generated.days,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        const saved = await saveStudyPlan(newPlan);
        const reply =
          `Plan saved to your calendar! ✅\n\n` +
          `**${saved.planTitle}**\n` +
          `- Course: ${saved.course}${matchedTimetable ? ' (scheduled around your class timetable)' : ''}\n` +
          `- Dates: ${formatDateLabelIso(saved.startDate)} to ${saved.examDateLabel} (${saved.days.length} days)\n` +
          `- Daily pace: ${saved.freeHoursPerDay} hrs/day (free time only)\n` +
          `- Subjects: ${saved.subjects.join(', ')}\n` +
          (saved.weakSubjects.length > 0 ? `- Extra focus: ${saved.weakSubjects.join(', ')}\n` : '') +
          `\nClick **My Calendar** in the sidebar to view or edit your Daily and Weekly schedules.`;
        await finishWithCustomReply(reply, { calendarSaved: true, updatedPlan: saved });
        return;
      }

      if (intentResult.intent === 'edit_day') {
        if (!existingPlan) {
          await finishWithCustomReply(
            "You don't have a saved study plan yet. Tell me your **subjects, exam date, free hours per day, and weak subjects**, and I'll create one for your calendar!"
          );
          return;
        }

        const parsedTarget =
          typeof intentResult.targetDateIso === 'string'
            ? parsePlannerDate(intentResult.targetDateIso)
            : null;
        if (!parsedTarget) {
          await finishWithCustomReply(
            'Which date would you like to update? Please mention a date like **tomorrow** or **DD-MM-YYYY**.'
          );
          return;
        }

        const targetIso = `${parsedTarget.year}-${String(parsedTarget.month).padStart(2, '0')}-${String(parsedTarget.day).padStart(2, '0')}`;
        const targetLabel = formatDateLabelIso(targetIso);
        const existingDay = existingPlan.days.find((d) => d.date === targetIso);
        const previousSessions: StudyPlanSession[] = existingDay ? existingDay.sessions : [];

        let proposedSessions: StudyPlanSession[] = [];
        const editMode = intentResult.editMode || 'replace';

        if (editMode === 'delete') {
          if (intentResult.deleteSubject) {
            const needle = intentResult.deleteSubject.toLowerCase();
            proposedSessions = previousSessions.filter(
              (s) => !s.subject.toLowerCase().includes(needle)
            );
          } else {
            proposedSessions = [];
          }
        } else if (editMode === 'add') {
          const added = sanitizeSessionsInput(intentResult.sessions || [], `sess_${targetIso}`);
          proposedSessions = [...previousSessions, ...added];
        } else {
          proposedSessions = sanitizeSessionsInput(intentResult.sessions || [], `sess_${targetIso}`);
        }

        if (editMode !== 'delete' && proposedSessions.length === 0) {
          await finishWithCustomReply(
            `Please tell me what subject and duration you'd like to schedule for **${targetLabel}** (for example: "DBMS for 2 hours").`
          );
          return;
        }

        // Ensure proposed chat day edits fit strictly into free time with zero overlaps
        if (editMode !== 'delete' && proposedSessions.length > 0) {
          const dayClasses = getClassesForDate(userTimetable, targetIso);
          const weekday = getWeekdayName(targetIso);
          const isWeekend = weekday === 'Saturday' || weekday === 'Sunday';
          const validation = validateDayStudyBlocks(proposedSessions, dayClasses);
          if (!validation.ok) {
            const totalRequestedMins = Math.max(
              proposedSessions.reduce((s, x) => s + x.durationMinutes, 0),
              60
            );
            proposedSessions = placeStudyBlocksInFreeTime(
              proposedSessions,
              dayClasses,
              totalRequestedMins,
              isWeekend
            );
          }
        }

        const pendingAction = {
          id: 'pa_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          type: 'edit_day',
          status: 'pending',
          summary: `Update ${targetLabel} only (other days stay unchanged).`,
          dayUpdate: {
            date: targetIso,
            dateLabel: targetLabel,
            theme: existingDay?.theme || 'Custom Study Day',
            sessions: proposedSessions,
            previousSessions,
          },
        };

        const reply =
          `Please confirm updating **${targetLabel}** (other days will not change):\n\n` +
          `**Current plan:**\n${formatSessionsListForChat(previousSessions)}\n\n` +
          `**New plan:**\n${formatSessionsListForChat(proposedSessions)}\n\n` +
          `Confirm to save this change to your calendar?`;

        await finishWithCustomReply(reply, { pendingAction });
        return;
      }
    }

    let systemInstructionOverride: string | undefined = undefined;

    // Retrieve document chunks from Pinecone using llama-text-embed-v2 (input_type: "query")
    if (!isGreeting && !isEventQuery) {
      try {
        const topChunks = await searchPineconeChunks(prompt, 4);
        const contextBlocks = topChunks
          .map((c, i) => `[EXCERPT ${i + 1}]\n${c.text}`)
          .join('\n\n---\n\n');
        systemInstructionOverride = getDocumentRagSystemInstruction(contextBlocks);
      } catch (vecErr: any) {
        console.warn('Pinecone search notice:', vecErr.message);
        systemInstructionOverride = getDocumentRagSystemInstruction('');
      }
    }

    await streamGeminiResponse({
      prompt,
      history,
      mode: mode || conv.mode,
      model: model || 'gemini-helium',
      systemInstructionOverride,
      onDelta: (chunk) => {
        sendEvent('delta', { text: chunk });
      },
      onComplete: async (fullText) => {
        const assistantMessage: ChatMessage = {
          id: 'msg_' + Date.now() + '_assistant',
          chatId: activeChatId,
          userId,
          role: 'assistant',
          content: fullText,
          createdAt: new Date().toISOString(),
          mode: mode || conv?.mode,
          model: 'gemini-helium',
        };
        await saveMessage(assistantMessage);

        sendEvent('complete', {
          message: assistantMessage,
          chatId: activeChatId,
          title: conv?.title,
        });

        // Non-blocking async title generation
        if (conv && (!conv.title || conv.title === 'New Conversation' || conv.messageCount <= 1)) {
          generateConversationTitle(prompt)
            .then(async (smartTitle) => {
              if (smartTitle) {
                await updateConversation(activeChatId, { title: smartTitle }, userId);
                sendEvent('title_update', {
                  chatId: activeChatId,
                  title: smartTitle,
                });
              }
            })
            .catch(() => {});
        }

        res.end();
      },
      onError: (err) => {
        console.error('Streaming error from Gemini:', err);
        sendEvent('error', {
          message: err.message || 'Gemini streaming encountered an error',
        });
        res.end();
      },
    });
  } catch (err: any) {
    console.error('Stream setup error:', err);
    sendEvent('error', {
      message: err.message || 'Failed to initialize chat stream',
    });
    res.end();
  }
});

// ==================== DOCUMENTS & VECTOR SEARCH APIS (ADMIN ONLY) ====================

// List all uploaded college documents
app.get('/api/documents', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const [documents, allChunks, pinecone] = await Promise.all([
      getCollegeDocuments(),
      getCollegeChunks(),
      getPineconeStatus(),
    ]);
    res.json({
      documents,
      totalChunks: pinecone.connected ? pinecone.recordCount : allChunks.length,
      atlasChunks: allChunks.length,
      storage: getDatabaseStatus().storageType,
      vectorStore: pinecone.connected ? `Pinecone (${pinecone.indexName})` : 'Pinecone (Disconnected)',
      pinecone,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch documents' });
  }
});

// Upload and chunk a TXT or PDF file, index chunks in Pinecone (llama-text-embed-v2), save metadata in Atlas
app.post('/api/documents/upload', requireAuth, requireRole('admin'), async (req, res) => {
  const { fileName, fileType, fileData, textContent } = req.body;

  if (!fileName || (!fileData && !textContent)) {
    return res.status(400).json({ error: 'fileName and fileData/textContent are required' });
  }

  const documentId = 'doc_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);

  try {
    let rawText = '';
    const isPdf = fileType?.toLowerCase().includes('pdf') || fileName.toLowerCase().endsWith('.pdf');

    if (textContent) {
      rawText = textContent;
    } else if (isPdf && fileData) {
      const buffer = Buffer.from(fileData, 'base64');
      rawText = await extractTextFromPdf(buffer);
    } else if (fileData) {
      rawText = Buffer.from(fileData, 'base64').toString('utf-8');
    }

    if (!rawText || !rawText.trim()) {
      return res.status(400).json({ error: 'Could not extract readable text from the file.' });
    }

    const chunks = await processDocumentAndGenerateEmbeddings({
      documentId,
      fileName,
      rawText,
    });

    // Store & embed chunks in Pinecone (integrated llama-text-embed-v2, input_type: "passage")
    const pineconeResult = await upsertDocumentChunksToPinecone(chunks);
    const pcStatus = await getPineconeStatus();

    const doc: CollegeDocument = {
      id: documentId,
      name: fileName,
      type: isPdf ? 'pdf' : 'txt',
      size: rawText.length,
      chunkCount: chunks.length,
      uploadedAt: new Date().toISOString(),
      description: `Indexed ${chunks.length} chunks in Pinecone (${pcStatus.model || 'llama-text-embed-v2'}, ${pcStatus.dimension || 1024}-dim)`,
    };

    // Keep document metadata and raw text in MongoDB Atlas (no embedding vectors stored in Atlas)
    await saveCollegeDocument(doc, chunks);

    res.status(201).json({
      success: true,
      document: doc,
      chunkCount: chunks.length,
      pineconeUpserted: pineconeResult.upsertedCount,
      embedTotalTokens: pineconeResult.embedTotalTokens,
    });
  } catch (err: any) {
    console.error('Document upload error:', err);
    res.status(500).json({ error: err.message || 'Failed to process document and index in Pinecone' });
  }
});

// 1-Click Load the attached Sunrise Institute of Technology & Science (SITS) file
app.post('/api/documents/load-sample', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const samplePath = path.resolve(__dirname, 'public/assets/aistudio/college_full_data_c906eed1.txt');
    if (!fs.existsSync(samplePath)) {
      return res.status(404).json({ error: 'Sample file not found at expected path.' });
    }

    const rawText = fs.readFileSync(samplePath, 'utf-8');
    const fileName = 'college_full_data_c906eed1.txt';
    const documentId = 'doc_sits_handbook_' + Date.now();

    const chunks = await processDocumentAndGenerateEmbeddings({
      documentId,
      fileName,
      rawText,
    });

    const pineconeResult = await upsertDocumentChunksToPinecone(chunks);

    const doc: CollegeDocument = {
      id: documentId,
      name: fileName,
      type: 'txt',
      size: rawText.length,
      chunkCount: chunks.length,
      uploadedAt: new Date().toISOString(),
      description: 'Sunrise Institute of Technology and Science (SITS) College Handbook (Pinecone indexed)',
    };

    await saveCollegeDocument(doc, chunks);

    res.status(201).json({
      success: true,
      document: doc,
      chunkCount: chunks.length,
      pineconeUpserted: pineconeResult.upsertedCount,
    });
  } catch (err: any) {
    console.error('Load sample document error:', err);
    res.status(500).json({ error: err.message || 'Failed to load sample document' });
  }
});

// Delete document chunks from Pinecone and metadata/text from Atlas
app.delete('/api/documents/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const pineconeResult = await deleteDocumentChunksFromPinecone(req.params.id);
    const result = await deleteCollegeDocument(req.params.id);
    if (!result.deletedDocument && result.deletedChunks === 0 && pineconeResult.deletedCount === 0) {
      return res.status(404).json({ error: 'Document not found.' });
    }
    res.json({
      success: true,
      id: req.params.id,
      deletedChunks: result.deletedChunks,
      deletedPineconeChunks: pineconeResult.deletedCount,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to delete document from Pinecone and MongoDB Atlas' });
  }
});

// Sync existing Atlas document chunks into Pinecone (admin utility)
app.post('/api/documents/sync-pinecone', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const allChunks = await getCollegeChunks();
    if (allChunks.length === 0) {
      return res.json({ success: true, syncedCount: 0, message: 'No document chunks found in MongoDB Atlas.' });
    }
    const syncRes = await syncAtlasChunksToPinecone(allChunks);
    const pinecone = await getPineconeStatus(true);
    res.json({
      success: true,
      syncedCount: syncRes.upsertedCount,
      embedTotalTokens: syncRes.embedTotalTokens,
      pinecone,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to sync chunks to Pinecone' });
  }
});

// Inspect document chunks
app.get('/api/documents/:id/chunks', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const chunks = await getCollegeChunks(req.params.id);
    res.json(chunks);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to get chunks' });
  }
});

// Direct Pinecone semantic search test endpoint (uses llama-text-embed-v2 query embedding)
app.post('/api/documents/search', requireAuth, requireRole('admin'), async (req, res) => {
  const { query, limit = 4 } = req.body;
  if (!query || !String(query).trim()) {
    return res.status(400).json({ error: 'Query is required' });
  }

  try {
    const results = await searchPineconeChunks(String(query), Number(limit) || 4);
    res.json({
      query: String(query).trim(),
      resultsCount: results.length,
      results,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Pinecone search query failed' });
  }
});

// Live Pinecone index configuration and schema details
app.get('/api/documents/vector-index-config', requireAuth, requireRole('admin'), async (req, res) => {
  const pinecone = await getPineconeStatus();
  const dim = pinecone.dimension || 1024;
  const model = pinecone.model || 'llama-text-embed-v2';

  const indexDefinition = {
    name: pinecone.indexName || 'campusgenie',
    deploymentType: pinecone.deploymentType || 'managed',
    embedField: pinecone.embedField,
    titleField: pinecone.titleField,
    schemaFields: pinecone.schemaFields,
    model,
    dimension: dim,
    metric: pinecone.metric || 'cosine',
    writeInputType: pinecone.writeInputType || 'passage',
    readInputType: pinecone.readInputType || 'query',
    recordCount: pinecone.recordCount,
  };

  res.json({
    database: 'Pinecone',
    collection: pinecone.embedField,
    indexName: pinecone.indexName || 'campusgenie',
    indexDefinition,
    pinecone,
    steps: [
      `1. Connected to Pinecone managed-schema index "${pinecone.indexName || 'campusgenie'}" using PINECONE_API_KEY.`,
      `2. Document chunks are stored with fields "${pinecone.titleField}" and "${pinecone.embedField}" via index.documents.upsert().`,
      `3. Pinecone automatically generates ${dim}-dim ${model} embeddings with input_type="${pinecone.writeInputType || 'passage'}" on upload.`,
      `4. Student questions call index.documents.search() with input_type="${pinecone.readInputType || 'query'}" and Gemini answers only from retrieved text.`,
      '5. Users, chats, messages, notes, events, study plans, and document metadata stay in MongoDB Atlas.',
    ],
  });
});

// ==================== STUDY PLANNER GENERATOR (STRUCTURED JSON) ====================
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function parsePlannerDate(raw: string): {
  year: number;
  month: number;
  day: number;
  utcMs: number;
  ddmmyyyy: string;
  label: string;
} | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();

  let year: number;
  let month: number;
  let day: number;

  // Prefer DD-MM-YYYY (also accepts DD/MM/YYYY or DD.MM.YYYY)
  const dmyMatch = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmyMatch) {
    day = Number(dmyMatch[1]);
    month = Number(dmyMatch[2]);
    year = Number(dmyMatch[3]);
  } else {
    // Also accept canonical YYYY-MM-DD from native date pickers
    const ymdMatch = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    if (!ymdMatch) return null;
    year = Number(ymdMatch[1]);
    month = Number(ymdMatch[2]);
    day = Number(ymdMatch[3]);
  }

  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }

  const dd = String(day).padStart(2, '0');
  const mm = String(month).padStart(2, '0');
  return {
    year,
    month,
    day,
    utcMs: dt.getTime(),
    ddmmyyyy: `${dd}-${mm}-${year}`,
    label: `${day} ${MONTH_NAMES[month - 1]} ${year}`,
  };
}

// ==================== USER COURSE & COLLEGE TIMETABLE APIS ====================
app.put('/api/auth/course', requireAuth, async (req, res) => {
  const rawCourse = typeof req.body?.course === 'string' ? req.body.course.trim() : '';
  if (!rawCourse || rawCourse.length > 80) {
    return res.status(400).json({ error: 'Please select or enter a valid course name.' });
  }
  try {
    const timetables = await loadTimetablesFromAtlas();
    const matched = findCourseTimetable(timetables, rawCourse);
    const courseToSave = matched ? matched.course : rawCourse;
    const updatedUser = await updateUserCourse(req.user!.sub, courseToSave);
    if (!updatedUser) {
      return res.status(404).json({ error: 'User account not found.' });
    }
    res.json({
      user: updatedUser,
      timetable: matched || null,
      courses: timetables.map((t) => ({ course: t.course, label: t.label })),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to save course.' });
  }
});

app.get('/api/timetable', requireAuth, async (req, res) => {
  try {
    const requestedCourse = typeof req.query?.course === 'string' ? req.query.course.trim() : undefined;
    const { course, timetables, timetable } = await getCourseTimetableForUser(
      req.user!.sub,
      requestedCourse
    );
    res.json({
      course: course || null,
      timetable,
      courses: timetables.map((t) => ({ course: t.course, label: t.label })),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load class timetable.' });
  }
});

// ==================== SAVED STUDY PLAN CALENDAR APIS (PER USER) ====================
app.get('/api/study-plan', requireAuth, async (req, res) => {
  try {
    const plan = await getStudyPlan(req.user!.sub);
    res.json({ plan });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load study plan' });
  }
});

app.put('/api/study-plan/days/:date', requireAuth, async (req, res) => {
  const parsed = parsePlannerDate(req.params.date);
  if (!parsed) {
    return res.status(400).json({ error: 'Invalid date. Use YYYY-MM-DD format.' });
  }
  const isoDate = `${parsed.year}-${String(parsed.month).padStart(2, '0')}-${String(parsed.day).padStart(2, '0')}`;
  const rawSessions = req.body?.sessions;
  if (!Array.isArray(rawSessions)) {
    return res.status(400).json({ error: 'sessions array is required.' });
  }

  const sessions = sanitizeSessionsInput(rawSessions, `sess_${isoDate}`);
  const theme = typeof req.body?.theme === 'string' ? req.body.theme.trim().slice(0, 120) : undefined;

  try {
    const { timetable } = await getCourseTimetableForUser(req.user!.sub);
    const dayClasses = getClassesForDate(timetable, isoDate);
    const validation = validateDayStudyBlocks(sessions, dayClasses);
    if (!validation.ok) {
      return res.status(400).json({ error: validation.error });
    }

    const updated = await updateStudyPlanDay(req.user!.sub, isoDate, parsed.label, sessions, theme);
    if (!updated) {
      return res.status(404).json({ error: 'No saved study plan found for your account.' });
    }
    res.json({ plan: updated });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to update day in study plan' });
  }
});

app.patch('/api/study-plan/days/:date/sessions/:sessionId', requireAuth, async (req, res) => {
  const parsed = parsePlannerDate(req.params.date);
  if (!parsed) {
    return res.status(400).json({ error: 'Invalid date. Use YYYY-MM-DD format.' });
  }
  const isoDate = `${parsed.year}-${String(parsed.month).padStart(2, '0')}-${String(parsed.day).padStart(2, '0')}`;
  const sessionId = String(req.params.sessionId || '').trim();
  const completed = Boolean(req.body?.completed);
  if (!sessionId) {
    return res.status(400).json({ error: 'sessionId is required.' });
  }

  try {
    const updated = await toggleStudyPlanSessionCompleted(req.user!.sub, isoDate, sessionId, completed);
    if (!updated) {
      return res.status(404).json({ error: 'Study block not found for your account.' });
    }
    res.json({ plan: updated });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to update study block status.' });
  }
});

app.post('/api/study-plan/confirm', requireAuth, async (req, res) => {
  const { chatId, messageId, action } = req.body || {};
  if (!chatId || !messageId || (action !== 'confirm' && action !== 'cancel')) {
    return res.status(400).json({ error: 'chatId, messageId, and action (confirm|cancel) are required.' });
  }

  const userId = req.user!.sub;
  try {
    const conv = await getConversation(chatId, userId);
    if (!conv) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    const msgs = await getMessages(chatId, userId);
    const targetMsg = msgs.find((m) => m.id === messageId && m.role === 'assistant');
    if (!targetMsg || !targetMsg.pendingAction) {
      return res.status(404).json({ error: 'Pending confirmation action not found.' });
    }
    if (targetMsg.pendingAction.status !== 'pending') {
      return res.status(409).json({ error: `This action was already ${targetMsg.pendingAction.status}.` });
    }

    if (action === 'cancel') {
      await updateMessagePendingActionStatus(chatId, messageId, userId, 'cancelled');
      const assistantMessage: ChatMessage = {
        id: 'msg_' + Date.now() + '_assistant',
        chatId,
        userId,
        role: 'assistant',
        content: 'No problem — I cancelled that change and kept your current calendar as it is.',
        createdAt: new Date().toISOString(),
        mode: conv.mode,
        model: 'gemini-3.5-flash-lite',
      };
      await saveMessage(assistantMessage);
      return res.json({ status: 'cancelled', assistantMessage, updatedMessageId: messageId });
    }

    const exec = await executePendingStudyPlanAction(userId, targetMsg.pendingAction);
    await updateMessagePendingActionStatus(chatId, messageId, userId, 'confirmed');
    const assistantMessage: ChatMessage = {
      id: 'msg_' + Date.now() + '_assistant',
      chatId,
      userId,
      role: 'assistant',
      content: exec.replyText,
      createdAt: new Date().toISOString(),
      mode: conv.mode,
      model: 'gemini-3.5-flash-lite',
      calendarSaved: true,
    };
    await saveMessage(assistantMessage);
    res.json({
      status: 'confirmed',
      plan: exec.plan,
      assistantMessage,
      updatedMessageId: messageId,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to apply calendar confirmation' });
  }
});

app.delete('/api/study-plan', requireAuth, async (req, res) => {
  try {
    const deleted = await deleteStudyPlan(req.user!.sub);
    if (!deleted) {
      return res.status(404).json({ error: 'No saved study plan found.' });
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to delete study plan' });
  }
});

// Campus Study Notes & Bookmarks (authenticated, strictly scoped per user)
app.get('/api/notes', requireAuth, async (req, res) => {
  try {
    const notes = await getNotes(req.user!.sub);
    res.json(notes);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to get notes' });
  }
});

app.post('/api/notes', requireAuth, async (req, res) => {
  try {
    const { title, category, content } = req.body || {};
    const note = await saveNote({
      id: 'note_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      userId: req.user!.sub,
      title: typeof title === 'string' && title.trim() ? title.trim().slice(0, 160) : 'Campus Note',
      category: typeof category === 'string' && category.trim() ? category.trim().slice(0, 60) : 'General',
      content: typeof content === 'string' ? content : '',
      createdAt: new Date().toISOString(),
    });
    res.status(201).json(note);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to save note' });
  }
});

app.delete('/api/notes/:id', requireAuth, async (req, res) => {
  try {
    const deleted = await deleteNote(req.params.id, req.user!.sub);
    if (!deleted) {
      return res.status(404).json({ error: 'Note not found' });
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to delete note' });
  }
});

// ==================== CAMPUS EVENTS API ====================
const ALLOWED_EVENT_CATEGORIES = new Set<CampusEvent['category']>([
  'Technical',
  'Cultural',
  'Sports',
  'Career',
  'Academic',
]);

function validateEventPayload(body: any, isPartial: boolean = false): {
  error?: string;
  fields?: Partial<CampusEvent>;
} {
  if (!body || typeof body !== 'object') {
    return { error: 'Invalid event payload.' };
  }

  const fields: Partial<CampusEvent> = {};

  if (!isPartial || body.title !== undefined) {
    if (typeof body.title !== 'string' || body.title.trim().length < 2) {
      return { error: 'Event title is required (at least 2 characters).' };
    }
    fields.title = body.title.trim().slice(0, 120);
  }

  if (!isPartial || body.date !== undefined) {
    const parsed = typeof body.date === 'string' ? parsePlannerDate(body.date) : null;
    if (!parsed) {
      return { error: 'Event date must be a valid YYYY-MM-DD or DD-MM-YYYY date.' };
    }
    const mm = String(parsed.month).padStart(2, '0');
    const dd = String(parsed.day).padStart(2, '0');
    fields.date = `${parsed.year}-${mm}-${dd}`;
    fields.dateLabel = parsed.label;
  }

  if (!isPartial || body.time !== undefined) {
    if (typeof body.time !== 'string' || !body.time.trim()) {
      return { error: 'Event time is required.' };
    }
    fields.time = body.time.trim().slice(0, 40);
  }

  if (!isPartial || body.venue !== undefined) {
    if (typeof body.venue !== 'string' || !body.venue.trim()) {
      return { error: 'Event venue is required.' };
    }
    fields.venue = body.venue.trim().slice(0, 120);
  }

  if (!isPartial || body.organizer !== undefined) {
    if (typeof body.organizer !== 'string' || !body.organizer.trim()) {
      return { error: 'Event organizer is required.' };
    }
    fields.organizer = body.organizer.trim().slice(0, 120);
  }

  if (!isPartial || body.category !== undefined) {
    if (typeof body.category !== 'string' || !ALLOWED_EVENT_CATEGORIES.has(body.category as CampusEvent['category'])) {
      return { error: 'Category must be Technical, Cultural, Sports, Career, or Academic.' };
    }
    fields.category = body.category as CampusEvent['category'];
  }

  if (!isPartial || body.description !== undefined) {
    if (typeof body.description !== 'string' || !body.description.trim()) {
      return { error: 'Event description is required.' };
    }
    fields.description = body.description.trim().slice(0, 600);
  }

  if (body.seatsTotal !== undefined && body.seatsTotal !== '') {
    const seats = Number(body.seatsTotal);
    if (!Number.isFinite(seats) || seats < 1 || seats > 100000) {
      return { error: 'Seats total must be a positive number.' };
    }
    fields.seatsTotal = Math.round(seats);
  }

  return { fields };
}

// View events (students & admin)
app.get('/api/events', requireAuth, async (req, res) => {
  try {
    const { category, search, upcomingOnly } = req.query;
    const events = await getEventsFromDb({
      category: typeof category === 'string' ? category : undefined,
      search: typeof search === 'string' ? search : undefined,
      upcomingOnly: upcomingOnly === 'true',
    });
    res.json(events);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch events' });
  }
});

// Add event (admin only)
app.post('/api/events', requireAuth, requireRole('admin'), async (req, res) => {
  const { error, fields } = validateEventPayload(req.body, false);
  if (error || !fields) {
    return res.status(400).json({ error: error || 'Invalid event data' });
  }

  try {
    const newEvent: CampusEvent = {
      id: 'evt_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
      title: fields.title!,
      date: fields.date!,
      dateLabel: fields.dateLabel!,
      time: fields.time!,
      venue: fields.venue!,
      organizer: fields.organizer!,
      category: fields.category!,
      description: fields.description!,
      seatsTotal: fields.seatsTotal || 100,
      registeredCount: 0,
    };
    const saved = await createEvent(newEvent);
    res.status(201).json(saved);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to create event' });
  }
});

// Edit event (admin only)
const handleUpdateEvent = async (req: express.Request, res: express.Response) => {
  const { error, fields } = validateEventPayload(req.body, true);
  if (error || !fields) {
    return res.status(400).json({ error: error || 'Invalid event data' });
  }

  try {
    const updated = await updateEvent(req.params.id, fields);
    if (!updated) {
      return res.status(404).json({ error: 'Event not found' });
    }
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to update event' });
  }
};
app.put('/api/events/:id', requireAuth, requireRole('admin'), handleUpdateEvent);
app.patch('/api/events/:id', requireAuth, requireRole('admin'), handleUpdateEvent);

// Delete event (admin only)
app.delete('/api/events/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const deleted = await deleteEvent(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Event not found' });
    }
    res.json({ success: true, id: req.params.id });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to delete event' });
  }
});

app.post('/api/events/seed', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const count = await seedEventsIfEmpty();
    res.json({ success: true, count });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to seed events' });
  }
});

app.post('/api/events/:id/register', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const updated = await registerForEvent(req.params.id);
    if (!updated) {
      return res.status(404).json({ error: 'Event not found' });
    }
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to register for event' });
  }
});

// Campus Intel & Live tools
app.get('/api/campus/intel', requireAuth, (req, res) => {
  res.json({
    diningHalls: [
      {
        id: 'd1',
        name: 'The Commons Dining Center',
        status: 'Open until 10:00 PM',
        crowd: 'Moderate (42% capacity)',
        featured: 'Grilled Salmon Bowl, Vegan Thai Red Curry, Artisan Pizza Bar',
        dietary: ['Halal Available', 'Gluten-Free Station', 'Vegan'],
      },
      {
        id: 'd2',
        name: 'Hilltop Food Hall',
        status: 'Open until 8:30 PM',
        crowd: 'Busy (78% capacity)',
        featured: 'Custom Burrito Bowls, Poke Bowls, Smoothie Bar',
        dietary: ['Vegetarian', 'Dairy-Free Options'],
      },
      {
        id: 'd3',
        name: 'Engineering Cafe & Late Night',
        status: 'Open until 1:00 AM',
        crowd: 'Quiet (22% capacity)',
        featured: 'Nitro Cold Brew, Hot Paninis, Pre-packaged Bento Boxes',
        dietary: ['Kosher Certified Items', 'Quick Grab'],
      },
    ],
    studySpaces: [
      {
        id: 's1',
        name: 'Main Library 4th Floor Silent Quad',
        seatsAvailable: 34,
        noiseLevel: 'Silent Study',
        amenities: ['Power Outlets every seat', 'High-speed Wi-Fi', 'Natural Sunlight'],
      },
      {
        id: 's2',
        name: 'Student Innovation Hub (Level 2)',
        seatsAvailable: 12,
        noiseLevel: 'Collaborative Group',
        amenities: ['Whiteboards', '4K Presentation Monitors', 'Standing Desks'],
      },
      {
        id: 's3',
        name: 'Science & Engineering Library Tech Pods',
        seatsAvailable: 8,
        noiseLevel: 'Whisper Only',
        amenities: ['Dual Monitor Stations', '3D Printer Access nearby'],
      },
    ],
    academicDeadlines: [
      { id: 'a1', title: 'Course Drop with "W" Deadline', date: 'In 6 days', type: 'urgent' },
      { id: 'a2', title: 'Spring Registration Appointment Times Posted', date: 'In 12 days', type: 'info' },
      { id: 'a3', title: 'Final Exams Week Commences', date: 'In 24 days', type: 'warning' },
    ],
  });
});

// Return clean JSON 404 for unmatched /api routes (instead of HTML SPA fallback)
app.use('/api', (req, res) => {
  res.status(404).json({ error: `API endpoint not found: ${req.method} ${req.originalUrl}` });
});

// Return clean JSON error responses for malformed JSON bodies or unexpected API errors
app.use('/api', (err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Invalid JSON request body.' });
    return;
  }
  if (res.headersSent) {
    next(err);
    return;
  }
  res.status(typeof err?.status === 'number' ? err.status : 500).json({
    error: err?.message || 'Internal server error.',
  });
});

// Setup Vite in Dev or Static files in Prod (skipped inside serverless runtimes)
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const httpServer = http.createServer(app);
  const hmrDisabled = process.env.DISABLE_HMR === 'true';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: !hmrDisabled,
        watch: hmrDisabled ? null : {},
        ws: {
          server: httpServer,
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`🧞‍♂️ CampusGenie server active on http://0.0.0.0:${port}`);
    console.log(`📡 MongoDB Atlas status: ${getDatabaseStatus().storageType}`);
  });
}

if (!isServerless) {
  startServer().catch((err) => {
    console.error('Fatal server boot error:', err);
    process.exit(1);
  });
}

export { app };
export default app;
