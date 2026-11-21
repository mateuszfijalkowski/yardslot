/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `true` = strona /dev/ui dostępna także w buildzie produkcyjnym (domyślnie tylko w dev). */
  readonly VITE_ENABLE_DEV_UI?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module '*.module.scss' {
  const classes: Readonly<Record<string, string>>;
  export default classes;
}
