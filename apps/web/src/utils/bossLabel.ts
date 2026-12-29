// The server names the first boss and its medal in English
const NAMES: Record<string, string> = {
  'Black Knight': '黑騎士',
  'Black Knight Medal': '黑騎士勳章',
};

/** Name of an enemy or trophy as shown on screen. */
export const bossLabel = (name: string) => NAMES[name] ?? name;
