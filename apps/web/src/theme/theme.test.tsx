import { act, render, screen } from '@testing-library/react';
import { plural } from '../i18n/pl';
import { applyTheme, readStoredTheme, THEME_STORAGE_KEY, useTheme } from './theme';
import { ThemeProvider } from './ThemeProvider';

describe('motyw', () => {
  it('jasny/ciemny ustawia data-theme i zapamiętuje wybór; systemowy usuwa oba', () => {
    applyTheme('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(readStoredTheme()).toBe('dark');

    applyTheme('system');
    expect(document.documentElement.dataset['theme']).toBeUndefined();
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(readStoredTheme()).toBe('system');
  });

  it('ignoruje nieznane wartości w pamięci przeglądarki', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'neon');
    expect(readStoredTheme()).toBe('system');
  });

  it('ThemeProvider udostępnia tryb i jego zmianę', () => {
    let api: ReturnType<typeof useTheme> | undefined;
    function Probe() {
      api = useTheme();
      return <p>{api.mode}</p>;
    }
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByText('system')).toBeInTheDocument();
    act(() => api!.setMode('light'));
    expect(screen.getByText('light')).toBeInTheDocument();
    expect(document.documentElement.dataset['theme']).toBe('light');
  });
});

describe('plural (odmiana liczebnika)', () => {
  const forms = ['auto', 'auta', 'aut'] as const;
  it.each([
    [1, 'auto'],
    [2, 'auta'],
    [4, 'auta'],
    [5, 'aut'],
    [12, 'aut'],
    [14, 'aut'],
    [22, 'auta'],
    [25, 'aut'],
    [0, 'aut'],
  ])('%i → %s', (n, expected) => {
    expect(plural(n, forms)).toBe(expected);
  });
});
