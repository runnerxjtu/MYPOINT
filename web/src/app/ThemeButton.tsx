import { useEffect, useState } from 'react';

export function ThemeButton() {
  const [dark, setDark] = useState(document.documentElement.dataset.theme === 'dark');
  const label = dark ? '切换到明亮模式' : '切换到夜晚模式';

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0d1623' : '#ffffff');
  }, [dark]);

  function toggle() {
    setDark(!dark);
    try {
      localStorage.setItem('waypoint.theme', dark ? 'light' : 'dark');
    } catch {
      // The current page can still switch themes in private browsing.
    }
  }

  return (
    <button className="theme-button" title={label} aria-label={label} onClick={toggle}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {dark ? <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
        </> : <path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z" />}
      </svg>
    </button>
  );
}
