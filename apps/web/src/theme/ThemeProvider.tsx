import { type ReactNode, useCallback, useMemo, useState } from 'react';
import { applyTheme, readStoredTheme, ThemeContext, type ThemeMode } from './theme';

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(readStoredTheme);
  const setMode = useCallback((next: ThemeMode) => {
    applyTheme(next);
    setModeState(next);
  }, []);
  const value = useMemo(() => ({ mode, setMode }), [mode, setMode]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
