import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { copy } from '../../content';
import type { AccountServices } from '../../core/services';
import { authRedirectTo } from '../authCallback';
import { accountSearch } from '../accountFlow';
import { OtpRateLimitError, PublicServiceError } from '../supabaseServices';
import { interactionCopy } from '../interactionCopy';
import { Field, Notice } from './fields';
import { Button, TextLink } from './shared';
import type { LocaleProps } from './types';

const resendPauseMs = 60_000;
type Operation = 'send' | 'verify';
type Pause = { until: number; showTimer: boolean };

export function EmailSignIn({ lang, account, register, retry, onVerified, forTransfer = false }: LocaleProps & {
  account: AccountServices; register: boolean; retry: boolean; onVerified: () => void; forTransfer?: boolean;
}) {
  const c = copy[lang];
  const m = interactionCopy[lang];
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [waiting, setWaiting] = useState<Operation | null>(null);
  const [error, setError] = useState('');
  const pauses = useRef<Partial<Record<Operation, Pause>>>({});
  const [now, setNow] = useState(0);
  const inFlight = useRef(false);
  const sendPause = pauses.current.send;
  const verifyPause = pauses.current.verify;
  const sendBlocked = !!sendPause && sendPause.until > now;
  const verifyBlocked = !!verifyPause && verifyPause.until > now;

  useEffect(() => {
    if (!sendBlocked && !verifyBlocked) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [sendBlocked, verifyBlocked]);

  function pause(operation: Operation, duration: number, showTimer: boolean) {
    const started = Date.now();
    pauses.current[operation] = { until: started + duration, showTimer };
    setNow(started);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get('token') ?? '').trim();
    await run(sent ? code : null);
  }

  async function run(code: string | null) {
    const operation = code === null ? 'send' : 'verify';
    if (inFlight.current || (pauses.current[operation]?.until ?? 0) > Date.now()) return;
    inFlight.current = true;
    setWaiting(operation);
    setError('');
    try {
      if (code !== null) {
        await account.verifyCode(email, code);
        onVerified();
      } else {
        await account.sendCode(email.trim(), register, authRedirectTo(lang, register));
        pause('send', resendPauseMs, true);
        setEmail(email.trim());
        setSent(true);
      }
    } catch (exception) {
      if (exception instanceof OtpRateLimitError) {
        pause(operation, exception.retryAfterMs ?? (operation === 'send' ? resendPauseMs : 10_000), exception.retryAfterMs !== undefined);
        setError(operation === 'verify' ? m.otpVerifyLimited :
          exception.code === 'over_email_send_rate_limit' ? m.otpEmailLimited : m.otpSendLimited);
      } else {
        setError(code !== null && exception instanceof PublicServiceError && exception.status < 500 ? m.invalidCode : c.serviceError);
      }
    } finally {
      inFlight.current = false;
      setWaiting(null);
    }
  }

  return <>
    {register && <p>{m.oneAccountPerEmail}</p>}
    <form className="form-grid" method="post" onSubmit={submit}>
      {sent ? <>
        <div className="full"><Notice tone="success">{m.codeSent}</Notice></div>
        <Field full label={m.otpCode} control="input" input={{ name: 'token', required: true, disabled: !!waiting,
          autoComplete: 'one-time-code', inputMode: 'numeric', pattern: '[0-9]{6,8}', maxLength: 8 }} />
      </> : <Field full label={c.email} control="input" input={{ name: 'email', type: 'email', required: true,
        autoComplete: 'email', maxLength: 254, disabled: !!waiting, value: email, onChange: e => setEmail(e.currentTarget.value) }} />}
      <div className="full actions">
        <Button type="submit" loading={waiting === (sent ? 'verify' : 'send')} disabled={!!waiting || (sent ? verifyBlocked : sendBlocked)}>
          {sent ? m.verifyCode : retry ? m.resendAuthLink : m.sendCode}
        </Button>
        {sent && <>
          <Button kind="outline" loading={waiting === 'send'} disabled={!!waiting || sendBlocked} onClick={() => void run(null)}>{m.resendAuthLink}</Button>
          <Button kind="quiet" disabled={!!waiting} onClick={() => { setSent(false); setError(''); }}>{m.changeEmail}</Button>
        </>}
      </div>
      <p className="field-message is-error full" role="status">{error}</p>
      {sendBlocked && sendPause?.showTimer && <p className="field-message full">{m.otpResendIn(Math.ceil((sendPause.until - now) / 1000))}</p>}
      {verifyBlocked && verifyPause?.showTimer && <p className="field-message full">{m.otpVerifyIn(Math.ceil((verifyPause.until - now) / 1000))}</p>}
    </form>
    <p>
      {register ? m.alreadyHaveAccount : m.needAccount}{' '}
      <TextLink lang={lang} page={register ? 'login' : 'register'} search={forTransfer ? accountSearch('transfer') : ''}>{register ? m.signInLink : c.register}</TextLink>
    </p>
  </>;
}
