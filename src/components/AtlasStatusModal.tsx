import React, { useState } from 'react';
import { Database, CheckCircle2, AlertTriangle, RefreshCw, X, Shield, Server, Info, ExternalLink, HardDrive } from 'lucide-react';
import { DatabaseStatus } from '../types';
import { apiFetch } from '../utils/api';

interface AtlasStatusModalProps {
  isOpen: boolean;
  onClose: () => void;
  status: DatabaseStatus | null;
  onRefresh: () => Promise<void>;
}

export const AtlasStatusModal: React.FC<AtlasStatusModalProps> = ({
  isOpen,
  onClose,
  status,
  onRefresh,
}) => {
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await apiFetch('/api/db/reconnect', { method: 'POST' });
      const data = await res.json();
      await onRefresh();
      if (data.success) {
        setTestResult('Connection established successfully! MongoDB Atlas is active.');
      } else {
        setTestResult(`Connection failed: ${data.error || 'Check your MONGODB_URI format'}`);
      }
    } catch (err: any) {
      setTestResult(`Network error: ${err.message}`);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#171114]/80 backdrop-blur-sm animate-fadeIn">
      <div className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/95 backdrop-blur-2xl shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#FBCFE8]/18 bg-[#171114]/50 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className={`p-2.5 rounded-xl ${status?.isConnected ? 'bg-pink-500/15 text-pink-200' : 'bg-[#FF6B6B]/15 text-[#FFB4B4]'}`}>
              <Database className="h-6 w-6" />
            </div>
            <div>
              <h3 className="font-semibold text-lg text-white flex items-center gap-2">
                MongoDB Atlas Integration
                {status?.isConnected ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-pink-500/15 px-2.5 py-0.5 text-xs font-medium text-pink-200 border border-pink-300/35">
                    <span className="h-1.5 w-1.5 rounded-full bg-pink-300 animate-pulse" />
                    Live Cloud Sync
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#FF6B6B]/15 px-2.5 py-0.5 text-xs font-medium text-[#FFB4B4] border border-[#FF6B6B]/40">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#FF6B6B]" />
                    In-Memory Fallback
                  </span>
                )}
              </h3>
              <p className="text-xs text-slate-400">Secret: <code className="text-pink-200 bg-[#171114]/80 px-1 py-0.5 rounded">MONGODB_URI</code></p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-[#FBCFE8]/10 hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 text-sm">
          {/* Main Status Card */}
          <div className={`rounded-xl p-4 border ${status?.isConnected ? 'bg-pink-500/12 border-pink-300/35' : 'bg-[#171114]/65 border-[#FBCFE8]/20'}`}>
            <div className="flex items-start gap-3">
              {status?.isConnected ? (
                <CheckCircle2 className="h-5 w-5 text-pink-300 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="h-5 w-5 text-[#FF6B6B] shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <div className="font-medium text-white">
                  {status?.isConnected
                    ? 'Connected to MongoDB Atlas cluster'
                    : status?.isConfigured
                    ? 'MONGODB_URI detected, but connection was not verified yet'
                    : 'MONGODB_URI Secret not yet detected'}
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {status?.isConnected
                    ? 'All conversations, user messages, study notes, and campus bookmarks are securely synced directly to your MongoDB Atlas cluster in the "campusgenie" database.'
                    : 'CampusGenie is currently operating with resilient in-memory session storage. To enable permanent cloud persistence across sessions and browsers, add your Atlas connection string as MONGODB_URI in Settings > Secrets.'}
                </p>
              </div>
            </div>
          </div>

          {/* Details Grid */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-[#FBCFE8]/20 bg-[#171114]/60 p-3.5">
              <div className="text-xs text-slate-400 flex items-center gap-1.5 mb-1">
                <Server className="h-3.5 w-3.5 text-pink-300" />
                Active Storage Engine
              </div>
              <div className="font-medium text-slate-100">
                {status?.isConnected ? 'MongoDB Atlas Cloud' : 'Express Memory Store'}
              </div>
            </div>

            <div className="rounded-xl border border-[#FBCFE8]/20 bg-[#171114]/60 p-3.5">
              <div className="text-xs text-slate-400 flex items-center gap-1.5 mb-1">
                <HardDrive className="h-3.5 w-3.5 text-[#FF8585]" />
                Stored Records
              </div>
              <div className="font-medium text-slate-100">
                {status?.stats?.conversations || 0} chats • {status?.stats?.messages || 0} messages
              </div>
            </div>
          </div>

          {/* Connection URI info */}
          {status?.maskedUri && (
            <div className="rounded-xl border border-[#FBCFE8]/20 bg-[#171114]/70 p-3.5">
              <div className="text-xs text-slate-400 mb-1 flex items-center justify-between">
                <span>Configured Atlas URI</span>
                <span className="text-[10px] text-pink-200 flex items-center gap-1">
                  <Shield className="h-3 w-3" /> Credentials Masked
                </span>
              </div>
              <div className="font-mono text-xs text-slate-300 break-all bg-[#140E11] px-2.5 py-1.5 rounded-lg border border-[#FBCFE8]/15">
                {status.maskedUri}
              </div>
            </div>
          )}

          {/* Error if any */}
          {status?.error && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-950/35 p-3 text-xs text-rose-200">
              <strong className="font-semibold">Notice:</strong> {status.error}
            </div>
          )}

          {testResult && (
            <div className={`rounded-xl border p-3 text-xs ${testResult.includes('successfully') ? 'border-pink-300/35 bg-pink-500/15 text-pink-200' : 'border-[#FF6B6B]/40 bg-[#FF6B6B]/15 text-[#FFB4B4]'}`}>
              {testResult}
            </div>
          )}

          {/* Setup Guide */}
          <div className="rounded-xl border border-[#FBCFE8]/18 bg-[#171114]/55 p-4 space-y-2.5">
            <h4 className="font-medium text-slate-200 text-xs uppercase tracking-wider flex items-center gap-1.5">
              <Info className="h-3.5 w-3.5 text-pink-300" />
              How to configure MONGODB_URI in Google AI Studio
            </h4>
            <ol className="list-decimal list-inside text-xs text-slate-300 space-y-1.5 pl-1 leading-relaxed">
              <li>In AI Studio, click on the <strong className="text-white">Settings</strong> menu and open <strong className="text-white">Secrets</strong>.</li>
              <li>Add a new secret named <code className="text-pink-200 bg-[#21181C] px-1 py-0.5 rounded">MONGODB_URI</code>.</li>
              <li>Paste your MongoDB Atlas connection string: <code className="text-slate-400 block mt-1 font-mono text-[11px] bg-[#140E11] p-1.5 rounded border border-[#FBCFE8]/15">mongodb+srv://&lt;username&gt;:&lt;password&gt;@cluster0.mongodb.net/campusgenie?retryWrites=true&w=majority</code></li>
              <li>Click the button below to test and connect!</li>
            </ol>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#FBCFE8]/18 bg-[#171114]/60 px-6 py-4">
          <div className="text-xs text-slate-400">
            No Firebase required • Direct Express + Atlas Driver
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleTestConnection}
              disabled={testing}
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] hover:from-[#FF8080] hover:to-[#F9A8D4] px-4 py-2 text-xs font-semibold text-[#171114] active:scale-95 transition-all disabled:opacity-50 shadow-md shadow-[#F472B6]/20"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${testing ? 'animate-spin' : ''}`} />
              {testing ? 'Testing Connection...' : 'Test Connection / Reconnect'}
            </button>
            <button
              onClick={onClose}
              className="rounded-xl border border-[#FBCFE8]/25 bg-[#21181C] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-[#2A1F24] hover:text-white transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
