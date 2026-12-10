import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { copy, url } from '../../content';
import { corridors, tariffCorridors } from '../../config/corridors';
import { isRequestPurpose, requestPurposes, transferCurrencies, validateTransfer } from '../../core/transfer';
import type { RequestPurpose, TransferDraft } from '../../core/transfer';
import type { AccountServices, TransferReceipt } from '../../core/services';
import { accountPath, restoreAccountFlow } from '../accountFlow';
import type { AccountFlow } from '../accountFlow';
import { companySearch, companyUrl, consumeSonatelAnchor, restoreCompanySymbol } from '../companyRoute';
import { readAuthCallbackError } from '../authCallback';
import { authCopy } from '../authCopy';
import { readDraft, readPurpose, savePurpose, transferSubmissionId } from '../draftStorage';
import { fieldError, focusInvalid } from '../formFeedback';
import { interactionCopy } from '../interactionCopy';
import { PublicServiceError } from '../serviceErrors';
import { PasswordAuth } from './passwordAuth';
import type { PasswordMode } from './passwordAuth';
import { Checkbox, Field, Notice } from './fields';
import { Button, ButtonLink, countryName, PageSection, TextLink } from './shared';
import type { LocaleProps } from './types';

const currencies = transferCurrencies(corridors, tariffCorridors);

function accountDestination(lang: LocaleProps['lang'], flow: AccountFlow, symbol?: string) {
  if (flow === 'simulationCompany') return symbol
    ? url(lang, flow) + companySearch(symbol).replace(/^&/, '?') : url(lang, 'simulation');
  return flow === 'company' ? companyUrl(lang, symbol, symbol === 'SNTS' ? consumeSonatelAnchor() : '')
    : url(lang, flow === 'transfer' ? 'request' : flow);
}

export function Account({ lang, page, account }: LocaleProps & { page: 'request' | 'login' | 'register'; account?: AccountServices }) {
  const c = copy[lang];
  const m = interactionCopy[lang];
  const a = authCopy[lang];
  const isRequest = page === 'request';
  const [flow, setFlow] = useState<AccountFlow>(isRequest ? 'transfer' : 'wallet');
  const [companySymbol, setCompanySymbol] = useState<string>();
  const forTransfer = flow === 'transfer';
  const [draft, setDraft] = useState<TransferDraft | null>(null);
  const [purpose, setPurpose] = useState<RequestPurpose | ''>('');
  const [ready, setReady] = useState(false);
  const [errors, setErrors] = useState<{ purpose?: 'required'; confirmed?: 'confirmError' }>({});
  const [storageError, setStorageError] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [authError, setAuthError] = useState(false);
  const [callbackError, setCallbackError] = useState<ReturnType<typeof readAuthCallbackError>>(null);
  const [authMode, setAuthMode] = useState<PasswordMode>(page === 'register' ? 'register' : 'login');
  const [waiting, setWaiting] = useState(false);
  const [submissionError, setSubmissionError] = useState('');
  const [reference, setReference] = useState('');
  const [receipt, setReceipt] = useState<TransferReceipt | null>(null);
  const attempt = useRef<{ key: string; id: string } | null>(null);
  const leaving = useRef(false);
  useEffect(() => {
    const initialFlow = isRequest ? 'transfer' : restoreAccountFlow();
    const symbol = initialFlow === 'company' || initialFlow === 'simulationCompany'
      ? restoreCompanySymbol(window.location.search) : undefined;
    const transfer = initialFlow === 'transfer';
    setFlow(initialFlow);
    setCompanySymbol(symbol);
    const restored = transfer ? readDraft() : null;
    setDraft(restored);
    setPurpose(readPurpose(restored));
    if (!account) { setReady(true); return; }
    const failure = isRequest ? null : readAuthCallbackError(window.location.href);
    if (failure) {
      setCallbackError(failure);
      window.history.replaceState(window.history.state, '', failure.cleanPath);
    }
    const mode = new URLSearchParams(window.location.search).get('mode');
    let requestedMode: PasswordMode = page === 'register' ? 'register' : 'login';
    if (requestedMode === 'register' && (failure || mode === 'resend')) requestedMode = 'resend';
    if (requestedMode === 'login' && (failure || mode === 'forgot')) requestedMode = 'forgot';
    let active = true;
    async function initialize(services: AccountServices) {
      // A recovery link already establishes a session. Show its form before normal account routing.
      if (!isRequest && !failure && await services.recoveryPending()) {
        if (active) setAuthMode('reset');
        return;
      }
      const value = await services.signedIn();
      if (!active) return;
      if (!isRequest && (requestedMode === 'forgot' || requestedMode === 'resend')) setAuthMode(requestedMode);
      else if (value && !isRequest && !transfer) window.location.replace(accountDestination(lang, initialFlow, symbol));
      else setSignedIn(value);
    }
    initialize(account)
      .catch(() => { if (active) setAuthError(true); })
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, [account, isRequest, lang, page]);

  const alternate = page === 'login' ? 'register' : 'login';
  const selection = draft ? validateTransfer(draft, currencies).selection : null;
  const usable = selection && selection.from !== selection.to;
  const pair = draft?.from && draft.to ? countryName(lang, draft.from) + ' → ' + countryName(lang, draft.to) : '';
  const amount = selection ? new Intl.NumberFormat(lang, { style: 'currency', currency: selection.send, currencyDisplay: 'code' }).format(selection.amount) : '';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!usable || !draft || leaving.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const selected = fields.get('purpose');
    const confirmed = fields.get('confirmed') === 'on';
    const validPurpose = isRequestPurpose(selected);
    setErrors({ purpose: validPurpose ? undefined : 'required', confirmed: confirmed ? undefined : 'confirmError' });
    if (!validPurpose || !confirmed) {
      focusInvalid(form);
      return;
    }
    if (!savePurpose(draft, selected)) {
      setStorageError(true);
      return;
    }
    setPurpose(selected);
    leaving.current = true;
    if (!account || !signedIn) {
      window.location.assign(accountPath(lang, 'login', 'transfer'));
      return;
    }
    setWaiting(true);
    setSubmissionError('');
    try {
      const payload = { from: selection.from, to: selection.to, send: selection.send, receive: selection.receive,
        amount: draft.amount.trim().replace(',', '.'), purpose: selected };
      const key = JSON.stringify(payload);
      if (attempt.current?.key !== key) attempt.current = { key, id: transferSubmissionId(draft, selected, lang) };
      const id = await account.submitTransfer(payload, lang, attempt.current.id);
      setReference(id);
    } catch (error) {
      if (error instanceof PublicServiceError && error.status === 401) setSignedIn(false);
      setSubmissionError(error instanceof PublicServiceError && error.status === 429 ? m.rateLimited : c.serviceError);
    } finally {
      leaving.current = false;
      setWaiting(false);
    }
  }

  async function refreshReceipt() {
    if (!account || !reference || leaving.current) return;
    leaving.current = true;
    setWaiting(true);
    setSubmissionError('');
    try { setReceipt(await account.readTransfer(reference)); }
    catch { setSubmissionError(c.serviceError); }
    finally { leaving.current = false; setWaiting(false); }
  }

  const intro = isRequest ? ready && account ? m.manualReview : m.prepareIntro : forTransfer ? m.emailSignIn : m.walletSignIn;
  const authTitle = authMode === 'reset' ? a.resetTitle : authMode === 'forgot' ? a.forgotTitle : authMode === 'resend' ? a.resend : c[page];
  const formTitle = !isRequest && authMode !== 'login' && authMode !== 'register';
  const content = <div className={isRequest ? 'panel prose' : 'auth-content'} id="account">
      {!isRequest && <div className="auth-heading">
        <p className="eyebrow">{forTransfer ? 'SIRAX' : c.brand}</p>
        <h1 id="auth-title">{authTitle}</h1>
        {!formTitle && <p>{intro}</p>}
      </div>}
      {forTransfer && <h2 id="transfer-draft">{m.draftTitle}</h2>}
      {draft && Object.values(draft).some(Boolean) ? <>
        <Notice tone="warning">{purpose && usable && !isRequest ? m.draftPrepared : c.draftSaved}</Notice>
        {pair ? <p>{pair}{amount ? ' · ' + amount : ''}</p> : null}
        {draft.send && draft.receive ? <p>{c.send} {draft.send} · {c.receive} {draft.receive}</p> : null}
        {purpose && usable && !isRequest ? <p>{m.purpose} · {m.purposes[purpose]}</p> : null}
      </> : null}
      {forTransfer && ready && !usable ? <p>{m.missingDraft}</p> : null}
      {ready && authError ? <Notice tone="warning">{c.serviceError}</Notice> : null}
      {ready && callbackError ? <Notice tone="warning">{m[callbackError.reason]}</Notice> : null}
      {ready && account && !isRequest && !signedIn && !authError ? <PasswordAuth key={authMode} lang={lang} account={account}
        mode={authMode} flow={flow} companySymbol={companySymbol}
        onVerified={() => window.location.assign(accountDestination(lang, flow, companySymbol))} /> : null}
      {ready && account && signedIn && !isRequest ? <div className="actions">
        <Notice tone="success">{m.signedIn}</Notice>
        {forTransfer ? <ButtonLink lang={lang} page="request">{m.prepare}</ButtonLink> : <ButtonLink lang={lang} page="wallet">{c.wallet}</ButtonLink>}
        <Button kind="quiet" onClick={async () => {
          try { await account.signOut(); setSignedIn(false); } catch { setAuthError(true); }
        }}>{m.signOut}</Button>
      </div> : null}
      {reference ? <div>
        <Notice tone="success">{m.requestRecorded} {reference}</Notice>
        <p>{m.manualReview}</p>
        {receipt ? <p>{m.requestStatus[receipt.status]}{receipt.notification ? ' · ' + m.notificationStatus[receipt.notification] : ''}</p> : null}
        <Button kind="outline" loading={waiting} onClick={refreshReceipt}>{m.refreshStatus}</Button>
        <p role="status" className="field-message is-error">{submissionError}</p>
      </div> : null}
      {ready && isRequest && usable && !reference ? <form id="transfer-request-form" className="form-grid" method="post" noValidate onSubmit={submit}>
        <Field full label={m.purpose} feedback={fieldError(lang, errors.purpose)} control="select"
          input={{ name: 'purpose', value: purpose, required: true, onChange: event => {
            const value = event.currentTarget.value;
            setPurpose(isRequestPurpose(value) ? value : '');
            setErrors(current => ({ ...current, purpose: undefined }));
          }, children: <>
            <option value="">{c.select}</option>
            {requestPurposes.map(option => <option key={option} value={option}>{m.purposes[option]}</option>)}
          </> }} />
        <div className="full"><Checkbox label={m.confirmDraft} name="confirmed" required
          feedback={fieldError(lang, errors.confirmed)} onChange={() => setErrors(current => ({ ...current, confirmed: undefined }))} /></div>
        <div className="full"><Button type="submit" loading={waiting}>{signedIn ? m.submitTransfer : m.continueLogin}</Button>
          <p role="status" data-form-status="" className="field-message is-error">
            {storageError ? m.draftStorageError : Object.values(errors).some(Boolean) ? m.invalidFields : submissionError}
          </p>
        </div>
      </form> : null}
      <div className="actions">
        {isRequest || (ready && account) ? null : <>
          <ButtonLink lang={lang} page={alternate} kind="outline">{c[alternate]}</ButtonLink>
        </>}
        {forTransfer && <TextLink lang={lang} page="simulator">{c.backSimulator}</TextLink>}
      </div>
    </div>;
  if (isRequest) return <PageSection label="SIRAX" title={c.request} intro={intro}>{content}</PageSection>;
  return <section className="auth-stage" aria-labelledby="auth-title"><div className="wrap auth-layout">
    <div className="auth-brand-panel" aria-hidden="true">
      <div className="auth-orbit" />
      <div className="auth-brand-copy"><span>SIRAX</span><p>{c.signature}</p></div>
    </div>
    {content}
  </div></section>;
}
