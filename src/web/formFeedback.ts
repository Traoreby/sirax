import type { Locale } from '../content';
import { interactionCopy } from './interactionCopy';

type MessageKey = keyof typeof interactionCopy.fr;

export function fieldError(lang: Locale, error?: MessageKey) {
  if (!error) return undefined;
  const message = interactionCopy[lang][error];
  return typeof message === 'string' ? { tone: 'error' as const, text: message } : undefined;
}

export function focusInvalid(form: HTMLFormElement) {
  window.requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
}
