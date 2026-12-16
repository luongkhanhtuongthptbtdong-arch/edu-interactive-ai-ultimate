export type UserRole = 'super_admin' | 'teacher';

export interface PublicUser {
  id: string;
  email: string;
  fullName: string;
  school: string | null;
  role: UserRole;
  status: 'active' | 'disabled';
  createdAt: string;
}

export interface AuthTokens {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
}

export interface AuthResponse extends AuthTokens {
  user: PublicUser;
}

export type LicenseStatus = 'active' | 'suspended' | 'revoked';

/** Nội dung license lease được máy chủ ký Ed25519. */
export interface LeasePayload {
  v: 1;
  leaseId: string;
  licenseId: string;
  userId: string;
  plan: 'trial' | 'standard' | 'pro';
  deviceFingerprint: string;
  maxDevices: number;
  /** Thời điểm hết hạn bản quyền (ISO). */
  licenseExpiresAt: string;
  /** Lease chỉ dùng offline tới thời điểm này (ISO). */
  leaseExpiresAt: string;
  issuedAt: string;
}

export interface SignedLease {
  payload: string; // base64url(JSON)
  signature: string; // base64url(Ed25519)
  keyId: string;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}

export const MODULES = [
  { id: 'home', path: '/', title: 'Trang chủ', phase: 1 },
  { id: 'lesson-ai', path: '/lesson-ai', title: 'Soạn bài giảng AI', phase: 2 },
  { id: 'question-bank', path: '/question-bank', title: 'Ngân hàng câu hỏi', phase: 2 },
  { id: 'slides', path: '/slides', title: 'Thiết kế bài trình chiếu', phase: 4 },
  { id: 'live-class', path: '/live-class', title: 'Lớp học tương tác trực tiếp', phase: 5 },
  { id: 'library', path: '/library', title: 'Thư viện học liệu', phase: 3 },
  { id: 'math', path: '/math', title: 'Công cụ Toán học', phase: 3 },
  { id: 'scan', path: '/scan', title: 'Quét ảnh và nhận dạng văn bản', phase: 3 },
  { id: 'export', path: '/export', title: 'Xuất Word, PowerPoint, PDF', phase: 4 },
  { id: 'scorm', path: '/scorm', title: 'Xuất bài giảng eLearning/SCORM', phase: 6 },
  { id: 'classes', path: '/classes', title: 'Quản lý lớp học và học sinh', phase: 5 },
  { id: 'stats', path: '/stats', title: 'Thống kê kết quả', phase: 5 },
  { id: 'ai-settings', path: '/ai-settings', title: 'Cài đặt AI', phase: 2 },
  { id: 'license', path: '/license', title: 'Quản lý bản quyền', phase: 1 },
] as const;

export type ModuleId = (typeof MODULES)[number]['id'];
