import { FaceError } from '../../core/services/face-auth.service';

/** مفتاح ترجمة لأخطاء Firebase و Face++ في صفحتي الدخول والتسجيل. */
export function authErrorKey(err: unknown): string {
  if (err instanceof FaceError) return `errors.face.${err.code}`;
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      return 'errors.auth.invalidCredentials';
    case 'auth/email-already-in-use':
      return 'errors.auth.emailInUse';
    case 'auth/weak-password':
      return 'errors.auth.weakPassword';
    case 'auth/too-many-requests':
      return 'errors.rateLimited';
    case 'auth/network-request-failed':
      return 'errors.network';
    default:
      return 'errors.generic';
  }
}
