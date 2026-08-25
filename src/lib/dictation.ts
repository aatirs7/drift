import { useCallback, useRef, useState } from 'react';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';

/**
 * Talking instead of typing, on the two screens that ask for a sentence.
 *
 * Both places that want this are describing a trip or a day in the
 * traveller's own words, which is exactly the thing people would rather say
 * than thumb out on a phone. The microphone next to those fields used to
 * focus the field and leave the rest to the iOS keyboard's own dictation
 * button, which worked and which nobody discovered, because a microphone that
 * summons a keyboard containing a different microphone is not a feature
 * anyone can be expected to guess.
 *
 * This is one hook rather than two implementations, for the same reason
 * ListRow is one component: the second copy is where they start to differ.
 *
 * Recognition runs on device where iOS supports it. Nothing is recorded by
 * this app and nothing is sent anywhere by it: the transcript arrives as text
 * and the audio is the system's business, which is worth knowing when writing
 * the permission strings.
 */

type Dictation = {
  /** True while the microphone is open. The glyph lights up. */
  listening: boolean;
  /** Start if idle, stop if listening. The whole control is one tap. */
  toggle: () => void;
  /**
   * Set when the microphone cannot be used, for example because permission
   * was declined. A dim line, never an alert, like every other failure here.
   */
  problem: string | null;
};

export function useDictation(
  /** The field's current text, so speech is appended rather than replacing it. */
  value: string,
  onText: (text: string) => void
): Dictation {
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  /**
   * What was already in the field when the microphone opened.
   *
   * Results arrive as a growing transcript of this utterance rather than as
   * deltas, so each one replaces the last. Without a base, speaking would
   * erase whatever had been typed first; with it, a half written sentence can
   * be finished out loud.
   */
  const base = useRef('');

  useSpeechRecognitionEvent('result', (event) => {
    const transcript = event.results[0]?.transcript?.trim();
    if (!transcript) return;
    onText(base.current ? `${base.current} ${transcript}` : transcript);
  });

  // Ending covers the ordinary case, the silence timeout and stop(). Errors
  // land here too, so the glyph can never be left lit over a closed mic.
  useSpeechRecognitionEvent('end', () => setListening(false));
  useSpeechRecognitionEvent('error', (event) => {
    setListening(false);
    // Aborting is what stop() does, and a user stopping is not a problem.
    if (event.error === 'aborted') return;
    setProblem(
      event.error === 'not-allowed'
        ? 'Drift needs permission to use the microphone.'
        : 'Could not hear that. Try typing instead.'
    );
  });

  const toggle = useCallback(() => {
    if (listening) {
      ExpoSpeechRecognitionModule.stop();
      return;
    }

    setProblem(null);
    base.current = value.trim();

    void ExpoSpeechRecognitionModule.requestPermissionsAsync()
      .then((permission) => {
        if (!permission.granted) {
          setProblem('Drift needs permission to use the microphone.');
          return;
        }
        // Interim results so the words appear while they are being said.
        // Anything else reads as the app having missed them.
        ExpoSpeechRecognitionModule.start({
          lang: 'en-US',
          interimResults: true,
          continuous: false,
        });
        setListening(true);
      })
      .catch(() => {
        // The module is absent on the web QA harness, and a missing
        // microphone is not something to interrupt anyone about.
        setProblem('Dictation is not available here.');
      });
  }, [listening, value]);

  return { listening, toggle, problem };
}
