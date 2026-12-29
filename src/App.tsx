import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Sidebar, AppView } from './components/Sidebar';
import { ChatHeader } from './components/ChatHeader';
import { ChatMessages } from './components/ChatMessages';
import { ChatInput } from './components/ChatInput';
import { AtlasStatusModal } from './components/AtlasStatusModal';
import { StudyNotesModal } from './components/StudyNotesModal';
import { DocumentsPage } from './components/DocumentsPage';
import { MyCalendarPage } from './components/MyCalendarPage';
import { EventsPage } from './components/EventsPage';
import { AdminStudentsPage } from './components/AdminStudentsPage';
import { AdminDbInspectPage } from './components/AdminDbInspectPage';
import { AuthPages, AuthPageMode } from './components/AuthPages';
import { Conversation, ChatMessage, DatabaseStatus, AuthUser } from './types';
import { apiFetch, setAuthToken, setUnauthorizedHandler } from './utils/api';
import { AlertTriangle, X } from 'lucide-react';

export default function App() {
  // Authentication state (JWT token kept strictly in JS memory via api.ts)
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authPage, setAuthPage] = useState<AuthPageMode>('student-login');

  const [currentView, setCurrentView] = useState<AppView>('chat');
  const [documentsCount, setDocumentsCount] = useState<number>(0);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>('gemini-helium');
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [streamingText, setStreamingText] = useState<string>('');
  const [dbStatus, setDbStatus] = useState<DatabaseStatus | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);

  // Modals and Drawer states
  const [isOpenMobile, setIsOpenMobile] = useState<boolean>(false);
  const [isAtlasModalOpen, setIsAtlasModalOpen] = useState<boolean>(false);
  const [isNotesModalOpen, setIsNotesModalOpen] = useState<boolean>(false);
  const [calendarRefreshTrigger, setCalendarRefreshTrigger] = useState<number>(0);
  const [confirmingMessageId, setConfirmingMessageId] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);

  const clearClientSession = useCallback((nextAuthPage: AuthPageMode = 'student-login') => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setAuthToken(null);
    setCurrentUser(null);
    setAuthPage(nextAuthPage);
    setCurrentView('chat');
    setConversations([]);
    setActiveChatId(null);
    setMessages([]);
    setDocumentsCount(0);
    setDbStatus(null);
    setIsStreaming(false);
    setStreamingText('');
    setErrorMessage(null);
    setLastFailedPrompt(null);
    setIsAtlasModalOpen(false);
    setIsNotesModalOpen(false);
    setIsOpenMobile(false);
    setCalendarRefreshTrigger(0);
    setConfirmingMessageId(null);
  }, []);

  // Auto-logout whenever any protected API responds with 401
  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearClientSession('student-login');
    });
    return () => {
      setUnauthorizedHandler(null);
    };
  }, [clearClientSession]);

  const handleAuthSuccess = (token: string, user: AuthUser) => {
    setAuthToken(token);
    setCurrentUser(user);
    setCurrentView('chat');
    setConversations([]);
    setActiveChatId(null);
    setMessages([]);
    setErrorMessage(null);
    setLastFailedPrompt(null);
  };

  const handleLogout = async () => {
    const nextPage: AuthPageMode = currentUser?.role === 'admin' ? 'admin-login' : 'student-login';
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless of network error
    }
    clearClientSession(nextPage);
  };

  // Fetch Database Status (admin only)
  const fetchDbStatus = useCallback(async () => {
    if (currentUser?.role !== 'admin') return;
    try {
      const res = await apiFetch('/api/db/status');
      if (!res.ok) return;
      const data = await res.json();
      setDbStatus(data);
    } catch (err) {
      console.error('Failed to fetch DB status:', err);
    }
  }, [currentUser?.role]);

  // Load Messages for a Conversation
  const loadMessages = useCallback(async (chatId: string) => {
    try {
      const res = await apiFetch(`/api/conversations/${encodeURIComponent(chatId)}/messages`);
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data)) {
        setMessages(data);
      }
    } catch (err) {
      console.error('Failed to load messages for chat:', chatId, err);
    }
  }, []);

  // Fetch Conversations scoped to current user
  const fetchConversations = useCallback(async (autoSelectFirst = false) => {
    if (!currentUser) return;
    try {
      const res = await apiFetch('/api/conversations');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data)) {
        setConversations(data);
        if (autoSelectFirst && data.length > 0) {
          setActiveChatId(data[0].id);
          loadMessages(data[0].id);
        }
      }
    } catch (err) {
      console.error('Failed to load conversations:', err);
    }
  }, [currentUser, loadMessages]);

  // Load count of uploaded documents in Atlas (admin only)
  const fetchDocumentsCount = useCallback(async () => {
    if (currentUser?.role !== 'admin') return;
    try {
      const res = await apiFetch('/api/documents');
      if (!res.ok) return;
      const data = await res.json();
      setDocumentsCount(data.documents?.length || 0);
    } catch (err) {
      console.error('Failed to load documents count:', err);
    }
  }, [currentUser?.role]);

  useEffect(() => {
    if (!currentUser) return;
    fetchConversations(true);
    if (currentUser.role === 'admin') {
      fetchDbStatus();
      fetchDocumentsCount();
    }
  }, [currentUser, fetchConversations, fetchDbStatus, fetchDocumentsCount]);

  // Global keyboard shortcuts (Ctrl+N or Cmd+K for New Chat)
  useEffect(() => {
    if (!currentUser) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'n')) {
        e.preventDefault();
        handleNewChat();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  // When activeChatId changes, fetch messages
  const handleSelectChat = (chatId: string) => {
    if (isStreaming) {
      handleStopStreaming();
    }
    setActiveChatId(chatId);
    setStreamingText('');
    setErrorMessage(null);
    loadMessages(chatId);
    setCurrentView('chat');
  };

  // Authentic ChatGPT-style New Chat: resets the view to blank canvas ready for new prompt
  const handleNewChat = () => {
    if (isStreaming) {
      handleStopStreaming();
    }
    setActiveChatId(null);
    setMessages([]);
    setStreamingText('');
    setErrorMessage(null);
  };

  // Rename Chat
  const handleRenameChat = async (id: string, newTitle: string) => {
    try {
      const res = await apiFetch(`/api/conversations/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: newTitle }),
      });
      if (!res.ok) return;
      const updated = await res.json();
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, title: updated.title } : c))
      );
    } catch (err) {
      console.error('Failed to rename conversation:', err);
    }
  };

  // Pin / Unpin Chat
  const handlePinChat = async (id: string, pinned: boolean) => {
    try {
      const res = await apiFetch(`/api/conversations/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pinned }),
      });
      if (!res.ok) return;
      const updated = await res.json();
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, pinned: updated.pinned } : c))
      );
    } catch (err) {
      console.error('Failed to pin/unpin conversation:', err);
    }
  };

  // Delete Chat (strictly owned by current user on the server)
  const handleDeleteChat = async (id: string) => {
    const res = await apiFetch(`/api/conversations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    let data: any = {};
    try {
      data = await res.json();
    } catch {
      // non-JSON fallback
    }
    if (!res.ok || data.error) {
      const msg = data.error || `Server returned ${res.status} while deleting conversation.`;
      setErrorMessage(`Failed to delete chat: ${msg}`);
      throw new Error(msg);
    }

    const listRes = await apiFetch('/api/conversations');
    const updatedList: Conversation[] = listRes.ok
      ? await listRes.json()
      : conversations.filter((c) => c.id !== id);
    setConversations(updatedList);

    if (activeChatId === id) {
      if (updatedList.length > 0) {
        handleSelectChat(updatedList[0].id);
      } else {
        setActiveChatId(null);
        setMessages([]);
      }
    }
  };

  // Stop Streaming
  const handleStopStreaming = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsStreaming(false);
  };

  // Send Message with SSE Streaming
  const handleSendMessage = async (prompt: string) => {
    if (!prompt.trim() || isStreaming) return;

    let targetChatId = activeChatId;

    const tempUserMsg: ChatMessage = {
      id: 'temp_user_' + Date.now(),
      chatId: targetChatId || 'temp',
      role: 'user',
      content: prompt,
      createdAt: new Date().toISOString(),
      mode: 'concierge',
    };
    setMessages((prev) => [...prev, tempUserMsg]);
    setIsStreaming(true);
    setStreamingText('');

    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    try {
      const now = new Date();
      const todayDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
        now.getDate()
      ).padStart(2, '0')}`;

      const response = await apiFetch('/api/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chatId: targetChatId,
          prompt,
          mode: 'concierge',
          model: selectedModel,
          todayDate,
        }),
        signal: abortController.signal,
      });

      if (!response.ok) {
        let serverErr = `${response.status}: ${response.statusText}`;
        try {
          const errJson = await response.json();
          if (errJson.error) serverErr = errJson.error;
        } catch {
          // keep status text
        }
        throw new Error(serverErr);
      }

      if (!response.body) {
        throw new Error('ReadableStream not supported on this response');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let currentEvent = 'message';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith('event:')) {
            currentEvent = trimmed.replace('event:', '').trim();
          } else if (trimmed.startsWith('data:')) {
            const dataStr = trimmed.replace('data:', '').trim();
            if (!dataStr) continue;

            try {
              const data = JSON.parse(dataStr);

              if (currentEvent === 'init') {
                targetChatId = data.chatId;
                setActiveChatId(data.chatId);
                fetchConversations(false);
              } else if (currentEvent === 'delta') {
                setStreamingText((prev) => prev + (data.text || ''));
              } else if (currentEvent === 'title_update') {
                setConversations((prev) =>
                  prev.map((c) => (c.id === data.chatId ? { ...c, title: data.title } : c))
                );
              } else if (currentEvent === 'complete') {
                const assistantMsg = data.message;
                setMessages((prev) => [
                  ...prev.filter((m) => m.id !== tempUserMsg.id),
                  tempUserMsg,
                  assistantMsg,
                ]);
                setStreamingText('');
                setIsStreaming(false);
                if (data.title) {
                  setConversations((prev) =>
                    prev.map((c) => (c.id === data.chatId ? { ...c, title: data.title } : c))
                  );
                }
                fetchConversations(false);
                if (currentUser?.role === 'admin') {
                  fetchDbStatus();
                }
              } else if (currentEvent === 'study_plan_updated') {
                setCalendarRefreshTrigger((n) => n + 1);
              } else if (currentEvent === 'pending_action_resolved') {
                if (data.messageId && data.status) {
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === data.messageId && m.pendingAction
                        ? { ...m, pendingAction: { ...m.pendingAction, status: data.status } }
                        : m
                    )
                  );
                }
              } else if (currentEvent === 'error') {
                setErrorMessage(data.message || 'Error communicating with Gemini');
                setLastFailedPrompt(prompt);
                setIsStreaming(false);
              }
            } catch {
              // Ignore non-json chunks
            }
          }
        }
      }
    } catch (err: any) {
      if (err.name === 'AbortError') {
        console.log('User stopped generation');
      } else {
        console.error('Streaming request failed:', err);
        setErrorMessage(
          err.message || 'Network stream was disrupted. Please check your connection.'
        );
        setLastFailedPrompt(prompt);
      }
    } finally {
      setIsStreaming(false);
      abortControllerRef.current = null;
    }
  };

  // Confirm or cancel a pending study plan replacement or single-day edit
  const handleConfirmPendingAction = async (
    chatId: string,
    messageId: string,
    action: 'confirm' | 'cancel'
  ) => {
    if (confirmingMessageId || isStreaming) return;
    setConfirmingMessageId(messageId);
    setErrorMessage(null);
    try {
      const res = await apiFetch('/api/study-plan/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chatId, messageId, action }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Server returned ${res.status}`);
      }
      const nextStatus: 'confirmed' | 'cancelled' =
        data.status === 'confirmed' ? 'confirmed' : 'cancelled';
      setMessages((prev) => {
        const updated = prev.map((m) =>
          m.id === (data.updatedMessageId || messageId) && m.pendingAction
            ? { ...m, pendingAction: { ...m.pendingAction, status: nextStatus } }
            : m
        );
        return data.assistantMessage ? [...updated, data.assistantMessage] : updated;
      });
      if (nextStatus === 'confirmed') {
        setCalendarRefreshTrigger((n) => n + 1);
      }
      fetchConversations(false);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to process calendar confirmation.');
    } finally {
      setConfirmingMessageId(null);
    }
  };

  // Regenerate last response
  const handleRegenerate = () => {
    if (messages.length === 0 || isStreaming) return;
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'user') {
        handleSendMessage(messages[i].content);
        return;
      }
    }
  };

  // Clear messages currently shown in the active chat view (does not use window.confirm)
  const handleClearChat = () => {
    if (!activeChatId) return;
    setMessages([]);
    setStreamingText('');
    setErrorMessage(null);
  };

  // Save Note / Bookmark
  const handleSaveNote = async (title: string, content: string) => {
    try {
      const res = await apiFetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          category: 'GENERAL',
          content,
        }),
      });
      if (res.ok) {
        setIsNotesModalOpen(true);
      }
    } catch (err) {
      console.error('Failed to save note:', err);
    }
  };

  // Export conversation to Markdown
  const handleExportChat = () => {
    const activeConv = conversations.find((c) => c.id === activeChatId);
    const title = activeConv?.title || 'CampusGenie Conversation';
    let md = `# ${title}\n`;
    md += `*Exported from CampusGenie • Date: ${new Date().toLocaleString()}*\n\n---\n\n`;

    messages.forEach((m) => {
      const sender = m.role === 'user' ? `🧑 **${currentUser?.name || 'User'}**` : '🧞‍♂️ **CampusGenie**';
      md += `### ${sender} (${new Date(m.createdAt).toLocaleTimeString()}):\n\n${m.content}\n\n---\n\n`;
    });

    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/[^a-zA-Z0-9_-]/g, '_')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Gate application behind separate Student Login, Student Register, and Admin Login pages
  if (!currentUser) {
    return (
      <AuthPages
        mode={authPage}
        onChangeMode={setAuthPage}
        onAuthSuccess={handleAuthSuccess}
      />
    );
  }

  const isAdmin = currentUser.role === 'admin';
  const activeConv = conversations.find((c) => c.id === activeChatId) || null;

  // Guard admin-only views in the UI (server enforces 403 independently on every API)
  const effectiveView: AppView =
    !isAdmin &&
    (currentView === 'documents' ||
      currentView === 'events' ||
      currentView === 'students' ||
      currentView === 'inspect')
      ? 'chat'
      : currentView;

  return (
    <div className="relative flex h-screen w-screen overflow-hidden bg-[#171114] text-slate-100">
      {/* Soft ambient coral and pink glows behind dark cards */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="absolute -top-36 -left-24 h-[440px] w-[440px] rounded-full bg-[#FF6B6B]/12 blur-[120px]" />
        <div className="absolute top-1/4 -right-28 h-[400px] w-[400px] rounded-full bg-[#F472B6]/12 blur-[120px]" />
        <div className="absolute -bottom-32 left-1/3 h-[340px] w-[480px] rounded-full bg-[#FBCFE8]/07 blur-[130px]" />
      </div>
      {/* Sidebar */}
      <Sidebar
        user={currentUser}
        onLogout={handleLogout}
        conversations={conversations}
        activeChatId={activeChatId}
        onSelectChat={handleSelectChat}
        onNewChat={handleNewChat}
        onRenameChat={handleRenameChat}
        onPinChat={handlePinChat}
        onDeleteChat={handleDeleteChat}
        dbStatus={dbStatus}
        onOpenAtlasModal={() => {
          if (isAdmin) setIsAtlasModalOpen(true);
        }}
        onOpenNotesModal={() => setIsNotesModalOpen(true)}
        isOpenMobile={isOpenMobile}
        onCloseMobile={() => setIsOpenMobile(false)}
        currentView={effectiveView}
        onSelectView={(v) => {
          if (
            !isAdmin &&
            (v === 'documents' || v === 'events' || v === 'students' || v === 'inspect')
          ) {
            return;
          }
          setCurrentView(v);
          if (v === 'documents' && isAdmin) fetchDocumentsCount();
        }}
        documentsCount={documentsCount}
      />

      {/* Main Canvas */}
      {effectiveView === 'documents' && isAdmin ? (
        <DocumentsPage
          onBackToChat={() => {
            setCurrentView('chat');
            fetchDocumentsCount();
          }}
          onAskAboutDoc={(prompt) => {
            setCurrentView('chat');
            fetchDocumentsCount();
            handleSendMessage(prompt);
          }}
          onDocumentsChanged={fetchDocumentsCount}
        />
      ) : effectiveView === 'students' && isAdmin ? (
        <AdminStudentsPage onBackToChat={() => setCurrentView('chat')} />
      ) : effectiveView === 'inspect' && isAdmin ? (
        <AdminDbInspectPage
          onBackToChat={() => setCurrentView('chat')}
          onStatusChanged={fetchDbStatus}
        />
      ) : effectiveView === 'calendar' ? (
        <MyCalendarPage
          user={currentUser}
          onUserUpdated={(updatedUser) => setCurrentUser(updatedUser)}
          refreshTrigger={calendarRefreshTrigger}
          onBackToChat={() => setCurrentView('chat')}
          onStartPlanInChat={(prompt) => {
            setCurrentView('chat');
            handleSendMessage(prompt);
          }}
        />
      ) : effectiveView === 'events' && isAdmin ? (
        <EventsPage
          userRole={currentUser.role}
          onBackToChat={() => setCurrentView('chat')}
          onAskAboutEvent={(prompt) => {
            setCurrentView('chat');
            handleSendMessage(prompt);
          }}
          onSaveNote={handleSaveNote}
        />
      ) : (
        <main className="relative z-10 flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-transparent">
          <ChatHeader
            userRole={currentUser.role}
            onLogout={handleLogout}
            conversation={activeConv}
            selectedModel={selectedModel}
            onSelectModel={setSelectedModel}
            onRenameChat={handleRenameChat}
            onClearChat={handleClearChat}
            onExportChat={handleExportChat}
            onToggleMobileSidebar={() => setIsOpenMobile(true)}
            dbStatus={dbStatus}
            onOpenAtlasModal={() => {
              if (isAdmin) setIsAtlasModalOpen(true);
            }}
            onOpenNotesModal={() => setIsNotesModalOpen(true)}
            documentsCount={documentsCount}
            onOpenDocuments={() => {
              if (isAdmin) {
                setCurrentView('documents');
                fetchDocumentsCount();
              }
            }}
          />

          {/* Clear Error Message Banner */}
          {errorMessage && (
            <div className="mx-4 mt-3 flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-950/50 p-3.5 text-xs text-rose-200 shadow-xl backdrop-blur-md animate-fadeIn">
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
                <div className="leading-relaxed">
                  <span className="font-semibold text-rose-300 mr-1.5">Notice:</span>
                  <span className="text-slate-200">{errorMessage}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {lastFailedPrompt && (
                  <button
                    onClick={() => {
                      setErrorMessage(null);
                      handleSendMessage(lastFailedPrompt);
                    }}
                    className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-500 transition-colors shadow-sm"
                  >
                    Retry
                  </button>
                )}
                <button
                  onClick={() => setErrorMessage(null)}
                  className="rounded-lg p-1 text-rose-400 hover:bg-rose-900/40 hover:text-white transition-colors"
                  title="Dismiss message"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          <ChatMessages
            messages={messages}
            streamingText={streamingText}
            isStreaming={isStreaming}
            onSendPrompt={handleSendMessage}
            onRegenerate={handleRegenerate}
            onSaveNote={handleSaveNote}
            onConfirmPendingAction={handleConfirmPendingAction}
            confirmingMessageId={confirmingMessageId}
            onOpenCalendar={() => setCurrentView('calendar')}
          />

          <ChatInput
            onSendMessage={handleSendMessage}
            isStreaming={isStreaming}
            onStopStreaming={handleStopStreaming}
          />
        </main>
      )}

      {/* Modals */}
      {isAdmin && (
        <AtlasStatusModal
          isOpen={isAtlasModalOpen}
          onClose={() => setIsAtlasModalOpen(false)}
          status={dbStatus}
          onRefresh={fetchDbStatus}
        />
      )}

      <StudyNotesModal
        isOpen={isNotesModalOpen}
        onClose={() => setIsNotesModalOpen(false)}
      />
    </div>
  );
}
