import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckSquare,
  ListChecks,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { api, getApiErrorMessage } from '@/lib/api';
import { Call, MeetingSummary, MeetingTranscript } from '@/types';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

export function MeetingNotesModal({
  open,
  call,
  onClose,
}: {
  open: boolean;
  call: Call | null;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const [transcripts, setTranscripts] = useState<MeetingTranscript[]>([]);
  const [summaries, setSummaries] = useState<MeetingSummary[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [noteText, setNoteText] = useState('');
  const [loading, setLoading] = useState(false);
  const [summarizing, setSummarizing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadNotes = useCallback(
    async (query = '') => {
      if (!call) return;
      setLoading(true);
      setError(null);
      try {
        const res = await api.get<{
          transcripts: MeetingTranscript[];
          summaries: MeetingSummary[];
        }>(`/ai/calls/${call.id}/notes`, {
          params: query ? { q: query } : undefined,
        });
        setTranscripts(res.data.transcripts);
        setSummaries(res.data.summaries);
      } catch (err) {
        setError(getApiErrorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [call],
  );

  useEffect(() => {
    if (open && call) {
      setSearchQuery('');
      loadNotes('');
    }
  }, [open, call, loadNotes]);

  async function handleAddTranscript(e: React.FormEvent) {
    e.preventDefault();
    if (!call || !noteText.trim()) return;
    setError(null);
    try {
      await api.post(`/ai/calls/${call.id}/transcripts`, {
        speakerName: user?.name ?? 'Participant',
        text: noteText.trim(),
        timestampMs: Date.now(),
      });
      setNoteText('');
      await loadNotes(searchQuery);
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
  }

  async function handleSummarize() {
    if (!call) return;
    setSummarizing(true);
    setError(null);
    try {
      await api.post(`/ai/calls/${call.id}/summarize`);
      await loadNotes(searchQuery);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setSummarizing(false);
    }
  }

  async function handleDeleteRetention() {
    if (!call) return;
    setError(null);
    try {
      await api.delete(`/ai/calls/${call.id}/notes`);
      await loadNotes('');
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
  }

  if (!call) return null;
  const canDelete = call.hostId === user?.id || user?.role === 'PLATFORM_ADMIN';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`AI Meeting Notes — ${call.title}`}
      subtitle={`Room: ${call.roomCode} • Searchable transcripts, AI summaries & action items`}
    >
      <div className="max-h-[75vh] space-y-5 overflow-y-auto pr-1">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        )}

        {/* Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadNotes(searchQuery);
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="text"
              placeholder="Search transcript..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-44 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
            <Button type="submit" size="sm" variant="secondary">
              <Search className="h-3.5 w-3.5" />
            </Button>
          </form>

          <div className="flex items-center gap-2">
            <Button size="sm" onClick={handleSummarize} disabled={summarizing}>
              <Sparkles className="h-3.5 w-3.5" />
              {summarizing ? 'Summarizing...' : 'Generate AI Summary'}
            </Button>
            {canDelete && (transcripts.length > 0 || summaries.length > 0) && (
              <Button size="sm" variant="danger" onClick={handleDeleteRetention}>
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </Button>
            )}
          </div>
        </div>

        {/* AI Summaries */}
        {summaries.length > 0 && (
          <div className="space-y-3">
            {summaries.map((s) => (
              <div
                key={s.id}
                className="space-y-3 rounded-xl border border-purple-200 bg-purple-50/60 p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-purple-700">
                    <Sparkles className="h-3.5 w-3.5" />
                    AI Summary
                  </span>
                  <Badge variant="purple">{s.modelUsed}</Badge>
                </div>
                <p className="text-xs leading-relaxed text-slate-700">{s.summary}</p>

                {s.keyPoints.length > 0 && (
                  <div className="space-y-1">
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase text-slate-500">
                      <ListChecks className="h-3.5 w-3.5 text-teal-600" />
                      Key Discussion Points
                    </p>
                    <ul className="list-disc space-y-1 pl-4 text-xs text-slate-700">
                      {s.keyPoints.map((kp, i) => (
                        <li key={i}>{kp}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {s.actionItems.length > 0 && (
                  <div className="space-y-1">
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase text-slate-500">
                      <CheckSquare className="h-3.5 w-3.5 text-emerald-600" />
                      Extracted Action Items
                    </p>
                    <ul className="list-disc space-y-1 pl-4 text-xs text-emerald-800">
                      {s.actionItems.map((ai, i) => (
                        <li key={i}>{ai}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Transcript Feed */}
        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Transcript Segments ({transcripts.length})
          </h4>
          <div className="max-h-52 space-y-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3">
            {loading ? (
              <p className="text-xs text-slate-400">Loading transcripts...</p>
            ) : transcripts.length === 0 ? (
              <p className="text-xs text-slate-500">
                No transcript entries yet. Enable Live AI Transcript inside a call or add a discussion
                note below.
              </p>
            ) : (
              transcripts.map((t) => (
                <div key={t.id} className="rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-xs">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span className="font-semibold text-teal-700">{t.speakerName}</span>
                    <span>{new Date(t.createdAt).toLocaleTimeString()}</span>
                  </div>
                  <p className="mt-0.5 text-slate-700">{t.text}</p>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Manual / Fallback Transcript Entry */}
        <form onSubmit={handleAddTranscript} className="flex items-center gap-2">
          <input
            type="text"
            placeholder="Add discussion point or transcript line (e.g. Aarav will deploy Phase 4 tomorrow.)"
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
          />
          <Button type="submit" size="sm" variant="secondary">
            <Plus className="h-3.5 w-3.5" />
            Add
          </Button>
        </form>
      </div>
    </Modal>
  );
}
