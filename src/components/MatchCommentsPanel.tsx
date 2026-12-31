import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Compass,
  CornerDownRight,
  Loader2,
  LogIn,
  MessageSquare,
  Pencil,
  Play,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  addMatchComment,
  deleteMatchComment,
  updateMatchComment,
} from '../services/commentsService';
import type {
  AnalystNote,
  CommentKind,
  Match,
  MatchComment,
  VideoClip,
} from '../types';
import { formatSeconds } from '../utils/video';

interface MatchCommentsPanelProps {
  match: Match;
  comments: MatchComment[];
  loadingComments: boolean;
  commentsError: string | null;
  activeClip: VideoClip | null;
  composerTarget: 'global' | 'clip';
  onChangeComposerTarget: (target: 'global' | 'clip') => void;
  onJumpToClip: (comment: MatchComment) => void;
  composerFocusTick: number;
}

type FilterScope = 'todos' | 'global' | 'clip-actual' | 'con-clip';

const KIND_META: Record<
  CommentKind,
  { label: string; badgeCls: string; activePill: string }
> = {
  comentario: {
    label: 'Comentario',
    badgeCls: 'border-[#1A0B0D]/15 bg-[#1A0B0D]/6 text-[#1A0B0D]',
    activePill: 'border-[#1A0B0D] bg-[#1A0B0D] text-white',
  },
  conclusion: {
    label: 'Conclusión',
    badgeCls: 'border-[#E11D2E]/35 bg-[#E11D2E]/12 text-[#991B1B]',
    activePill: 'border-[#E11D2E] bg-[#E11D2E] text-white',
  },
  fortaleza: {
    label: 'Fortaleza',
    badgeCls: 'border-[#22C55E]/40 bg-[#22C55E]/12 text-[#15803D]',
    activePill: 'border-[#15803D] bg-[#15803D] text-white',
  },
  mejora: {
    label: 'A mejorar',
    badgeCls: 'border-amber-600/35 bg-amber-500/12 text-amber-900',
    activePill: 'border-amber-700 bg-amber-700 text-white',
  },
};

const ROLE_BADGE_CLS: Record<string, string> = {
  Analista: 'bg-[#1A0B0D] text-[#FF7A82]',
  Entrenador: 'bg-[#E11D2E]/15 text-[#991B1B]',
  Jugador: 'bg-sky-500/15 text-sky-900',
  Staff: 'bg-[#1A0B0D]/10 text-[#1A0B0D]',
};

const PINNED_NOTE_STYLES: Record<
  AnalystNote['type'],
  { border: string; badge: string; label: string; icon: typeof CheckCircle2 }
> = {
  fortaleza: {
    border: 'border-l-[#22C55E]',
    badge: 'bg-[#22C55E]/12 text-[#15803D]',
    label: 'Fortaleza',
    icon: CheckCircle2,
  },
  clave: {
    border: 'border-l-[#E11D2E]',
    badge: 'bg-[#E11D2E]/15 text-[#991B1B]',
    label: 'Conclusión',
    icon: Compass,
  },
  mejora: {
    border: 'border-l-[#EF4444]',
    badge: 'bg-[#EF4444]/12 text-[#B91C1C]',
    label: 'A mejorar',
    icon: AlertTriangle,
  },
};

function GoogleIconSmall() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

function formatCommentTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat('es-AR', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })
      .format(new Date(ts))
      .replace('.', '');
  } catch {
    return '';
  }
}

export function MatchCommentsPanel({
  match,
  comments,
  loadingComments,
  commentsError,
  activeClip,
  composerTarget,
  onChangeComposerTarget,
  onJumpToClip,
  composerFocusTick,
}: MatchCommentsPanelProps) {
  const location = useLocation();
  const { user, profile, isAdmin, signInWithGoogle, updateDisplayName } = useAuth();

  const [scope, setScope] = useState<FilterScope>('todos');
  const [kind, setKind] = useState<CommentKind>('comentario');
  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState<MatchComment | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Inline comment edit
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingBody, setEditingBody] = useState('');
  const [editingKind, setEditingKind] = useState<CommentKind>('comentario');
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Inline display name edit
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [savingName, setSavingName] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (composerFocusTick > 0) {
      if (activeClip) setScope('clip-actual');
      window.setTimeout(() => {
        textareaRef.current?.focus();
      }, 250);
    }
  }, [composerFocusTick, activeClip]);

  useEffect(() => {
    if (!activeClip && scope === 'clip-actual') {
      setScope('todos');
    }
  }, [activeClip, scope]);

  const counts = useMemo(() => {
    let global = 0;
    let withClip = 0;
    let currentClip = 0;
    for (const c of comments) {
      if (c.clipId) {
        withClip += 1;
        if (activeClip && c.clipId === activeClip.id) currentClip += 1;
      } else {
        global += 1;
      }
    }
    return { total: comments.length, global, withClip, currentClip };
  }, [comments, activeClip]);

  const visibleComments = useMemo(() => {
    return comments.filter((c) => {
      if (scope === 'global') return !c.clipId;
      if (scope === 'con-clip') return Boolean(c.clipId);
      if (scope === 'clip-actual') return Boolean(activeClip && c.clipId === activeClip.id);
      return true;
    });
  }, [comments, scope, activeClip]);

  const authorDisplayName =
    profile?.displayName || user?.displayName || user?.email?.split('@')[0] || 'Usuario';
  const authorRole = profile?.role || (isAdmin ? 'Analista' : 'Entrenador');
  const canComment = Boolean(user && (isAdmin || profile?.canComment !== false));

  const handleGoogleLogin = async () => {
    setActionError(null);
    setGoogleBusy(true);
    const res = await signInWithGoogle();
    setGoogleBusy(false);
    if (!res.ok) setActionError(res.error);
  };

  const handleSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!user || !canComment) return;
    const text = body.trim();
    if (!text) return;

    setSubmitting(true);
    setActionError(null);
    try {
      const targetClip =
        composerTarget === 'clip' && activeClip ? activeClip : null;

      await addMatchComment(match.id, {
        authorUid: user.uid,
        authorName: authorDisplayName,
        authorRole,
        authorPhotoURL: profile?.photoURL || user.photoURL || undefined,
        kind,
        body: text,
        ...(targetClip
          ? {
              clipId: targetClip.id,
              clipTitle: targetClip.title,
              clipQuarter: targetClip.quarter,
              clipClock: targetClip.matchClock,
              clipTimestampSeconds: targetClip.timestampSeconds,
            }
          : {}),
        ...(replyTo
          ? {
              replyToId: replyTo.id,
              replyToAuthor: replyTo.authorName,
              replyToExcerpt: replyTo.body.slice(0, 120),
            }
          : {}),
      });
      setBody('');
      setReplyTo(null);
      setKind('comentario');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'No se pudo publicar el comentario.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEdit = async (comment: MatchComment) => {
    if (!editingBody.trim()) return;
    setSavingEdit(true);
    setActionError(null);
    try {
      await updateMatchComment(match.id, comment, editingBody, editingKind);
      setEditingId(null);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'No se pudo actualizar el comentario.'
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (commentId: string) => {
    setActionError(null);
    try {
      await deleteMatchComment(match.id, commentId);
      setConfirmDeleteId(null);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'No se pudo eliminar el comentario.'
      );
    }
  };

  const handleSaveOwnName = async () => {
    if (!draftName.trim()) return;
    setSavingName(true);
    setActionError(null);
    const res = await updateDisplayName(draftName);
    setSavingName(false);
    if (!res.ok) {
      setActionError(res.error);
      return;
    }
    setEditingName(false);
  };

  return (
    <section className="bp-panel overflow-hidden rounded-lg">
      {/* Header */}
      <div className="border-b border-[#1A0B0D]/12 bg-[#F8FAFC] px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded border border-[#1A0B0D]/15 bg-[#1A0B0D] text-[#FF7A82]">
              <MessageSquare className="h-3.5 w-3.5" />
            </span>
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#1A0B0D]">
                Comentarios y Conclusiones del Entrenador
              </h2>
              <p className="text-[11px] text-[#2A1518]/60">
                Charla global del partido o puntual sobre cada jugada
              </p>
            </div>
          </div>

          <span className="rounded bg-[#1A0B0D] px-2 py-0.5 font-mono-tech text-xs font-bold text-[#FF7A82]">
            {counts.total}
          </span>
        </div>

        {/* Scope filter tabs */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {(
            [
              ['todos', `Todos`, counts.total],
              ['global', `Generales`, counts.global],
              ...(activeClip
                ? [['clip-actual', `Clip ${activeClip.quarter} · ${activeClip.matchClock}`, counts.currentClip] as const]
                : []),
              ...(counts.withClip > 0
                ? [['con-clip', `Con clip`, counts.withClip] as const]
                : []),
            ] as const
          ).map(([key, label, count]) => {
            const active = scope === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setScope(key as FilterScope)}
                className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'border-[#1A0B0D] bg-[#1A0B0D] text-white'
                    : 'border-[#1A0B0D]/15 bg-white text-[#2A1518]/75 hover:border-[#1A0B0D]/45 hover:text-[#1A0B0D]'
                }`}
              >
                <span>{label}</span>
                <span
                  className={`font-mono-tech text-[10px] ${
                    active ? 'text-[#FF7A82]' : 'text-[#2A1518]/45'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Pinned match conclusions (from editor) */}
      {match.analystNotes.length > 0 && scope !== 'clip-actual' && (
        <div className="border-b border-[#1A0B0D]/10 bg-[#F8FAFC]/60 px-4 py-3 sm:px-5">
          <p className="mb-2 font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[#2A1518]/60">
            Conclusiones fijadas del partido
          </p>
          <div className="space-y-2">
            {match.analystNotes.map((note, idx) => {
              const style = PINNED_NOTE_STYLES[note.type];
              const Icon = style.icon;
              return (
                <article
                  key={`${note.title}-${idx}`}
                  className={`rounded-md border border-[#1A0B0D]/10 border-l-4 ${style.border} bg-white p-3`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono-tech text-[9px] font-semibold uppercase ${style.badge}`}
                    >
                      <Icon className="h-2.5 w-2.5" />
                      {style.label}
                    </span>
                    <h3 className="text-xs font-bold text-[#1A0B0D]">{note.title}</h3>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#2A1518]/80">{note.body}</p>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* Feed */}
      <div className="divide-y divide-[#1A0B0D]/10 px-4 sm:px-5">
        {loadingComments ? (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-[#2A1518]/60">
            <Loader2 className="h-4 w-4 animate-spin text-[#E11D2E]" />
            Cargando comentarios...
          </div>
        ) : commentsError ? (
          <div className="my-4 flex items-start gap-2 rounded-md border border-[#EF4444]/35 bg-[#EF4444]/8 p-3 text-xs text-[#B91C1C]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{commentsError}</span>
          </div>
        ) : visibleComments.length === 0 ? (
          <div className="py-7 text-center text-xs text-[#2A1518]/55">
            {scope === 'clip-actual' && activeClip
              ? `Todavía no hay comentarios en el clip "${activeClip.title}". ¡Escribí el primero abajo!`
              : 'Todavía no hay comentarios en esta conversación. Iniciá la charla abajo.'}
          </div>
        ) : (
          visibleComments.map((comment) => {
            const canModify = Boolean(
              user && (isAdmin || comment.authorUid === user.uid)
            );
            const isEditing = editingId === comment.id;
            const kindMeta = KIND_META[comment.kind] ?? KIND_META.comentario;
            const roleBadge = ROLE_BADGE_CLS[comment.authorRole] ?? ROLE_BADGE_CLS.Staff;
            const initial = comment.authorName.trim().slice(0, 1).toUpperCase() || 'U';

            return (
              <article key={comment.id} className="py-3.5">
                <div className="flex items-start gap-2.5">
                  {/* Avatar */}
                  {comment.authorPhotoURL ? (
                    <img
                      src={comment.authorPhotoURL}
                      alt={comment.authorName}
                      referrerPolicy="no-referrer"
                      className="mt-0.5 h-7 w-7 shrink-0 rounded-full object-cover ring-1 ring-[#1A0B0D]/10"
                    />
                  ) : (
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1A0B0D] font-mono-tech text-[11px] font-bold text-[#FF7A82]">
                      {initial}
                    </span>
                  )}

                  <div className="min-w-0 flex-1">
                    {/* Meta line */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-[#1A0B0D]">
                        {comment.authorName}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono-tech text-[9px] font-bold uppercase ${roleBadge}`}
                      >
                        {comment.authorRole}
                      </span>
                      {comment.kind !== 'comentario' && (
                        <span
                          className={`rounded border px-1.5 py-0.5 font-mono-tech text-[9px] font-semibold uppercase ${kindMeta.badgeCls}`}
                        >
                          {kindMeta.label}
                        </span>
                      )}
                      <span className="font-mono-tech text-[10px] text-[#2A1518]/45">
                        {formatCommentTime(comment.createdAt)}
                        {comment.updatedAt ? ' · editado' : ''}
                      </span>
                    </div>

                    {/* Linked clip pill */}
                    {comment.clipId && (
                      <button
                        type="button"
                        onClick={() => onJumpToClip(comment)}
                        className="mt-1.5 inline-flex max-w-full items-center gap-1.5 rounded border border-[#E11D2E]/30 bg-[#E11D2E]/8 px-2 py-0.5 text-left font-mono-tech text-[10px] font-semibold text-[#991B1B] transition-colors hover:bg-[#E11D2E]/16 cursor-pointer"
                      >
                        <Play className="h-2.5 w-2.5 shrink-0 fill-current" />
                        <span className="truncate">
                          {comment.clipQuarter ? `${comment.clipQuarter} · ` : ''}
                          {comment.clipClock ?? ''}
                          {comment.clipTitle ? ` · ${comment.clipTitle}` : ''}
                        </span>
                        {typeof comment.clipTimestampSeconds === 'number' && (
                          <span className="shrink-0 opacity-70">
                            (?t={formatSeconds(comment.clipTimestampSeconds)})
                          </span>
                        )}
                      </button>
                    )}

                    {/* Quoted reply */}
                    {comment.replyToAuthor && (
                      <div className="mt-1.5 flex items-start gap-1.5 rounded border-l-2 border-[#1A0B0D]/25 bg-[#F8FAFC] px-2.5 py-1 text-[11px] text-[#2A1518]/65">
                        <CornerDownRight className="mt-0.5 h-3 w-3 shrink-0" />
                        <p className="truncate">
                          <strong className="text-[#1A0B0D]">{comment.replyToAuthor}:</strong>{' '}
                          {comment.replyToExcerpt}
                        </p>
                      </div>
                    )}

                    {/* Body or Inline Edit */}
                    {isEditing ? (
                      <div className="mt-2 space-y-2">
                        <div className="flex flex-wrap gap-1">
                          {(['comentario', 'conclusion', 'fortaleza', 'mejora'] as const).map(
                            (k) => (
                              <button
                                key={k}
                                type="button"
                                onClick={() => setEditingKind(k)}
                                className={`rounded border px-2 py-0.5 text-[10px] font-semibold cursor-pointer ${
                                  editingKind === k
                                    ? KIND_META[k].activePill
                                    : 'border-[#1A0B0D]/15 bg-white text-[#2A1518]/70'
                                }`}
                              >
                                {KIND_META[k].label}
                              </button>
                            )
                          )}
                        </div>
                        <textarea
                          rows={2}
                          maxLength={1500}
                          value={editingBody}
                          onChange={(e) => setEditingBody(e.target.value)}
                          className="w-full rounded-md border border-[#1A0B0D]/20 bg-white px-2.5 py-2 text-xs text-[#1A0B0D] focus:border-[#B91C1C] focus:outline-none"
                        />
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={savingEdit || !editingBody.trim()}
                            onClick={() => void handleSaveEdit(comment)}
                            className="inline-flex items-center gap-1 rounded bg-[#1A0B0D] px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-50 cursor-pointer"
                          >
                            {savingEdit ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Check className="h-3 w-3" />
                            )}
                            Guardar
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded border border-[#1A0B0D]/15 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1A0B0D] cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-[#1A0B0D]/90 sm:text-sm">
                        {comment.body}
                      </p>
                    )}

                    {/* Action strip */}
                    {!isEditing && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px]">
                        {canComment && (
                          <button
                            type="button"
                            onClick={() => {
                              setReplyTo(comment);
                              if (comment.clipId && activeClip?.id === comment.clipId) {
                                onChangeComposerTarget('clip');
                              }
                              textareaRef.current?.focus();
                            }}
                            className="inline-flex items-center gap-1 font-semibold text-[#2A1518]/60 hover:text-[#1A0B0D] cursor-pointer"
                          >
                            <CornerDownRight className="h-3 w-3" />
                            Responder
                          </button>
                        )}
                        {canModify && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(comment.id);
                                setEditingBody(comment.body);
                                setEditingKind(comment.kind);
                              }}
                              className="inline-flex items-center gap-1 font-semibold text-[#2A1518]/60 hover:text-[#1A0B0D] cursor-pointer"
                            >
                              <Pencil className="h-3 w-3" />
                              Editar
                            </button>
                            {confirmDeleteId === comment.id ? (
                              <span className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleDelete(comment.id)}
                                  className="font-bold text-[#B91C1C] hover:underline cursor-pointer"
                                >
                                  Confirmar borrar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="text-[#2A1518]/55 hover:underline cursor-pointer"
                                >
                                  Cancelar
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(comment.id)}
                                className="inline-flex items-center gap-1 font-semibold text-[#2A1518]/55 hover:text-[#B91C1C] cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                                Borrar
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Composer */}
      <div className="border-t border-[#1A0B0D]/12 bg-[#F8FAFC] p-4 sm:p-5">
        {actionError && (
          <div className="mb-3 flex items-start gap-2 rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 p-2.5 text-xs text-[#B91C1C]">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{actionError}</span>
          </div>
        )}

        {!user ? (
          <div className="flex flex-col items-start justify-between gap-3 rounded-lg border border-[#1A0B0D]/12 bg-white p-4 sm:flex-row sm:items-center">
            <div>
              <p className="text-xs font-bold text-[#1A0B0D]">
                Ingresá para dejar comentarios o conclusiones
              </p>
              <p className="mt-0.5 text-[11px] text-[#2A1518]/65">
                Entrá en un clic con Google o con tu usuario del club.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={googleBusy}
                onClick={() => void handleGoogleLogin()}
                className="inline-flex items-center gap-2 rounded-md border border-[#1A0B0D]/20 bg-white px-3.5 py-2 text-xs font-bold text-[#1A0B0D] shadow-xs transition-colors hover:border-[#1A0B0D] hover:bg-[#F8FAFC] disabled:opacity-60 cursor-pointer"
              >
                {googleBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E11D2E]" />
                ) : (
                  <GoogleIconSmall />
                )}
                Ingresar con Google
              </button>
              <Link
                to="/login"
                state={{ from: location.pathname }}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#1A0B0D] px-3 py-2 text-xs font-semibold text-white hover:bg-[#3A1519]"
              >
                <LogIn className="h-3.5 w-3.5 text-[#FF7A82]" />
                Correo
              </Link>
            </div>
          </div>
        ) : !canComment ? (
          <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-950">
            Tu cuenta tiene los comentarios deshabilitados por el administrador.
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            {/* Active user bar + editable display name */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                {editingName ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      maxLength={80}
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      className="rounded border border-[#1A0B0D]/20 bg-white px-2 py-0.5 text-xs focus:border-[#B91C1C] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={savingName}
                      onClick={() => void handleSaveOwnName()}
                      className="rounded bg-[#1A0B0D] px-2 py-0.5 text-[10px] font-bold text-white cursor-pointer"
                    >
                      OK
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingName(false)}
                      className="text-[10px] text-[#2A1518]/60 hover:underline cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <>
                    <span className="text-[11px] text-[#2A1518]/60">Comentando como</span>
                    <strong className="text-[#1A0B0D]">{authorDisplayName}</strong>
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono-tech text-[9px] font-bold uppercase ${
                        ROLE_BADGE_CLS[authorRole] ?? ROLE_BADGE_CLS.Staff
                      }`}
                    >
                      {authorRole}
                    </span>
                    <button
                      type="button"
                      title="Cambiar nombre visible"
                      onClick={() => {
                        setDraftName(authorDisplayName);
                        setEditingName(true);
                      }}
                      className="rounded p-0.5 text-[#2A1518]/45 hover:text-[#1A0B0D] cursor-pointer"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                  </>
                )}
              </div>

              {/* Target switcher: global vs active clip */}
              {activeClip && (
                <div className="inline-flex rounded-md border border-[#1A0B0D]/15 bg-white p-0.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() => onChangeComposerTarget('global')}
                    className={`rounded px-2 py-1 font-semibold transition-colors cursor-pointer ${
                      composerTarget === 'global'
                        ? 'bg-[#1A0B0D] text-white'
                        : 'text-[#2A1518]/70 hover:text-[#1A0B0D]'
                    }`}
                  >
                    Global del partido
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeComposerTarget('clip')}
                    className={`inline-flex max-w-[200px] items-center gap-1 rounded px-2 py-1 font-semibold transition-colors cursor-pointer ${
                      composerTarget === 'clip'
                        ? 'bg-[#E11D2E] text-white'
                        : 'text-[#2A1518]/70 hover:text-[#1A0B0D]'
                    }`}
                  >
                    <Play className="h-2.5 w-2.5 shrink-0 fill-current" />
                    <span className="truncate">
                      {activeClip.quarter} · {activeClip.matchClock}
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Reply preview */}
            {replyTo && (
              <div className="flex items-center justify-between gap-2 rounded-md border border-[#1A0B0D]/15 bg-white px-3 py-1.5 text-[11px]">
                <span className="truncate text-[#2A1518]/75">
                  <CornerDownRight className="mr-1 inline h-3 w-3" />
                  Respondiendo a <strong className="text-[#1A0B0D]">{replyTo.authorName}</strong>:{' '}
                  {replyTo.body.slice(0, 80)}
                </span>
                <button
                  type="button"
                  onClick={() => setReplyTo(null)}
                  className="text-[#2A1518]/45 hover:text-[#1A0B0D] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Kind pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(['comentario', 'conclusion', 'fortaleza', 'mejora'] as const).map((k) => {
                const active = kind === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setKind(k)}
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? KIND_META[k].activePill
                        : 'border-[#1A0B0D]/15 bg-white text-[#2A1518]/70 hover:border-[#1A0B0D]/40'
                    }`}
                  >
                    {KIND_META[k].label}
                  </button>
                );
              })}
            </div>

            {/* Textarea + submit */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <textarea
                ref={textareaRef}
                rows={2}
                maxLength={1500}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    void handleSubmit();
                  }
                }}
                placeholder={
                  composerTarget === 'clip' && activeClip
                    ? `Escribí un comentario sobre ${activeClip.quarter} · ${activeClip.matchClock} (${activeClip.title})...`
                    : 'Escribí un comentario o conclusión global del partido...'
                }
                className="flex-1 rounded-md border border-[#1A0B0D]/20 bg-white px-3 py-2 text-xs text-[#1A0B0D] placeholder:text-[#2A1518]/40 focus:border-[#B91C1C] focus:outline-none sm:text-sm"
              />
              <button
                type="submit"
                disabled={submitting || !body.trim()}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md bg-[#E11D2E] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#B91C1C] disabled:opacity-50 cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                Publicar
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
