/** Width of a name in em: a Chinese character is one, a Latin letter about half. */
export function textEms(text: string) {
  return [...text].reduce((sum, char) => sum + (char.charCodeAt(0) < 256 ? 0.55 : 1), 0);
}
