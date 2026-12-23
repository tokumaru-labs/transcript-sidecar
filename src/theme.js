// Store only the preference. System mode must follow changes on this device.
const themeKey = 'transcriptSidecar.theme';

function readPreference() {
  try {
    const value = localStorage.getItem(themeKey);
    if (value === 'dark' || value === 'editorial') return value;
  } catch { /* Private windows may disallow storage. */ }
  return 'system';
}

export function bindTheme(onChange) {
  const picker = document.getElementById('themeSelect');
  const system = window.matchMedia('(prefers-color-scheme: dark)');

  function paint() {
    const preference = picker.value;
    const theme = preference === 'system' ? (system.matches ? 'dark' : 'editorial') : preference;
    document.documentElement.dataset.theme = theme;
    onChange?.(theme);
  }

  function restore() {
    picker.value = readPreference();
    paint();
  }

  picker.addEventListener('change', () => {
    paint();
    try {
      localStorage.setItem(themeKey, picker.value);
    } catch { /* Keep the choice in effect for the open page. */ }
  });
  system.addEventListener('change', () => {
    if (picker.value === 'system') paint();
  });
  window.addEventListener('storage', event => {
    if (event.key === themeKey || event.key === null) restore();
  });
  restore();
}
