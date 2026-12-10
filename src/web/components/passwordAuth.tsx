import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { copy } from '../../content';
import { normalizeFullName } from '../../core/accountProfile';
import { validateNewPassword } from '../../core/password';
import type { AccountServices, TotpFactor } from '../../core/services';
import { accountSearch } from '../accountFlow';
import type { AccountFlow } from '../accountFlow';
import { companySearch } from '../companyRoute';
import { authRedirectTo } from '../authCallback';
import { authCopy } from '../authCopy';
import { interactionCopy } from '../interactionCopy';
import { AccountError } from '../serviceErrors';
import { TotpVerification } from './accountSecurity';
import { Field, Notice } from './fields';
import { Button, Icon, TextLink } from './shared';
import type { LocaleProps } from './types';

export type PasswordMode = 'login' | 'register' | 'forgot' | 'resend' | 'reset';

export function PasswordAuth({ lang, account, mode, onVerified, flow = 'wallet', companySymbol }: LocaleProps & {
  account: AccountServices; mode: PasswordMode; onVerified: () => void; flow?: AccountFlow; companySymbol?: string;
}) {
  const c = copy[lang];
  const m = interactionCopy[lang];
  const a = authCopy[lang];
  const newPassword = mode === 'register' || mode === 'reset';
  const passwordField = newPassword || mode === 'login';
  const search = flow === 'wallet' ? '' : accountSearch(flow) +
    (flow === 'company' || flow === 'simulationCompany' ? companySearch(companySymbol) : '');
  const hintId = useId();
  const passwordId = useId();
  const confirmationId = useId();
  const inFlight = useRef(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmationVisible, setConfirmationVisible] = useState(false);
  const [pendingAction, setPendingAction] = useState<'form' | 'resend' | null>(null);
  const waiting = pendingAction !== null;
  const [error, setError] = useState('');
  const [nameError, setNameError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [unconfirmedEmail, setUnconfirmedEmail] = useState('');
  const [fieldError, setFieldError] = useState<ReturnType<typeof validateNewPassword> | 'required'>(null);
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState<{ until: number; known: boolean } | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [factors, setFactors] = useState<TotpFactor[]>([]);
  const [checkingFactor, setCheckingFactor] = useState(!!account.security && (mode === 'login' || mode === 'reset'));

  useEffect(() => {
    const security = account.security;
    if (!security || (mode !== 'login' && mode !== 'reset')) return;
    let active = true;
    security.pending().then(result => { if (active) setFactors(result); })
      .catch(() => { if (active) setError(c.serviceError); })
      .finally(() => { if (active) setCheckingFactor(false); });
    return () => { active = false; };
  }, [account, c.serviceError, mode]);

  useEffect(() => {
    if (!retry) return;
    function tick() {
      const remaining = Math.ceil(((retry?.until ?? 0) - Date.now()) / 1000);
      setSeconds(Math.max(0, remaining));
      if (remaining <= 0) setRetry(null);
    }
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [retry]);

  async function runAuth(action: 'form' | 'resend', request: () => Promise<void>, onFailure: (failure: unknown) => void) {
    inFlight.current = true;
    setPendingAction(action);
    try {
      await request();
    } catch (failure) {
      if (failure instanceof AccountError && failure.status === 429) {
        setRetry({ until: Date.now() + (failure.retryAfterMs ?? 10_000), known: failure.retryAfterMs !== undefined });
        setError(a.rateLimited);
      } else onFailure(failure);
    } finally {
      inFlight.current = false;
      setPendingAction(null);
    }
  }

  async function resendAfterLogin() {
    if (!unconfirmedEmail || inFlight.current || (retry && retry.until > Date.now())) return;
    setError('');
    await runAuth('resend', async () => {
      await account.resendConfirmation(unconfirmedEmail, authRedirectTo(lang, true));
      setUnconfirmedEmail('');
      setNotice(a.resendAccepted);
    }, () => setError(a.resendFailed));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || (retry && retry.until > Date.now())) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const fullName = normalizeFullName(String(fields.get('fullName') ?? '')) ?? '';
    const email = String(fields.get('email') ?? '').trim();
    const password = String(fields.get('password') ?? '');
    const emailInput = form.elements.namedItem('email') as HTMLInputElement | null;
    const invalidEmail = emailInput ? !email ? m.required : emailInput.validity.typeMismatch ? m.emailInvalid : '' : '';
    const problem = newPassword ? validateNewPassword(password, String(fields.get('confirmation') ?? ''))
      : mode === 'login' && !password ? 'required' : null;
    const invalidName = mode === 'register' && !fullName;
    setNameError(invalidName ? a.nameInvalid : '');
    setEmailError(invalidEmail);
    setFieldError(problem);
    setError('');
    setNotice('');
    setUnconfirmedEmail('');
    if (invalidName) {
      (form.elements.namedItem('fullName') as HTMLInputElement | null)?.focus();
      return;
    }
    if (invalidEmail) {
      emailInput?.focus();
      return;
    }
    if (problem) {
      const name = problem === 'passwordMismatch' ? 'confirmation' : 'password';
      const invalid = form.elements.namedItem(name);
      if (invalid instanceof HTMLInputElement) invalid.focus();
      return;
    }
    await runAuth('form', async () => {
      switch (mode) {
        case 'login':
          await account.signInWithPassword(email, password);
          if (account.security) {
            const required = await account.security.pending();
            setFactors(required);
            if (required.length) break;
          }
          onVerified();
          break;
        case 'register':
          if (await account.registerWithPassword(email, password, authRedirectTo(lang, true), fullName)) onVerified();
          else setNotice(a.signupRequested);
          break;
        case 'forgot':
          await account.sendPasswordReset(email, authRedirectTo(lang, false));
          setNotice(a.recoveryRequested);
          break;
        case 'resend':
          await account.resendConfirmation(email, authRedirectTo(lang, true));
          setNotice(a.confirmationRequested);
          break;
        case 'reset':
          await account.resetPassword(password);
          onVerified();
          break;
      }
      if (passwordField) {
        form.reset();
        setPasswordVisible(false);
        setConfirmationVisible(false);
      }
    }, failure => {
      if (!(failure instanceof AccountError)) setError(c.serviceError);
      else if (failure.code === 'weak_password') setError(a.weakPassword);
      else if (failure.code === 'same_password') setError(a.samePassword);
      else if (mode === 'reset' && (failure.status === 401 || failure.code === 'session_not_found')) setError(a.expiredRecovery);
      else if (mode === 'login' && failure.code === 'email_not_confirmed') setUnconfirmedEmail(email);
      else if (mode === 'login' && (failure.code === 'invalid_credentials' || failure.status === 401)) setError(a.invalidCredentials);
      else setError(c.serviceError);
    });
  }

  const label = { login: m.signInLink, register: c.register, forgot: a.sendReset, resend: a.resend, reset: a.savePassword }[mode];
  function visibilityButton(id: string, visible: boolean, toggle: () => void, action: string) {
    return <button className="password-eye" type="button" aria-controls={id} aria-label={action}
      title={action} disabled={waiting} onClick={toggle}><Icon name={visible ? 'eyeOff' : 'eye'} /></button>;
  }
  if (checkingFactor) return <p role="status">{lang === 'fr' ? 'Vérification de la session…' : 'Checking your session…'}</p>;
  if (account.security && factors.length) return <TotpVerification lang={lang} service={account.security} factors={factors}
    onVerified={() => mode === 'reset' ? setFactors([]) : onVerified()}
    onCancel={async () => {
      await account.signOut();
      if (mode === 'reset') window.location.assign(window.location.pathname + search);
      else setFactors([]);
    }} />;
  return <>
    {mode === 'register' && <p>{m.oneAccountPerEmail}</p>}
    {mode === 'forgot' && <p>{a.forgotIntro}</p>}
    {mode === 'resend' && <p>{a.resendIntro}</p>}
    <form className="form-grid auth-form" method="post" noValidate onSubmit={submit}>
      {mode === 'register' && <Field full label={a.fullName} control="input"
        feedback={nameError ? { tone: 'error', text: nameError } : undefined}
        input={{ name: 'fullName', autoComplete: 'name', required: true, disabled: waiting, onChange: () => setNameError('') }} />}
      {mode !== 'reset' && <Field full label={c.email} control="input"
        feedback={emailError ? { tone: 'error', text: emailError } : undefined} input={{
        name: 'email', type: 'email', required: true, autoComplete: mode === 'login' ? 'username' : 'email',
        maxLength: 254, disabled: waiting, onChange: () => {
          setEmailError('');
          if (mode === 'login') { setUnconfirmedEmail(''); setError(''); setNotice(''); }
        }
      }} />}
      {passwordField && <>
        <Field full label={mode === 'reset' ? a.newPassword : a.password} control="input"
          trailing={visibilityButton(passwordId, passwordVisible, () => setPasswordVisible(!passwordVisible),
            passwordVisible ? a.hidePassword : a.showPassword)}
          feedback={fieldError && fieldError !== 'passwordMismatch' ?
            { tone: 'error', text: fieldError === 'required' ? m.required : a[fieldError] } : undefined}
          input={{ id: passwordId, name: 'password', type: passwordVisible ? 'text' : 'password', required: true, disabled: waiting,
            autoComplete: newPassword ? 'new-password' : 'current-password', 'aria-describedby': newPassword ? hintId : undefined,
            onChange: () => setFieldError(null), spellCheck: false, autoCapitalize: 'none' }} />
        {newPassword && <Field full label={a.confirmPassword} control="input"
          trailing={visibilityButton(confirmationId, confirmationVisible, () => setConfirmationVisible(!confirmationVisible),
            confirmationVisible ? a.hideConfirmation : a.showConfirmation)}
          feedback={fieldError === 'passwordMismatch' ? { tone: 'error', text: a.passwordMismatch } : undefined}
          input={{ id: confirmationId, name: 'confirmation', type: confirmationVisible ? 'text' : 'password', required: true, disabled: waiting,
            autoComplete: 'new-password', onChange: () => setFieldError(null), spellCheck: false, autoCapitalize: 'none' }} />}
        {newPassword && <p className="field-message full" id={hintId}>{a.passwordTooShort}</p>}
      </>}
      <div className="full actions">
        <Button type="submit" loading={pendingAction === 'form'} disabled={waiting || !!retry}>{label}</Button>
      </div>
      <div className="full auth-form-status" role="status">
        {notice && <Notice tone="success">{notice}</Notice>}
        {unconfirmedEmail && <p className="field-message">{a.unconfirmed}</p>}
        {error && <p className="field-message is-error">{error}</p>}
        {!!retry?.known && seconds > 0 && <p className="field-message">{a.retryIn(seconds)}</p>}
      </div>
      {unconfirmedEmail && <div className="full">
        <Button kind="quiet" icon={false} loading={pendingAction === 'resend'} disabled={waiting || !!retry}
          onClick={() => void resendAfterLogin()}>{a.resend}</Button>
      </div>}
    </form>
    <div className="auth-links">
    {mode === 'login' && <p><TextLink lang={lang} page="login" search={search ? search + '&mode=forgot' : '?mode=forgot'}>{a.forgot}</TextLink></p>}
    {(mode === 'register' || mode === 'login') && <p>
      {mode === 'register' ? m.alreadyHaveAccount : m.needAccount}{' '}
      <TextLink lang={lang} page={mode === 'register' ? 'login' : 'register'} search={search}>
        {mode === 'register' ? m.signInLink : c.register}
      </TextLink>
    </p>}
    {mode === 'register' && <p>
      <TextLink lang={lang} page="register" search={search ? search + '&mode=resend' : '?mode=resend'}>{a.resend}</TextLink>
    </p>}
    {mode === 'reset' && error === a.expiredRecovery && <p>
      <TextLink lang={lang} page="login" search={search ? search + '&mode=forgot' : '?mode=forgot'}>{a.sendReset}</TextLink>
    </p>}
    {(mode === 'forgot' || mode === 'resend') && <p>
      <TextLink lang={lang} page="login" search={search}>{m.signInLink}</TextLink>
    </p>}
    </div>
  </>;
}
