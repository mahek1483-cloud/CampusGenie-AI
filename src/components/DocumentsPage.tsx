import React, { useState, useEffect, useRef } from 'react';
import {
  FileText,
  Upload,
  Database,
  Trash2,
  CheckCircle,
  Copy,
  Check,
  Search,
  ExternalLink,
  Sparkles,
  Layers,
  AlertCircle,
  BookOpen,
  ArrowLeft,
  X,
  Code,
  List,
} from 'lucide-react';
import { CollegeDocument, DocumentChunk, PineconeIndexInfo, VectorIndexConfig } from '../types';
import { apiFetch } from '../utils/api';

interface DocumentsPageProps {
  onBackToChat: () => void;
  onAskAboutDoc: (prompt: string) => void;
  onDocumentsChanged?: () => void;
}

export const DocumentsPage: React.FC<DocumentsPageProps> = ({
  onBackToChat,
  onAskAboutDoc,
  onDocumentsChanged,
}) => {
  const [documents, setDocuments] = useState<CollegeDocument[]>([]);
  const [totalChunks, setTotalChunks] = useState<number>(0);
  const [storageType, setStorageType] = useState<string>('MongoDB Atlas');
  const [pineconeInfo, setPineconeInfo] = useState<PineconeIndexInfo | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [uploading, setUploading] = useState<boolean>(false);
  const [uploadProgress, setUploadProgress] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Chunks inspection drawer
  const [inspectingDoc, setInspectingDoc] = useState<CollegeDocument | null>(null);
  const [inspectChunks, setInspectChunks] = useState<DocumentChunk[]>([]);
  const [loadingChunks, setLoadingChunks] = useState<boolean>(false);

  // Vector Index instructions modal
  const [showIndexModal, setShowIndexModal] = useState<boolean>(false);
  const [indexConfig, setIndexConfig] = useState<VectorIndexConfig | null>(null);
  const [copiedJson, setCopiedJson] = useState<boolean>(false);

  // Delete confirmation modal
  const [docToDelete, setDocToDelete] = useState<CollegeDocument | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);

  // Semantic search tester
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searching, setSearching] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchDocuments = async () => {
    try {
      setLoading(true);
      const res = await apiFetch('/api/documents');
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Server returned ${res.status}`);
      }
      setDocuments(data.documents || []);
      setTotalChunks(data.totalChunks || 0);
      setStorageType(data.vectorStore || data.storage || 'Pinecone');
      setPineconeInfo(data.pinecone || null);
    } catch (err: any) {
      setErrorMessage('Failed to load documents list: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const fetchIndexConfig = async () => {
    try {
      const res = await apiFetch('/api/documents/vector-index-config');
      const data = await res.json();
      setIndexConfig(data);
    } catch (err) {
      console.error('Failed to load vector index config:', err);
    }
  };

  useEffect(() => {
    fetchDocuments();
    fetchIndexConfig();
  }, []);

  useEffect(() => {
    if (!docToDelete) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) {
        setDocToDelete(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [docToDelete, deleting]);

  // Upload TXT or PDF
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setUploadProgress(`Reading ${file.name}...`);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const isPdf = file.name.toLowerCase().endsWith('.pdf') || file.type.includes('pdf');
      const reader = new FileReader();

      reader.onload = async () => {
        try {
          let payload: any = {
            fileName: file.name,
            fileType: isPdf ? 'pdf' : 'txt',
          };

          if (isPdf) {
            setUploadProgress('Extracting text and indexing chunks in Pinecone...');
            const base64 = (reader.result as string).split(',')[1];
            payload.fileData = base64;
          } else {
            setUploadProgress('Chunking text and indexing chunks in Pinecone...');
            payload.textContent = reader.result as string;
          }

          const res = await apiFetch('/api/documents/upload', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });

          const data = await res.json();
          if (!res.ok) {
            throw new Error(data.error || 'Failed to process document');
          }

          setSuccessMessage(
            `Successfully indexed "${file.name}"! Created ${data.chunkCount} chunks in Pinecone (metadata saved in MongoDB Atlas).`
          );
          await fetchDocuments();
          onDocumentsChanged?.();
        } catch (postErr: any) {
          setErrorMessage(postErr.message);
        } finally {
          setUploading(false);
          setUploadProgress('');
          if (fileInputRef.current) fileInputRef.current.value = '';
        }
      };

      if (isPdf) {
        reader.readAsDataURL(file);
      } else {
        reader.readAsText(file);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'File upload failed');
      setUploading(false);
      setUploadProgress('');
    }
  };

  // 1-Click Load attached college sample file
  const handleLoadSample = async () => {
    setUploading(true);
    setUploadProgress('Loading SITS College Handbook (college_full_data_c906eed1.txt)...');
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await apiFetch('/api/documents/load-sample', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load sample document');
      }

      setSuccessMessage(
        `Successfully loaded SITS Handbook! Indexed ${data.chunkCount} chunks in Pinecone with llama-text-embed-v2.`
      );
      await fetchDocuments();
      onDocumentsChanged?.();
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to load sample');
    } finally {
      setUploading(false);
      setUploadProgress('');
    }
  };

  // Open in-app delete confirmation dialog
  const requestDelete = (doc: CollegeDocument) => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setDocToDelete(doc);
  };

  // Confirm and delete document + chunks from MongoDB Atlas
  const handleConfirmDelete = async () => {
    if (!docToDelete || deleting) return;
    const { id, name } = docToDelete;
    setDeleting(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await apiFetch(`/api/documents/${encodeURIComponent(id)}`, { method: 'DELETE' });
      let data: any = {};
      try {
        data = await res.json();
      } catch {
        // non-JSON response fallback
      }
      if (!res.ok || data.error) {
        throw new Error(data.error || `Server returned ${res.status} while deleting document.`);
      }

      if (inspectingDoc?.id === id) {
        setInspectingDoc(null);
        setInspectChunks([]);
      }
      setSearchResults((prev) => prev.filter((r) => r.documentId !== id));
      setDocToDelete(null);
      await fetchDocuments();
      onDocumentsChanged?.();
      const removedChunks = typeof data.deletedChunks === 'number' ? data.deletedChunks : 0;
      setSuccessMessage(
        `Deleted "${name}" and ${removedChunks} chunk${removedChunks === 1 ? '' : 's'} from Pinecone and MongoDB Atlas.`
      );
    } catch (err: any) {
      setDocToDelete(null);
      setErrorMessage(`Failed to delete "${name}": ${err.message || 'Unknown error'}`);
    } finally {
      setDeleting(false);
    }
  };

  // Inspect chunks
  const handleInspectChunks = async (doc: CollegeDocument) => {
    setInspectingDoc(doc);
    setLoadingChunks(true);
    try {
      const res = await apiFetch(`/api/documents/${doc.id}/chunks`);
      const data = await res.json();
      setInspectChunks(data || []);
    } catch (err) {
      console.error('Failed to load chunks:', err);
    } finally {
      setLoadingChunks(false);
    }
  };

  // Test vector search
  const handleTestSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;

    setSearching(true);
    try {
      const res = await apiFetch('/api/documents/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: searchQuery.trim(), limit: 4 }),
      });
      const data = await res.json();
      setSearchResults(data.results || []);
    } catch (err: any) {
      setErrorMessage('Search error: ' + err.message);
    } finally {
      setSearching(false);
    }
  };

  const copyIndexJson = () => {
    if (!indexConfig) return;
    navigator.clipboard.writeText(JSON.stringify(indexConfig.indexDefinition, null, 2));
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 2000);
  };

  return (
    <div className="relative z-10 flex-1 flex flex-col h-full bg-transparent overflow-y-auto">
      {/* Top Header */}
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
              College Knowledge Base & Documents
              <span className="rounded-full bg-[#F472B6]/15 text-pink-200 px-2.5 py-0.5 text-xs font-mono font-medium border border-[#FBCFE8]/25">
                Pinecone Search
              </span>
            </h2>
            <p className="text-xs text-slate-300">
              Upload college documents • {pineconeInfo?.model || 'llama-text-embed-v2'} ({pineconeInfo?.dimension || 1024}d) • Strict retrieved-text QA
            </p>
          </div>
        </div>

        <button
          onClick={() => setShowIndexModal(true)}
          className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] px-3.5 py-2 text-xs font-semibold text-[#171114] shadow-md shadow-[#F472B6]/20 hover:from-[#FF8080] hover:to-[#F9A8D4] transition-all"
        >
          <Code className="h-4 w-4" />
          Pinecone Index Details
        </button>
      </header>

      {/* Main Container */}
      <div className="max-w-5xl mx-auto w-full p-6 space-y-6">
        {/* Alerts */}
        {errorMessage && (
          <div className="flex items-center justify-between rounded-xl border border-rose-400/45 bg-rose-950/55 p-4 text-xs text-rose-200">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button onClick={() => setErrorMessage(null)} className="text-rose-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {successMessage && (
          <div className="flex items-center justify-between rounded-xl border border-pink-300/35 bg-pink-500/15 p-4 text-xs text-pink-200">
            <div className="flex items-center gap-2.5">
              <CheckCircle className="h-4 w-4 text-pink-300 shrink-0" />
              <span>{successMessage}</span>
            </div>
            <button onClick={() => setSuccessMessage(null)} className="text-pink-300 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Stats Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="rounded-xl border border-[#FBCFE8]/25 bg-[#21181C]/90 backdrop-blur-xl p-4">
            <div className="text-xs text-slate-300 flex items-center gap-1.5 mb-1">
              <FileText className="h-4 w-4 text-pink-300" /> Uploaded Docs
            </div>
            <div className="text-xl font-bold text-white">{documents.length}</div>
          </div>

          <div className="rounded-xl border border-[#FBCFE8]/25 bg-[#21181C]/90 backdrop-blur-xl p-4">
            <div className="text-xs text-slate-300 flex items-center gap-1.5 mb-1">
              <Layers className="h-4 w-4 text-[#FF8585]" /> Vector Chunks
            </div>
            <div className="text-xl font-bold text-white">{totalChunks}</div>
          </div>

          <div className="rounded-xl border border-[#FBCFE8]/25 bg-[#21181C]/90 backdrop-blur-xl p-4">
            <div className="text-xs text-slate-300 flex items-center gap-1.5 mb-1">
              <Database className="h-4 w-4 text-pink-200" /> Persistence
            </div>
            <div className="text-sm font-semibold text-pink-200 truncate">{storageType}</div>
          </div>

          <div className="rounded-xl border border-[#FBCFE8]/25 bg-[#21181C]/90 backdrop-blur-xl p-4">
            <div className="text-xs text-slate-300 flex items-center gap-1.5 mb-1">
              <Sparkles className="h-4 w-4 text-[#FF6B6B]" /> Embedding Model
            </div>
            <div className="text-sm font-semibold text-[#FFB4B4] truncate">
              {pineconeInfo?.model || 'llama-text-embed-v2'} ({pineconeInfo?.dimension || 1024}d)
            </div>
          </div>
        </div>

        {/* Upload & Sample Loading Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* File Upload Box */}
          <div className="rounded-2xl border border-dashed border-[#FBCFE8]/35 bg-[#21181C]/90 backdrop-blur-xl p-6 flex flex-col items-center justify-center text-center space-y-3 hover:border-[#F472B6]/80 transition-all">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-tr from-[#FF6B6B]/25 to-[#F472B6]/25 border border-[#FBCFE8]/25 text-pink-200 flex items-center justify-center">
              <Upload className="h-6 w-6" />
            </div>
            <div>
              <h4 className="font-semibold text-sm text-white">Upload College Documents</h4>
              <p className="text-xs text-slate-300 mt-1 max-w-xs">
                Upload `.txt` or `.pdf` files. Chunks are embedded and stored in Pinecone automatically; metadata stays in MongoDB Atlas.
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.pdf,text/plain,application/pdf"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="rounded-xl bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] px-4 py-2 text-xs font-semibold text-[#171114] hover:from-[#FF8080] hover:to-[#F9A8D4] shadow-md shadow-[#F472B6]/20 transition-all disabled:opacity-50"
            >
              {uploading ? uploadProgress || 'Processing...' : 'Choose TXT or PDF File'}
            </button>
          </div>

          {/* 1-Click Load Attached File Card */}
          <div className="rounded-2xl border border-[#FBCFE8]/25 bg-gradient-to-br from-[#FF6B6B]/14 via-[#21181C]/90 to-[#F472B6]/14 backdrop-blur-xl p-6 flex flex-col justify-between space-y-3">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#F472B6]/15 border border-[#FBCFE8]/25 px-2.5 py-0.5 text-[11px] font-medium text-pink-200">
                <Sparkles className="h-3 w-3" /> Quick SITS Handbook
              </div>
              <h4 className="font-semibold text-base text-white">Sunrise Institute Handbook</h4>
              <p className="text-xs text-slate-200 leading-relaxed">
                Contains complete fictional college data: B.Tech/BCA/BA/B.Com courses, HOD names, 2027 timetables, rules, attendance policies, hostel fees, bus routes, 2027 events, and exam schedules.
              </p>
            </div>
            <button
              onClick={handleLoadSample}
              disabled={uploading}
              className="w-full flex items-center justify-center gap-2 rounded-xl border border-[#FBCFE8]/30 bg-[#171114]/70 px-4 py-2.5 text-xs font-semibold text-white hover:bg-gradient-to-r hover:from-[#FF6B6B] hover:to-[#F472B6] hover:text-[#171114] transition-all disabled:opacity-50"
            >
              <BookOpen className="h-4 w-4" />
              {uploading ? uploadProgress || 'Loading SITS Handbook...' : '1-Click Index SITS College Handbook'}
            </button>
          </div>
        </div>

        {/* Uploaded Documents List */}
        <div className="rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/90 backdrop-blur-xl overflow-hidden shadow-2xl shadow-black/30">
          <div className="px-6 py-4 border-b border-[#FBCFE8]/18 flex items-center justify-between">
            <h3 className="font-semibold text-sm text-white flex items-center gap-2">
              <FileText className="h-4 w-4 text-pink-300" />
              Active Knowledge Base Documents ({documents.length})
            </h3>
            <span className="text-xs text-slate-400">
              Only grounded facts from these files are used in college QA
            </span>
          </div>

          <div className="divide-y divide-[#FBCFE8]/12">
            {loading ? (
              <div className="py-12 text-center text-xs text-slate-400">Loading documents...</div>
            ) : documents.length === 0 ? (
              <div className="py-12 text-center text-slate-400 space-y-2">
                <FileText className="h-8 w-8 text-slate-600 mx-auto" />
                <p className="text-sm font-medium text-slate-300">No documents uploaded yet</p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Click the 1-Click SITS Handbook button above or upload your own TXT/PDF file to populate the Pinecone index!
                </p>
              </div>
            ) : (
              documents.map((doc) => (
                <div key={doc.id} className="p-4 hover:bg-[#FBCFE8]/[0.06] transition-colors flex items-center justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-white truncate">{doc.name}</span>
                      <span className="rounded bg-[#171114]/80 px-2 py-0.5 text-[10px] uppercase font-mono font-bold text-pink-200 border border-[#FBCFE8]/25">
                        {doc.type}
                      </span>
                    </div>
                    <div className="text-xs text-slate-400 flex items-center gap-3">
                      <span>{doc.chunkCount} vector chunks</span>
                      <span>•</span>
                      <span>{(doc.size / 1024).toFixed(1)} KB</span>
                      <span>•</span>
                      <span>Uploaded {new Date(doc.uploadedAt).toLocaleDateString()}</span>
                    </div>
                    {doc.description && <p className="text-xs text-slate-500">{doc.description}</p>}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleInspectChunks(doc)}
                      className="rounded-lg border border-[#FBCFE8]/22 bg-[#171114]/70 px-2.5 py-1.5 text-xs text-slate-200 hover:text-white hover:bg-[#2A1F24] transition-colors flex items-center gap-1.5"
                    >
                      <List className="h-3.5 w-3.5 text-pink-300" />
                      View Chunks
                    </button>
                    <button
                      onClick={() => {
                        onAskAboutDoc(`What are the key details and policies in ${doc.name}?`);
                        onBackToChat();
                      }}
                      className="rounded-lg bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] hover:from-[#FF8080] hover:to-[#F9A8D4] px-2.5 py-1.5 text-xs font-semibold text-[#171114] transition-all flex items-center gap-1.5"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Ask in Chat
                    </button>
                    <button
                      type="button"
                      onClick={() => requestDelete(doc)}
                      disabled={deleting && docToDelete?.id === doc.id}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-950/60 hover:text-rose-400 transition-colors disabled:opacity-50"
                      title="Delete document and chunks"
                      aria-label={`Delete ${doc.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Vector Search Tester */}
        <div className="rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/90 backdrop-blur-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-sm text-white flex items-center gap-2">
                <Search className="h-4 w-4 text-[#FF8585]" />
                Test Pinecone Semantic Retrieval
              </h3>
              <p className="text-xs text-slate-300">
                Embeds your question with Pinecone {pineconeInfo?.model || 'llama-text-embed-v2'} ({pineconeInfo?.readInputType || 'query'}) and returns the closest chunks
              </p>
            </div>
          </div>

          <form onSubmit={handleTestSearch} className="flex gap-2">
            <input
              type="text"
              placeholder="e.g. What is the semester fee for B.Tech CSE? or When is the Hackathon?"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="flex-1 rounded-xl border border-[#FBCFE8]/25 bg-[#171114]/80 px-4 py-2.5 text-xs text-white placeholder-slate-400 focus:border-[#F472B6] focus:outline-none"
            />
            <button
              type="submit"
              disabled={searching || !searchQuery.trim()}
              className="rounded-xl bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] px-4 py-2 text-xs font-semibold text-[#171114] hover:from-[#FF8080] hover:to-[#F9A8D4] shadow-md shadow-[#F472B6]/20 transition-all disabled:opacity-50 shrink-0"
            >
              {searching ? 'Embedding & Searching...' : 'Run Vector Search'}
            </button>
          </form>

          {searchResults.length > 0 && (
            <div className="space-y-2 mt-3 pt-3 border-t border-[#FBCFE8]/18">
              <div className="text-xs font-medium text-slate-300">
                Top {searchResults.length} Vector Match Results:
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {searchResults.map((res, i) => (
                  <div key={i} className="rounded-xl border border-[#FBCFE8]/20 bg-[#171114]/80 p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-pink-200 truncate max-w-[200px]">
                        {res.fileName} (Chunk #{res.chunkIndex})
                      </span>
                      <span className="rounded bg-[#21181C] border border-[#FBCFE8]/20 px-1.5 py-0.5 text-[10px] text-[#FFB4B4] font-mono">
                        Score: {typeof res.score === 'number' ? res.score.toFixed(3) : 'Vector match'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed font-mono whitespace-pre-wrap max-h-32 overflow-y-auto">
                      {res.text}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Inspect Chunks Drawer Modal */}
      {inspectingDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#171114]/80 backdrop-blur-sm animate-fadeIn">
          <div className="relative w-full max-w-3xl overflow-hidden rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/95 backdrop-blur-2xl shadow-2xl flex flex-col max-h-[85vh]">
            <div className="flex items-center justify-between border-b border-[#FBCFE8]/18 bg-[#171114]/50 px-6 py-4">
              <div>
                <h3 className="font-semibold text-white text-sm">
                  Document Chunks: {inspectingDoc.name}
                </h3>
                <p className="text-xs text-slate-400">
                  {inspectChunks.length} chunks indexed in Pinecone ({pineconeInfo?.model || 'llama-text-embed-v2'}, {pineconeInfo?.dimension || 1024}-dim)
                </p>
              </div>
              <button
                onClick={() => setInspectingDoc(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-[#FBCFE8]/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-3">
              {loadingChunks ? (
                <div className="py-12 text-center text-xs text-slate-400">Loading chunks...</div>
              ) : (
                inspectChunks.map((chunk) => (
                  <div key={chunk.id} className="rounded-xl border border-[#FBCFE8]/18 bg-[#171114]/70 p-3.5 space-y-1">
                    <div className="flex items-center justify-between text-xs text-pink-300 font-medium">
                      <span>Chunk #{chunk.chunkIndex}</span>
                      <span className="text-slate-500 font-mono text-[11px]">
                        {pineconeInfo?.dimension || chunk.embedding?.length || 1024}-dim Pinecone
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 whitespace-pre-wrap font-mono leading-relaxed bg-[#140E11] p-2.5 rounded-lg border border-[#FBCFE8]/15">
                      {chunk.text}
                    </p>
                  </div>
                ))
              )}
            </div>

            <div className="border-t border-[#FBCFE8]/18 bg-[#171114]/60 px-6 py-3 flex justify-end">
              <button
                onClick={() => setInspectingDoc(null)}
                className="rounded-xl border border-[#FBCFE8]/25 bg-[#21181C] px-4 py-2 text-xs font-medium text-slate-200 hover:text-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Atlas Vector Index Setup Guide Modal */}
      {showIndexModal && indexConfig && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#171114]/80 backdrop-blur-sm animate-fadeIn">
          <div className="relative w-full max-w-2xl overflow-hidden rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/95 backdrop-blur-2xl shadow-2xl flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between border-b border-[#FBCFE8]/18 bg-[#171114]/50 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-pink-500/15 text-pink-200">
                  <Database className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-semibold text-white text-base">
                    Pinecone Index Details
                  </h3>
                  <p className="text-xs text-slate-400">
                    Live managed-schema configuration and integrated embedding settings
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowIndexModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-[#FBCFE8]/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
              {/* Target info */}
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-[#FBCFE8]/20 bg-[#171114]/70 p-3">
                  <div className="text-[11px] text-slate-500">Vector Store</div>
                  <div className="font-mono font-semibold text-slate-200 mt-0.5">{indexConfig.database}</div>
                </div>
                <div className="rounded-xl border border-[#FBCFE8]/20 bg-[#171114]/70 p-3">
                  <div className="text-[11px] text-slate-500">Embed Field</div>
                  <div className="font-mono font-semibold text-slate-200 mt-0.5">{indexConfig.collection}</div>
                </div>
                <div className="rounded-xl border border-[#FBCFE8]/20 bg-[#171114]/70 p-3">
                  <div className="text-[11px] text-slate-500">Index Name</div>
                  <div className="font-mono font-semibold text-pink-200 mt-0.5">{indexConfig.indexName}</div>
                </div>
              </div>

              {/* Exact JSON Definition */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-300">Exact Vector Index JSON Definition:</span>
                  <button
                    onClick={copyIndexJson}
                    className="flex items-center gap-1 rounded-md bg-[#171114]/80 border border-[#FBCFE8]/20 px-2.5 py-1 text-slate-200 hover:bg-[#2A1F24] hover:text-white transition-colors"
                  >
                    {copiedJson ? (
                      <>
                        <Check className="h-3 w-3 text-pink-200" />
                        <span className="text-pink-200 font-semibold">Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Copy JSON</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="rounded-xl border border-[#FBCFE8]/20 bg-[#140E11] p-4 font-mono text-xs text-pink-200 overflow-x-auto leading-relaxed">
                  {JSON.stringify(indexConfig.indexDefinition, null, 2)}
                </pre>
              </div>

              {/* Step by step */}
              <div className="rounded-xl border border-[#FBCFE8]/18 bg-[#171114]/60 p-4 space-y-2.5">
                <h4 className="font-semibold text-white text-xs uppercase tracking-wider">
                  Step-by-Step Atlas Web Console Instructions:
                </h4>
                <ol className="space-y-2 text-slate-300">
                  {indexConfig.steps.map((st, i) => (
                    <li key={i} className="leading-relaxed pl-1">
                      {st}
                    </li>
                  ))}
                </ol>
              </div>

              <div className="rounded-xl border border-[#F472B6]/35 bg-[#F472B6]/12 p-3 text-slate-200 leading-relaxed">
                <strong className="text-pink-200">Note:</strong> Document chunks and vector search run in Pinecone using <span className="font-mono">llama-text-embed-v2</span> ({pineconeInfo?.dimension || 1024}-dim). Users, chats, messages, events, notes, and study plans remain in MongoDB Atlas.
              </div>
            </div>

            <div className="border-t border-[#FBCFE8]/18 bg-[#171114]/60 px-6 py-3 flex justify-end">
              <button
                onClick={() => setShowIndexModal(false)}
                className="rounded-xl border border-[#FBCFE8]/25 bg-[#21181C] px-4 py-2 text-xs font-medium text-slate-200 hover:text-white"
              >
                Close Guide
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-App Delete Confirmation Dialog */}
      {docToDelete && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#171114]/80 backdrop-blur-sm animate-fadeIn"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-doc-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleting) {
              setDocToDelete(null);
            }
          }}
        >
          <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/95 backdrop-blur-2xl shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#FBCFE8]/18 bg-[#171114]/50 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-rose-500/20 text-rose-400">
                  <Trash2 className="h-5 w-5" />
                </div>
                <h3 id="delete-doc-title" className="font-semibold text-white text-base">
                  Delete Document
                </h3>
              </div>
              <button
                type="button"
                onClick={() => !deleting && setDocToDelete(null)}
                disabled={deleting}
                className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-50"
                aria-label="Cancel delete"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-3 text-sm text-slate-300">
              <p>
                Delete <span className="font-semibold text-white break-all">{docToDelete.name}</span> and all{' '}
                <span className="font-semibold text-rose-300">{docToDelete.chunkCount}</span> chunks from Pinecone and MongoDB Atlas?
              </p>
              <p className="text-xs text-slate-400">
                This action permanently removes the file and its indexed chunks from your knowledge base.
              </p>
            </div>

            <div className="border-t border-[#FBCFE8]/18 bg-[#171114]/60 px-6 py-3.5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDocToDelete(null)}
                disabled={deleting}
                className="rounded-xl border border-[#FBCFE8]/25 bg-[#21181C] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-[#2A1F24] hover:text-white transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 transition-colors disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {deleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
