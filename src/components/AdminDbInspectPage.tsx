import React, { useState, useEffect } from 'react';
import {
  Database,
  ArrowLeft,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Shield,
  AlertCircle,
  Layers,
} from 'lucide-react';
import { DbInspectData } from '../types';
import { apiFetch } from '../utils/api';

interface AdminDbInspectPageProps {
  onBackToChat: () => void;
  onStatusChanged?: () => void;
}

export const AdminDbInspectPage: React.FC<AdminDbInspectPageProps> = ({
  onBackToChat,
  onStatusChanged,
}) => {
  const [data, setData] = useState<DbInspectData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [reconnecting, setReconnecting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [activeCollection, setActiveCollection] = useState<string>('');

  const fetchInspect = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/admin/db-inspect');
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || `Server returned ${res.status}`);
      }
      setData(json);
      if (Array.isArray(json.collections) && json.collections.length > 0) {
        setActiveCollection((prev) =>
          prev && json.collections.some((c: any) => c.name === prev)
            ? prev
            : json.collections[0].name
        );
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to inspect database.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInspect();
  }, []);

  const handleReconnect = async () => {
    setReconnecting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch('/api/db/reconnect', { method: 'POST' });
      const json = await res.json();
      if (json.success) {
        setNotice('Reconnected to MongoDB Atlas successfully.');
      } else {
        setError(json.error || 'Reconnect failed.');
      }
      await fetchInspect();
      onStatusChanged?.();
    } catch (err: any) {
      setError(err?.message || 'Network error during reconnect.');
    } finally {
      setReconnecting(false);
    }
  };

  const selectedCollection = data?.collections.find((c) => c.name === activeCollection) || null;

  const summaryCards = data
    ? [
        { label: 'Students', value: data.summary.students, color: 'text-pink-200' },
        { label: 'Admins', value: data.summary.admins, color: 'text-[#FF8585]' },
        { label: 'Conversations', value: data.summary.conversations, color: 'text-pink-300' },
        { label: 'Messages', value: data.summary.messages, color: 'text-slate-100' },
        { label: 'Documents', value: data.summary.documents, color: 'text-[#FFB4B4]' },
        { label: 'Doc Chunks', value: data.summary.documentChunks, color: 'text-[#FBCFE8]' },
        { label: 'Events', value: data.summary.events, color: 'text-pink-300' },
        { label: 'Notes', value: data.summary.notes, color: 'text-rose-300' },
        { label: 'Study Plans', value: data.summary.studyPlans ?? 0, color: 'text-[#FF6B6B]' },
      ]
    : [];

  return (
    <div className="relative z-10 flex-1 flex flex-col h-full bg-transparent overflow-y-auto">
      <header className="h-16 border-b border-[#FBCFE8]/20 bg-[#171114]/85 backdrop-blur-xl px-6 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={onBackToChat}
            className="flex items-center gap-1.5 rounded-xl border border-[#FBCFE8]/22 bg-[#21181C]/90 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#2A1F24] hover:text-white transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Chat
          </button>
          <div>
            <h2 className="font-bold text-base text-white flex items-center gap-2">
              Database Inspect Panel
              <span className="rounded-full bg-[#FF6B6B]/15 text-[#FFB4B4] px-2.5 py-0.5 text-xs font-mono font-medium border border-[#FF6B6B]/35">
                Admin Only
              </span>
            </h2>
            <p className="text-xs text-slate-300">
              Live MongoDB Atlas collection counts and redacted sample records
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleReconnect}
            disabled={reconnecting}
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] hover:from-[#FF8080] hover:to-[#F9A8D4] text-[#171114] px-3.5 py-1.5 text-xs font-semibold shadow-md shadow-[#F472B6]/20 transition-all disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${reconnecting ? 'animate-spin' : ''}`} />
            {reconnecting ? 'Reconnecting...' : 'Reconnect Atlas'}
          </button>
          <button
            onClick={fetchInspect}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-xl border border-[#FBCFE8]/22 bg-[#21181C]/90 hover:bg-[#2A1F24] text-slate-100 px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50"
          >
            Refresh
          </button>
        </div>
      </header>

      <div className="max-w-6xl mx-auto w-full p-6 space-y-6">
        {error && (
          <div className="rounded-xl border border-rose-400/45 bg-rose-950/55 p-4 text-xs text-rose-200 flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="rounded-xl border border-pink-300/35 bg-pink-500/15 p-4 text-xs text-pink-200 flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 text-pink-300 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {loading && !data ? (
          <div className="py-20 text-center text-xs text-slate-400">
            Inspecting MongoDB Atlas collections...
          </div>
        ) : data ? (
          <>
            {/* Connection Status Banner */}
            <div
              className={`rounded-2xl border p-5 flex flex-wrap items-center justify-between gap-4 ${
                data.status.isConnected
                  ? 'border-pink-300/35 bg-pink-500/12'
                  : 'border-[#FF6B6B]/45 bg-[#FF6B6B]/12'
              }`}
            >
              <div className="flex items-center gap-3.5">
                <div
                  className={`h-11 w-11 rounded-xl flex items-center justify-center ${
                    data.status.isConnected
                      ? 'bg-pink-500/20 text-pink-200'
                      : 'bg-[#FF6B6B]/20 text-[#FFB4B4]'
                  }`}
                >
                  {data.status.isConnected ? (
                    <CheckCircle2 className="h-5 w-5" />
                  ) : (
                    <AlertTriangle className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <div className="text-sm font-bold text-white flex items-center gap-2">
                    {data.status.isConnected ? 'MongoDB Atlas Connected' : 'Fallback Storage Active'}
                    <span className="rounded-md bg-[#171114]/80 border border-[#FBCFE8]/22 px-2 py-0.5 text-[10px] font-mono text-slate-200">
                      DB: {data.databaseName}
                    </span>
                  </div>
                  <div className="text-xs text-slate-300 mt-0.5">{data.status.storageType}</div>
                </div>
              </div>

              {data.status.maskedUri && (
                <div className="rounded-xl border border-[#FBCFE8]/22 bg-[#171114]/80 px-3.5 py-2 max-w-md">
                  <div className="text-[10px] text-pink-200 flex items-center gap-1 mb-0.5">
                    <Shield className="h-3 w-3" /> Credentials Masked
                  </div>
                  <div className="font-mono text-[11px] text-slate-300 break-all">
                    {data.status.maskedUri}
                  </div>
                </div>
              )}
            </div>

            {data.status.error && (
              <div className="rounded-xl border border-rose-400/40 bg-rose-950/35 p-3.5 text-xs text-rose-200">
                <strong className="font-semibold">Connection Error:</strong> {data.status.error}
              </div>
            )}

            {/* Summary Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {summaryCards.map((card) => (
                <div
                  key={card.label}
                  className="rounded-xl border border-[#FBCFE8]/25 bg-[#21181C]/90 backdrop-blur-xl p-4"
                >
                  <div className="text-[11px] text-slate-300">{card.label}</div>
                  <div className={`text-2xl font-bold mt-1 ${card.color}`}>{card.value}</div>
                </div>
              ))}
            </div>

            {/* Collection Tabs & Sample Viewer */}
            <div className="rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/90 backdrop-blur-xl overflow-hidden shadow-2xl shadow-black/30">
              <div className="px-5 py-3.5 border-b border-[#FBCFE8]/18 bg-[#171114]/45 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <Layers className="h-4 w-4 text-pink-300" />
                  Collections
                </div>
                <span className="text-[11px] text-slate-300">
                  Sensitive fields (passwords &amp; vector arrays) are redacted server-side
                </span>
              </div>

              <div className="flex items-center gap-1.5 px-5 py-3 border-b border-[#FBCFE8]/18 overflow-x-auto">
                {data.collections.map((col) => (
                  <button
                    key={col.name}
                    onClick={() => setActiveCollection(col.name)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-all shrink-0 flex items-center gap-1.5 ${
                      activeCollection === col.name
                        ? 'bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] text-[#171114] shadow-md shadow-[#F472B6]/20'
                        : 'bg-[#171114]/70 border border-[#FBCFE8]/22 text-slate-300 hover:text-white hover:bg-[#2A1F24]'
                    }`}
                  >
                    <Database className="h-3 w-3" />
                    <span className="font-mono">{col.name}</span>
                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-mono ${activeCollection === col.name ? 'bg-[#171114]/20 text-[#171114]' : 'bg-black/30 text-pink-200'}`}>
                      {col.count}
                    </span>
                  </button>
                ))}
              </div>

              <div className="p-5">
                {!selectedCollection || selectedCollection.samples.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-500">
                    No records found in this collection.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {selectedCollection.samples.map((doc, idx) => (
                      <pre
                        key={idx}
                        className="rounded-xl border border-[#FBCFE8]/20 bg-[#140E11] p-4 font-mono text-[11px] text-pink-200 overflow-x-auto leading-relaxed max-h-64"
                      >
                        {JSON.stringify(doc, null, 2)}
                      </pre>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
};
