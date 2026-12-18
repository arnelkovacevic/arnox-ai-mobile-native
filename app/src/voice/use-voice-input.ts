// Snimanje glasa za unos poruke: dozvola, snimanje (m4a), talasi po jačini, pa prepisivanje na serveru.
// Stanja: idle (miruje), recording (snima), transcribing (šalje i čeka tekst). Privremeni snimak se briše odmah.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import * as Speech from 'expo-speech';
import * as LegacyFileSystem from 'expo-file-system/legacy';
import { transcribeVoice } from '@/api/voice';
import { loadToken } from '@/storage/token';
import { levelFromMetering, WAVE_BARS } from '@/voice/levels';
import { getServerUrl } from '@/storage/settings';

export type VoicePhase = 'idle' | 'recording' | 'transcribing';

// Ključ poruke za korisnika kad snimanje ili prepisivanje ne uspije.
export type VoiceErrorKey = 'voicePermission' | 'voiceUnavailable' | 'voiceEmpty' | 'voiceFailed';

// Učestalost uzorkovanja jačine (ms).
const SAMPLE_MS = 100;

export function useVoiceInput(onError: (key: VoiceErrorKey) => void) {
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const [phase, setPhase] = useState<VoicePhase>('idle');
  const [levels, setLevels] = useState<number[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const phaseRef = useRef<VoicePhase>('idle');

  const setPhaseBoth = useCallback((next: VoicePhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const clearTimer = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  }, []);

  // Ako se ekran zatvori dok se snima, snimanje se zaustavlja i timer se gasi.
  useEffect(() => {
    return () => {
      clearTimer();
      if (phaseRef.current === 'recording') void recorder.stop().catch(() => undefined);
    };
  }, [clearTimer, recorder]);

  const start = useCallback(async () => {
    if (phaseRef.current !== 'idle') return;
    // Čitanje naglas se zaustavlja, da mikrofon ne snimi glas telefona.
    void Speech.stop();
    try {
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) {
        onError('voicePermission');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setLevels([]);
      setPhaseBoth('recording');
      timerRef.current = setInterval(() => {
        const db = recorder.getStatus().metering;
        setLevels((prev) => [...prev.slice(-(WAVE_BARS - 1)), levelFromMetering(db)]);
      }, SAMPLE_MS);
    } catch {
      clearTimer();
      setPhaseBoth('idle');
      onError('voiceFailed');
    }
  }, [clearTimer, onError, recorder, setPhaseBoth]);

  // Zaustavlja snimanje i vraća prepisani tekst (ili null ako nema teksta ili je došlo do greške).
  const stop = useCallback(async (): Promise<string | null> => {
    if (phaseRef.current !== 'recording') return null;
    clearTimer();
    setPhaseBoth('transcribing');
    let uri: string | null = null;
    try {
      await recorder.stop();
      uri = recorder.uri;
      if (!uri) throw new Error('nema snimka');
      const data = await LegacyFileSystem.readAsStringAsync(uri, { encoding: LegacyFileSystem.EncodingType.Base64 });
      const serverUrl = getServerUrl();
      const token = await loadToken().catch(() => null);
      if (!serverUrl || !token) {
        onError('voiceUnavailable');
        return null;
      }
      const result = await transcribeVoice(serverUrl, token, data, 'audio/mp4');
      if (!result.ok) {
        onError(result.code === 'unavailable' || result.code === 'timeout' || result.code === 'network' ? 'voiceUnavailable' : 'voiceFailed');
        return null;
      }
      const text = result.text.trim();
      if (text === '') {
        onError('voiceEmpty');
        return null;
      }
      return text;
    } catch {
      onError('voiceFailed');
      return null;
    } finally {
      if (uri) await LegacyFileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
      setLevels([]);
      setPhaseBoth('idle');
    }
  }, [clearTimer, onError, recorder, setPhaseBoth]);

  // Odustajanje: snimak se odbacuje, bez prepisivanja.
  const cancel = useCallback(async () => {
    if (phaseRef.current !== 'recording') return;
    clearTimer();
    let uri: string | null = null;
    try {
      await recorder.stop();
      uri = recorder.uri;
    } catch {
      // Snimanje je možda već stalo; nastavlja se sa čišćenjem.
    }
    if (uri) await LegacyFileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
    setLevels([]);
    setPhaseBoth('idle');
  }, [clearTimer, recorder, setPhaseBoth]);

  return { phase, levels, start, stop, cancel };
}
