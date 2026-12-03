import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { copy, url } from '../../content';
import { corridors, tariffCorridors } from '../../config/corridors';
import { isRequestPurpose, requestPurposes, transferCurrencies, validateTransfer } from '../../core/transfer';
import type { RequestPurpose, TransferDraft } from '../../core/transfer';
import { readDraft, readPurpose, savePurpose } from '../draftStorage';
import { fieldError, focusInvalid } from '../formFeedback';
import { interactionCopy } from '../interactionCopy';
import { Checkbox, Field, Notice } from './fields';
import { Button, ButtonLink, countryName, PageSection, TextLink } from './shared';
import type { LocaleProps } from './types';

const currencies = transferCurrencies(corridors, tariffCorridors);

export function Account({ lang, page }: LocaleProps & { page: 'request' | 'login' | 'register' }) {
  const c = copy[lang];
  const m = interactionCopy[lang];
  const [draft, setDraft] = useState<TransferDraft | null>(null);
  const [purpose, setPurpose] = useState<RequestPurpose | ''>('');
  const [ready, setReady] = useState(false);
  const [errors, setErrors] = useState<{ purpose?: 'required'; confirmed?: 'confirmError' }>({});
  const [storageError, setStorageError] = useState(false);
  const leaving = useRef(false);
  useEffect(() => {
    const restored = readDraft();
    setDraft(restored);
    setPurpose(readPurpose(restored));
    setReady(true);
  }, []);

  const isRequest = page === 'request';
  const alternate = page === 'login' ? 'register' : 'login';
  const selection = draft ? validateTransfer(draft, currencies).selection : null;
  const usable = selection && selection.from !== selection.to;
  const pair = draft?.from && draft.to ? countryName(lang, draft.from) + ' → ' + countryName(lang, draft.to) : '';
  const amount = selection ? new Intl.NumberFormat(lang, { style: 'currency', currency: selection.send, currencyDisplay: 'code' }).format(selection.amount) : '';

  function submit(event: FormEvent<HTMLFormElement>) {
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
    leaving.current = true;
    window.location.assign(url(lang, 'login'));
  }

  return <PageSection label={c.transfers} title={c[page]} intro={isRequest ? m.prepareIntro : c.authPending}>
    <div className="panel prose" id="transfer-draft">
      <h2>{m.draftTitle}</h2>
      {draft && Object.values(draft).some(Boolean) ? <>
        <Notice tone="warning">{purpose && usable && !isRequest ? m.draftPrepared : c.draftSaved}</Notice>
        {pair ? <p>{pair}{amount ? ' · ' + amount : ''}</p> : null}
        {draft.send && draft.receive ? <p>{c.send} {draft.send} · {c.receive} {draft.receive}</p> : null}
        {purpose && usable && !isRequest ? <p>{m.purpose} · {m.purposes[purpose]}</p> : null}
      </> : null}
      {ready && !usable ? <p>{m.missingDraft}</p> : null}
      {isRequest && usable ? <form id="transfer-request-form" className="form-grid" method="post" noValidate onSubmit={submit}>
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
        <div className="full"><Button type="submit">{m.continueLogin}</Button>
          <p role="status" data-form-status="" className="field-message is-error">
            {storageError ? m.draftStorageError : Object.values(errors).some(Boolean) ? m.invalidFields : ''}
          </p>
        </div>
      </form> : null}
      <div className="actions">
        {isRequest ? null : <>
          <ButtonLink lang={lang} page={alternate} kind="outline">{c[alternate]}</ButtonLink>
          <TextLink lang={lang} page="request">{m.prepare}</TextLink>
        </>}
        <TextLink lang={lang} page="simulator">{c.backSimulator}</TextLink>
      </div>
    </div>
  </PageSection>;
}
