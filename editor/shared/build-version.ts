export const VERSION_HEADER = 'x-nacha-version';

declare global {
  const __NACHA_UI_VERSION__: string | undefined;
  const __NACHA_SERVER_VERSION__: string | undefined;
}

export function compiledUiVersion(): string | null {
  if (typeof __NACHA_UI_VERSION__ === 'string' && __NACHA_UI_VERSION__.trim()) {
    return __NACHA_UI_VERSION__.trim();
  }
  return null;
}

export function compiledServerVersion(): string | null {
  if (typeof __NACHA_SERVER_VERSION__ === 'string' && __NACHA_SERVER_VERSION__.trim()) {
    return __NACHA_SERVER_VERSION__.trim();
  }
  return null;
}
