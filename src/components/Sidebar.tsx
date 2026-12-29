import React, { useState, useEffect } from 'react';
import {
  Plus,
  MessageSquare,
  Search,
  Pin,
  Trash2,
  Edit2,
  Check,
  X,
  Database,
  Sparkles,
  Bookmark,
  Calendar,
  FileText,
  Users,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { Conversation, DatabaseStatus, AuthUser } from '../types';

export type AppView = 'chat' | 'documents' | 'calendar' | 'events' | 'students' | 'inspect';

interface SidebarProps {
  user: AuthUser;
  onLogout: () => void;
  conversations: Conversation[];
  activeChatId: string | null;
  onSelectChat: (id: string) => void;
  onNewChat: () => void;
  onRenameChat: (id: string, newTitle: string) => void;
  onPinChat: (id: string, pinned: boolean) => void;
  onDeleteChat: (id: string) => Promise<void> | void;
  dbStatus: DatabaseStatus | null;
  onOpenAtlasModal: () => void;
  onOpenNotesModal: () => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  currentView: AppView;
  onSelectView: (view: AppView) => void;
  documentsCount: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  user,
  onLogout,
  conversations,
  activeChatId,
  onSelectChat,
  onNewChat,
  onRenameChat,
  onPinChat,
  onDeleteChat,
  dbStatus,
  onOpenAtlasModal,
  onOpenNotesModal,
  isOpenMobile,
  onCloseMobile,
  currentView,
  onSelectView,
  documentsCount,
}) => {
  const isAdmin = user.role === 'admin';
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [chatToDelete, setChatToDelete] = useState<Conversation | null>(null);
  const [deletingChat, setDeletingChat] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (!chatToDelete) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deletingChat) {
        setChatToDelete(null);
        setDeleteError(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [chatToDelete, deletingChat]);

  const requestDeleteChat = (conv: Conversation) => {
    setDeleteError(null);
    setChatToDelete(conv);
  };

  const confirmDeleteChat = async () => {
    if (!chatToDelete || deletingChat) return;
    setDeletingChat(true);
    setDeleteError(null);
    try {
      await onDeleteChat(chatToDelete.id);
      setChatToDelete(null);
    } catch (err: any) {
      setDeleteError(err?.message || 'Failed to delete conversation.');
    } finally {
      setDeletingChat(false);
    }
  };

  const filteredConversations = conversations.filter((c) =>
    c.title.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // Group conversations by ChatGPT-standard temporal groups
  const pinnedList = filteredConversations.filter((c) => c.pinned);
  const unpinned = filteredConversations.filter((c) => !c.pinned);

  const now = new Date().getTime();
  const oneDay = 24 * 60 * 60 * 1000;
  const twoDays = 2 * oneDay;
  const sevenDays = 7 * oneDay;

  const todayList = unpinned.filter(
    (c) => now - new Date(c.updatedAt).getTime() < oneDay
  );
  const yesterdayList = unpinned.filter(
    (c) =>
      now - new Date(c.updatedAt).getTime() >= oneDay &&
      now - new Date(c.updatedAt).getTime() < twoDays
  );
  const weekList = unpinned.filter(
    (c) =>
      now - new Date(c.updatedAt).getTime() >= twoDays &&
      now - new Date(c.updatedAt).getTime() < sevenDays
  );
  const olderList = unpinned.filter(
    (c) => now - new Date(c.updatedAt).getTime() >= sevenDays
  );

  const startEditing = (c: Conversation) => {
    setEditingId(c.id);
    setEditingTitle(c.title);
  };

  const saveEditing = (id: string) => {
    if (editingTitle.trim()) {
      onRenameChat(id, editingTitle.trim());
    }
    setEditingId(null);
  };

  return (
    <>
      {/* Mobile overlay */}
      {isOpenMobile && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs md:hidden"
        />
      )}

      <aside
        className={`fixed top-0 bottom-0 left-0 z-40 w-72 flex flex-col bg-[#1D1519]/92 backdrop-blur-xl border-r border-[#FBCFE8]/20 transition-transform duration-200 ease-in-out md:static md:translate-x-0 ${
          isOpenMobile ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Top App Header */}
        <div className="flex items-center justify-between p-4 border-b border-[#FBCFE8]/18">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-tr from-[#FF6B6B] to-[#F472B6] shadow-md shadow-[#F472B6]/25">
              <Sparkles className="h-5 w-5 text-[#171114]" />
            </div>
            <div>
              <h1 className="font-bold text-base text-white tracking-tight flex items-center gap-1.5">
                CampusGenie
                <span className="text-[10px] font-semibold bg-[#F472B6]/15 text-pink-200 px-1.5 py-0.5 rounded border border-[#FBCFE8]/25">
                  AI
                </span>
              </h1>
              <p className="text-[11px] text-slate-300">Your University Companion</p>
            </div>
          </div>
          <button
            onClick={onCloseMobile}
            className="md:hidden p-1.5 text-slate-300 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* New Chat Button & Search */}
        <div className="p-3 space-y-2 border-b border-[#FBCFE8]/18">
          <button
            onClick={() => {
              onNewChat();
              onSelectView('chat');
              onCloseMobile();
            }}
            className="w-full flex items-center justify-between rounded-xl bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] px-3.5 py-2.5 text-sm font-semibold text-[#171114] shadow-lg shadow-[#F472B6]/20 hover:from-[#FF8080] hover:to-[#F9A8D4] active:scale-[0.98] transition-all"
          >
            <span className="flex items-center gap-2">
              <Plus className="h-4 w-4 text-[#171114]" />
              New Chat
            </span>
            <kbd className="hidden sm:inline-block rounded bg-[#171114]/15 px-1.5 py-0.5 text-[10px] font-mono text-[#171114]">
              Ctrl+N
            </kbd>
          </button>

          {/* Role-Aware Navigation Tabs */}
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#21181C]/90 backdrop-blur-md p-1 border border-[#FBCFE8]/20">
            <button
              onClick={() => {
                onSelectView('chat');
                onCloseMobile();
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-all ${
                currentView === 'chat'
                  ? 'bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] text-[#171114] shadow-md shadow-[#F472B6]/20 border border-[#FBCFE8]/30'
                  : 'text-slate-300 hover:text-white hover:bg-[#FBCFE8]/10'
              }`}
            >
              <MessageSquare className={`h-3.5 w-3.5 ${currentView === 'chat' ? 'text-[#171114]' : 'text-pink-300'}`} />
              Chat
            </button>
            {isAdmin && (
              <button
                onClick={() => {
                  onSelectView('documents');
                  onCloseMobile();
                }}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-all ${
                  currentView === 'documents'
                    ? 'bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] text-[#171114] shadow-md shadow-[#F472B6]/20 border border-[#FBCFE8]/30'
                    : 'text-slate-300 hover:text-white hover:bg-[#FBCFE8]/10'
                }`}
              >
                <FileText className={`h-3.5 w-3.5 ${currentView === 'documents' ? 'text-[#171114]' : 'text-[#FF8585]'}`} />
                <span>Docs</span>
                {documentsCount > 0 && (
                  <span className={`rounded-full text-[10px] px-1 font-mono ${currentView === 'documents' ? 'bg-[#171114]/20 text-[#171114]' : 'bg-[#F472B6]/20 text-pink-200'}`}>
                    {documentsCount}
                  </span>
                )}
              </button>
            )}
            <button
              onClick={() => {
                onSelectView('calendar');
                onCloseMobile();
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-all ${
                currentView === 'calendar'
                  ? 'bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] text-[#171114] shadow-md shadow-[#F472B6]/20 border border-[#FBCFE8]/30'
                  : 'text-slate-300 hover:text-white hover:bg-[#FBCFE8]/10'
              }`}
            >
              <Calendar className={`h-3.5 w-3.5 ${currentView === 'calendar' ? 'text-[#171114]' : 'text-[#FF8585]'}`} />
              My Calendar
            </button>
            {isAdmin && (
              <>
                <button
                  onClick={() => {
                    onSelectView('events');
                    onCloseMobile();
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-all ${
                    currentView === 'events'
                      ? 'bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] text-[#171114] shadow-md shadow-[#F472B6]/20 border border-[#FBCFE8]/30'
                      : 'text-slate-300 hover:text-white hover:bg-[#FBCFE8]/10'
                  }`}
                >
                  <Sparkles className={`h-3.5 w-3.5 ${currentView === 'events' ? 'text-[#171114]' : 'text-pink-300'}`} />
                  Events
                </button>
                <button
                  onClick={() => {
                    onSelectView('students');
                    onCloseMobile();
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-all ${
                    currentView === 'students'
                      ? 'bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] text-[#171114] shadow-md shadow-[#F472B6]/20 border border-[#FBCFE8]/30'
                      : 'text-slate-300 hover:text-white hover:bg-[#FBCFE8]/10'
                  }`}
                >
                  <Users className={`h-3.5 w-3.5 ${currentView === 'students' ? 'text-[#171114]' : 'text-pink-200'}`} />
                  Students
                </button>
                <button
                  onClick={() => {
                    onSelectView('inspect');
                    onCloseMobile();
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-all ${
                    currentView === 'inspect'
                      ? 'bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] text-[#171114] shadow-md shadow-[#F472B6]/20 border border-[#FBCFE8]/30'
                      : 'text-slate-300 hover:text-white hover:bg-[#FBCFE8]/10'
                  }`}
                >
                  <Database className={`h-3.5 w-3.5 ${currentView === 'inspect' ? 'text-[#171114]' : 'text-rose-300'}`} />
                  Inspect
                </button>
              </>
            )}
          </div>

          {/* Search chat titles */}
          {conversations.length > 2 && (
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search conversations..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-lg bg-[#171114]/80 border border-[#FBCFE8]/25 pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder-slate-400 focus:border-[#F472B6] focus:outline-none"
              />
            </div>
          )}
        </div>

        {/* Conversation List */}
        <div className="flex-1 overflow-y-auto px-2 py-3 space-y-4 text-xs">
          {filteredConversations.length === 0 ? (
            <div className="p-4 text-center text-slate-500">
              No conversations found.
            </div>
          ) : (
            <>
              {/* Pinned */}
              {pinnedList.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                    <Pin className="h-3 w-3 text-[#FF8585]" /> Pinned
                  </div>
                  <div className="space-y-0.5 mt-1">
                    {pinnedList.map((c) => (
                      <ChatItem
                        key={c.id}
                        conversation={c}
                        isActive={c.id === activeChatId}
                        isEditing={editingId === c.id}
                        editingTitle={editingTitle}
                        setEditingTitle={setEditingTitle}
                        onSaveEditing={() => saveEditing(c.id)}
                        onCancelEditing={() => setEditingId(null)}
                        onStartEditing={() => startEditing(c)}
                        onSelect={() => {
                          onSelectChat(c.id);
                          onCloseMobile();
                        }}
                        onPin={() => onPinChat(c.id, false)}
                        onDelete={() => requestDeleteChat(c)}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Today */}
              {todayList.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Today
                  </div>
                  <div className="space-y-0.5 mt-1">
                    {todayList.map((c) => (
                      <ChatItem
                        key={c.id}
                        conversation={c}
                        isActive={c.id === activeChatId}
                        isEditing={editingId === c.id}
                        editingTitle={editingTitle}
                        setEditingTitle={setEditingTitle}
                        onSaveEditing={() => saveEditing(c.id)}
                        onCancelEditing={() => setEditingId(null)}
                        onStartEditing={() => startEditing(c)}
                        onSelect={() => {
                          onSelectChat(c.id);
                          onCloseMobile();
                        }}
                        onPin={() => onPinChat(c.id, true)}
                        onDelete={() => requestDeleteChat(c)}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Yesterday */}
              {yesterdayList.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Yesterday
                  </div>
                  <div className="space-y-0.5 mt-1">
                    {yesterdayList.map((c) => (
                      <ChatItem
                        key={c.id}
                        conversation={c}
                        isActive={c.id === activeChatId}
                        isEditing={editingId === c.id}
                        editingTitle={editingTitle}
                        setEditingTitle={setEditingTitle}
                        onSaveEditing={() => saveEditing(c.id)}
                        onCancelEditing={() => setEditingId(null)}
                        onStartEditing={() => startEditing(c)}
                        onSelect={() => {
                          onSelectChat(c.id);
                          onCloseMobile();
                        }}
                        onPin={() => onPinChat(c.id, true)}
                        onDelete={() => requestDeleteChat(c)}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Previous 7 Days */}
              {weekList.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Previous 7 Days
                  </div>
                  <div className="space-y-0.5 mt-1">
                    {weekList.map((c) => (
                      <ChatItem
                        key={c.id}
                        conversation={c}
                        isActive={c.id === activeChatId}
                        isEditing={editingId === c.id}
                        editingTitle={editingTitle}
                        setEditingTitle={setEditingTitle}
                        onSaveEditing={() => saveEditing(c.id)}
                        onCancelEditing={() => setEditingId(null)}
                        onStartEditing={() => startEditing(c)}
                        onSelect={() => {
                          onSelectChat(c.id);
                          onCloseMobile();
                        }}
                        onPin={() => onPinChat(c.id, true)}
                        onDelete={() => requestDeleteChat(c)}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Older */}
              {olderList.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Older
                  </div>
                  <div className="space-y-0.5 mt-1">
                    {olderList.map((c) => (
                      <ChatItem
                        key={c.id}
                        conversation={c}
                        isActive={c.id === activeChatId}
                        isEditing={editingId === c.id}
                        editingTitle={editingTitle}
                        setEditingTitle={setEditingTitle}
                        onSaveEditing={() => saveEditing(c.id)}
                        onCancelEditing={() => setEditingId(null)}
                        onStartEditing={() => startEditing(c)}
                        onSelect={() => {
                          onSelectChat(c.id);
                          onCloseMobile();
                        }}
                        onPin={() => onPinChat(c.id, true)}
                        onDelete={() => requestDeleteChat(c)}
                      />
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Bottom Utility Drawer */}
        <div className="p-3 border-t border-[#FBCFE8]/18 bg-[#171114]/60 backdrop-blur-md space-y-2">
          {/* Study Notes button */}
          <button
            onClick={onOpenNotesModal}
            className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-[#FBCFE8]/22 bg-[#21181C]/90 px-2 py-2 text-[11px] font-medium text-slate-200 hover:bg-[#FBCFE8]/12 hover:text-white transition-colors"
          >
            <Bookmark className="h-3.5 w-3.5 text-pink-300" />
            Study Notes
          </button>

          {/* MongoDB Atlas Status Card (Admin Only) */}
          {isAdmin && (
            <button
              onClick={onOpenAtlasModal}
              className="w-full text-left rounded-xl border border-[#FBCFE8]/22 bg-[#21181C]/90 p-2.5 hover:border-[#FBCFE8]/40 hover:bg-[#2A1F24] transition-all flex items-center justify-between"
            >
              <div className="flex items-center gap-2">
                <div
                  className={`flex h-6 w-6 items-center justify-center rounded-lg ${
                    dbStatus?.isConnected
                      ? 'bg-pink-500/15 text-pink-200'
                      : 'bg-[#FF6B6B]/15 text-[#FFB4B4]'
                  }`}
                >
                  <Database className="h-3.5 w-3.5" />
                </div>
                <div className="leading-tight">
                  <div className="text-[11px] font-medium text-slate-100">
                    MongoDB Atlas
                  </div>
                  <div className="text-[10px] text-slate-300 flex items-center gap-1">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        dbStatus?.isConnected ? 'bg-pink-300 animate-pulse' : 'bg-[#FF6B6B]'
                      }`}
                    />
                    {dbStatus?.isConnected ? 'Cloud Connected' : 'Fallback Store'}
                  </div>
                </div>
              </div>
              <span className="text-[10px] text-pink-300 hover:underline">
                Status
              </span>
            </button>
          )}

          {/* Signed-in User & Logout */}
          <div className="rounded-xl border border-[#FBCFE8]/22 bg-[#21181C]/90 p-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="h-7 w-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 bg-gradient-to-tr from-[#FF6B6B] to-[#F472B6] text-[#171114] border border-[#FBCFE8]/35">
                {isAdmin ? (
                  <ShieldCheck className="h-3.5 w-3.5" />
                ) : (
                  user.name.charAt(0).toUpperCase()
                )}
              </div>
              <div className="min-w-0 leading-tight">
                <div className="text-[11px] font-semibold text-white truncate flex items-center gap-1.5">
                  <span className="truncate">{user.name}</span>
                </div>
                <div className="text-[10px] text-slate-300 truncate flex items-center gap-1">
                  <span
                    className={`uppercase font-semibold ${
                      isAdmin ? 'text-[#FF8585]' : 'text-pink-300'
                    }`}
                  >
                    {user.role}
                  </span>
                  <span>•</span>
                  <span className="truncate">{user.email}</span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="p-1.5 rounded-lg text-slate-300 hover:text-rose-300 hover:bg-rose-500/20 transition-colors shrink-0"
              title="Log out"
              aria-label="Log out"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* In-App Delete Chat Confirmation Dialog */}
      {chatToDelete && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#171114]/80 backdrop-blur-sm animate-fadeIn"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-chat-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deletingChat) {
              setChatToDelete(null);
              setDeleteError(null);
            }
          }}
        >
          <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/95 backdrop-blur-2xl shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#FBCFE8]/18 bg-[#171114]/50 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-rose-500/20 text-rose-300">
                  <Trash2 className="h-5 w-5" />
                </div>
                <h3 id="delete-chat-title" className="font-semibold text-white text-base">
                  Delete Chat
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!deletingChat) {
                    setChatToDelete(null);
                    setDeleteError(null);
                  }
                }}
                disabled={deletingChat}
                className="rounded-lg p-1.5 text-slate-300 hover:text-white hover:bg-[#FBCFE8]/10 disabled:opacity-50"
                aria-label="Cancel delete"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-3 text-sm text-slate-200">
              <p>
                Delete <span className="font-semibold text-white break-all">{chatToDelete.title}</span> and all of its messages from MongoDB Atlas?
              </p>
              <p className="text-xs text-slate-300">
                This action cannot be undone.
              </p>
              {deleteError && (
                <div className="rounded-lg border border-rose-400/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
                  {deleteError}
                </div>
              )}
            </div>

            <div className="border-t border-[#FBCFE8]/18 bg-[#171114]/50 px-6 py-3.5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setChatToDelete(null);
                  setDeleteError(null);
                }}
                disabled={deletingChat}
                className="rounded-xl border border-[#FBCFE8]/25 bg-[#21181C] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-[#FBCFE8]/12 hover:text-white transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteChat}
                disabled={deletingChat}
                className="flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 transition-colors disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {deletingChat ? 'Deleting...' : 'Delete Chat'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

interface ChatItemProps {
  conversation: Conversation;
  isActive: boolean;
  isEditing: boolean;
  editingTitle: string;
  setEditingTitle: (val: string) => void;
  onSaveEditing: () => void;
  onCancelEditing: () => void;
  onStartEditing: () => void;
  onSelect: () => void;
  onPin: () => void;
  onDelete: () => void;
}

const ChatItem: React.FC<ChatItemProps> = ({
  conversation,
  isActive,
  isEditing,
  editingTitle,
  setEditingTitle,
  onSaveEditing,
  onCancelEditing,
  onStartEditing,
  onSelect,
  onPin,
  onDelete,
}) => {
  if (isEditing) {
    return (
      <div className="flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1.5">
        <input
          type="text"
          value={editingTitle}
          onChange={(e) => setEditingTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onSaveEditing();
            if (e.key === 'Escape') onCancelEditing();
          }}
          autoFocus
          className="flex-1 bg-transparent text-xs text-white outline-none"
        />
        <button
          onClick={onSaveEditing}
          className="p-1 text-pink-300 hover:text-pink-200"
        >
          <Check className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={onCancelEditing}
          className="p-1 text-slate-400 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div
      onClick={onSelect}
      className={`group relative flex items-center justify-between rounded-lg px-2.5 py-2 cursor-pointer transition-all ${
        isActive
          ? 'bg-gradient-to-r from-[#FF6B6B]/22 to-[#F472B6]/20 border border-[#FBCFE8]/30 text-[#FBF4F7] font-medium shadow-sm'
          : 'border border-transparent text-slate-200 hover:bg-[#FBCFE8]/10 hover:text-white'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0 pr-1">
        <MessageSquare
          className={`h-3.5 w-3.5 shrink-0 ${
            isActive ? 'text-pink-200' : 'text-pink-300/70'
          }`}
        />
        <span className="truncate text-xs">{conversation.title}</span>
      </div>

      {/* Action icons (delete always visible; pin/rename on hover) */}
      <div className="flex items-center gap-0.5 shrink-0 pl-1">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPin();
          }}
          className={`hidden group-hover:flex p-1 transition-colors ${
            conversation.pinned
              ? 'text-[#FF8585] hover:text-[#FFB4B4]'
              : 'text-slate-400 hover:text-slate-200'
          }`}
          title={conversation.pinned ? 'Unpin chat' : 'Pin chat'}
        >
          <Pin className="h-3 w-3" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onStartEditing();
          }}
          className="hidden group-hover:flex p-1 text-slate-400 hover:text-slate-200 transition-colors"
          title="Rename chat"
        >
          <Edit2 className="h-3 w-3" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="p-1 text-slate-500 hover:text-rose-400 hover:bg-rose-950/50 rounded transition-colors"
          title="Delete chat"
          aria-label={`Delete chat ${conversation.title}`}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
