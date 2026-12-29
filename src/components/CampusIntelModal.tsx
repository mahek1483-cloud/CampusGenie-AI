import React, { useState, useEffect } from 'react';
import { Utensils, BookOpen, Calendar, Clock, Users, X, Sparkles, AlertCircle, CheckCircle } from 'lucide-react';
import { CampusIntel } from '../types';
import { apiFetch } from '../utils/api';

interface CampusIntelModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSendPrompt: (prompt: string) => void;
}

export const CampusIntelModal: React.FC<CampusIntelModalProps> = ({
  isOpen,
  onClose,
  onSendPrompt,
}) => {
  const [activeTab, setActiveTab] = useState<'dining' | 'study' | 'deadlines'>('dining');
  const [intel, setIntel] = useState<CampusIntel | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setLoading(true);
      apiFetch('/api/campus/intel')
        .then((res) => res.json())
        .then((data) => {
          setIntel(data);
          setLoading(false);
        })
        .catch((err) => {
          console.error('Failed to load campus intel:', err);
          setLoading(false);
        });
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#171114]/80 backdrop-blur-sm animate-fadeIn">
      <div className="relative w-full max-w-2xl overflow-hidden rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/95 backdrop-blur-2xl shadow-2xl flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#FBCFE8]/18 bg-[#171114]/50 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-gradient-to-tr from-[#FF6B6B]/25 to-[#F472B6]/25 border border-[#FBCFE8]/25 text-pink-200">
              <Sparkles className="h-6 w-6" />
            </div>
            <div>
              <h3 className="font-semibold text-lg text-white">Campus Live Intel</h3>
              <p className="text-xs text-slate-300">Real-time dining menus, quiet study spaces, and semester dates</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-[#FBCFE8]/10 hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tab navigation */}
        <div className="flex border-b border-[#FBCFE8]/18 bg-[#171114]/35 px-6">
          <button
            onClick={() => setActiveTab('dining')}
            className={`flex items-center gap-2 border-b-2 py-3 px-4 text-xs font-medium transition-colors ${
              activeTab === 'dining'
                ? 'border-[#F472B6] text-pink-200'
                : 'border-transparent text-slate-300 hover:text-white'
            }`}
          >
            <Utensils className="h-4 w-4" />
            Dining & Food Halls
          </button>
          <button
            onClick={() => setActiveTab('study')}
            className={`flex items-center gap-2 border-b-2 py-3 px-4 text-xs font-medium transition-colors ${
              activeTab === 'study'
                ? 'border-[#F472B6] text-pink-200'
                : 'border-transparent text-slate-300 hover:text-white'
            }`}
          >
            <BookOpen className="h-4 w-4" />
            Library Study Spaces
          </button>
          <button
            onClick={() => setActiveTab('deadlines')}
            className={`flex items-center gap-2 border-b-2 py-3 px-4 text-xs font-medium transition-colors ${
              activeTab === 'deadlines'
                ? 'border-[#F472B6] text-pink-200'
                : 'border-transparent text-slate-300 hover:text-white'
            }`}
          >
            <Calendar className="h-4 w-4" />
            Academic Deadlines
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 text-slate-400 gap-3">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#F472B6] border-t-transparent" />
              <p className="text-sm">Fetching campus telemetry...</p>
            </div>
          ) : (
            <>
              {/* Dining Tab */}
              {activeTab === 'dining' && (
                <div className="space-y-3">
                  {intel?.diningHalls.map((hall) => (
                    <div
                      key={hall.id}
                      className="rounded-xl border border-[#FBCFE8]/20 bg-[#171114]/65 p-4 transition-all hover:border-[#F472B6]/45"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h4 className="font-semibold text-slate-100 text-base">{hall.name}</h4>
                          <div className="flex items-center gap-3 text-xs text-slate-400 mt-1">
                            <span className="flex items-center gap-1 text-pink-200">
                              <Clock className="h-3.5 w-3.5" />
                              {hall.status}
                            </span>
                            <span className="flex items-center gap-1 text-[#FF8585]">
                              <Users className="h-3.5 w-3.5" />
                              {hall.crowd}
                            </span>
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            onSendPrompt(`What are healthy nutrition options and today's specials at ${hall.name}?`);
                            onClose();
                          }}
                          className="rounded-lg bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] hover:from-[#FF8080] hover:to-[#F9A8D4] px-3 py-1.5 text-xs font-semibold text-[#171114] transition-all flex items-center gap-1"
                        >
                          <Sparkles className="h-3 w-3" /> Ask Genie
                        </button>
                      </div>
                      <div className="mt-3 pt-3 border-t border-[#FBCFE8]/15">
                        <div className="text-xs text-slate-300 font-medium mb-1">Today's Specials:</div>
                        <p className="text-xs text-slate-400">{hall.featured}</p>
                        <div className="flex flex-wrap gap-1.5 mt-2.5">
                          {hall.dietary.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-md bg-[#21181C] px-2 py-0.5 text-[11px] font-medium text-slate-200 border border-[#FBCFE8]/20"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Study Spaces Tab */}
              {activeTab === 'study' && (
                <div className="space-y-3">
                  {intel?.studySpaces.map((space) => (
                    <div
                      key={space.id}
                      className="rounded-xl border border-[#FBCFE8]/20 bg-[#171114]/65 p-4 transition-all hover:border-[#F472B6]/45"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h4 className="font-semibold text-slate-100 text-base">{space.name}</h4>
                          <div className="flex items-center gap-3 text-xs mt-1">
                            <span className="text-pink-300 font-medium">{space.noiseLevel}</span>
                            <span className="text-pink-200 font-medium">
                              {space.seatsAvailable} seats available
                            </span>
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            onSendPrompt(`Give me a 2-hour focused Pomodoro study routine for studying at ${space.name}.`);
                            onClose();
                          }}
                          className="rounded-lg bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] hover:from-[#FF8080] hover:to-[#F9A8D4] px-3 py-1.5 text-xs font-semibold text-[#171114] transition-all flex items-center gap-1"
                        >
                          <Sparkles className="h-3 w-3" /> Study Plan
                        </button>
                      </div>
                      <div className="mt-3 pt-2.5 border-t border-[#FBCFE8]/15 flex flex-wrap gap-1.5">
                        {space.amenities.map((item) => (
                          <span
                            key={item}
                            className="rounded-md bg-[#F472B6]/15 border border-[#FBCFE8]/25 px-2 py-0.5 text-[11px] text-pink-200"
                          >
                            ✓ {item}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Academic Deadlines Tab */}
              {activeTab === 'deadlines' && (
                <div className="space-y-3">
                  {intel?.academicDeadlines.map((dl) => (
                    <div
                      key={dl.id}
                      className="rounded-xl border border-[#FBCFE8]/20 bg-[#171114]/65 p-4 flex items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3">
                        {dl.type === 'urgent' ? (
                          <AlertCircle className="h-5 w-5 text-rose-400 shrink-0" />
                        ) : dl.type === 'warning' ? (
                          <Clock className="h-5 w-5 text-[#FF6B6B] shrink-0" />
                        ) : (
                          <CheckCircle className="h-5 w-5 text-pink-300 shrink-0" />
                        )}
                        <div>
                          <h4 className="font-medium text-slate-100">{dl.title}</h4>
                          <span className="text-xs text-slate-400">{dl.date}</span>
                        </div>
                      </div>
                      <button
                        onClick={() => {
                          onSendPrompt(`Help me plan and prepare for: ${dl.title} (${dl.date})`);
                          onClose();
                        }}
                        className="rounded-lg bg-[#21181C] border border-[#FBCFE8]/22 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#2A1F24] transition-colors shrink-0"
                      >
                        Plan Ahead
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-[#FBCFE8]/18 bg-[#171114]/60 px-6 py-3.5 flex justify-end">
          <button
            onClick={onClose}
            className="rounded-xl border border-[#FBCFE8]/25 bg-[#21181C] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-[#2A1F24] hover:text-white transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
