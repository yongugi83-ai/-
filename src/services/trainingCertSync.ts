import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import JSZip from 'jszip';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { toStaffId } from './staffPinAuth';
import type {
  TrainingCertificateRecord,
  TrainingCertificateSourceType,
  TrainingCertificateStatus,
} from '../types/portal';

const COLLECTION_NAME = 'training_certificates';
const MAX_DATA_URL_LENGTH = 430000;

function formatTimestampKst(ts: unknown): { text: string; ms: number } {
  if (
    ts &&
    typeof ts === 'object' &&
    'toDate' in ts &&
    typeof (ts as Timestamp).toDate === 'function'
  ) {
    const d = (ts as Timestamp).toDate();
    const formatted = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
    return { text: formatted, ms: d.getTime() };
  }
  return { text: '', ms: 0 };
}

export function getNowKstDateTimeString(): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date());
}

function encodeSimpleHex(raw: string): string {
  const bytes = new TextEncoder().encode(raw);
  let out = '';
  for (let i = 0; i < bytes.length && out.length < 36; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out || 'course';
}

export function buildTrainingCertId(courseId: string, staffName: string): string {
  const staffId = toStaffId(staffName);
  const safeCourseKey =
    courseId
      .trim()
      .replace(/[^a-zA-Z0-9-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || `c-${encodeSimpleHex(courseId)}`;
  return `cert_${safeCourseKey}__${staffId}`;
}

function sanitizeFileSegment(raw: string, fallback: string): string {
  const clean = raw
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);
  return clean || fallback;
}

function parseCertDoc(
  id: string,
  data: Record<string, unknown>
): TrainingCertificateRecord {
  const created = formatTimestampKst(data.createdAt);
  const updated = formatTimestampKst(data.updatedAt);
  const rawStatus = String(data.status ?? 'pending');
  const status: TrainingCertificateStatus =
    rawStatus === 'approved' || rawStatus === 'rejected' ? rawStatus : 'pending';
  const sourceType: TrainingCertificateSourceType =
    data.sourceType === 'pdf' ? 'pdf' : 'image';

  return {
    certId: String(data.certId ?? id),
    courseId: String(data.courseId ?? ''),
    courseName: String(data.courseName ?? ''),
    staffId: String(data.staffId ?? ''),
    staffName: String(data.staffName ?? ''),
    completionDate: String(data.completionDate ?? ''),
    originalFileName: String(data.originalFileName ?? 'certificate.jpg'),
    sourceType,
    fileDataUrl: String(data.fileDataUrl ?? ''),
    note: String(data.note ?? ''),
    status,
    reviewedBy: String(data.reviewedBy ?? ''),
    reviewedAt: String(data.reviewedAt ?? ''),
    rejectReason: String(data.rejectReason ?? ''),
    createdAtText: created.text,
    updatedAtText: updated.text,
    updatedAtMs: updated.ms || created.ms,
  };
}

function compressCanvasToDataUrl(canvas: HTMLCanvasElement): string {
  const qualities = [0.84, 0.76, 0.68, 0.58, 0.48, 0.38];
  for (const q of qualities) {
    const url = canvas.toDataURL('image/jpeg', q);
    if (url.length <= MAX_DATA_URL_LENGTH) {
      return url;
    }
  }
  // Downscale once more if image is unusually dense
  const downCanvas = document.createElement('canvas');
  const scale = 0.72;
  downCanvas.width = Math.max(400, Math.round(canvas.width * scale));
  downCanvas.height = Math.max(400, Math.round(canvas.height * scale));
  const ctx = downCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('이미지 처리 컨텍스트를 생성할 수 없습니다.');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, downCanvas.width, downCanvas.height);
  ctx.drawImage(canvas, 0, 0, downCanvas.width, downCanvas.height);
  for (const q of [0.72, 0.6, 0.48, 0.36]) {
    const url = downCanvas.toDataURL('image/jpeg', q);
    if (url.length <= MAX_DATA_URL_LENGTH) {
      return url;
    }
  }
  throw new Error('파일 용량이 너무 커서 압축에 실패했습니다. 조금 더 작은 이미지로 다시 올려 주세요.');
}

async function renderImageFileToJpegDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('이미지 파일을 불러올 수 없습니다.'));
      el.src = objectUrl;
    });

    const maxDim = 1280;
    const ratio = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * ratio));
    const height = Math.max(1, Math.round(img.height * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('브라우저 캔버스를 사용할 수 없습니다.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    return compressCanvasToDataUrl(canvas);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function renderPdfFirstPageToJpegDataUrl(file: File): Promise<string> {
  try {
    const pdfjsLib = await import('pdfjs-dist');
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

    const buffer = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
    const pdf = await loadingTask.promise;
    const page = await pdf.getPage(1);

    const baseViewport = page.getViewport({ scale: 1 });
    const targetMaxDim = 1280;
    const scale = Math.min(
      2.2,
      Math.max(1.0, targetMaxDim / Math.max(baseViewport.width || 1, baseViewport.height || 1))
    );
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('브라우저 캔버스를 사용할 수 없습니다.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport,
      canvas,
    }).promise;

    page.cleanup();
    await loadingTask.destroy();
    return compressCanvasToDataUrl(canvas);
  } catch (err) {
    const detail = err instanceof Error ? err.message : '';
    if (detail.toLowerCase().includes('password')) {
      throw new Error('암호가 설정된 PDF 수료증은 변환할 수 없습니다. 화면 캡처(이미지)로 올려 주세요.');
    }
    throw new Error('PDF 수료증을 읽지 못했습니다. PDF가 손상되었거나 지원되지 않는 형식이면 화면 캡처 이미지로 올려 주세요.');
  }
}

export interface ProcessedCertificateFile {
  fileDataUrl: string;
  sourceType: TrainingCertificateSourceType;
  originalFileName: string;
  approxKb: number;
}

export async function processCertificateFile(
  file: File
): Promise<ProcessedCertificateFile> {
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('파일 크기는 20MB 이하만 업로드할 수 있습니다.');
  }
  const lowerName = file.name.toLowerCase();
  const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
  const isImage =
    file.type.startsWith('image/') ||
    /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(lowerName);

  if (!isPdf && !isImage) {
    throw new Error('이미지 파일(JPG, PNG) 또는 PDF 수료증 파일만 업로드할 수 있습니다.');
  }

  const fileDataUrl = isPdf
    ? await renderPdfFirstPageToJpegDataUrl(file)
    : await renderImageFileToJpegDataUrl(file);

  const approxKb = Math.max(1, Math.round((fileDataUrl.length * 3) / 4 / 1024));
  const cleanFileName = file.name.trim().slice(0, 120) || (isPdf ? '수료증.pdf' : '수료증.jpg');

  return {
    fileDataUrl,
    sourceType: isPdf ? 'pdf' : 'image',
    originalFileName: cleanFileName,
    approxKb,
  };
}

export async function submitTrainingCertificate(params: {
  courseId: string;
  courseName: string;
  staffName: string;
  completionDate: string;
  originalFileName: string;
  sourceType: TrainingCertificateSourceType;
  fileDataUrl: string;
  note?: string;
  autoApproveByEditorName?: string;
}): Promise<TrainingCertificateRecord> {
  const cleanStaffName = params.staffName.replace(/\s+/g, ' ').trim().slice(0, 40);
  const cleanCourseId = params.courseId.trim().slice(0, 64);
  const cleanCourseName = params.courseName.trim().slice(0, 120);
  const staffId = toStaffId(cleanStaffName);
  const certId = buildTrainingCertId(cleanCourseId, cleanStaffName);
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(params.completionDate.trim())
    ? params.completionDate.trim()
    : '';
  const cleanFileName = params.originalFileName.trim().slice(0, 120) || '수료증.jpg';
  const cleanNote = (params.note ?? '').trim().slice(0, 200);
  const isAutoApprove = Boolean(params.autoApproveByEditorName?.trim());
  const reviewerName = isAutoApprove
    ? (params.autoApproveByEditorName ?? '').trim().slice(0, 40)
    : '';
  const reviewedAt = isAutoApprove ? getNowKstDateTimeString() : '';

  const ref = doc(db, COLLECTION_NAME, certId);
  const path = `${COLLECTION_NAME}/${certId}`;

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        courseName: cleanCourseName,
        completionDate: cleanDate,
        originalFileName: cleanFileName,
        sourceType: params.sourceType,
        fileDataUrl: params.fileDataUrl,
        note: cleanNote,
        status: isAutoApprove ? 'approved' : 'pending',
        reviewedBy: reviewerName,
        reviewedAt,
        rejectReason: '',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        certId,
        courseId: cleanCourseId,
        courseName: cleanCourseName,
        staffId,
        staffName: cleanStaffName,
        completionDate: cleanDate,
        originalFileName: cleanFileName,
        sourceType: params.sourceType,
        fileDataUrl: params.fileDataUrl,
        note: cleanNote,
        status: isAutoApprove ? 'approved' : 'pending',
        reviewedBy: reviewerName,
        reviewedAt,
        rejectReason: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const saved = await getDoc(ref);
    if (saved.exists()) {
      return parseCertDoc(saved.id, saved.data());
    }
    return {
      certId,
      courseId: cleanCourseId,
      courseName: cleanCourseName,
      staffId,
      staffName: cleanStaffName,
      completionDate: cleanDate,
      originalFileName: cleanFileName,
      sourceType: params.sourceType,
      fileDataUrl: params.fileDataUrl,
      note: cleanNote,
      status: isAutoApprove ? 'approved' : 'pending',
      reviewedBy: reviewerName,
      reviewedAt,
      rejectReason: '',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    throw error;
  }
}

export async function reviewTrainingCertificate(params: {
  certId: string;
  status: TrainingCertificateStatus;
  reviewerName: string;
  rejectReason?: string;
}): Promise<void> {
  const ref = doc(db, COLLECTION_NAME, params.certId);
  const path = `${COLLECTION_NAME}/${params.certId}`;
  const cleanReviewer =
    params.status === 'pending'
      ? ''
      : (params.reviewerName || '관리자').trim().slice(0, 40);
  const reviewedAt =
    params.status === 'pending' ? '' : getNowKstDateTimeString();
  const cleanReason =
    params.status === 'rejected'
      ? (params.rejectReason ?? '').trim().slice(0, 200)
      : '';

  try {
    await updateDoc(ref, {
      status: params.status,
      reviewedBy: cleanReviewer,
      reviewedAt,
      rejectReason: cleanReason,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    throw error;
  }
}

export async function deleteTrainingCertificate(certId: string): Promise<void> {
  const ref = doc(db, COLLECTION_NAME, certId);
  const path = `${COLLECTION_NAME}/${certId}`;
  try {
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    throw error;
  }
}

export function subscribeAllTrainingCertificates(
  onData: (records: TrainingCertificateRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const colRef = collection(db, COLLECTION_NAME);
  return onSnapshot(
    colRef,
    (snapshot) => {
      const list = snapshot.docs.map((d) => parseCertDoc(d.id, d.data()));
      list.sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, COLLECTION_NAME);
    }
  );
}

export async function fetchStaffTrainingCertificates(
  courseIds: string[],
  staffName: string
): Promise<TrainingCertificateRecord[]> {
  const cleanName = staffName.replace(/\s+/g, ' ').trim();
  if (!cleanName || courseIds.length === 0) return [];

  const uniqueCourseIds = Array.from(new Set(courseIds.filter(Boolean)));
  const snaps = await Promise.all(
    uniqueCourseIds.map(async (cid) => {
      const certId = buildTrainingCertId(cid, cleanName);
      try {
        const snap = await getDoc(doc(db, COLLECTION_NAME, certId));
        return snap.exists() ? parseCertDoc(snap.id, snap.data()) : null;
      } catch {
        return null;
      }
    })
  );
  return snaps.filter((item): item is TrainingCertificateRecord => Boolean(item));
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binStr = atob(base64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i += 1) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return bytes;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function downloadSingleCertificateImage(
  cert: TrainingCertificateRecord
): void {
  if (!cert.fileDataUrl) return;
  const coursePart = sanitizeFileSegment(cert.courseName, '교육과정');
  const staffPart = sanitizeFileSegment(cert.staffName, '직원');
  const datePart = cert.completionDate || '날짜미기재';
  const bytes = dataUrlToUint8Array(cert.fileDataUrl);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'image/jpeg' });
  triggerBlobDownload(blob, `${coursePart}_${staffPart}_${datePart}.jpg`);
}

export async function exportCertificatesZip(params: {
  certs: TrainingCertificateRecord[];
  mode: 'by_course' | 'by_staff';
  onlyApproved: boolean;
  todayIso: string;
}): Promise<number> {
  const targets = params.certs.filter(
    (c) => Boolean(c.fileDataUrl) && (!params.onlyApproved || c.status === 'approved')
  );
  if (targets.length === 0) return 0;

  const zip = new JSZip();
  const usedPaths = new Set<string>();

  for (const cert of targets) {
    const coursePart = sanitizeFileSegment(cert.courseName, '교육과정');
    const staffPart = sanitizeFileSegment(cert.staffName, '직원');
    const datePart = cert.completionDate || '날짜미기재';
    const statusSuffix =
      !params.onlyApproved && cert.status !== 'approved'
        ? cert.status === 'pending'
          ? '_대기'
          : '_반려'
        : '';

    const folder = params.mode === 'by_course' ? coursePart : staffPart;
    const baseName =
      params.mode === 'by_course'
        ? `${coursePart}_${staffPart}_${datePart}${statusSuffix}`
        : `${staffPart}_${coursePart}_${datePart}${statusSuffix}`;

    let filePath = `${folder}/${baseName}.jpg`;
    let dup = 2;
    while (usedPaths.has(filePath)) {
      filePath = `${folder}/${baseName}_${dup}.jpg`;
      dup += 1;
    }
    usedPaths.add(filePath);
    zip.file(filePath, dataUrlToUint8Array(cert.fileDataUrl));
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const modeLabel = params.mode === 'by_course' ? '교육별' : '직원별';
  const scopeLabel = params.onlyApproved ? '승인완료' : '전체제출';
  triggerBlobDownload(
    blob,
    `필수교육_수료증_${modeLabel}_${scopeLabel}_${params.todayIso}.zip`
  );
  return targets.length;
}
