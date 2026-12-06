import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { copy } from '../../content';
import { approvedContactLinks } from '../../config/contactChannels';
import { inquiryLimits, validateInquiry } from '../../core/inquiry';
import type { InquiryErrors } from '../../core/inquiry';
import type { PublicServices } from '../../core/services';
import { fieldError, focusInvalid } from '../formFeedback';
import { interactionCopy } from '../interactionCopy';
import { Button, Icon, PageSection, TextLink } from './shared';
import { Field } from './fields';
import type { MessageTone } from './fields';
import type { LocaleProps } from './types';

type InquiryProps = LocaleProps & { consult: boolean; services: Pick<PublicServices, 'inquiryAvailable' | 'submitInquiry'> };

export function InquiryFields({ lang, consult, services }: InquiryProps) {
  const c = copy[lang];
  const m = interactionCopy[lang];
  const [enabled, setEnabled] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [errors, setErrors] = useState<InquiryErrors>({});
  const [status, setStatus] = useState<{ tone: MessageTone; message: string } | null>(null);
  const inFlight = useRef(false);
  const attempt = useRef<{ key: string; id: string } | null>(null);
  useEffect(() => { setEnabled(true); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const text = (key: string) => String(fields.get(key) ?? '');
    const { inquiry, errors } = validateInquiry(consult ? 'consultation' : 'contact', {
      name: text('name'), email: text('email'), message: text('message'), subject: text('subject')
    });
    setErrors(errors);
    if (!inquiry) {
      setStatus({ tone: 'error', message: m.invalidFields });
      focusInvalid(form);
      return;
    }
    if (!services.inquiryAvailable) {
      setStatus({ tone: 'warning', message: m.notSent });
      return;
    }
    inFlight.current = true;
    setWaiting(true);
    setStatus(null);
    try {
      const key = JSON.stringify(inquiry);
      if (attempt.current?.key !== key) attempt.current = { key, id: crypto.randomUUID() };
      const result = await services.submitInquiry(inquiry, lang, attempt.current.id);
      if (result.status === 'sent') {
        attempt.current = null;
        form.reset();
        setStatus({ tone: 'success', message: m.requestRecorded + ' ' + result.id });
      } else if (result.status === 'rate_limited') {
        setStatus({ tone: 'warning', message: m.rateLimited });
      } else {
        setStatus({ tone: 'warning', message: m.notSent });
      }
    } catch {
      setStatus({ tone: 'error', message: c.serviceError });
    } finally {
      inFlight.current = false;
      setWaiting(false);
    }
  }

  return <form id="contact-form" className="panel form-grid" method="post" noValidate data-public-form="" aria-describedby="form-hint" aria-busy={waiting}
      onSubmit={submit} onInput={event => {
        setStatus(null);
        if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
          const field = event.target.name as keyof InquiryErrors;
          setErrors(current => current[field] ? { ...current, [field]: undefined } : current);
        }
      }}>
      <div id="form-hint" className="full">
        {enabled && !services.inquiryAvailable ? <p className="notice">{c.formPreview}</p> : null}
        <TextLink lang={lang} page="privacy">{c.privacy}</TextLink>
      </div>
      <Field label={c.name} feedback={fieldError(lang, errors.name)} control="input"
        input={{ id: 'inquiry-name', name: enabled ? 'name' : undefined, autoComplete: 'name', required: true, disabled: waiting, maxLength: inquiryLimits.name }} />
      <Field label={c.email} feedback={fieldError(lang, errors.email)} control="input"
        input={{ id: 'inquiry-email', name: enabled ? 'email' : undefined, type: 'email', autoComplete: 'email', required: true, disabled: waiting, maxLength: inquiryLimits.email }} />
      {consult ? null : <Field full label={c.subject} feedback={fieldError(lang, errors.subject)} control="input"
        input={{ id: 'inquiry-subject', name: enabled ? 'subject' : undefined, required: true, disabled: waiting, maxLength: inquiryLimits.subject }} />}
      <Field full label={consult ? c.objectives : c.message} control="textarea"
        feedback={fieldError(lang, errors.message)}
        input={{ id: 'inquiry-message', name: enabled ? 'message' : undefined, required: true, disabled: waiting, maxLength: inquiryLimits.message, rows: 5 }} />
      <div className="full"><Button type="submit" disabled={!enabled} loading={waiting}>{waiting ? m.sending : c.sendForm}</Button>
        <p role="status" data-form-status="" className={status ? 'field-message is-' + status.tone : undefined}>{status?.message}</p>
      </div>
    </form>;
}

export function InquiryForm({ lang, consult, services }: InquiryProps) {
  const c = copy[lang];
  const m = interactionCopy[lang];
  const channels = approvedContactLinks();
  return <PageSection label={c.contact} title={consult ? c.consult : c.contactGeneral} intro={consult ? c.consultText : undefined}><div className="split">
    <div id="public-inquiry"><InquiryFields lang={lang} consult={consult} services={services} /></div>
    <aside className="panel" id="coordonnees"><span className="service-icon"><Icon name="phone" /></span><h2>{c.contactsTitle}</h2>
      <p>{channels.phone ? <a className="text-link" href={channels.phone.href}>{c.phone} · {channels.phone.number}</a> : m.phonePending}</p>
      <p>{channels.whatsapp ? <a className="text-link" href={channels.whatsapp.href}>{m.whatsappAction}</a> : m.whatsappPending}</p>
      <TextLink lang={lang} page={consult ? 'contact' : 'consult'}>{consult ? c.contactGeneral : c.consultAction}</TextLink>
    </aside>
  </div></PageSection>;
}
