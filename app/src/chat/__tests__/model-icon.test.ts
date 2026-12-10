// Mapiranje naziva modela na ikonu.
import { modelIconFor } from '../model-icon';

test('gemma (bez obzira na velika slova) dobija Gemma ikonu', () => {
  expect(modelIconFor('gemma3:4b')).toBe('gemma');
  expect(modelIconFor('Gemma-4-2b_Q4:q4')).toBe('gemma');
});

test('qwen dobija Qwen ikonu', () => {
  expect(modelIconFor('qwen3.5:4b')).toBe('qwen');
  expect(modelIconFor('QWEN3.5:0.8b')).toBe('qwen');
});

test('ostali modeli nemaju ikonu', () => {
  expect(modelIconFor('llama3:8b')).toBeNull();
  expect(modelIconFor('qwen2.5-coder:3b')).toBe('qwen');
});

test('nvidia i nemotron (uključujući cloud prefiks) dobijaju NVIDIA ikonu', () => {
  expect(modelIconFor('nvidia/nemotron-3-ultra-550b-a55b:free')).toBe('nvidia');
  expect(modelIconFor('openrouter:nvidia/nemotron-3-ultra-550b-a55b:free')).toBe('nvidia');
  expect(modelIconFor('Nemotron-mini:4b')).toBe('nvidia');
});
