import React, { useState, useRef, useEffect } from 'react';
import {
  ArrowUp,
  Square,
  Mic,
  MicOff,
  Sparkles,
  Command,
  GraduationCap,
  Calendar,
  FileText,
  HelpCircle,
} from 'lucide-react';

interface ChatInputProps {
  onSendMessage: (text: string) => void;
  isStreaming: boolean;
  onStopStreaming: () => void;
  disabled?: boolean;
}

export const ChatInput: React.FC<ChatInputProps> = ({
  onSendMessage,
  isStreaming,
  onStopStreaming,
  disabled,
}) => {
  const [input, setInput] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [showSlashMenu, setShowSlashMenu] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const recognitionRef = useRef<any>(null);

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(
        textareaRef.current.scrollHeight,
        180
      )}px`;
    }
  }, [input]);

  // Slash commands
  const slashCommands = [
    {
      cmd: '/plan',
      label: 'Create Study Calendar Plan',
      icon: Calendar,
      prompt: 'Help me create a study plan for my upcoming exams',
    },
    {
      cmd: '/docs',
      label: 'Search Uploaded Documents',
      icon: FileText,
      prompt: 'According to the uploaded college documents, ',
    },
    {
      cmd: '/tutor',
      label: 'Explain a Concept',
      icon: GraduationCap,
      prompt: 'Explain the following concept step-by-step: ',
    },
    {
      cmd: '/quiz',
      label: 'Self-Test Practice Quiz',
      icon: HelpCircle,
      prompt: 'Generate a 5-question multiple choice practice quiz with answers on: ',
    },
  ];

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setInput(val);
    if (val === '/') {
      setShowSlashMenu(true);
    } else if (!val.startsWith('/')) {
      setShowSlashMenu(false);
    }
  };

  const handleSelectSlash = (promptPrefix: string) => {
    setInput(promptPrefix);
    setShowSlashMenu(false);
    textareaRef.current?.focus();
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isStreaming) {
      onStopStreaming();
      return;
    }
    const trimmed = input.trim();
    if (!trimmed || disabled) return;

    onSendMessage(trimmed);
    setInput('');
    setShowSlashMenu(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
    if (e.key === 'Escape') {
      setShowSlashMenu(false);
    }
  };

  // Web Speech API Voice Dictation
  const toggleSpeech = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      alert('Speech Recognition is not supported by your current browser.');
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onstart = () => setIsListening(true);
      recognition.onresult = (event: any) => {
        let transcript = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          transcript += event.results[i][0].transcript;
        }
        setInput((prev) => (prev ? prev + ' ' + transcript : transcript));
      };
      recognition.onerror = () => setIsListening(false);
      recognition.onend = () => setIsListening(false);

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      console.error('Speech recognition error:', err);
      setIsListening(false);
    }
  };

  return (
    <div className="relative mx-auto w-full max-w-3xl px-4 pb-4">
      {/* Slash Commands Dropdown Menu */}
      {showSlashMenu && (
        <div className="absolute bottom-full left-4 right-4 mb-2 overflow-hidden rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/95 backdrop-blur-2xl shadow-2xl z-30 animate-fadeIn p-2 space-y-1">
          <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <Command className="h-3 w-3 text-[#FF8585]" />
            Campus Quick Actions
          </div>
          {slashCommands.map((cmd) => {
            const Icon = cmd.icon;
            return (
              <button
                key={cmd.cmd}
                onClick={() => handleSelectSlash(cmd.prompt)}
                className="w-full flex items-center justify-between rounded-xl px-3 py-2 text-left text-xs text-slate-100 hover:bg-[#FBCFE8]/10 transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <div className="p-1 rounded-md bg-gradient-to-tr from-[#FF6B6B]/25 to-[#F472B6]/25 text-pink-200 border border-[#FBCFE8]/22">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <span className="font-semibold text-white mr-2">{cmd.cmd}</span>
                    <span className="text-slate-300">{cmd.label}</span>
                  </div>
                </div>
                <span className="text-[10px] text-slate-400 font-mono">Select</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Input Container */}
      <div className="relative rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/92 backdrop-blur-xl shadow-2xl shadow-black/30 transition-all focus-within:border-[#F472B6] focus-within:ring-2 focus-within:ring-[#F472B6]/25">
        <textarea
          ref={textareaRef}
          value={input}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          placeholder="Ask CampusGenie anything... (Type / for campus shortcuts)"
          rows={1}
          disabled={disabled}
          className="w-full resize-none bg-transparent px-4 pt-3.5 pb-12 text-sm text-white placeholder-slate-400 outline-none leading-relaxed"
        />

        {/* Action bar inside the bottom of the input container */}
        <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowSlashMenu(!showSlashMenu)}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-300 hover:bg-[#FBCFE8]/10 hover:text-white transition-colors"
              title="Campus shortcuts"
            >
              <Sparkles className="h-3.5 w-3.5 text-pink-300" />
              <span className="hidden sm:inline font-mono">/shortcuts</span>
            </button>

            <button
              type="button"
              onClick={toggleSpeech}
              className={`rounded-lg p-1.5 transition-colors ${
                isListening
                  ? 'bg-rose-500/20 text-rose-300 animate-pulse'
                  : 'text-slate-300 hover:bg-[#FBCFE8]/10 hover:text-white'
              }`}
              title={isListening ? 'Stop listening' : 'Voice input'}
            >
              {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden sm:inline text-[11px] text-slate-400">
              Enter to send, Shift+Enter for newline
            </span>

            {isStreaming ? (
              <button
                type="button"
                onClick={onStopStreaming}
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FBCFE8]/15 border border-[#FBCFE8]/25 text-white hover:bg-[#FBCFE8]/25 transition-colors shadow-sm"
                title="Stop response generation"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleSubmit()}
                disabled={!input.trim() || disabled}
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] text-[#171114] hover:from-[#FF8080] hover:to-[#F9A8D4] disabled:opacity-40 transition-all shadow-md shadow-[#F472B6]/25"
                title="Send message"
              >
                <ArrowUp className="h-4 w-4 stroke-[2.5]" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="mt-2 text-center text-[11px] text-slate-300/80">
        CampusGenie processes inquiries via server-side Gemini AI. Chats persist to MongoDB Atlas.
      </div>
    </div>
  );
};
