import React, { useState, useEffect } from 'react';
import {
  Users,
  Search,
  RefreshCw,
  ArrowLeft,
  Mail,
  BookOpen,
  Calendar,
  AlertCircle,
  GraduationCap,
} from 'lucide-react';
import { AuthUser } from '../types';
import { apiFetch } from '../utils/api';

interface AdminStudentsPageProps {
  onBackToChat: () => void;
}

export const AdminStudentsPage: React.FC<AdminStudentsPageProps> = ({ onBackToChat }) => {
  const [students, setStudents] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const fetchStudents = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/admin/students');
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Server returned ${res.status}`);
      }
      setStudents(Array.isArray(data.students) ? data.students : []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load student directory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStudents();
  }, []);

  const filtered = students.filter((s) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q) ||
      (s.course || '').toLowerCase().includes(q)
    );
  });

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
              Registered Students
              <span className="rounded-full bg-[#FF6B6B]/15 text-[#FFB4B4] px-2.5 py-0.5 text-xs font-mono font-medium border border-[#FF6B6B]/35">
                Admin Only
              </span>
            </h2>
            <p className="text-xs text-slate-300">
              View student accounts registered in MongoDB Atlas (passwords are never exposed)
            </p>
          </div>
        </div>

        <button
          onClick={fetchStudents}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] hover:from-[#FF8080] hover:to-[#F9A8D4] text-[#171114] px-3.5 py-1.5 text-xs font-semibold shadow-md shadow-[#F472B6]/20 transition-all disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </header>

      <div className="max-w-6xl mx-auto w-full p-6 space-y-6">
        {error && (
          <div className="rounded-xl border border-rose-400/45 bg-rose-950/55 p-4 text-xs text-rose-200 flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Summary & Search */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="rounded-xl border border-[#FBCFE8]/25 bg-[#21181C]/90 backdrop-blur-xl px-4 py-3 flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-[#FF6B6B]/25 to-[#F472B6]/25 border border-[#FBCFE8]/25 text-pink-200 flex items-center justify-center">
              <Users className="h-4 w-4" />
            </div>
            <div>
              <div className="text-lg font-bold text-white leading-none">{students.length}</div>
              <div className="text-[11px] text-slate-300 mt-1">
                Registered student{students.length === 1 ? '' : 's'}
              </div>
            </div>
          </div>

          <div className="relative w-full sm:w-80">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search by name, email, or course..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-[#FBCFE8]/25 bg-[#171114]/80 pl-9 pr-3.5 py-2 text-xs text-white placeholder-slate-400 focus:border-[#F472B6] focus:outline-none"
            />
          </div>
        </div>

        {/* Table */}
        <div className="rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/90 backdrop-blur-xl overflow-hidden shadow-2xl shadow-black/30">
          {loading ? (
            <div className="py-16 text-center text-xs text-slate-400">
              Loading registered students...
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center space-y-2 text-slate-400">
              <GraduationCap className="h-8 w-8 mx-auto text-slate-600" />
              <p className="text-sm font-medium text-slate-300">
                {students.length === 0 ? 'No students registered yet' : 'No matching students found'}
              </p>
              <p className="text-xs text-slate-500">
                {students.length === 0
                  ? 'Students who sign up via the Student Register page will appear here.'
                  : 'Try adjusting your search query.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#FBCFE8]/18 bg-[#171114]/50 text-[11px] uppercase tracking-wider text-slate-300">
                    <th className="py-3 px-5 font-semibold">Student</th>
                    <th className="py-3 px-5 font-semibold">Email</th>
                    <th className="py-3 px-5 font-semibold">Course</th>
                    <th className="py-3 px-5 font-semibold">Role</th>
                    <th className="py-3 px-5 font-semibold">Joined</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#FBCFE8]/12 text-xs">
                  {filtered.map((student) => (
                    <tr key={student.id} className="hover:bg-[#FBCFE8]/[0.06] transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-2.5">
                          <div className="h-8 w-8 rounded-full bg-gradient-to-tr from-[#FF6B6B] to-[#F472B6] border border-[#FBCFE8]/35 flex items-center justify-center text-[#171114] font-bold text-xs shrink-0">
                            {student.name.charAt(0).toUpperCase()}
                          </div>
                          <span className="font-semibold text-white">{student.name}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-5 text-slate-300">
                        <span className="inline-flex items-center gap-1.5">
                          <Mail className="h-3.5 w-3.5 text-slate-500" />
                          {student.email}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-slate-300">
                        {student.course ? (
                          <span className="inline-flex items-center gap-1.5">
                            <BookOpen className="h-3.5 w-3.5 text-pink-300" />
                            {student.course}
                          </span>
                        ) : (
                          <span className="text-slate-500">Not specified</span>
                        )}
                      </td>
                      <td className="py-3.5 px-5">
                        <span className="rounded-md border border-[#FBCFE8]/25 bg-[#F472B6]/15 px-2 py-0.5 text-[10px] font-semibold text-pink-200 capitalize">
                          {student.role}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-slate-400">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-slate-500" />
                          {student.createdAt
                            ? new Date(student.createdAt).toLocaleDateString()
                            : '—'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
