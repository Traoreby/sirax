import { Fragment, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { copy, url } from '../../content';
import { amountInputLength, approvedCorridors, emptyDraft, findTariff, markets, transferCountries, transferCurrencies,
  transferZone, updateDraft, validateTransfer } from '../../core/transfer';
import type { Corridor, Estimate, EstimateResult, TariffCorridor, TransferDraft, TransferErrors } from '../../core/transfer';
import type { PublicServices } from '../../core/services';
import { readDraft, saveDraft } from '../draftStorage';
import { fieldError, focusInvalid } from '../formFeedback';
import { interactionCopy } from '../interactionCopy';
import { secondaryCopy } from '../secondaryCopy';
import { Button, ButtonLink, countryName, Icon, MarketList, PageSection, TextLink } from './shared';
import { Field, Notice } from './fields';
import type { LocaleProps } from './types';

export function Transfers({ lang }: LocaleProps) {
  const c = copy[lang];
  const s = secondaryCopy[lang];
  return <PageSection label={c.international} title={c.transfers} intro={s.transferIntro}>
    <div className="secondary-layout">
      <div className="prose">
        <section><h2>{s.transferFlow}</h2><ol className="secondary-ordered">{c.transferSteps.map(step => <li key={step}>{step}</li>)}</ol></section>
        <section><h2>{s.beforeEstimate}</h2><p>{s.inputs}</p><p>{c.indicative}</p></section>
        <div className="actions">
          <ButtonLink lang={lang} page="simulator">{c.simulate}</ButtonLink>
          <TextLink lang={lang} page="request">{c.request}</TextLink>
        </div>
      </div>
      <aside className="panel secondary-panel">
        <h2>{s.availabilityTitle}</h2><p>{c.availability}</p><p>{c.authPending}</p>
        <TextLink lang={lang} page="corridors">{c.corridors}</TextLink>
      </aside>
    </div>
  </PageSection>;
}

type CorridorProps = LocaleProps & { records: readonly Corridor[] };

type TariffProps = CorridorProps & { tariffs: readonly TariffCorridor[] };

export function CorridorDirectory({ lang, records, tariffs }: TariffProps) {
  const c = copy[lang];
  const s = secondaryCopy[lang];
  const m = interactionCopy[lang];
  const published = approvedCorridors(records);
  const rateFormat = new Intl.NumberFormat(lang, { maximumSignificantDigits: 17 });
  const money = (value: number, currency: string) =>
    new Intl.NumberFormat(lang, { style: 'currency', currency, currencyDisplay: 'code' }).format(value);
  return <PageSection label={c.international} title={c.corridors} intro={s.tariffAvailability}>
    <div className="secondary-layout">
      <div className="prose">
        <section><div className="table-scroll" role="region" aria-label={s.officialTariffs} tabIndex={0}><table>
          <caption>{s.officialTariffs}</caption><thead><tr>
            <th scope="col">{m.tariffDirection}</th><th scope="col">{m.siraxCommission}</th>
          </tr></thead><tbody>{tariffs.map(tariff => <tr key={`${tariff.fromZone}-${tariff.toZone}`}>
            <th scope="row">{`${m.zones[tariff.fromZone]} → ${m.zones[tariff.toZone]}`}</th>
            <td>{formatTariffCommission(lang, tariff)}</td>
          </tr>)}</tbody>
        </table></div></section>
        <section><h2>{s.approved}</h2>
          {published.length ? <p>{s.approvedIntro}</p> : null}
          {published.length ? <div className="table-scroll" role="region" aria-label={s.approved} tabIndex={0}><table>
            <caption>{s.approvedCaption}</caption><thead><tr>
              {[c.from, c.to, c.rate, c.fee, c.commission].map(label => <th key={label} scope="col">{label}</th>)}
            </tr></thead><tbody>{published.map(({ from, to, send, receive, rate, fee, commission }) =>
              <tr key={[from, to, send, receive].join(':')}>
                <td>{markets[from][lang]}</td><td>{markets[to][lang]}</td>
                <td>1 {send} = {rateFormat.format(rate)} {receive}</td><td>{money(fee, send)}</td><td>{money(commission, send)}</td>
              </tr>
            )}</tbody></table></div> : <Notice tone="warning">{c.noCorridors}</Notice>}
        </section>
        <section><h2>{s.pricingTitle}</h2><p>{s.pricing}</p><ButtonLink lang={lang} page="simulator">{c.simulate}</ButtonLink></section>
      </div>
      <aside className="panel secondary-panel"><h2>{s.planned}</h2><p>{s.plannedIntro}</p><MarketList lang={lang} detailed /></aside>
    </div>
  </PageSection>;
}

function formatCommission(lang: LocaleProps['lang'], basisPoints: number) {
  return new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 2 }).format(basisPoints / 10_000);
}

function formatTariffCommission(lang: LocaleProps['lang'], { minBasisPoints, maxBasisPoints }: TariffCorridor) {
  const minimum = formatCommission(lang, minBasisPoints);
  return maxBasisPoints === undefined ? minimum : `${minimum} – ${formatCommission(lang, maxBasisPoints)}`;
}

function Quote({ lang, quote, draft }: LocaleProps & { quote: Estimate; draft: TransferDraft }) {
  const c = copy[lang];
  const m = interactionCopy[lang];
  const money = (amount: number, currency: string) =>
    new Intl.NumberFormat(lang, { style: 'currency', currency, currencyDisplay: 'code' }).format(amount);
  const rate = new Intl.NumberFormat(lang, { maximumSignificantDigits: 17 }).format(quote.rate);
  const commission = money(quote.commission, draft.send);
  const details = [
    [c.amountSent, money(quote.amount, draft.send)],
    [c.rate, '1 ' + draft.send + ' = ' + rate + ' ' + draft.receive],
    [m.siraxCommission, quote.commissionBasisPoints === undefined ? commission :
      `${commission} (${formatCommission(lang, quote.commissionBasisPoints)})`],
    ...(quote.fee === null ? [] : [[m.additionalFee, money(quote.fee, draft.send)]]),
    [c.total, money(quote.total, draft.send)],
    [c.received, money(quote.received, draft.receive)]
  ];
  return <dl className="quote-list">{details.map(([label, value]) =>
    <Fragment key={label}><dt>{label}</dt><dd>{value}</dd></Fragment>)}
  </dl>;
}

function makeCountryOptions(lang: LocaleProps['lang']) {
  return transferCountries.map(code => ({ code, label: countryName(lang, code) }))
    .sort((a, b) => a.label.localeCompare(b.label, lang))
    .map(({ code, label }) => <option key={code} value={code}>{label}</option>);
}

const countryOptions = { fr: makeCountryOptions('fr'), en: makeCountryOptions('en') };
const selectFields = ['from', 'to', 'send', 'receive'] as const;
type SimulatorResult = EstimateResult | { status: 'error' } | null;

export function Simulator({ lang, records, tariffs, services }: TariffProps & { services: PublicServices }) {
  const c = copy[lang];
  const m = interactionCopy[lang];
  const [draft, setDraft] = useState<TransferDraft>(emptyDraft);
  const [result, setResult] = useState<SimulatorResult>(null);
  const [errors, setErrors] = useState<TransferErrors>({});
  const [ready, setReady] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const request = useRef(0);
  const pending = useRef(false);
  const currencies = transferCurrencies(records, tariffs);

  useEffect(() => {
    setReady(true);
    const stored = readDraft();
    if (!stored) return;
    const supported = transferCurrencies(records, tariffs);
    setDraft({
      ...stored,
      send: supported.includes(stored.send) ? stored.send : '',
      receive: supported.includes(stored.receive) ? stored.receive : ''
    });
  }, [records, tariffs]);

  function changeField(field: keyof TransferDraft, value: string) {
    const updated = updateDraft(draft, field, value);
    request.current += 1;
    pending.current = false;
    setWaiting(false);
    setResult(null);
    setErrors(current => ({ ...current, [field]: undefined, ...(field === 'from' ? { send: undefined }
      : field === 'to' ? { receive: undefined } : field === 'send' ? { amount: undefined } : {}) }));
    setDraft(updated);
    saveDraft(updated);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    const { selection, errors } = validateTransfer(draft, currencies);
    setErrors(errors);
    if (!selection) {
      focusInvalid(event.currentTarget);
      return;
    }
    const current = ++request.current;
    pending.current = true;
    setWaiting(true);
    setResult(null);
    try {
      const answer = await services.getEstimate(selection);
      if (current === request.current) setResult(answer);
    } catch {
      if (current === request.current) setResult({ status: 'error' });
    } finally {
      if (current === request.current) {
        pending.current = false;
        setWaiting(false);
      }
    }
  }

  const currencyOptions = currencies.map(code => <option key={code} value={code}>{code}</option>);
  const fromZone = transferZone(draft.from);
  const toZone = transferZone(draft.to);
  const direction = fromZone && toZone && draft.from !== draft.to ? `${m.zones[fromZone]} → ${m.zones[toZone]}` : null;
  const tariff = direction ? findTariff(tariffs, draft.from, draft.to) : undefined;
  const commission = tariff ? formatTariffCommission(lang, tariff) : null;
  const resultText = result?.status === 'same-country' ? c.sameCountry :
    result?.status === 'unavailable' ? result.reason ? m.estimateUnavailable[result.reason] : c.unavailable :
    !result && tariff && !tariff.active ? m.estimateUnavailable['corridor-inactive'] :
    result?.status === 'error' ? c.serviceError : c.resultInitial;

  return <PageSection label={c.transfers} title={c.simulator} intro={c.indicative}><div className="split">
    <form id="simulator" className="panel form-grid" method="post" noValidate onSubmit={submit}>
      {!tariffs.some(item => item.active) && approvedCorridors(records).length === 0 ?
        <p className="notice is-warning full">{m.simulatorUnavailable}</p> : null}
      {selectFields.map(field => <Field key={field} label={c[field]} feedback={fieldError(lang, errors[field])} control="select"
        input={{ name: field, value: draft[field], onChange: event => changeField(field, event.currentTarget.value), required: true, children: <>
          <option value="">{c.select}</option>{field === 'from' || field === 'to' ? countryOptions[lang] : currencyOptions}
        </> }} />)}
      <Field full label={c.amount} feedback={fieldError(lang, errors.amount)} control="input"
        input={{ name: 'amount', inputMode: 'decimal', maxLength: amountInputLength, 'aria-describedby': 'simulator-amount-help',
          required: true, value: draft.amount, onChange: event => changeField('amount', event.currentTarget.value) }} />
      <p id="simulator-amount-help" className="field-message full">{m.amountHint}</p>
      <div className="full"><Button type="submit" disabled={!ready} loading={waiting}>{waiting ? m.calculating : c.calculate}</Button>
        <p role="status" data-form-status="" className="field-message is-error">
          {Object.values(errors).some(Boolean) ? m.invalidFields : ''}
        </p>
      </div>
    </form>
    <aside className="panel estimate"><span className="service-icon"><Icon name="swap" /></span><h2>{c.result}</h2>
      <div id="estimate-out" role="status" aria-busy={waiting}>
        {direction ? <dl className="quote-list">
          <dt>{m.tariffDirection}</dt><dd>{direction}</dd>
          {commission && result?.status !== 'available' ?
            <><dt>{m.siraxCommission}</dt><dd>{commission}</dd></> : null}
        </dl> : null}
        <div className={result ? 'estimate-result' : undefined} key={result?.status ?? 'initial'}>
          {result?.status === 'available' ? <Quote lang={lang} quote={result.quote} draft={draft} /> : <p>{resultText}</p>}
        </div>
      </div>
      <details className="faq">
        <summary>{m.calculateHeading} <Icon name="chevron" /></summary>
        <p>{m.commissionFormula}</p><p>{m.receiveFormula}</p><p>{m.totalFormula}</p><p>{m.rounding}</p>
      </details>
      <a className="button outline" data-transfer-link="" href={url(lang, 'login')}>{c.request} <Icon name="arrow" /></a>
      <div><TextLink lang={lang} page="request">{m.prepare}</TextLink></div>
    </aside>
  </div></PageSection>;
}

