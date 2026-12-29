import React, { useState } from 'react';
import {
  Menu,
  Edit2,
  Check,
  X,
  Database,
  Download,
  Trash2,
  Cpu,
  Bookmark,
  FileText,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { Conversation, DatabaseStatus, UserRole } from '../types';

interface ChatHeaderProps {
  userRole: UserRole;
  onLogout: () => void;
  conversation: Conversation | null;
  selectedModel: string;
  onSelectModel: (model: string) => void;
  onRenameChat: (id: string, newTitle: string) => void;
  onClearChat: () => void;
  onExportChat: () => void;
  onToggleMobileSidebar: () => void;
  dbStatus: DatabaseStatus | null;
  onOpenAtlasModal: () => void;
  onOpenNotesModal: () => void;
  documentsCount?: number;
  onOpenDocuments?: () => void;
}

export const ChatHeader: React.FC<ChatHeaderProps> = ({
  userRole,
  onLogout,
  conversation,
  selectedModel,
  onSelectModel,
  onRenameChat,
  onClearChat,
  onExportChat,
  onToggleMobileSidebar,
  dbStatus,
  onOpenAtlasModal,
  onOpenNotesModal,
  documentsCount,
  onOpenDocuments,
}) => {
  const isAdmin = userRole === 'admin';
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleInput, setTitleInput] = useState('');

  const handleStartRename = () => {
    if (conversation) {
      setTitleInput(conversation.title);
      setIsEditingTitle(true);
    }
  };

  const handleSaveRename = () => {
    if (conversation && titleInput.trim()) {
      onRenameChat(conversation.id, titleInput.trim());
    }
    setIsEditingTitle(false);
  };

  return (
    <header className="h-14 border-b border-[#FBCFE8]/20 bg-[#171114]/85 backdrop-blur-xl px-4 flex items-center justify-between z-10 shrink-0">
      {/* Left: Mobile menu toggle + Chat Title */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          onClick={onToggleMobileSidebar}
          className="md:hidden p-1.5 rounded-lg text-slate-300 hover:bg-[#FBCFE8]/10 hover:text-white"
          title="Toggle sidebar"
        >
          <Menu className="h-5 w-5" />
        </button>

        {isEditingTitle ? (
          <div className="flex items-center gap-1">
            <input
              type="text"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveRename();
                if (e.key === 'Escape') setIsEditingTitle(false);
              }}
              autoFocus
              className="rounded bg-[#21181C] px-2 py-1 text-xs text-white outline-none border border-[#F472B6] w-48 sm:w-64"
            />
            <button
              onClick={handleSaveRename}
              className="p-1 text-pink-300 hover:text-pink-200"
            >
              <Check className="h-4 w-4" />
            </button>
            <button
              onClick={() => setIsEditingTitle(false)}
              className="p-1 text-slate-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="font-semibold text-sm text-slate-100 truncate max-w-[180px] sm:max-w-xs md:max-w-md">
              {conversation?.title || 'CampusGenie Assistant'}
            </h2>
            {conversation && (
              <button
                onClick={handleStartRename}
                className="text-slate-500 hover:text-slate-300 transition-colors p-1"
                title="Rename conversation"
              >
                <Edit2 className="h-3 w-3" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Right Actions: Model Toggle, Admin Badges, Tools, Logout */}
      <div className="flex items-center gap-2">
        {/* Model Indicator / Selector */}
        <div className="hidden sm:flex items-center gap-1.5 rounded-lg border border-[#FBCFE8]/22 bg-[#21181C]/85 backdrop-blur-md px-2.5 py-1 text-xs">
          <Cpu className="h-3.5 w-3.5 text-pink-300" />
          <select
            value={selectedModel}
            onChange={(e) => onSelectModel(e.target.value)}
            className="bg-transparent text-slate-100 focus:outline-none cursor-pointer"
          >
            <option value="gemini-helium" className="bg-[#21181C] text-white">
              Gemini Helium (Fast)
            </option>
            <option value="gemini-4-neon" className="bg-[#21181C] text-white">
              Gemini 4 Neon (Deep STEM)
            </option>
          </select>
        </div>

        {/* Atlas Indicator (Admin Only) */}
        {isAdmin && (
          <button
            onClick={onOpenAtlasModal}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium border transition-colors ${
              dbStatus?.isConnected
                ? 'border-pink-300/35 bg-pink-500/15 text-pink-200 hover:bg-pink-500/25'
                : 'border-[#FF6B6B]/45 bg-[#FF6B6B]/15 text-[#FFB4B4] hover:bg-[#FF6B6B]/25'
            }`}
            title="Inspect MongoDB Atlas Cloud Integration"
          >
            <Database className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Atlas</span>
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                dbStatus?.isConnected ? 'bg-pink-300 animate-pulse' : 'bg-[#FF6B6B]'
              }`}
            />
          </button>
        )}

        {/* Documents Knowledge Base Button (Admin Only) */}
        {isAdmin && (
          <button
            onClick={onOpenDocuments}
            className="flex items-center gap-1.5 rounded-lg border border-[#FBCFE8]/22 bg-[#21181C]/85 px-2.5 py-1 text-xs text-slate-200 hover:bg-[#FBCFE8]/12 hover:text-white transition-colors"
            title="Open College Documents & Atlas Vector Search"
          >
            <FileText className="h-3.5 w-3.5 text-[#FF8585]" />
            <span className="hidden sm:inline">Docs</span>
            {typeof documentsCount === 'number' && documentsCount > 0 && (
              <span className="rounded-full bg-[#F472B6]/20 text-pink-200 px-1.5 text-[10px] font-mono">
                {documentsCount}
              </span>
            )}
          </button>
        )}

        {/* Notes Drawer Button */}
        <button
          onClick={onOpenNotesModal}
          className="p-1.5 rounded-lg text-slate-300 hover:bg-[#FBCFE8]/10 hover:text-white transition-colors"
          title="Saved Study Notes"
        >
          <Bookmark className="h-4 w-4" />
        </button>

        {/* Export Chat */}
        <button
          onClick={onExportChat}
          className="p-1.5 rounded-lg text-slate-300 hover:bg-[#FBCFE8]/10 hover:text-white transition-colors"
          title="Export Conversation to Markdown"
        >
          <Download className="h-4 w-4" />
        </button>

        {/* Clear Chat */}
        <button
          onClick={onClearChat}
          className="p-1.5 rounded-lg text-slate-300 hover:bg-rose-500/20 hover:text-rose-300 transition-colors"
          title="Clear messages in this conversation"
        >
          <Trash2 className="h-4 w-4" />
        </button>

        {/* Role badge & Logout */}
        <span
          className={`hidden xl:inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase ${
            isAdmin
              ? 'border-[#FF6B6B]/40 bg-[#FF6B6B]/15 text-[#FFB4B4]'
              : 'border-[#FBCFE8]/25 bg-[#F472B6]/15 text-pink-200'
          }`}
        >
          {isAdmin && <ShieldCheck className="h-3 w-3" />}
          {userRole}
        </span>

        <button
          onClick={onLogout}
          className="flex items-center gap-1 rounded-lg border border-[#FBCFE8]/22 bg-[#21181C]/85 px-2.5 py-1 text-xs text-slate-200 hover:border-rose-400/40 hover:bg-rose-500/20 hover:text-rose-200 transition-colors"
          title="Log out"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Logout</span>
        </button>
      </div>
    </header>
  );
};
