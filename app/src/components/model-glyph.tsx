// Ikona modela po nazivu: NVIDIA/Gemma/Qwen ako je prepoznat, inače službeni OpenRouter logo.
import { useTheme } from '@/theme/theme';
import { modelIconFor } from '@/chat/model-icon';
import { ModelIcon } from './model-icons';
import { ProviderIcon } from './provider-icon';

export function ModelGlyph({ id, size = 22 }: { id: string; size?: number }) {
  const { colors } = useTheme();
  const kind = modelIconFor(id);
  if (kind) return <ModelIcon kind={kind} size={size} />;
  return <ProviderIcon icon="openrouter" size={size} color={colors.icon} />;
}
