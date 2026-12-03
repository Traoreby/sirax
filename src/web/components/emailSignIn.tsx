import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { copy, url } from '../../content';
import type { AccountServices } from '../../core/services';
import { PublicServiceError } from '../supabaseServices';
import { interactionCopy } from '../interactionCopy';
import { Field, Notice } from './fields';
import { Button, ButtonLink } from './shared';
import type { LocaleProps } from './types';

export function EmailSignIn({ lang, account, register }: LocaleProps & { account: AccountServices; register: boolean }) {
  const c = copy[lang];
  const m = interactionCopy[lang];
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const code = String(new FormData(event.currentTarget).get('token') ?? '').trim();
    inFlight.current = true;
    setWaiting(true);
    setError('');
    try {
      if (sent) {
        await account.verifyCode(email, code);
        window.location.assign(url(lang, 'request'));
      } else {
        await account.sendCode(email.trim(), register, new URL(url(lang, 'login'), window.location.origin).href);
        setEmail(email.trim());
        setSent(true);
      }
    } catch (exception) {
      setError(exception instanceof PublicServiceError && exception.status === 429 ? m.rateLimited :
        sent && exception instanceof PublicServiceError && exception.status < 500 ? m.invalidCode : c.serviceError);
    } finally {
      inFlight.current = false;
      setWaiting(false);
    }
  }

  return <form className="form-grid" onSubmit={submit}>
    {sent ? <>
      <div className="full"><Notice tone="success">{m.codeSent}</Notice></div>
      <Field full label={m.otpCode} control="input" input={{ name: 'token', required: true, disabled: waiting,
        autoComplete: 'one-time-code', inputMode: 'numeric', pattern: '[0-9]{6,8}', maxLength: 8 }} />
    </> : <Field full label={c.email} control="input" input={{ name: 'email', type: 'email', required: true,
      autoComplete: 'email', maxLength: 254, disabled: waiting, value: email, onChange: e => setEmail(e.currentTarget.value) }} />}
    <div className="full actions">
      <Button type="submit" loading={waiting}>{sent ? m.verifyCode : m.sendCode}</Button>
      {sent ? <Button kind="quiet" disabled={waiting} onClick={() => { setSent(false); setError(''); }}>{m.changeEmail}</Button> :
        <ButtonLink lang={lang} page={register ? 'login' : 'register'} kind="outline">{register ? c.login : c.register}</ButtonLink>}
    </div>
    <p className="field-message is-error full" role="status">{error}</p>
  </form>;
}
