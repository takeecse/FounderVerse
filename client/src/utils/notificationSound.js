const SOUND_PREFERENCE_KEY = "founderverse:notification-sounds";

let audioContext = null;
let lastPlayedAt = 0;

export const isNotificationSoundEnabled = () => {
  try {
    return localStorage.getItem(SOUND_PREFERENCE_KEY) !== "false";
  } catch {
    return true;
  }
};

export const setNotificationSoundEnabled = (enabled) => {
  try {
    localStorage.setItem(SOUND_PREFERENCE_KEY, String(Boolean(enabled)));
  } catch {
    // Keep the current page setting usable when storage is unavailable.
  }
};

const getAudioContext = () => {
  if (typeof window === "undefined") return null;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioContext) audioContext = new AudioContextClass();
  return audioContext;
};

export const unlockNotificationSound = () => {
  const context = getAudioContext();
  if (context?.state === "suspended") context.resume().catch(() => {});
};

export const playNotificationSound = () => {
  if (!isNotificationSoundEnabled()) return;
  const context = getAudioContext();
  if (!context) return;

  const playChime = () => {
    if (context.state !== "running" || Date.now() - lastPlayedAt < 650) return;
    lastPlayedAt = Date.now();
    const startAt = context.currentTime + 0.015;

    [660, 880].forEach((frequency, index) => {
      const start = startAt + index * 0.12;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.035, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.25);
    });
  };

  if (context.state === "suspended") {
    context.resume().then(playChime).catch(() => {});
  } else {
    playChime();
  }
};
