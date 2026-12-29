import React, { useRef, useEffect, useState } from 'react';
import {
  Sparkles,
  User,
  Copy,
  Check,
  Volume2,
  VolumeX,
  RotateCw,
  ThumbsUp,
  ThumbsDown,
  Bookmark,
  Calendar,
  FileText,
  ArrowRight,
  Clock,
} from 'lucide-react';
import { ChatMessage } from '../types';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ChatMessagesProps {
  messages: ChatMessage[];
  streamingText: string;
  isStreaming: boolean;
  onSendPrompt: (prompt: string) => void;
  onRegenerate: () => void;
  onSaveNote: (title: string, content: string) => void;
  onConfirmPendingAction?: (chatId: string, messageId: string, action: 'confirm' | 'cancel') => void;
  confirmingMessageId?: string | null;
  onOpenCalendar?: () => void;
}

export const ChatMessages: React.FC<ChatMessagesProps> = ({
  messages,
  streamingText,
  isStreaming,
  onSendPrompt,
  onRegenerate,
  onSaveNote,
  onConfirmPendingAction,
  confirmingMessageId,
  onOpenCalendar,
}) => {
  const bottomRef = useRef<HTMLDivElement>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [feedbacks, setFeedbacks] = useState<Record<string, 'up' | 'down'>>({});
  const [savedNotes, setSavedNotes] = useState<Record<string, boolean>>({});

  // Auto scroll to bottom
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText]);

  // Handle Text-to-Speech
  const handleToggleSpeech = (msgId: string, text: string) => {
    if (!('speechSynthesis' in window)) return;

    if (speakingId === msgId) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }

    window.speechSynthesis.cancel();
    // Clean text of markdown symbols for speech
    const cleanText = text
      .replace(/```[\s\S]*?```/g, 'Code block omitted.')
      .replace(/[#*`_~]/g, '');
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.rate = 1.05;
    utterance.onend = () => setSpeakingId(null);
    utterance.onerror = () => setSpeakingId(null);
    setSpeakingId(msgId);
    window.speechSynthesis.speak(utterance);
  };

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch (err) {
      console.error('Failed to copy text:', err);
    }
  };

  const handleBookmark = (msg: ChatMessage) => {
    const title = msg.content.slice(0, 40) + '...';
    onSaveNote(title, msg.content);
    setSavedNotes((prev) => ({ ...prev, [msg.id]: true }));
  };

  const promptSuggestions = [
    {
      icon: FileText,
      category: 'Uploaded Documents',
      text: 'Summarize the key information from the uploaded college documents',
    },
    {
      icon: Clock,
      category: 'Important Dates',
      text: 'What deadlines or important dates are mentioned in the uploaded documents?',
    },
    {
      icon: Calendar,
      category: 'Study Calendar',
      text: 'Help me create a study plan for my upcoming exams',
    },
    {
      icon: Sparkles,
      category: 'Update Calendar',
      text: "Change tomorrow's study plan to DBMS for 2 hours",
    },
  ];

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 md:px-8 space-y-6">
      {/* Empty State */}
      {messages.length === 0 && !streamingText ? (
        <div className="mx-auto max-w-3xl py-8 md:py-16 text-center space-y-8 animate-fadeIn">
          {/* Hero Branding */}
          <div className="space-y-3">
            <div className="inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-tr from-[#FF6B6B] to-[#F472B6] p-3 shadow-xl shadow-[#F472B6]/25 ring-4 ring-[#F472B6]/15">
              <Sparkles className="h-9 w-9 text-[#171114]" />
            </div>
            <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-white">
              Where can <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#FF6B6B] to-[#F472B6]">CampusGenie</span> take you today?
            </h2>
            <p className="mx-auto max-w-lg text-sm text-slate-300">
              Your university AI assistant. Ask questions about uploaded college documents or build and update your personal study calendar.
            </p>
          </div>

          {/* Quick Prompt Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-left">
            {promptSuggestions.map((item, idx) => {
              const Icon = item.icon;
              return (
                <button
                  key={idx}
                  onClick={() => onSendPrompt(item.text)}
                  className="group relative flex flex-col justify-between rounded-2xl border border-[#FBCFE8]/22 bg-[#21181C]/90 backdrop-blur-xl p-4 transition-all duration-200 hover:border-[#F472B6]/60 hover:bg-[#2A1F24] hover:shadow-lg hover:shadow-[#F472B6]/12 text-left"
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-[#171114]/70 border border-[#FBCFE8]/18 px-2 py-0.5 text-[11px] font-medium text-slate-200 group-hover:text-white transition-colors">
                      <Icon className="h-3.5 w-3.5 text-pink-300" />
                      {item.category}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-400 opacity-0 group-hover:opacity-100 group-hover:text-[#FF8585] transition-all -translate-x-1 group-hover:translate-x-0" />
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed group-hover:text-white transition-colors">
                    {item.text}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        /* Conversation Thread */
        <div className="mx-auto max-w-3xl space-y-6">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex gap-3 md:gap-4 ${
                msg.role === 'user' ? 'justify-end' : 'justify-start'
              }`}
            >
              {/* Assistant Avatar */}
              {msg.role === 'assistant' && (
                <div className="flex h-8 w-8 shrink-0 select-none items-center justify-center rounded-xl bg-gradient-to-tr from-[#FF6B6B] to-[#F472B6] shadow-md shadow-[#F472B6]/20">
                  <Sparkles className="h-4 w-4 text-[#171114]" />
                </div>
              )}

              {/* Message Bubble */}
              <div
                className={`group relative max-w-[88%] md:max-w-[85%] rounded-2xl px-4 py-3.5 text-sm ${
                  msg.role === 'user'
                    ? 'bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] text-[#171114] font-medium shadow-lg shadow-[#F472B6]/20 border border-[#FBCFE8]/35'
                    : 'bg-[#21181C]/90 backdrop-blur-xl border border-[#FBCFE8]/22 text-slate-100 shadow-lg shadow-black/30'
                }`}
              >
                {/* Meta header for assistant */}
                {msg.role === 'assistant' && (
                  <div className="mb-2 flex items-center justify-between gap-2 border-b border-[#FBCFE8]/15 pb-1.5 text-[11px] text-slate-300">
                    <span className="font-semibold text-pink-300">CampusGenie</span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {msg.model || 'gemini-helium'}
                    </span>
                  </div>
                )}

                {/* Content */}
                {msg.role === 'user' ? (
                  <div className="whitespace-pre-wrap leading-relaxed">{msg.content}</div>
                ) : (
                  <>
                    <MarkdownRenderer content={msg.content} />

                    {/* Inline confirmation card for replacing plan or editing a single day */}
                    {msg.pendingAction && (
                      <div className="mt-3 rounded-xl border border-[#FF6B6B]/40 bg-[#FF6B6B]/12 p-3 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                        {msg.pendingAction.status === 'pending' && onConfirmPendingAction ? (
                          <>
                            <span className="text-[#FFB4B4] font-medium">
                              {msg.pendingAction.type === 'replace_plan'
                                ? 'Replace your existing study plan?'
                                : 'Save this day update?'}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={confirmingMessageId === msg.id}
                                onClick={() => onConfirmPendingAction(msg.chatId, msg.id, 'cancel')}
                                className="rounded-lg border border-[#FBCFE8]/25 bg-[#171114]/80 hover:bg-[#2A1F24] px-3 py-1.5 text-xs font-medium text-slate-200 disabled:opacity-50"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={confirmingMessageId === msg.id}
                                onClick={() => onConfirmPendingAction(msg.chatId, msg.id, 'confirm')}
                                className="rounded-lg bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] hover:from-[#FF8080] hover:to-[#F9A8D4] px-3 py-1.5 text-xs font-bold text-[#171114] disabled:opacity-60"
                              >
                                {confirmingMessageId === msg.id
                                  ? 'Saving...'
                                  : msg.pendingAction.type === 'replace_plan'
                                  ? 'Yes, Replace Plan'
                                  : 'Yes, Update Day'}
                              </button>
                            </div>
                          </>
                        ) : (
                          <span
                            className={`font-medium ${
                              msg.pendingAction.status === 'confirmed'
                                ? 'text-pink-200'
                                : 'text-slate-400'
                            }`}
                          >
                            {msg.pendingAction.status === 'confirmed'
                              ? 'Confirmed and saved to your calendar.'
                              : 'Cancelled — existing calendar kept.'}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Quick button to open My Calendar after a plan or day update is saved */}
                    {msg.calendarSaved && onOpenCalendar && (
                      <div className="mt-3">
                        <button
                          type="button"
                          onClick={onOpenCalendar}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] hover:from-[#FF8080] hover:to-[#F9A8D4] px-3 py-1.5 text-xs font-semibold text-[#171114] transition-colors shadow-sm shadow-[#F472B6]/20"
                        >
                          <Calendar className="h-3.5 w-3.5" />
                          Open My Calendar
                        </button>
                      </div>
                    )}
                  </>
                )}

                {/* Action Toolbar for Assistant */}
                {msg.role === 'assistant' && (
                  <div className="mt-3 flex items-center gap-1 text-slate-300 pt-2 border-t border-[#FBCFE8]/15">
                    <button
                      onClick={() => handleCopyText(msg.id, msg.content)}
                      className="rounded p-1 hover:bg-[#FBCFE8]/10 hover:text-white transition-colors"
                      title="Copy response"
                    >
                      {copiedId === msg.id ? (
                        <Check className="h-3.5 w-3.5 text-pink-300" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      onClick={() => handleToggleSpeech(msg.id, msg.content)}
                      className={`rounded p-1 hover:bg-[#FBCFE8]/10 transition-colors ${
                        speakingId === msg.id ? 'text-[#FF8585]' : 'hover:text-white'
                      }`}
                      title="Read aloud"
                    >
                      {speakingId === msg.id ? (
                        <VolumeX className="h-3.5 w-3.5" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      onClick={() => handleBookmark(msg)}
                      className={`rounded p-1 hover:bg-[#FBCFE8]/10 transition-colors ${
                        savedNotes[msg.id] ? 'text-pink-300' : 'hover:text-white'
                      }`}
                      title="Save to Study Notes"
                    >
                      <Bookmark className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() =>
                        setFeedbacks((prev) => ({
                          ...prev,
                          [msg.id]: prev[msg.id] === 'up' ? undefined! : 'up',
                        }))
                      }
                      className={`rounded p-1 hover:bg-[#FBCFE8]/10 transition-colors ${
                        feedbacks[msg.id] === 'up' ? 'text-pink-300' : 'hover:text-white'
                      }`}
                      title="Good response"
                    >
                      <ThumbsUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() =>
                        setFeedbacks((prev) => ({
                          ...prev,
                          [msg.id]: prev[msg.id] === 'down' ? undefined! : 'down',
                        }))
                      }
                      className={`rounded p-1 hover:bg-[#FBCFE8]/10 transition-colors ${
                        feedbacks[msg.id] === 'down' ? 'text-rose-400' : 'hover:text-white'
                      }`}
                      title="Needs improvement"
                    >
                      <ThumbsDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={onRegenerate}
                      className="rounded p-1 hover:bg-[#FBCFE8]/10 hover:text-white transition-colors ml-auto"
                      title="Regenerate response"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {/* User Avatar */}
              {msg.role === 'user' && (
                <div className="flex h-8 w-8 shrink-0 select-none items-center justify-center rounded-xl bg-[#21181C] border border-[#FBCFE8]/30 text-pink-200 backdrop-blur-md">
                  <User className="h-4 w-4" />
                </div>
              )}
            </div>
          ))}

          {/* Active Streaming Message */}
          {isStreaming && (
            <div className="flex gap-3 md:gap-4 justify-start animate-fadeIn">
              <div className="flex h-8 w-8 shrink-0 select-none items-center justify-center rounded-xl bg-gradient-to-tr from-[#FF6B6B] to-[#F472B6] shadow-md shadow-[#F472B6]/20">
                <Sparkles className="h-4 w-4 text-[#171114] animate-spin" />
              </div>
              <div className="max-w-[88%] md:max-w-[85%] rounded-2xl bg-[#21181C]/90 backdrop-blur-xl border border-[#FBCFE8]/22 px-4 py-3.5 text-sm text-slate-100 shadow-lg shadow-black/30">
                <div className="mb-2 flex items-center gap-2 border-b border-[#FBCFE8]/15 pb-1.5 text-[11px] text-slate-300">
                  <span className="font-semibold text-pink-300">CampusGenie</span>
                  <span className="text-[10px] text-[#FF8585] flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#FF6B6B] animate-pulse" />
                    Streaming from Gemini...
                  </span>
                </div>
                {streamingText ? (
                  <MarkdownRenderer content={streamingText} isStreaming={true} />
                ) : (
                  <div className="flex items-center gap-2 text-slate-300 py-1">
                    <span className="h-2 w-2 rounded-full bg-[#F472B6] animate-ping" />
                    <span>Thinking with Gemini...</span>
                  </div>
                )}
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      )}
    </div>
  );
};
