import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  Edit3,
  Image as ImageIcon,
  Layers,
  Lightbulb,
  Megaphone,
  MessageSquare,
  Pin,
  Plus,
  Search,
  Send,
  Trash2,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import type {
  CommunityCategory,
  CommunityComment,
  CommunityPostRecord,
  CommunityPostStatus,
  CommunityPriority,
} from '../types/portal';
import {
  COMMUNITY_TEAM_OPTIONS,
  LOST_ITEM_LOCATIONS,
  addCommunityComment,
  computeDaysBetweenIso,
  createCommunityPost,
  deleteCommunityPost,
  replaceCommunityComments,
  toggleCommunityPostPinned,
  toggleCommunityPostRead,
  updateCommunityPost,
  updateCommunityPostStatus,
} from '../services/communityLostSync';
import { compressImageFileToDataUrl } from '../utils/imageCompress';

interface StaffCommunityViewProps {
  posts: CommunityPostRecord[];
  todayIso: string;
  isEditor: boolean;
  currentUserName: string;
  allStaffNames: string[];
}

type CategoryFilter = 'all' | CommunityCategory;

const FACILITY_LOCATIONS = [
  ...LOST_ITEM_LOCATIONS.filter((l) => l !== '기타'),
  '1층 로비·안내데스크',
  '2층 사무실·복도',
  '기계실·전기실',
  '선큰광장·창고',
  '기타',
] as const;

const CATEGORY_TABS: Array<{
  id: CategoryFilter;
  label: string;
  shortLabel: string;
  shortDesc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'all',
    label: '전체 글',
    shortLabel: '전체',
    shortDesc: '공지·인수인계·시설 제보·구매 건의를 한눈에 조회하고 검색합니다',
    icon: Layers,
  },
  {
    id: 'notice',
    label: '공지 · 필독',
    shortLabel: '공지',
    shortDesc: '센터 지침, 안전 수칙, 주요 안내 및 직원별 읽음 확인',
    icon: Megaphone,
  },
  {
    id: 'handover',
    label: '교대 인수인계',
    shortLabel: '인수인계',
    shortDesc: '오전·오후·익일 근무자 간 현장 전달사항과 처리 여부 공유',
    icon: ClipboardList,
  },
  {
    id: 'facility_report',
    label: '시설 고장·제보',
    shortLabel: '고장·제보',
    shortDesc: '현장 파손·누수·전등 불량 사진 제보 및 시설·전기팀 조치 현황',
    icon: Wrench,
  },
  {
    id: 'suggestion',
    label: '구매·개선 건의',
    shortLabel: '구매·건의',
    shortDesc: '창고 비품 구매 요청 및 현장 운영 개선 제안과 관리자 답변',
    icon: Lightbulb,
  },
];

function getCategoryShortLabel(category: CommunityCategory): string {
  switch (category) {
    case 'notice':
      return '공지';
    case 'handover':
      return '인수인계';
    case 'facility_report':
      return '고장·제보';
    case 'suggestion':
      return '구매·건의';
  }
}

function getStatusOptionsForCategory(
  category: CommunityCategory
): ReadonlyArray<{ id: CommunityPostStatus; label: string }> {
  if (category === 'suggestion') {
    return [
      { id: 'open', label: '검토중' },
      { id: 'planned', label: '구매·반영 예정' },
      { id: 'resolved', label: '반영 완료' },
      { id: 'hold', label: '보류' },
    ];
  }
  if (category === 'facility_report') {
    return [
      { id: 'open', label: '접수' },
      { id: 'in_progress', label: '조치중' },
      { id: 'resolved', label: '조치 완료' },
    ];
  }
  if (category === 'handover') {
    return [
      { id: 'open', label: '전달됨' },
      { id: 'acknowledged', label: '인수 확인' },
      { id: 'resolved', label: '조치 완료' },
    ];
  }
  return [
    { id: 'open', label: '게시중' },
    { id: 'resolved', label: '종료' },
  ];
}

function getStatusMeta(
  category: CommunityCategory,
  status: CommunityPostStatus
): { label: string; textClass: string } {
  if (category === 'suggestion') {
    switch (status) {
      case 'planned':
        return { label: '구매·반영 예정', textClass: 'text-blue-700' };
      case 'resolved':
        return { label: '반영 완료', textClass: 'text-emerald-700' };
      case 'hold':
        return { label: '보류', textClass: 'text-slate-500' };
      default:
        return { label: '검토중', textClass: 'text-amber-700' };
    }
  }
  if (category === 'facility_report') {
    switch (status) {
      case 'in_progress':
        return { label: '조치중', textClass: 'text-blue-700' };
      case 'resolved':
        return { label: '조치 완료', textClass: 'text-emerald-700' };
      default:
        return { label: '접수', textClass: 'text-rose-700' };
    }
  }
  if (category === 'handover') {
    switch (status) {
      case 'acknowledged':
        return { label: '인수 확인', textClass: 'text-blue-700' };
      case 'resolved':
        return { label: '조치 완료', textClass: 'text-emerald-700' };
      default:
        return { label: '전달됨', textClass: 'text-amber-700' };
    }
  }
  if (status === 'resolved') {
    return { label: '종료', textClass: 'text-slate-500' };
  }
  return { label: '공지', textClass: 'text-slate-700' };
}

function csvCell(val: string): string {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  return `"${s.replace(/"/g, '""')}"`;
}

export const StaffCommunityView: React.FC<StaffCommunityViewProps> = ({
  posts,
  todayIso,
  isEditor,
  currentUserName,
  allStaffNames,
}) => {
  const [activeCategory, setActiveCategory] = useState<CategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [periodFilter, setPeriodFilter] = useState<string>('all'); // 'all' | '7d' | '30d' | 'YYYY-MM'
  const [teamFilter, setTeamFilter] = useState<string>('전체 직군');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'resolved'>(
    'all'
  );
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [pageSize, setPageSize] = useState<number>(20);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Toast feedback
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Live Detail Modal (derived from posts by postId so Firestore updates reflect immediately)
  const [activePostId, setActivePostId] = useState<string | null>(null);
  const [showReadRoster, setShowReadRoster] = useState(false);
  const [actionPanelOpen, setActionPanelOpen] = useState(false);
  const [actionStatus, setActionStatus] =
    useState<CommunityPostStatus>('resolved');
  const [actionNote, setActionNote] = useState('');
  const [actionPhoto, setActionPhoto] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Comments inside Detail Modal
  const [commentDraft, setCommentDraft] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = useState('');

  // Create / Edit Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<CommunityPostRecord | null>(
    null
  );
  const [fCategory, setFCategory] = useState<CommunityCategory>('handover');
  const [fTitle, setFTitle] = useState('');
  const [fContent, setFContent] = useState('');
  const [fAuthorName, setFAuthorName] = useState(currentUserName);
  const [fDate, setFDate] = useState(todayIso);
  const [fTargetTeam, setFTargetTeam] = useState<string>('전체');
  const [fLocation, setFLocation] = useState<string>('');
  const [fPriority, setFPriority] = useState<CommunityPriority>('normal');
  const [fPinned, setFPinned] = useState(false);
  const [fPhotos, setFPhotos] = useState<string[]>([]);
  const [fStatus, setFStatus] = useState<CommunityPostStatus>('open');
  const [fResolvedBy, setFResolvedBy] = useState('');
  const [fResolvedNote, setFResolvedNote] = useState('');
  const [fResolvedPhoto, setFResolvedPhoto] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Photo Lightbox
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  };

  const detailPost = useMemo(
    () => (activePostId ? posts.find((p) => p.postId === activePostId) ?? null : null),
    [posts, activePostId]
  );

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    posts.forEach((p) => {
      if (/^\d{4}-\d{2}/.test(p.date)) {
        set.add(p.date.slice(0, 7));
      }
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [posts]);

  const tabBadges = useMemo(() => {
    const noticeUnread = posts.filter(
      (p) => p.category === 'notice' && !p.readBy.includes(currentUserName)
    ).length;
    const handoverPending = posts.filter(
      (p) => p.category === 'handover' && p.status !== 'resolved'
    ).length;
    const defectPending = posts.filter(
      (p) => p.category === 'facility_report' && p.status !== 'resolved'
    ).length;
    const suggestionPending = posts.filter(
      (p) =>
        p.category === 'suggestion' &&
        p.status !== 'resolved' &&
        p.status !== 'hold'
    ).length;
    return {
      all: noticeUnread + handoverPending + defectPending + suggestionPending,
      notice: noticeUnread,
      handover: handoverPending,
      facility_report: defectPending,
      suggestion: suggestionPending,
    };
  }, [posts, currentUserName]);

  const canEditPost = (post: CommunityPostRecord): boolean => {
    if (isEditor) return true;
    return (
      post.category !== 'notice' &&
      post.status !== 'resolved' &&
      post.authorName === currentUserName
    );
  };

  const canEditComment = (
    post: CommunityPostRecord,
    comment: CommunityComment
  ): boolean => {
    if (isEditor) return true;
    return comment.authorName === currentUserName;
  };

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((p) => {
      if (activeCategory !== 'all' && p.category !== activeCategory) {
        return false;
      }
      if (periodFilter === '7d') {
        if (computeDaysBetweenIso(p.date, todayIso) > 7) return false;
      } else if (periodFilter === '30d') {
        if (computeDaysBetweenIso(p.date, todayIso) > 30) return false;
      } else if (/^\d{4}-\d{2}$/.test(periodFilter)) {
        if (!p.date.startsWith(periodFilter)) return false;
      }
      if (teamFilter !== '전체 직군') {
        if (p.targetTeam !== teamFilter && p.targetTeam !== '전체') {
          return false;
        }
      }
      if (statusFilter === 'open') {
        if (p.category === 'notice') {
          if (p.status === 'resolved') return false;
        } else if (p.status === 'resolved' || p.status === 'hold') {
          return false;
        }
      } else if (statusFilter === 'resolved') {
        if (p.status !== 'resolved') return false;
      }
      if (unreadOnly && p.readBy.includes(currentUserName)) {
        return false;
      }
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.content.toLowerCase().includes(q) ||
        p.authorName.toLowerCase().includes(q) ||
        p.location.toLowerCase().includes(q) ||
        p.targetTeam.toLowerCase().includes(q) ||
        p.date.includes(q)
      );
    });
  }, [
    posts,
    activeCategory,
    periodFilter,
    teamFilter,
    statusFilter,
    unreadOnly,
    searchQuery,
    todayIso,
    currentUserName,
  ]);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    activeCategory,
    periodFilter,
    teamFilter,
    statusFilter,
    unreadOnly,
    searchQuery,
    pageSize,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredPosts.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedPosts = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredPosts.slice(start, start + pageSize);
  }, [filteredPosts, safePage, pageSize]);

  const canCreateInActiveTab = activeCategory !== 'notice' || isEditor;

  const openCreateModal = () => {
    const defaultCat: CommunityCategory =
      activeCategory === 'all'
        ? isEditor
          ? 'notice'
          : 'handover'
        : activeCategory === 'notice' && !isEditor
        ? 'handover'
        : activeCategory;
    setEditingPost(null);
    setFCategory(defaultCat);
    setFTitle('');
    setFContent('');
    setFAuthorName(currentUserName);
    setFDate(todayIso);
    setFTargetTeam(defaultCat === 'facility_report' ? '시설' : '전체');
    setFLocation(defaultCat === 'facility_report' ? '테니스장' : '');
    setFPriority('normal');
    setFPinned(false);
    setFPhotos([]);
    setFStatus('open');
    setFResolvedBy('');
    setFResolvedNote('');
    setFResolvedPhoto('');
    setFormOpen(true);
  };

  const openEditModal = (post: CommunityPostRecord) => {
    setEditingPost(post);
    setFCategory(post.category);
    setFTitle(post.title);
    setFContent(post.content);
    setFAuthorName(post.authorName);
    setFDate(post.date || todayIso);
    setFTargetTeam(post.targetTeam || '전체');
    setFLocation(post.location || '');
    setFPriority(post.priority || 'normal');
    setFPinned(Boolean(post.pinned));
    setFPhotos([...post.photos]);
    setFStatus(post.status || 'open');
    setFResolvedBy(post.resolvedBy || '');
    setFResolvedNote(post.resolvedNote || '');
    setFResolvedPhoto(post.resolvedPhoto || '');
    setFormOpen(true);
  };

  const openDetail = (post: CommunityPostRecord) => {
    setActivePostId(post.postId);
    setShowReadRoster(false);
    setActionPanelOpen(false);
    setDeleteConfirmId(null);
    setCommentDraft('');
    setEditingCommentId(null);
    setEditingCommentText('');
  };

  const handlePhotoUpload = async (
    files: FileList | null,
    mode: 'composer' | 'resolve_inline' | 'resolve_edit'
  ) => {
    if (!files || files.length === 0) return;
    setUploadingPhoto(true);
    try {
      if (mode === 'resolve_inline') {
        const dataUrl = await compressImageFileToDataUrl(files[0]);
        setActionPhoto(dataUrl);
      } else if (mode === 'resolve_edit') {
        const dataUrl = await compressImageFileToDataUrl(files[0]);
        setFResolvedPhoto(dataUrl);
      } else {
        const remaining = Math.max(0, 2 - fPhotos.length);
        const selected = Array.from(files).slice(0, remaining);
        const compressed: string[] = [];
        for (const f of selected) {
          compressed.push(await compressImageFileToDataUrl(f));
        }
        setFPhotos((prev) => [...prev, ...compressed].slice(0, 2));
      }
    } catch (err) {
      showNotice(
        'err',
        err instanceof Error ? err.message : '사진 첨부에 실패했습니다.'
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fTitle.trim() || !fContent.trim()) {
      showNotice('err', '제목과 내용을 모두 입력해 주세요.');
      return;
    }
    setSubmitting(true);
    try {
      if (editingPost) {
        await updateCommunityPost(editingPost.postId, {
          title: fTitle.trim(),
          content: fContent.trim(),
          targetTeam: fTargetTeam || '전체',
          location: fLocation.trim(),
          priority: fPriority,
          photos: fPhotos,
          ...(isEditor
            ? {
                isEditorFullEdit: true,
                category: fCategory,
                date: fDate || editingPost.date,
                authorName: fAuthorName.trim() || editingPost.authorName,
                pinned: fPinned,
                status: fStatus,
                resolvedBy: fResolvedBy.trim(),
                resolvedNote: fResolvedNote.trim(),
                resolvedPhoto: fResolvedPhoto,
              }
            : {}),
        });
        setFormOpen(false);
        setEditingPost(null);
        showNotice('ok', '게시글 내용이 수정되었습니다.');
      } else {
        const createCat: CommunityCategory =
          !isEditor && fCategory === 'notice' ? 'handover' : fCategory;
        await createCommunityPost({
          category: createCat,
          title: fTitle.trim(),
          content: fContent.trim(),
          authorName: isEditor
            ? fAuthorName.trim() || currentUserName
            : currentUserName,
          targetTeam: fTargetTeam || '전체',
          location: fLocation.trim(),
          priority: fPriority,
          pinned: isEditor ? fPinned : false,
          photos: fPhotos,
          date: isEditor ? fDate || todayIso : todayIso,
        });
        setFormOpen(false);
        showNotice('ok', '게시글이 등록되었습니다.');
      }
    } catch (err) {
      showNotice(
        'err',
        err instanceof Error ? err.message : '저장 중 오류가 발생했습니다.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleRead = async (post: CommunityPostRecord) => {
    try {
      await toggleCommunityPostRead(post, currentUserName);
    } catch {
      showNotice('err', '확인 처리 중 오류가 발생했습니다.');
    }
  };

  const handleQuickAcknowledgeHandover = async (post: CommunityPostRecord) => {
    try {
      if (!post.readBy.includes(currentUserName)) {
        await toggleCommunityPostRead(post, currentUserName);
      }
      if (post.status === 'open') {
        await updateCommunityPostStatus(post.postId, {
          status: 'acknowledged',
          resolvedBy: currentUserName,
          resolvedNote: post.resolvedNote,
          resolvedPhoto: post.resolvedPhoto,
        });
      }
      showNotice('ok', '인수 확인이 기록되었습니다.');
    } catch {
      showNotice('err', '인수 확인 저장에 실패했습니다.');
    }
  };

  const openActionPanel = (post: CommunityPostRecord) => {
    if (post.category === 'suggestion') {
      setActionStatus(post.status === 'open' ? 'planned' : post.status);
    } else if (post.category === 'facility_report') {
      setActionStatus(post.status === 'open' ? 'in_progress' : 'resolved');
    } else {
      setActionStatus('resolved');
    }
    setActionNote(post.resolvedNote || '');
    setActionPhoto(post.resolvedPhoto || '');
    setActionPanelOpen(true);
  };

  const handleSaveStatusAction = async (post: CommunityPostRecord) => {
    setActionBusy(true);
    try {
      await updateCommunityPostStatus(post.postId, {
        status: actionStatus,
        resolvedBy: currentUserName,
        resolvedNote: actionNote,
        resolvedPhoto: actionPhoto,
      });
      setActionPanelOpen(false);
      showNotice('ok', '처리 상태가 업데이트되었습니다.');
    } catch {
      showNotice('err', '상태 변경 저장에 실패했습니다.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleAddComment = async (post: CommunityPostRecord) => {
    const draft = commentDraft.trim();
    if (!draft) return;
    setCommentBusy(true);
    try {
      await addCommunityComment(post, currentUserName, draft);
      setCommentDraft('');
    } catch {
      showNotice('err', '댓글 저장에 실패했습니다.');
    } finally {
      setCommentBusy(false);
    }
  };

  const handleSaveCommentEdit = async (
    post: CommunityPostRecord,
    commentId: string
  ) => {
    const clean = editingCommentText.trim();
    if (!clean) return;
    setCommentBusy(true);
    try {
      const next = post.comments.map((c) =>
        c.id === commentId ? { ...c, text: clean } : c
      );
      await replaceCommunityComments(post.postId, next);
      setEditingCommentId(null);
      setEditingCommentText('');
      showNotice('ok', '댓글이 수정되었습니다.');
    } catch {
      showNotice('err', '댓글 수정에 실패했습니다.');
    } finally {
      setCommentBusy(false);
    }
  };

  const handleDeleteComment = async (
    post: CommunityPostRecord,
    commentId: string
  ) => {
    setCommentBusy(true);
    try {
      const next = post.comments.filter((c) => c.id !== commentId);
      await replaceCommunityComments(post.postId, next);
      showNotice('ok', '댓글이 삭제되었습니다.');
    } catch {
      showNotice('err', '댓글 삭제에 실패했습니다.');
    } finally {
      setCommentBusy(false);
    }
  };

  const handleTogglePin = async (post: CommunityPostRecord) => {
    if (!isEditor) return;
    try {
      await toggleCommunityPostPinned(post.postId, !post.pinned);
      showNotice(
        'ok',
        post.pinned ? '상단 고정을 해제했습니다.' : '상단에 고정했습니다.'
      );
    } catch {
      showNotice('err', '상단 고정 변경에 실패했습니다.');
    }
  };

  const handleDeletePost = async (postId: string) => {
    if (!isEditor) return;
    try {
      await deleteCommunityPost(postId);
      setDeleteConfirmId(null);
      if (activePostId === postId) {
        setActivePostId(null);
      }
      showNotice('ok', '게시글을 삭제했습니다.');
    } catch {
      showNotice('err', '게시글 삭제에 실패했습니다.');
    }
  };

  const handleExportCsv = () => {
    const headers = [
      '작성일',
      '구분',
      '중요도',
      '상태',
      '제목',
      '내용',
      '대상직군',
      '현장위치',
      '작성자',
      '확인인원',
      '댓글수',
      '담당자',
      '처리결과·답변',
    ];
    const rows = filteredPosts.map((p) => [
      p.date,
      getCategoryShortLabel(p.category),
      p.priority === 'urgent' ? '긴급' : '일반',
      getStatusMeta(p.category, p.status).label,
      p.title,
      p.content,
      p.targetTeam || '전체',
      p.location || '',
      p.authorName,
      String(p.readBy.length),
      String(p.comments.length),
      p.resolvedBy || '',
      p.resolvedNote || '',
    ]);
    const csv =
      '\uFEFF' +
      [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `광주시_시민체육센터_커뮤니티이력_${todayIso}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeTabInfo =
    CATEGORY_TABS.find((t) => t.id === activeCategory) ?? CATEGORY_TABS[0];
  const totalStaffCount = Math.max(allStaffNames.length, 1);

  return (
    <div className="space-y-4">
      {/* Header, Category Tabs & High-Volume Filter Toolbar */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              직원 전용 커뮤니티
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {activeTabInfo.shortDesc}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {canCreateInActiveTab ? (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {activeCategory === 'notice'
                  ? '공지 작성'
                  : activeCategory === 'handover'
                  ? '인수인계 등록'
                  : activeCategory === 'facility_report'
                  ? '고장·보수 제보'
                  : activeCategory === 'suggestion'
                  ? '구매·개선 건의'
                  : '새 글 작성'}
              </button>
            ) : (
              <span className="text-xs text-slate-500 px-2">
                공지 작성은 관리자·부관리자 전용입니다.
              </span>
            )}
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredPosts.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              이력 CSV
            </button>
          </div>
        </div>

        {/* 5 Category Segmented Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-1 p-1 bg-slate-100 rounded-lg">
          {CATEGORY_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeCategory === tab.id;
            const badge = tabBadges[tab.id];
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveCategory(tab.id);
                  setStatusFilter('all');
                }}
                className={`flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    active ? 'text-blue-700' : 'text-slate-400'
                  }`}
                />
                <span className="truncate">{tab.label}</span>
                {badge > 0 && (
                  <span
                    className={`tabular-nums text-[11px] font-bold shrink-0 ${
                      active ? 'text-blue-700' : 'text-rose-600'
                    }`}
                  >
                    ({badge})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Search + Period + Team + Status + Unread + Page Size */}
        <div className="flex flex-col xl:flex-row gap-2 pt-1 border-t border-slate-100">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="제목, 내용, 작성자, 장소, 날짜(예: 11-30) 검색..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <select
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value)}
              aria-label="기간 필터"
              className="px-2.5 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-blue-600"
            >
              <option value="all">전체 기간</option>
              <option value="7d">최근 7일</option>
              <option value="30d">최근 30일</option>
              {availableMonths.map((ym) => (
                <option key={ym} value={ym}>
                  {ym.replace('-', '년 ')}월
                </option>
              ))}
            </select>

            <select
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              aria-label="직군 필터"
              className="px-2.5 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-blue-600"
            >
              <option value="전체 직군">전체 직군</option>
              {COMMUNITY_TEAM_OPTIONS.filter((t) => t !== '전체').map((team) => (
                <option key={team} value={team}>
                  {team}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | 'open' | 'resolved')
              }
              aria-label="상태 필터"
              className="px-2.5 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-blue-600"
            >
              <option value="all">전체 상태</option>
              <option value="open">미처리 · 진행중</option>
              <option value="resolved">완료 · 종료</option>
            </select>

            <button
              type="button"
              onClick={() => setUnreadOnly((prev) => !prev)}
              className={`px-2.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                unreadOnly
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              안 읽은 글만
            </button>

            <select
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              aria-label="표시 건수"
              className="px-2.5 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white text-slate-700 tabular-nums"
            >
              <option value={20}>20건씩</option>
              <option value={50}>50건씩</option>
            </select>
          </div>
        </div>
      </section>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* High-Density Bulletin List (Desktop Table + Mobile Compact Rows) */}
      {filteredPosts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-700">
            조건에 맞는 게시글이 없습니다.
          </p>
          <div className="flex items-center justify-center gap-2">
            {(searchQuery ||
              periodFilter !== 'all' ||
              teamFilter !== '전체 직군' ||
              statusFilter !== 'all' ||
              unreadOnly) && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setPeriodFilter('all');
                  setTeamFilter('전체 직군');
                  setStatusFilter('all');
                  setUnreadOnly(false);
                }}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                필터 초기화
              </button>
            )}
            {canCreateInActiveTab && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
              >
                <Plus className="w-3.5 h-3.5" />
                새 글 작성하기
              </button>
            )}
          </div>
        </div>
      ) : (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Desktop Bulletin Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                  <th className="py-2.5 pl-4 pr-2 w-32">구분 · 상태</th>
                  <th className="py-2.5 px-3">제목</th>
                  <th className="py-2.5 px-3 w-40">대상 · 위치</th>
                  <th className="py-2.5 px-3 w-24">작성자</th>
                  <th className="py-2.5 px-3 w-24">작성일</th>
                  <th className="py-2.5 px-3 w-20 text-right">확인</th>
                  <th className="py-2.5 pl-2 pr-4 w-28 text-right">관리</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {pagedPosts.map((post) => {
                  const statusMeta = getStatusMeta(post.category, post.status);
                  const hasRead = post.readBy.includes(currentUserName);
                  const editable = canEditPost(post);

                  return (
                    <tr
                      key={post.postId}
                      className={`hover:bg-slate-50/90 transition-colors ${
                        post.pinned ? 'bg-blue-50/25' : ''
                      }`}
                    >
                      {/* Category / Status */}
                      <td className="py-2.5 pl-4 pr-2 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          {post.pinned && (
                            <Pin
                              className="w-3 h-3 text-blue-700 shrink-0"
                              aria-label="상단 고정"
                            />
                          )}
                          {post.priority === 'urgent' && (
                            <AlertTriangle
                              className="w-3 h-3 text-rose-600 shrink-0"
                              aria-label="긴급"
                            />
                          )}
                          {activeCategory === 'all' ? (
                            <span className="text-[11px] text-slate-500 font-semibold">
                              {getCategoryShortLabel(post.category)}
                            </span>
                          ) : null}
                          {activeCategory === 'all' &&
                            post.category !== 'notice' && (
                              <span className="text-slate-300" aria-hidden="true">
                                ·
                              </span>
                            )}
                          {(post.category !== 'notice' ||
                            activeCategory !== 'all') && (
                            <span className={`font-bold ${statusMeta.textClass}`}>
                              {statusMeta.label}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Title + inline indicators */}
                      <td className="py-2.5 px-3 max-w-md">
                        <button
                          type="button"
                          onClick={() => openDetail(post)}
                          className="text-left group flex items-center gap-1.5 w-full min-w-0"
                        >
                          {post.priority === 'urgent' && (
                            <span className="text-[11px] font-bold text-rose-600 shrink-0">
                              [긴급]
                            </span>
                          )}
                          <span
                            className={`truncate group-hover:text-blue-700 ${
                              !hasRead && post.category === 'notice'
                                ? 'font-extrabold text-slate-950'
                                : 'font-semibold text-slate-900'
                            }`}
                          >
                            {post.title}
                          </span>
                          {post.photos.length > 0 && (
                            <span
                              title={`첨부 사진 ${post.photos.length}장`}
                              className="inline-flex items-center gap-0.5 text-[11px] text-slate-400 shrink-0 tabular-nums"
                            >
                              <ImageIcon className="w-3 h-3" />
                              {post.photos.length}
                            </span>
                          )}
                          {post.comments.length > 0 && (
                            <span className="text-[11px] font-bold text-blue-700 shrink-0 tabular-nums">
                              [{post.comments.length}]
                            </span>
                          )}
                          {!hasRead && post.category === 'notice' && (
                            <span className="text-[10px] font-bold text-rose-600 shrink-0">
                              미확인
                            </span>
                          )}
                        </button>
                      </td>

                      {/* Target Team / Location */}
                      <td className="py-2.5 px-3 text-slate-600 max-w-[160px]">
                        <div className="truncate">
                          <span>{post.targetTeam || '전체'}</span>
                          {post.location && (
                            <>
                              <span
                                className="mx-1 text-slate-300"
                                aria-hidden="true"
                              >
                                ·
                              </span>
                              <span className="text-slate-500">
                                {post.location}
                              </span>
                            </>
                          )}
                        </div>
                      </td>

                      {/* Author */}
                      <td className="py-2.5 px-3 text-slate-700 font-medium whitespace-nowrap truncate max-w-[96px]">
                        {post.authorName}
                      </td>

                      {/* Date */}
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {post.date}
                      </td>

                      {/* Read Receipt Count */}
                      <td className="py-2.5 px-3 text-right whitespace-nowrap tabular-nums">
                        <span
                          className={
                            hasRead
                              ? 'font-semibold text-blue-700'
                              : 'text-slate-500'
                          }
                        >
                          {post.readBy.length}
                          {post.category === 'notice'
                            ? `/${totalStaffCount}`
                            : '명'}
                        </span>
                      </td>

                      {/* Quick Actions */}
                      <td className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openDetail(post)}
                            className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-md"
                          >
                            보기
                          </button>
                          {editable && (
                            <button
                              type="button"
                              onClick={() => openEditModal(post)}
                              className="px-2 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50/70 hover:bg-blue-100 border border-blue-200 rounded-md"
                            >
                              수정
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Compact Bulletin Rows */}
          <div className="md:hidden divide-y divide-slate-100">
            {pagedPosts.map((post) => {
              const statusMeta = getStatusMeta(post.category, post.status);
              const hasRead = post.readBy.includes(currentUserName);

              return (
                <button
                  key={post.postId}
                  type="button"
                  onClick={() => openDetail(post)}
                  className={`w-full text-left px-3.5 py-3 space-y-1 transition-colors hover:bg-slate-50 ${
                    post.pinned ? 'bg-blue-50/25' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5 min-w-0 truncate">
                      {post.pinned && (
                        <Pin className="w-3 h-3 text-blue-700 shrink-0" />
                      )}
                      {post.priority === 'urgent' && (
                        <span className="font-bold text-rose-600 shrink-0">
                          긴급
                        </span>
                      )}
                      <span className="font-semibold text-slate-500">
                        {getCategoryShortLabel(post.category)}
                      </span>
                      {post.category !== 'notice' && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className={`font-bold ${statusMeta.textClass}`}>
                            {statusMeta.label}
                          </span>
                        </>
                      )}
                      {!hasRead && post.category === 'notice' && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-bold text-rose-600">미확인</span>
                        </>
                      )}
                    </div>
                    <span className="text-slate-400 font-mono tabular-nums shrink-0">
                      {post.date}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-sm font-bold text-slate-900 truncate">
                      {post.title}
                    </span>
                    {post.photos.length > 0 && (
                      <ImageIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                    {post.comments.length > 0 && (
                      <span className="text-xs font-bold text-blue-700 tabular-nums shrink-0">
                        [{post.comments.length}]
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span className="truncate">
                      {post.authorName} · {post.targetTeam || '전체'}
                      {post.location ? ` · ${post.location}` : ''}
                    </span>
                    <span className="tabular-nums shrink-0">
                      확인 {post.readBy.length}
                      {post.category === 'notice' ? `/${totalStaffCount}` : ''}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Pagination Bar */}
      {filteredPosts.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-600">
          <span className="tabular-nums">
            총 <strong className="text-slate-900">{filteredPosts.length}건</strong> 중{' '}
            {(safePage - 1) * pageSize + 1}–
            {Math.min(safePage * pageSize, filteredPosts.length)}건 표시
          </span>
          {totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                이전
              </button>
              <span className="px-2 font-bold tabular-nums text-slate-900">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() =>
                  setCurrentPage((p) => Math.min(totalPages, p + 1))
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40"
              >
                다음
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Live Post Detail Modal */}
      {detailPost && (() => {
        const statusMeta = getStatusMeta(detailPost.category, detailPost.status);
        const hasRead = detailPost.readBy.includes(currentUserName);
        const unreadStaff = allStaffNames.filter(
          (name) => !detailPost.readBy.includes(name)
        );
        const editable = canEditPost(detailPost);
        const canChangeStatus =
          isEditor ||
          (detailPost.status !== 'resolved' &&
            (detailPost.category === 'handover' ||
              detailPost.category === 'facility_report'));

        return (
          <div
            className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
            onClick={() => setActivePostId(null)}
          >
            <div
              className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-5 py-3.5 flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                    {detailPost.pinned && (
                      <span className="inline-flex items-center gap-1 font-bold text-blue-700">
                        <Pin className="w-3 h-3" />
                        고정
                      </span>
                    )}
                    {detailPost.priority === 'urgent' && (
                      <span className="inline-flex items-center gap-1 font-bold text-rose-600">
                        <AlertTriangle className="w-3 h-3" />
                        긴급
                      </span>
                    )}
                    <span className="font-semibold text-slate-700">
                      {getCategoryShortLabel(detailPost.category)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={`font-bold ${statusMeta.textClass}`}>
                      {statusMeta.label}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>대상: {detailPost.targetTeam || '전체'}</span>
                    {detailPost.location && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>위치: {detailPost.location}</span>
                      </>
                    )}
                  </div>
                  <h3 className="text-base font-bold text-slate-900 leading-snug">
                    {detailPost.title}
                  </h3>
                  <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 tabular-nums">
                    <span>
                      작성자:{' '}
                      <strong className="text-slate-700">
                        {detailPost.authorName}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>작성일: {detailPost.createdAtText || detailPost.date}</span>
                    {detailPost.updatedAtText &&
                      detailPost.updatedAtText !== detailPost.createdAtText && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>최근 변경: {detailPost.updatedAtText}</span>
                        </>
                      )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {editable && (
                    <button
                      type="button"
                      onClick={() => openEditModal(detailPost)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg whitespace-nowrap"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      수정
                    </button>
                  )}
                  {isEditor && (
                    <button
                      type="button"
                      onClick={() => void handleTogglePin(detailPost)}
                      title={detailPost.pinned ? '상단 고정 해제' : '상단 고정'}
                      className={`p-1.5 rounded-lg transition-colors ${
                        detailPost.pinned
                          ? 'text-blue-700 bg-blue-50 hover:bg-blue-100'
                          : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Pin className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActivePostId(null)}
                    className="p-1.5 text-slate-400 hover:text-slate-800 rounded-lg"
                    aria-label="닫기"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Modal Body */}
              <div className="p-5 space-y-4">
                <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                  {detailPost.content}
                </p>

                {/* Attached Photos */}
                {detailPost.photos.length > 0 && (
                  <div className="flex flex-wrap gap-2.5">
                    {detailPost.photos.map((src, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setLightboxSrc(src)}
                        className="w-36 h-28 sm:w-44 sm:h-32 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 hover:opacity-90 transition-opacity"
                      >
                        <img
                          src={src}
                          alt={`${detailPost.title} 첨부 사진 ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}

                {/* Resolution / Admin Reply Summary */}
                {(detailPost.resolvedNote || detailPost.resolvedPhoto) && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="font-bold text-slate-800">
                        {detailPost.category === 'suggestion'
                          ? '관리자 답변'
                          : '처리 결과'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-semibold ${statusMeta.textClass}`}>
                        {statusMeta.label}
                      </span>
                      {detailPost.resolvedBy && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>담당: {detailPost.resolvedBy}</span>
                        </>
                      )}
                    </div>
                    {detailPost.resolvedNote && (
                      <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                        {detailPost.resolvedNote}
                      </p>
                    )}
                    {detailPost.resolvedPhoto && (
                      <button
                        type="button"
                        onClick={() => setLightboxSrc(detailPost.resolvedPhoto)}
                        className="w-36 h-28 rounded-lg overflow-hidden border border-slate-200 bg-white hover:opacity-90"
                      >
                        <img
                          src={detailPost.resolvedPhoto}
                          alt="조치 완료 사진"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </button>
                    )}
                  </div>
                )}

                {/* Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        detailPost.category === 'handover' &&
                        detailPost.status === 'open'
                          ? void handleQuickAcknowledgeHandover(detailPost)
                          : void handleToggleRead(detailPost)
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                        hasRead
                          ? 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      {detailPost.category === 'notice'
                        ? hasRead
                          ? '확인 완료'
                          : '확인했어요'
                        : detailPost.category === 'handover'
                        ? hasRead
                          ? '인수 확인됨'
                          : '인수 확인'
                        : hasRead
                        ? '확인됨'
                        : '확인'}
                      <span className="tabular-nums font-bold">
                        {detailPost.readBy.length}
                        {detailPost.category === 'notice'
                          ? `/${totalStaffCount}`
                          : ''}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowReadRoster((prev) => !prev)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg whitespace-nowrap"
                    >
                      <Users className="w-3.5 h-3.5" />
                      확인 명단
                    </button>

                    {canChangeStatus && (
                      <button
                        type="button"
                        onClick={() =>
                          actionPanelOpen
                            ? setActionPanelOpen(false)
                            : openActionPanel(detailPost)
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {detailPost.category === 'suggestion'
                          ? '상태·답변 입력'
                          : '진행·완료 처리'}
                      </button>
                    )}
                  </div>

                  {isEditor && (
                    <div className="flex items-center gap-1">
                      {deleteConfirmId === detailPost.postId ? (
                        <div className="flex items-center gap-1.5 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1 text-xs">
                          <button
                            type="button"
                            onClick={() => void handleDeletePost(detailPost.postId)}
                            className="font-bold text-rose-700 hover:underline"
                          >
                            삭제 확정
                          </button>
                          <span className="text-slate-300">|</span>
                          <button
                            type="button"
                            onClick={() => setDeleteConfirmId(null)}
                            className="text-slate-600"
                          >
                            취소
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmId(detailPost.postId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          삭제
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Read Receipt Roster */}
                {showReadRoster && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-2">
                    <div>
                      <span className="font-semibold text-blue-800">
                        확인한 직원 ({detailPost.readBy.length}명):{' '}
                      </span>
                      <span className="text-slate-700">
                        {detailPost.readBy.length > 0
                          ? detailPost.readBy.join(', ')
                          : '없음'}
                      </span>
                    </div>
                    {detailPost.category === 'notice' &&
                      allStaffNames.length > 0 && (
                        <div>
                          <span className="font-semibold text-slate-500">
                            미확인 직원 ({unreadStaff.length}명):{' '}
                          </span>
                          <span className="text-slate-500">
                            {unreadStaff.length > 0
                              ? unreadStaff.join(', ')
                              : '전원 확인 완료'}
                          </span>
                        </div>
                      )}
                  </div>
                )}

                {/* Inline Status & Resolution Panel */}
                {actionPanelOpen && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-800 mr-1">
                        상태 선택:
                      </span>
                      {getStatusOptionsForCategory(detailPost.category).map(
                        (st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => setActionStatus(st.id)}
                            className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors ${
                              actionStatus === st.id
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {st.label}
                          </button>
                        )
                      )}
                    </div>

                    <textarea
                      rows={2}
                      maxLength={1000}
                      value={actionNote}
                      onChange={(e) => setActionNote(e.target.value)}
                      placeholder={
                        detailPost.category === 'suggestion'
                          ? '관리자 검토 결과 또는 구매 예정일 등을 입력해 주세요.'
                          : '조치 내용 또는 처리 결과를 입력해 주세요.'
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer">
                          <Camera className="w-3.5 h-3.5" />
                          {uploadingPhoto
                            ? '사진 압축 중...'
                            : actionPhoto
                            ? '완료 사진 변경'
                            : '완료 사진 첨부'}
                          <input
                            type="file"
                            accept="image/*"
                            disabled={uploadingPhoto}
                            onChange={(e) => {
                              void handlePhotoUpload(
                                e.target.files,
                                'resolve_inline'
                              );
                              e.target.value = '';
                            }}
                            className="hidden"
                          />
                        </label>
                        {actionPhoto && (
                          <button
                            type="button"
                            onClick={() => setActionPhoto('')}
                            className="text-xs text-rose-600 hover:underline"
                          >
                            사진 제거
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setActionPanelOpen(false)}
                          className="px-3 py-1.5 text-xs font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg"
                        >
                          취소
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy || uploadingPhoto}
                          onClick={() => void handleSaveStatusAction(detailPost)}
                          className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50"
                        >
                          {actionBusy ? '저장 중...' : '상태 저장'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Comments Section */}
                <div className="border-t border-slate-200 pt-3.5 space-y-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <MessageSquare className="w-3.5 h-3.5 text-slate-500" />
                    댓글 <span className="tabular-nums">{detailPost.comments.length}</span>
                  </div>

                  {detailPost.comments.length > 0 && (
                    <div className="space-y-2">
                      {detailPost.comments.map((c) => {
                        const editableComment = canEditComment(detailPost, c);
                        const isEditingThis = editingCommentId === c.id;
                        return (
                          <div
                            key={c.id}
                            className="bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-slate-800">
                                  {c.authorName}
                                </span>
                                <span className="text-[11px] text-slate-400 tabular-nums">
                                  {c.createdAtText}
                                </span>
                              </div>
                              {editableComment && !isEditingThis && (
                                <div className="flex items-center gap-2 text-[11px]">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingCommentId(c.id);
                                      setEditingCommentText(c.text);
                                    }}
                                    className="text-slate-500 hover:text-blue-700 font-semibold"
                                  >
                                    수정
                                  </button>
                                  <button
                                    type="button"
                                    disabled={commentBusy}
                                    onClick={() =>
                                      void handleDeleteComment(detailPost, c.id)
                                    }
                                    className="text-slate-500 hover:text-rose-600 font-semibold"
                                  >
                                    삭제
                                  </button>
                                </div>
                              )}
                            </div>

                            {isEditingThis ? (
                              <div className="flex items-center gap-1.5 pt-1">
                                <input
                                  type="text"
                                  maxLength={500}
                                  value={editingCommentText}
                                  onChange={(e) =>
                                    setEditingCommentText(e.target.value)
                                  }
                                  className="flex-1 px-2.5 py-1 text-xs border border-slate-300 rounded bg-white text-slate-900"
                                />
                                <button
                                  type="button"
                                  disabled={commentBusy}
                                  onClick={() =>
                                    void handleSaveCommentEdit(detailPost, c.id)
                                  }
                                  className="px-2.5 py-1 text-[11px] font-semibold text-white bg-slate-900 rounded"
                                >
                                  저장
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCommentId(null);
                                    setEditingCommentText('');
                                  }}
                                  className="px-2 py-1 text-[11px] text-slate-600"
                                >
                                  취소
                                </button>
                              </div>
                            ) : (
                              <p className="text-slate-700 whitespace-pre-wrap leading-relaxed">
                                {c.text}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Add Comment Input */}
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={500}
                      value={commentDraft}
                      onChange={(e) => setCommentDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleAddComment(detailPost);
                        }
                      }}
                      placeholder="댓글이나 현장 확인 메모를 입력하세요..."
                      className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                    <button
                      type="button"
                      disabled={commentBusy || !commentDraft.trim()}
                      onClick={() => void handleAddComment(detailPost)}
                      className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-40 whitespace-nowrap"
                    >
                      <Send className="w-3.5 h-3.5" />
                      등록
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Create / Full Edit Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
          onClick={() => setFormOpen(false)}
        >
          <form
            onSubmit={(e) => void handleSubmitForm(e)}
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-xl"
          >
            <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-5 py-3.5 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {editingPost
                  ? isEditor
                    ? '게시글 전체 수정 (관리자)'
                    : '게시글 수정'
                  : '새 게시글 작성'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-800 rounded"
                aria-label="닫기"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Category Selection (when creating OR when admin edits any post) */}
              {(!editingPost || isEditor) && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    게시판 구분
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {(
                      [
                        { id: 'notice', label: '공지 · 필독', editorOnly: true },
                        {
                          id: 'handover',
                          label: '교대 인수인계',
                          editorOnly: false,
                        },
                        {
                          id: 'facility_report',
                          label: '시설 고장·제보',
                          editorOnly: false,
                        },
                        {
                          id: 'suggestion',
                          label: '구매·개선 건의',
                          editorOnly: false,
                        },
                      ] as const
                    ).map((cat) => {
                      const disabled = cat.editorOnly && !isEditor;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            setFCategory(cat.id);
                            if (
                              editingPost &&
                              cat.id !== editingPost.category
                            ) {
                              setFStatus('open');
                            }
                          }}
                          className={`py-2 px-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                            fCategory === cat.id
                              ? 'bg-slate-900 text-white border-slate-900'
                              : disabled
                              ? 'bg-slate-50 text-slate-300 border-slate-200 cursor-not-allowed'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {cat.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Team / Location / Priority */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {fCategory === 'facility_report' ? '담당 직군' : '대상 직군'}
                  </label>
                  <select
                    value={fTargetTeam}
                    onChange={(e) => setFTargetTeam(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-blue-600"
                  >
                    {COMMUNITY_TEAM_OPTIONS.map((team) => (
                      <option key={team} value={team}>
                        {team}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    현장 위치 (선택)
                  </label>
                  <select
                    value={
                      FACILITY_LOCATIONS.includes(
                        fLocation as (typeof FACILITY_LOCATIONS)[number]
                      )
                        ? fLocation
                        : ''
                    }
                    onChange={(e) => setFLocation(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-blue-600"
                  >
                    <option value="">위치 선택 안 함</option>
                    {FACILITY_LOCATIONS.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    중요도
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setFPriority('normal')}
                      className={`flex-1 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                        fPriority === 'normal'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      일반
                    </button>
                    <button
                      type="button"
                      onClick={() => setFPriority('urgent')}
                      className={`flex-1 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                        fPriority === 'urgent'
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      긴급·필독
                    </button>
                  </div>
                </div>
              </div>

              {/* Title */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  제목 <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={fTitle}
                  onChange={(e) => setFTitle(e.target.value)}
                  placeholder={
                    fCategory === 'notice'
                      ? '예: 12월 동절기 시설 안전점검 및 휴관일 안내'
                      : fCategory === 'handover'
                      ? '예: 오후 2시 배드민턴 동호회 대관 주차 협조 요청'
                      : fCategory === 'facility_report'
                      ? '예: 남자 샤워실 3번 수전 누수 확인 요청'
                      : '예: 2층 창고 물걸레 패드 추가 구매 건의'
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              {/* Content */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  상세 내용 <span className="text-rose-600">*</span>
                </label>
                <textarea
                  required
                  rows={5}
                  maxLength={3000}
                  value={fContent}
                  onChange={(e) => setFContent(e.target.value)}
                  placeholder="현장 상황이나 전달하실 내용을 구체적으로 작성해 주세요."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-blue-600 leading-relaxed"
                />
              </div>

              {/* Photo Attachment (up to 2) */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">
                    현장 사진 첨부 (최대 2장 · 자동 용량 압축)
                  </span>
                  {fPhotos.length < 2 && (
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer transition-colors">
                      <Camera className="w-3.5 h-3.5" />
                      {uploadingPhoto ? '사진 압축 중...' : '사진 촬영 / 선택'}
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        disabled={uploadingPhoto}
                        onChange={(e) => {
                          void handlePhotoUpload(e.target.files, 'composer');
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
                {fPhotos.length > 0 && (
                  <div className="flex flex-wrap gap-2.5">
                    {fPhotos.map((src, idx) => (
                      <div
                        key={idx}
                        className="relative w-24 h-24 rounded-lg overflow-hidden border border-slate-200 bg-slate-100"
                      >
                        <img
                          src={src}
                          alt={`첨부 사진 ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setFPhotos((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                          className="absolute top-1 right-1 p-1 bg-slate-900/75 text-white rounded-full hover:bg-slate-900"
                          aria-label="사진 삭제"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Admin Full Edit Controls (date, author, pinned, status, resolution) */}
              {isEditor && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">
                      관리자 상세 설정 (모든 항목 수정 가능)
                    </span>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={fPinned}
                        onChange={(e) => setFPinned(e.target.checked)}
                        className="rounded border-slate-300 text-blue-600"
                      />
                      상단 고정
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        작성일
                      </label>
                      <input
                        type="date"
                        value={fDate}
                        onChange={(e) => setFDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        작성자명
                      </label>
                      <input
                        type="text"
                        maxLength={40}
                        value={fAuthorName}
                        onChange={(e) => setFAuthorName(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                      />
                    </div>
                  </div>

                  {editingPost && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200/80">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            처리 상태
                          </label>
                          <select
                            value={fStatus}
                            onChange={(e) =>
                              setFStatus(e.target.value as CommunityPostStatus)
                            }
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                          >
                            {getStatusOptionsForCategory(fCategory).map((st) => (
                              <option key={st.id} value={st.id}>
                                {st.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            처리 담당자
                          </label>
                          <input
                            type="text"
                            maxLength={40}
                            value={fResolvedBy}
                            onChange={(e) => setFResolvedBy(e.target.value)}
                            placeholder="예: 시설팀 담당자"
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          처리 결과 / 관리자 답변
                        </label>
                        <textarea
                          rows={2}
                          maxLength={1000}
                          value={fResolvedNote}
                          onChange={(e) => setFResolvedNote(e.target.value)}
                          placeholder="처리 내용 또는 관리자 답변을 입력하거나 수정할 수 있습니다."
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer">
                          <Camera className="w-3.5 h-3.5" />
                          {fResolvedPhoto
                            ? '완료 사진 변경'
                            : '처리 완료 사진 첨부'}
                          <input
                            type="file"
                            accept="image/*"
                            disabled={uploadingPhoto}
                            onChange={(e) => {
                              void handlePhotoUpload(
                                e.target.files,
                                'resolve_edit'
                              );
                              e.target.value = '';
                            }}
                            className="hidden"
                          />
                        </label>
                        {fResolvedPhoto && (
                          <>
                            <img
                              src={fResolvedPhoto}
                              alt="완료 사진 미리보기"
                              className="w-10 h-10 rounded object-cover border border-slate-200"
                            />
                            <button
                              type="button"
                              onClick={() => setFResolvedPhoto('')}
                              className="text-xs text-rose-600 hover:underline"
                            >
                              완료 사진 삭제
                            </button>
                          </>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-3 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500">
                작성자:{' '}
                <strong className="text-slate-800">
                  {isEditor ? fAuthorName || currentUserName : currentUserName}
                </strong>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={submitting || uploadingPhoto}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50"
                >
                  {submitting
                    ? '저장 중...'
                    : editingPost
                    ? '수정 저장'
                    : '등록하기'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Photo Lightbox */}
      {lightboxSrc && (
        <div
          className="fixed inset-0 z-[60] bg-slate-900/80 flex items-center justify-center p-4"
          onClick={() => setLightboxSrc(null)}
        >
          <div
            className="relative max-w-3xl max-h-[88vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxSrc(null)}
              className="absolute -top-3 -right-3 p-2 bg-white text-slate-900 rounded-full shadow-lg"
              aria-label="사진 닫기"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={lightboxSrc}
              alt="확대 사진"
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[85vh] rounded-xl object-contain bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
};
