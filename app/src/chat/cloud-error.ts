// Greška direktnog razgovora s provajderom u kod greške koji aplikacija prevodi.
import type { OpenRouterChatError } from '@/api/openrouter-chat';

export function cloudErrorCode(code: OpenRouterChatError['code']): string {
  switch (code) {
    case 'unauthorized':
      return 'cloud_bad_key';
    case 'rate_limited':
      return 'cloud_rate_limited';
    case 'no_credit':
      return 'cloud_no_credit';
    case 'model_not_found':
      return 'cloud_model_missing';
    case 'no_images':
      return 'cloud_no_images';
    case 'network':
      return 'cloud_unreachable';
    case 'stream_broken':
      return 'stream_broken';
    default:
      return 'cloud_error';
  }
}
