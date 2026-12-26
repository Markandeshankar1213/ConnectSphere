import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCheck,
  Download,
  Edit3,
  FileText,
  Paperclip,
  Reply,
  Search,
  Send,
  Smile,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { api, getApiErrorMessage } from '@/lib/api';
import { Attachment, Message } from '@/types';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';

const QUICK_EMOJIS = ['👍', '❤️', '😂', '🎉', '🔥', '👀'];

interface StagedAttachment {
  fileName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
}

interface ChatPanelProps {
  conversationId: string;
  title: string;
  subtitle?: string;
  onMessagesRead?: () => void;
}

export function ChatPanel({ conversationId, title, subtitle, onMessagesRead }: ChatPanelProps) {
  const { user, socket } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [emojiPickerFor, setEmojiPickerFor] = useState<string | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [stagedFiles, setStagedFiles] = useState<StagedAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});

  const fileInputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const markAsRead = useCallback(async () => {
    try {
      const res = await api.post<{ markedCount: number }>(`/conversations/${conversationId}/read`);
      if (res.data.markedCount > 0) {
        onMessagesRead?.();
      }
    } catch {
      // Ignore read errors
    }
  }, [conversationId, onMessagesRead]);

  const loadMessages = useCallback(
    async (query = '') => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.get<{ messages: Message[] }>(
          `/conversations/${conversationId}/messages`,
          { params: query ? { q: query } : undefined },
        );
        setMessages(res.data.messages);
        if (!query) {
          await markAsRead();
        }
      } catch (err) {
        setError(getApiErrorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [conversationId, markAsRead],
  );

  useEffect(() => {
    setReplyTo(null);
    setEditingMsgId(null);
    setSearchQuery('');
    setSearchOpen(false);
    setStagedFiles([]);
    setTypingUsers({});
    loadMessages();
  }, [conversationId, loadMessages]);

  useEffect(() => {
    if (!searchQuery) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, searchQuery]);

  useEffect(() => {
    if (!socket || !conversationId) return;

    socket.emit('conversation:join', conversationId);

    const onNewMessage = ({ message }: { message: Message }) => {
      if (message.conversationId !== conversationId) return;
      setMessages((prev) =>
        prev.some((m) => m.id === message.id) ? prev : [...prev, message],
      );
      if (message.senderId !== user?.id) {
        markAsRead();
      }
    };

    const onUpdatedMessage = ({ message }: { message: Message }) => {
      if (message.conversationId !== conversationId) return;
      setMessages((prev) => prev.map((m) => (m.id === message.id ? message : m)));
    };

    const onTyping = (payload: {
      conversationId: string;
      userId: string;
      userName: string;
      isTyping: boolean;
    }) => {
      if (payload.conversationId !== conversationId || payload.userId === user?.id) return;
      setTypingUsers((prev) => {
        const next = { ...prev };
        if (payload.isTyping) {
          next[payload.userId] = payload.userName;
        } else {
          delete next[payload.userId];
        }
        return next;
      });
    };

    const onMessagesRead = (payload: {
      conversationId: string;
      userId: string;
      userName: string;
      messageIds: string[];
    }) => {
      if (payload.conversationId !== conversationId) return;
      setMessages((prev) =>
        prev.map((m) => {
          if (!payload.messageIds.includes(m.id)) return m;
          if (m.reads.some((r) => r.userId === payload.userId)) return m;
          return {
            ...m,
            reads: [
              ...m.reads,
              {
                id: `${m.id}-${payload.userId}`,
                messageId: m.id,
                userId: payload.userId,
                readAt: new Date().toISOString(),
                user: { id: payload.userId, name: payload.userName },
              },
            ],
          };
        }),
      );
    };

    socket.on('message:new', onNewMessage);
    socket.on('message:updated', onUpdatedMessage);
    socket.on('message:deleted', onUpdatedMessage);
    socket.on('typing:update', onTyping);
    socket.on('messages:read', onMessagesRead);

    return () => {
      socket.emit('conversation:leave', conversationId);
      socket.off('message:new', onNewMessage);
      socket.off('message:updated', onUpdatedMessage);
      socket.off('message:deleted', onUpdatedMessage);
      socket.off('typing:update', onTyping);
      socket.off('messages:read', onMessagesRead);
    };
  }, [socket, conversationId, user?.id, markAsRead]);

  function handleTyping(value: string) {
    setText(value);
    if (!socket) return;

    socket.emit('typing:start', conversationId);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      socket.emit('typing:stop', conversationId);
    }, 1500);
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    setUploading(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await api.post<{ file: StagedAttachment }>('/files/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setStagedFiles((prev) => [...prev, res.data.file]);
    } catch (err) {
      setError(getApiErrorMessage(err, 'File upload failed'));
    } finally {
      setUploading(false);
    }
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() && stagedFiles.length === 0) return;

    setSending(true);
    setError(null);
    try {
      socket?.emit('typing:stop', conversationId);
      const res = await api.post<{ message: Message }>(
        `/conversations/${conversationId}/messages`,
        {
          content: text.trim(),
          replyToId: replyTo?.id ?? null,
          attachments: stagedFiles,
        },
      );
      setMessages((prev) =>
        prev.some((m) => m.id === res.data.message.id) ? prev : [...prev, res.data.message],
      );
      setText('');
      setReplyTo(null);
      setStagedFiles([]);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setSending(false);
    }
  }

  async function handleSaveEdit(messageId: string) {
    if (!editText.trim()) return;
    try {
      const res = await api.patch<{ message: Message }>(
        `/conversations/${conversationId}/messages/${messageId}`,
        { content: editText.trim() },
      );
      setMessages((prev) => prev.map((m) => (m.id === messageId ? res.data.message : m)));
      setEditingMsgId(null);
      setEditText('');
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
  }

  async function handleDelete(messageId: string) {
    try {
      const res = await api.delete<{ message: Message }>(
        `/conversations/${conversationId}/messages/${messageId}`,
      );
      setMessages((prev) => prev.map((m) => (m.id === messageId ? res.data.message : m)));
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
  }

  async function handleToggleReaction(messageId: string, emoji: string) {
    setEmojiPickerFor(null);
    try {
      const res = await api.post<{ message: Message }>(
        `/conversations/${conversationId}/messages/${messageId}/reactions`,
        { emoji },
      );
      setMessages((prev) => prev.map((m) => (m.id === messageId ? res.data.message : m)));
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
  }

  const typingList = Object.values(typingUsers);

  return (
    <div className="flex h-full flex-col overflow-hidden bg-white">
      {/* Sub-header search bar */}
      <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-6 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-slate-500">
            {subtitle || `Real-time chat in ${title}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {searchOpen ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadMessages(searchQuery);
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                placeholder="Search messages..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-48 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              />
              <Button type="submit" size="sm" variant="secondary">
                Search
              </Button>
              <button
                type="button"
                onClick={() => {
                  setSearchOpen(false);
                  setSearchQuery('');
                  loadMessages('');
                }}
                className="rounded p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </form>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setSearchOpen(true)}>
              <Search className="h-3.5 w-3.5" />
              Search
            </Button>
          )}
        </div>
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
        {loading ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-400">
            Loading messages...
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-slate-400">
            <p className="text-sm font-semibold text-slate-700">
              {searchQuery ? 'No matching messages found' : `Welcome to ${title}`}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {searchQuery
                ? 'Try a different search keyword.'
                : 'Send the first message or attach a file to get started.'}
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isOwn = msg.senderId === user?.id;
            const reactions = parseReactions(msg.reactionsJson);
            const otherReads = msg.reads.filter((r) => r.userId !== msg.senderId);

            return (
              <div
                key={msg.id}
                className="group relative flex items-start gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-slate-50"
              >
                <Avatar name={msg.sender.name} status={msg.sender.status} size="md" />

                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="text-sm font-semibold text-slate-900">{msg.sender.name}</span>
                    <span className="text-[11px] text-slate-400">
                      {new Date(msg.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    {msg.isEdited && !msg.deletedAt && (
                      <span className="text-[10px] text-slate-400">(edited)</span>
                    )}
                    {isOwn && !msg.deletedAt && (
                      <span
                        className="inline-flex items-center gap-0.5 text-[11px]"
                        title={
                          otherReads.length > 0
                            ? `Read by ${otherReads.map((r) => r.user.name).join(', ')}`
                            : 'Delivered'
                        }
                      >
                        {otherReads.length > 0 ? (
                          <CheckCheck className="h-3.5 w-3.5 text-teal-600" />
                        ) : (
                          <Check className="h-3.5 w-3.5 text-slate-400" />
                        )}
                      </span>
                    )}
                  </div>

                  {/* Reply Reference */}
                  {msg.replyTo && (
                    <div className="mt-1 flex items-center gap-2 rounded-lg border-l-2 border-teal-500 bg-slate-100 px-2.5 py-1 text-xs text-slate-600">
                      <Reply className="h-3 w-3 shrink-0 text-teal-600" />
                      <span className="font-semibold text-slate-800">{msg.replyTo.sender.name}:</span>
                      <span className="truncate">
                        {msg.replyTo.deletedAt ? 'Deleted message' : msg.replyTo.content}
                      </span>
                    </div>
                  )}

                  {/* Message Body or Edit Mode */}
                  {editingMsgId === msg.id ? (
                    <div className="mt-1.5 flex items-center gap-2">
                      <input
                        type="text"
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        className="flex-1 rounded-lg border border-teal-500 bg-white px-3 py-1.5 text-sm text-slate-900 focus:outline-none"
                        autoFocus
                      />
                      <Button size="sm" onClick={() => handleSaveEdit(msg.id)}>
                        Save
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditingMsgId(null)}>
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <p
                      className={`mt-0.5 whitespace-pre-wrap break-words text-sm ${
                        msg.deletedAt ? 'italic text-slate-400' : 'text-slate-700'
                      }`}
                    >
                      {msg.content}
                    </p>
                  )}

                  {/* Attachments */}
                  {!msg.deletedAt && msg.attachments.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {msg.attachments.map((att) => (
                        <AttachmentCard key={att.id} attachment={att} />
                      ))}
                    </div>
                  )}

                  {/* Reactions */}
                  {!msg.deletedAt && Object.keys(reactions).length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {Object.entries(reactions).map(([emoji, userIds]) => {
                        const reacted = user ? userIds.includes(user.id) : false;
                        return (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => handleToggleReaction(msg.id, emoji)}
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors ${
                              reacted
                                ? 'border-teal-300 bg-teal-50 text-teal-800'
                                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                            }`}
                          >
                            <span>{emoji}</span>
                            <span>{userIds.length}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Hover Action Toolbar */}
                {!msg.deletedAt && (
                  <div className="relative flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white px-1 py-0.5 opacity-0 shadow-sm transition-opacity group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={() =>
                        setEmojiPickerFor((prev) => (prev === msg.id ? null : msg.id))
                      }
                      className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                      title="React"
                    >
                      <Smile className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setReplyTo(msg)}
                      className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                      title="Reply"
                    >
                      <Reply className="h-3.5 w-3.5" />
                    </button>
                    {isOwn && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMsgId(msg.id);
                            setEditText(msg.content);
                          }}
                          className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          title="Edit"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(msg.id)}
                          className="rounded p-1 text-slate-500 hover:bg-red-50 hover:text-red-600"
                          title="Delete"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}

                    {emojiPickerFor === msg.id && (
                      <div className="absolute right-0 top-8 z-20 flex gap-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                        {QUICK_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => handleToggleReaction(msg.id, emoji)}
                            className="rounded-lg p-1 text-base hover:bg-slate-100"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Typing Indicator & Error Banner */}
      <div className="px-6">
        {typingList.length > 0 && (
          <p className="pb-1 text-xs italic text-teal-600">
            {typingList.join(', ')} {typingList.length === 1 ? 'is' : 'are'} typing...
          </p>
        )}
        {error && (
          <div className="mb-2 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700">
            {error}
          </div>
        )}
      </div>

      {/* Composer */}
      <div className="border-t border-slate-200 bg-slate-50/70 px-6 py-3">
        {replyTo && (
          <div className="mb-2 flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs">
            <div className="min-w-0">
              <span className="font-semibold text-teal-700">Replying to {replyTo.sender.name}: </span>
              <span className="truncate text-slate-500">{replyTo.content}</span>
            </div>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              className="text-slate-400 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {stagedFiles.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {stagedFiles.map((f, idx) => (
              <div
                key={`${f.fileName}-${idx}`}
                className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700"
              >
                <FileText className="h-3.5 w-3.5 text-teal-600" />
                <span className="max-w-[160px] truncate">{f.originalName}</span>
                <button
                  type="button"
                  onClick={() =>
                    setStagedFiles((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="text-slate-400 hover:text-red-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleSend} className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={handleFileSelect}
          />
          <Button
            type="button"
            variant="outline"
            size="md"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            title="Attach file (max 10 MB)"
          >
            <Paperclip className="h-4 w-4" />
          </Button>
          <input
            type="text"
            value={text}
            onChange={(e) => handleTyping(e.target.value)}
            placeholder={uploading ? 'Uploading attachment...' : `Message ${title}...`}
            className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
          <Button
            type="submit"
            size="md"
            disabled={sending || uploading || (!text.trim() && stagedFiles.length === 0)}
          >
            <Send className="h-4 w-4" />
            Send
          </Button>
        </form>
      </div>
    </div>
  );
}

function parseReactions(json: string): Record<string, string[]> {
  try {
    return JSON.parse(json || '{}') as Record<string, string[]>;
  } catch {
    return {};
  }
}

function AttachmentCard({ attachment }: { attachment: Attachment }) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const isImage = attachment.mimeType.startsWith('image/');
  const sizeKb = Math.max(1, Math.round(attachment.sizeBytes / 1024));

  useEffect(() => {
    if (!isImage) return;
    let revoked = false;
    let objectUrl: string | null = null;

    api
      .get(`/files/${attachment.id}?inline=1`, { responseType: 'blob' })
      .then((res) => {
        if (revoked) return;
        objectUrl = URL.createObjectURL(res.data as Blob);
        setPreviewUrl(objectUrl);
      })
      .catch(() => undefined);

    return () => {
      revoked = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment.id, isImage]);

  async function handleDownload() {
    const res = await api.get(`/files/${attachment.id}`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data as Blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = attachment.originalName;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
      {isImage && previewUrl && (
        <img
          src={previewUrl}
          alt={attachment.originalName}
          className="max-h-56 max-w-xs object-cover"
        />
      )}
      <div className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
        <div className="flex min-w-0 items-center gap-2">
          <FileText className="h-4 w-4 shrink-0 text-teal-600" />
          <div className="min-w-0">
            <p className="max-w-[180px] truncate font-medium text-slate-800">
              {attachment.originalName}
            </p>
            <p className="text-[10px] text-slate-500">{sizeKb} KB</p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDownload}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
          title="Download"
        >
          <Download className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
