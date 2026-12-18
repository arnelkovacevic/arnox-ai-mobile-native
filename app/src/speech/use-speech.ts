// Čitanje odgovora naglas glasom telefona (expo-speech). Ništa se ne šalje van uređaja i ne loguje.
import { useCallback, useEffect, useRef, useState } from 'react';
import * as Speech from 'expo-speech';
import { chunkText, detectSpeechLang, pickVoice, toSpeakable, type SpeechLang } from './speakable';

export type SpeakProblem = 'no_voice' | 'failed';

export function useSpeech(uiLang: SpeechLang, onProblem: (problem: SpeakProblem) => void) {
  // Ključ poruke koja se upravo čita (null = tišina).
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  // Redni broj čitanja: povratni pozivi starog čitanja se ignorišu.
  const run = useRef(0);
  const active = useRef<string | null>(null);

  const stop = useCallback(() => {
    run.current += 1;
    active.current = null;
    setSpeakingKey(null);
    void Speech.stop();
  }, []);

  // Isto dugme pokreće i zaustavlja; druga poruka prekida prethodnu.
  const toggle = useCallback(
    async (key: string, markdown: string) => {
      const same = active.current === key;
      stop();
      if (same) return;
      const text = toSpeakable(markdown);
      if (text === '') return;
      const mine = ++run.current;
      active.current = key;
      setSpeakingKey(key);
      const finish = () => {
        if (run.current !== mine) return;
        active.current = null;
        setSpeakingKey(null);
      };
      const fail = (problem: SpeakProblem) => {
        if (run.current !== mine) return;
        finish();
        onProblem(problem);
      };
      const lang = detectSpeechLang(text, uiLang);
      // Prazna lista (motor još nije spreman): čita se po kodu jezika.
      const voices = await Speech.getAvailableVoicesAsync().catch(() => [] as Speech.Voice[]);
      if (run.current !== mine) return;
      const voice = pickVoice(voices, lang);
      if (!voice && voices.length > 0) {
        fail('no_voice');
        return;
      }
      const parts = chunkText(text);
      const say = (index: number) => {
        if (run.current !== mine) return;
        if (index >= parts.length) {
          finish();
          return;
        }
        Speech.speak(parts[index], {
          language: voice?.language ?? lang,
          voice: voice?.identifier,
          // iOS: zasebna audio sesija, da čitanje radi i uz tihi prekidač i utiša muziku.
          useApplicationAudioSession: false,
          onDone: () => say(index + 1),
          // Zaustavljanje spolja (npr. snimanje glasa) vraća dugme u početno stanje.
          onStopped: finish,
          onError: () => fail('failed'),
        });
      };
      say(0);
    },
    [stop, uiLang, onProblem]
  );

  // Izlazak s ekrana zaustavlja čitanje.
  useEffect(
    () => () => {
      run.current += 1;
      void Speech.stop();
    },
    []
  );

  return { speakingKey, toggle, stop };
}
