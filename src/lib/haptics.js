// Haptik über das Capacitor-Plugin. Im Browser passiert einfach nichts.

let mod = null;

async function load() {
  if (mod !== null) return mod;
  try {
    mod = await import('@capacitor/haptics');
  } catch {
    mod = false;
  }
  return mod;
}

export async function tap(kind = 'light') {
  const m = await load();
  if (!m) return;
  try {
    const style =
      kind === 'heavy' ? m.ImpactStyle.Heavy : kind === 'medium' ? m.ImpactStyle.Medium : m.ImpactStyle.Light;
    await m.Haptics.impact({ style });
  } catch {
    // egal
  }
}

export function heartbeat() {
  tap('medium');
  setTimeout(() => tap('light'), 140);
}

export function forEmotion(id) {
  if (id === 'warmth' || id === 'joy' || id === 'pride') return heartbeat();
  if (id === 'anger') return tap('heavy');
  if (id === 'fear') {
    tap('light');
    setTimeout(() => tap('light'), 90);
    setTimeout(() => tap('light'), 180);
    return;
  }
  if (id === 'surprise') return tap('heavy');
  return tap('light');
}
