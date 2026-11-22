// Przygotowanie strony przed załadowaniem aplikacji (zwykły skrypt w <head>, przed paczką JS).
// Osobny plik zamiast skryptu w index.html: CSP dopuszcza skrypty wyłącznie z własnego originu.

// 1) Motyw wybrany przez użytkownika – przed renderem, żeby nie „mignął” inny
//    (src/theme/theme.ts, klucz THEME_STORAGE_KEY).
try {
  var t = localStorage.getItem('ys-theme');
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
} catch (e) {}

// 2) Zod 4 bez kompilacji przez `new Function` (tryb jitless). CSP blokuje `eval`, a zod sprawdza
//    to już przy tworzeniu schematów – konfiguracja musi istnieć, zanim wykona się paczka
//    (zod czyta ją z globalThis.__zod_globalConfig).
window.__zod_globalConfig = Object.assign(window.__zod_globalConfig || {}, { jitless: true });
