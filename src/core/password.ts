export const minimumPasswordLength = 12;
export const maximumPasswordBytes = 72;

export function validateNewPassword(password: string, confirmation: string) {
  const characters = Array.from(password);
  if (characters.length < minimumPasswordLength || !password.trim()) return 'passwordTooShort';
  let bytes = 0;
  for (const character of characters) {
    const point = character.codePointAt(0) ?? 0;
    bytes += point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
  }
  if (bytes > maximumPasswordBytes) return 'passwordTooLong';
  if (password !== confirmation) return 'passwordMismatch';
  return null;
}
