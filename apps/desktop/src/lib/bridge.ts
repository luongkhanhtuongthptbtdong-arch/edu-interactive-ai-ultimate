import type { LeasePayload, PublicUser } from '@edu/shared';

export interface AddinStatus {
  supported: boolean;
  reason: string | null;
  registered: boolean;
  certTrusted: boolean;
  url: string | null;
  manifestPath: string;
}

export interface ApiResult<T = unknown> {
  ok: boolean;
  status: number;
  data?: T;
  error?: { code: string; message: string; details?: unknown };
}

export type LicenseState =
  | { status: 'valid'; payload: LeasePayload; offlineRemainingMs: number; lastCheckAt: string | null; online: boolean }
  | { status: 'none' | 'invalid' | 'expired' | 'revoked' | 'offline_expired'; message: string; payload?: LeasePayload | null };

export interface AppInfo {
  version: string;
  platform: string;
  deviceName: string;
  deviceId: string;
  secureStorage: boolean;
  serverUrl: string;
  /** 'local' = lớp học chạy trên máy này; 'server' = máy chủ của trường; null = chưa chọn. */
  mode: 'local' | 'server' | null;
  /** Mã máy để xin mã kích hoạt (chế độ trên máy này). */
  machineCode: string;
  teacherName: string;
}

export interface LanAddress { name: string; address: string; kind: 'wifi' | 'ethernet' | 'hotspot' | 'other'; score: number }
export interface LocalStatus {
  running: boolean; port: number | null; studentBaseUrl: string | null; addresses: LanAddress[]; preferredAddress: string | null; error: string | null;
}
export interface FirewallStatus { applicable: boolean; allowed: boolean }
export interface OwnerStatus { unlocked: boolean; keyId: string | null; fingerprint: string | null; publicKeyPem: string | null; trustedByThisBuild: boolean }
export interface IssuedCode { id: string; issuedAt: string; machineCode: string; teacher: string; plan: 'trial' | 'standard' | 'pro'; expiresAt: string; keyId: string }

export interface ScormRequest {
  version: '1.2' | '2004'; title: string; description: string; deckId: string | null; questionIds: string[];
  quizTitle: string; passPercent: number; showAnswers: boolean; allowRetry: boolean; points: Record<string, number>;
}

export type Local<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };

export interface ExtractedDoc { fileName: string; kind: string; text: string; chars: number; truncated: boolean; pages?: number; warning?: string }

export interface BankItem<Q = import('@edu/ai-engine').Question> {
  id: string; subject: string; grade: number; chapter: string; lesson: string; tags: string; source: string; createdAt: string; updatedAt: string; question: Q;
}

export type LibraryKind = 'document' | 'image' | 'video' | 'audio' | 'other';
export interface LibraryItem {
  id: string; title: string; kind: LibraryKind; subject: string; grade: number | null; topic: string; tags: string; note: string;
  fileName: string; size: number; textSource: 'none' | 'extract' | 'ocr' | 'manual'; textChars: number; textInfo: string; snippet?: string;
  createdAt: string; updatedAt: string;
}
export interface LibraryMeta { title: string; subject: string; grade: number | null; topic: string; tags: string; note: string }
export interface WorkImage { imageId: string; fileName: string; width: number; height: number; libraryId: string | null; preview: string }
export interface OcrResult { text: string; confidence: number; langs: string[]; ms: number; lowConfidenceWords: number }
export interface ImageProblemResponse {
  requestId: string;
  result: import('@edu/ai-engine').ImageProblem;
  issues: import('@edu/ai-engine').ImageProblemIssue[];
  meta: { provider: string; model: string; inputTokens: number; outputTokens: number; latencyMs: number };
}

export interface ExamRequest { subject: string; grade: number; spec: import('@edu/document-export').ExamSpec }
export interface ExamPlanSummary {
  shortages: { part: number; type: string; chapter: string; level: string; needed: number; available: number }[];
  issues: { severity: 'error' | 'warning'; message: string; questionId?: string }[];
  totalPoints: number;
  questionCount: number;
  bankSize: number;
}

export interface EduBridge {
  library: {
    list(filter?: { q?: string; kind?: LibraryKind; subject?: string; grade?: number }): Promise<Local<LibraryItem[]>>;
    facets(): Promise<Local<{ subjects: string[]; count: number }>>;
    get(id: string): Promise<Local<LibraryItem & { text: string }>>;
    importFiles(meta?: Partial<LibraryMeta>): Promise<Local<{ added: LibraryItem[]; skipped: { fileName: string; reason: string }[] } | null>>;
    update(id: string, meta: LibraryMeta): Promise<Local<LibraryItem>>;
    setText(id: string, text: string): Promise<Local<LibraryItem>>;
    delete(id: string): Promise<Local<void>>;
    open(id: string): Promise<Local<boolean>>;
    reveal(id: string): Promise<Local<void>>;
    saveCopy(id: string): Promise<Local<string | null>>;
    asSource(id: string): Promise<Local<ExtractedDoc>>;
  };
  scan: {
    ocrStatus(): Promise<{ ok: boolean; reason?: string; langs: string[] }>;
    pickImage(): Promise<Local<WorkImage | null>>;
    imageFromLibrary(id: string): Promise<Local<WorkImage>>;
    recognize(imageId: string, langs: string[]): Promise<Local<OcrResult>>;
    imageProblem(imageId: string, opts: { task: 'transcribe' | 'solve'; subject?: string; grade?: number; ocrText?: string; instructions?: string }): Promise<Local<ImageProblemResponse>>;
    saveToLibrary(imageId: string, text: string, meta?: Partial<LibraryMeta>): Promise<Local<LibraryItem>>;
  };
  saveExport(kind: 'svg' | 'png' | 'txt' | 'csv', name: string, data: string): Promise<Local<string | null>>;
  live: {
    /** Theo dõi thời gian thực một phiên (null = dừng). */
    watch(sessionId: string | null): Promise<Local<boolean>>;
    exportCsv(sessionId: string, name: string): Promise<Local<string | null>>;
    onEvent(cb: (e: { sessionId: string; kind: string }) => void): () => void;
    onStatus(cb: (s: { sessionId: string | null; status: 'connecting' | 'live' | 'offline' | 'closed'; message?: string }) => void): () => void;
  };
  pickAndExtractDocument(): Promise<Local<ExtractedDoc | null>>;
  lessons: {
    list(): Promise<Local<{ id: string; title: string; subject: string; grade: number; topic: string; updated_at: string }[]>>;
    get(id: string): Promise<Local<{ id: string; title: string; subject: string; grade: number; topic: string; content: import('@edu/ai-engine').LessonPlan; source: string | null } | null>>;
    save(input: unknown): Promise<Local<string>>;
    delete(id: string): Promise<Local<void>>;
  };
  questions: {
    list(filter?: unknown): Promise<Local<BankItem[]>>;
    facets(): Promise<Local<{ subjects: { subject: string; n: number }[]; chapters: { subject: string; grade: number; chapter: string }[]; total: number }>>;
    save(items: unknown): Promise<Local<string[]>>;
    delete(ids: string[]): Promise<Local<void>>;
    exportFile(filter?: unknown): Promise<Local<{ path: string; count: number } | null>>;
    importFile(): Promise<Local<{ imported: number; errors: { index: number; message: string }[] } | null>>;
    stats(subject: string, grade: number): Promise<Local<{ type: string; chapter: string; level: string; n: number }[]>>;
  };
  decks: {
    list(): Promise<Local<{ id: string; title: string; subject: string; grade: number | null; slideCount: number; updatedAt: string }[]>>;
    get(id: string): Promise<Local<{ id: string; deck: import('@edu/document-export').Deck; updatedAt: string }>>;
    save(id: string | null, deck: import('@edu/document-export').Deck): Promise<Local<string>>;
    delete(id: string): Promise<Local<void>>;
    fromLesson(lessonId: string): Promise<Local<import('@edu/document-export').Deck>>;
    /** Chọn tệp PDF bài giảng (null nếu hủy). */
    /** Chọn bài giảng PowerPoint (.pptx/.ppt) hoặc PDF. PowerPoint được chuyển sang PDF bằng PowerPoint/LibreOffice trên máy nếu có. */
    pickPresentation(): Promise<Local<PresentationImport | null>>;
    /** Lưu ảnh một trang (data URL JPEG/PNG), trả về mã ảnh "pg:..." dùng cho slide. */
    savePageImage(dataUrl: string): Promise<Local<string>>;
    /** Chọn ảnh trên máy để chèn vào slide; null nếu hủy. */
    pickImage(): Promise<Local<{ id: string; width: number; height: number } | null>>;
    image(libraryId: string): Promise<Local<string>>;
    exportPptx(deck: import('@edu/document-export').Deck): Promise<Local<{ path: string; mathImages: number; warnings: string[] } | null>>;
    exportPdf(deck: import('@edu/document-export').Deck): Promise<Local<{ path: string } | null>>;
  };
  scorm: {
    build(input: ScormRequest): Promise<Local<{ path: string; warnings: string[]; slideCount: number; questionCount: number; size: number } | null>>;
  };
  exports: {
    examPlan(input: ExamRequest): Promise<Local<ExamPlanSummary>>;
    examBuild(input: ExamRequest & { formats: ('docx' | 'pdf')[] }): Promise<Local<{ dir: string; files: string[]; warnings: string[] } | null>>;
    lesson(id: string, format: 'docx' | 'pdf' | 'html'): Promise<Local<{ path: string; warnings: string[] } | null>>;
    open(path: string): Promise<Local<boolean>>;
    reveal(path: string): Promise<Local<boolean>>;
  };
  appInfo(): Promise<AppInfo>;
  setServerUrl(url: string): Promise<{ ok: boolean; url?: string; message?: string }>;
  serverHealth(): Promise<ApiResult<{ ok: boolean; version: string; db: boolean }>>;
  latestVersion(): Promise<ApiResult<{ latest: { version: string; release_notes: string; download_url: string | null } | null; updateAvailable: boolean; updateRequired: boolean }>>;
  session(): Promise<{ user: PublicUser | null; hasSession: boolean }>;
  login(email: string, password: string): Promise<ApiResult<PublicUser>>;
  register(input: { email: string; password: string; fullName: string; school?: string }): Promise<ApiResult<PublicUser>>;
  logout(): Promise<{ ok: boolean }>;
  request<T = unknown>(method: string, path: string, body?: unknown): Promise<ApiResult<T>>;
  licenseState(): Promise<LicenseState>;
  licenseCheckIn(): Promise<LicenseState>;
  activateLicense(key: string): Promise<ApiResult<LicenseState>>;
  activateOffline(code: string): Promise<{ ok: true; state: LicenseState } | { ok: false; message: string }>;
  setMode(mode: 'local' | 'server', teacherName?: string): Promise<{ ok: boolean; info?: AppInfo; message?: string }>;
  localClass: {
    start(): Promise<Local<{ user: PublicUser | null; local: LocalStatus }>>;
    status(): Promise<LocalStatus>;
    setAddress(address: string | null): Promise<LocalStatus>;
    setTeacherName(name: string): Promise<Local<{ user: PublicUser | null; local: LocalStatus }>>;
    firewallStatus(): Promise<FirewallStatus>;
    allowFirewall(): Promise<Local<FirewallStatus>>;
    /** PowerPoint Add-in trên máy này (Windows). */
    addinStatus(): Promise<Local<AddinStatus>>;
    addinInstall(): Promise<Local<AddinStatus>>;
    addinUninstall(): Promise<Local<AddinStatus>>;
    addinPairCode(): Promise<Local<{ code: string; expiresAt: string }>>;
  };
  owner: {
    status(): Promise<OwnerStatus>;
    create(passphrase: string): Promise<Local<OwnerStatus & { savedPath: string }>>;
    open(passphrase: string): Promise<Local<OwnerStatus | null>>;
    lock(): Promise<OwnerStatus>;
    issue(input: { machineCode: string; teacher: string; plan: 'trial' | 'standard' | 'pro'; days: number }): Promise<Local<{ code: string; record: IssuedCode; trustedByThisBuild: boolean }>>;
    issued(): Promise<IssuedCode[]>;
    savePublicKey(): Promise<Local<string | null>>;
  };
  getPref<T = unknown>(key: string): Promise<T | null>;
  setPref(key: string, value: unknown): Promise<boolean>;
  openExternal(url: string): Promise<boolean>;
  onSessionChanged(cb: (u: PublicUser | null) => void): () => void;
  onLicenseChanged(cb: (s: LicenseState) => void): () => void;
}

declare global {
  interface Window {
    edu: EduBridge;
  }
}

export const edu = (): EduBridge => {
  if (!window.edu) throw new Error('Ứng dụng phải chạy trong EDU INTERACTIVE Desktop (thiếu preload).');
  return window.edu;
};

/** Gọi kho cục bộ, ném lỗi nếu thất bại. */
export async function local<T>(p: Promise<Local<T>>): Promise<T> {
  const r = await p;
  if (!r.ok) throw new Error(r.error.message);
  return r.data;
}

/** Gọi API, ném lỗi có thông điệp tiếng Việt nếu thất bại. */
export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await edu().request<T>(method, path, body);
  if (!r.ok) throw new Error(r.error?.message ?? 'Lỗi không xác định');
  return r.data as T;
}

/** Nội dung một slide đọc từ tệp .pptx (chữ để AI đọc, ghi chú người trình bày). */
export interface PptxSlideInfo { number: number; hidden: boolean; title: string; subtitle: string; body: string; notes: string; isTitleSlide: boolean }
export type ConvertAttempt = { method: 'powerpoint' | 'libreoffice'; ok: boolean; detail: string };
export type PresentationImport =
  | { kind: 'pdf'; fileName: string; method: 'pdf' | 'powerpoint' | 'libreoffice'; data: Uint8Array; slides: PptxSlideInfo[] | null; totalSlides: number; truncated: boolean; tried: ConvertAttempt[] }
  | { kind: 'slides'; fileName: string; method: 'text'; slides: Record<string, unknown>[]; totalSlides: number; hiddenSkipped: number; truncated: boolean; tried: ConvertAttempt[] };
