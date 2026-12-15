import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { copy } from '../../content';
import type { AccountServices } from '../../core/services';
import { walletAmount } from '../../core/wallet';
import type { WalletServices, WalletSnapshot } from '../../core/wallet';
import { accountPath } from '../accountFlow';
import { PublicServiceError } from '../serviceErrors';
import { Button } from './shared';
import { Field, Notice } from './fields';
import { PortfolioDashboard } from './portfolioDashboard';
import type { LocaleProps } from './types';

const messages = {
  fr: {
    loading: 'Vérification de la session et chargement du portefeuille…', retry: 'Réessayer',
    empty: 'Créez votre portefeuille avec un capital initial d’au moins 100 000 XOF. Ce capital ne pourra plus être modifié.',
    create: 'Créer mon portefeuille', deposit: 'Ajouter un apport virtuel', amount: 'Montant entier en XOF',
    invalidInitial: 'Saisissez un montant entier d’au moins 100 000 XOF.', invalidDeposit: 'Saisissez un montant entier supérieur à zéro.',
    cashMovements: 'Mouvements d’espèces', kind: 'Opération', date: 'Date et heure de l’opération (UTC)', reference: 'Référence',
    before: 'Solde avant', after: 'Solde après', initialEntry: 'Création du portefeuille', depositEntry: 'Apport virtuel',
    more: 'Voir les opérations précédentes', saved: 'Opération enregistrée.',
    conflict: 'Cette opération est en conflit avec un enregistrement existant. Actualisez votre portefeuille.'
  },
  en: {
    loading: 'Checking your session and loading your portfolio…', retry: 'Try again',
    empty: 'Create your portfolio with at least XOF 100,000 in initial capital. This amount cannot be changed later.',
    create: 'Create my portfolio', deposit: 'Add virtual funds', amount: 'Whole amount in XOF',
    invalidInitial: 'Enter a whole amount of at least XOF 100,000.', invalidDeposit: 'Enter a whole amount greater than zero.',
    cashMovements: 'Cash movements', kind: 'Operation', date: 'Transaction date and time (UTC)', reference: 'Reference',
    before: 'Balance before', after: 'Balance after', initialEntry: 'Portfolio created', depositEntry: 'Virtual contribution',
    more: 'Show earlier operations', saved: 'Operation saved.',
    conflict: 'This operation conflicts with an existing record. Refresh your portfolio.'
  }
};

type Attempt = { key: string; id: string };
const attemptKey = 'sirax.wallet-funding';

function readAttempt(): Attempt | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(attemptKey) ?? 'null');
    if (value && typeof value === 'object' && 'key' in value && 'id' in value &&
        typeof value.key === 'string' && typeof value.id === 'string' && /^[\da-f-]{36}$/i.test(value.id)) {
      return { key: value.key, id: value.id };
    }
  } catch { /* Session storage may be unavailable. */ }
  return null;
}

function storeAttempt(attempt: Attempt | null) {
  try {
    if (attempt) sessionStorage.setItem(attemptKey, JSON.stringify(attempt));
    else sessionStorage.removeItem(attemptKey);
  } catch { /* The in-memory attempt remains available until navigation. */ }
}

export function Portfolio({ lang, account, wallet, simulation }: LocaleProps & {
  account?: AccountServices; wallet?: WalletServices; simulation?: import('../simulationServices').SimulationServices;
}) {
  const m = messages[lang];
  const c = copy[lang];
  const [snapshot, setSnapshot] = useState<WalletSnapshot>();
  const [sessionReady, setSessionReady] = useState(false);
  const [simulationScope, setSimulationScope] = useState<string>();
  const [canOpenBrvmAdmin, setCanOpenBrvmAdmin] = useState(false);
  const [revision, setRevision] = useState(0);
  const [amount, setAmount] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [error, setError] = useState('');
  const [fundingError, setFundingError] = useState('');
  const [saved, setSaved] = useState<'create' | 'deposit' | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const attempt = useRef<Attempt | null>(null);
  const generation = useRef(0);
  const login = accountPath(lang, 'login', 'wallet');

  useEffect(() => {
    if (!sessionReady || !account?.canOpenBrvmAdmin) return;
    let current = true;
    account.canOpenBrvmAdmin().then(allowed => { if (current) setCanOpenBrvmAdmin(allowed); })
      .catch(() => { if (current) setCanOpenBrvmAdmin(false); });
    return () => { current = false; };
  }, [account, sessionReady]);

  useEffect(() => {
    if (!account || !wallet) return;
    const {signedIn} = account;
    const {read} = wallet;
    const current = ++generation.current;
    const refresh = () => {
      if (generation.current !== current) return;
      generation.current++;
      attempt.current = null;
      storeAttempt(null);
      pending.current = false;
      setBusy(false);
      setAmount('');
      setSaved(null);
      setInvalid(false);
      setError('');
      setFundingError('');
      setSnapshot(undefined);
      setSessionReady(false);
      setSimulationScope(undefined);
      setCanOpenBrvmAdmin(false);
      setRevision(previous => previous + 1);
    };
    const unsubscribe = wallet.onAccountChanged(refresh);
    void simulation?.scope().then(scope => {
      if (generation.current === current) setSimulationScope(scope);
    }).catch(() => {});
    async function load() {
      // In simulation mode the wallet endpoint verifies the live session before returning data.
      if (!simulation && !await signedIn()) {
        if (generation.current === current) window.location.replace(login);
        return;
      }
      if (generation.current !== current) return;
      const result = await read();
      if (generation.current !== current) return;
      setSnapshot(result);
      setSessionReady(true);
    }
    void load().catch(exception => {
      if (generation.current !== current) return;
      if (exception instanceof PublicServiceError && exception.status === 401) window.location.replace(login);
      else setError(c.serviceError);
    });
    return () => { generation.current++; unsubscribe(); };
  }, [account, c.serviceError, login, revision, simulation, wallet]);

  function failed(exception: unknown) {
    if (exception instanceof PublicServiceError && exception.status === 401) {
      setSnapshot(undefined);
      window.location.replace(login);
      return;
    }
    setError(exception instanceof PublicServiceError && exception.status === 409 ? m.conflict : c.serviceError);
  }

  async function fund(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!wallet || snapshot === undefined || pending.current) return;
    const value = walletAmount(amount.trim(), snapshot === null);
    setInvalid(value === null);
    setSaved(null);
    setFundingError('');
    if (value === null) return;
    const action = snapshot ? 'deposit' : 'create';
    const key = action + ':' + value;
    const previous = attempt.current ?? readAttempt();
    const next = previous?.key === key ? previous : { key, id: crypto.randomUUID() };
    attempt.current = next;
    storeAttempt(next);
    const current = generation.current;
    pending.current = true;
    setBusy(true);
    try {
      const result = await wallet.fund(action, next.id, value);
      if (generation.current !== current) return;
      if (!result) throw new Error('Missing wallet');
      attempt.current = null;
      storeAttempt(null);
      setSnapshot(result);
      setAmount('');
      setSaved(action);
    } catch (exception) {
      if (generation.current === current) {
        if (exception instanceof PublicServiceError && exception.status === 401) failed(exception);
        else setFundingError(exception instanceof PublicServiceError && exception.status === 409 ? m.conflict : c.serviceError);
      }
    } finally {
      if (generation.current === current) { pending.current = false; setBusy(false); }
    }
  }

  async function loadMore() {
    if (!wallet || !snapshot?.next || pending.current) return;
    const current = generation.current;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const page = await wallet.read(snapshot.next);
      if (generation.current !== current) return;
      if (!page) throw new Error('Missing wallet');
      setSnapshot({ ...snapshot, next: page.next, operations: [...snapshot.operations, ...page.operations] });
    } catch (exception) {
      if (generation.current === current) failed(exception);
    } finally {
      if (generation.current === current) { pending.current = false; setBusy(false); }
    }
  }

  async function signOut() {
    if (!account || pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      await account.signOut();
      window.location.replace(login);
    } catch (exception) {
      failed(exception);
      pending.current = false;
      setBusy(false);
    }
  }

  const money = new Intl.NumberFormat(lang, { style: 'currency', currency: 'XOF', currencyDisplay: 'code' });
  const date = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
  const xof = (value: string) => money.format(BigInt(value));
  const loading = snapshot === undefined && !error;

  const status = <>
    {loading && <p className="wallet-load" role="status">{m.loading}</p>}
    {error && <Notice tone="error">{error} <Button kind="quiet" disabled={busy}
      onClick={() => { setError(''); setSnapshot(undefined); setRevision(previous => previous + 1); }}>{m.retry}</Button></Notice>}
  </>;
  const funding = snapshot !== undefined && <form className="form-grid wallet-funding" method="post" noValidate onSubmit={fund}>
      {!snapshot && <p className="full">{m.empty}</p>}
      <Field full label={m.amount} control="input"
        feedback={invalid ? { tone: 'error', text: snapshot ? m.invalidDeposit : m.invalidInitial } : undefined}
        input={{ name: 'amount', required: true, inputMode: 'numeric', value: amount, disabled: busy,
          onChange: e => { setAmount(e.currentTarget.value); setInvalid(false); setFundingError(''); } }} />
      <div className="full"><Button type="submit" loading={busy}>{snapshot ? m.deposit : m.create}</Button></div>
      {saved === 'deposit' && <p className="full" role="status">{m.saved}</p>}
      {fundingError && <div className="full" role="alert"><Notice tone="error">{fundingError}</Notice></div>}
    </form>;
  const cashMovements = snapshot?.operations.length ? <>
      <div className="table-scroll wallet-cash-table" role="region" aria-label={m.cashMovements} tabIndex={0}><table>
        <thead><tr>{[m.kind, m.date, m.reference, m.amount, m.before, m.after].map(label =>
          <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{snapshot.operations.map(operation => <tr key={operation.id}>
          <th scope="row">{operation.kind === 'initial' ? m.initialEntry : m.depositEntry}</th>
          <td><time dateTime={operation.at}>{date.format(new Date(operation.at))} UTC</time></td><td>{operation.id}</td>
          <td>{xof(operation.amount)}</td><td>{xof(operation.before)}</td><td>{xof(operation.after)}</td>
        </tr>)}</tbody>
      </table></div>
      {snapshot.next && <Button kind="outline" disabled={busy} onClick={loadMore}>{m.more}</Button>}
    </> : null;
  const recent = snapshot?.operations.length ? <ul className="wallet-operations">
    {snapshot.operations.slice(0, 3).map(operation => <li key={operation.id}>
      <span><strong>{operation.kind === 'initial' ? m.initialEntry : m.depositEntry}</strong>
        <time dateTime={operation.at}>{date.format(new Date(operation.at))} UTC</time></span>
      <strong className="wallet-operation-amount">{xof(operation.amount)}</strong>
    </li>)}
  </ul> : null;
  return <PortfolioDashboard lang={lang} simulation={simulation} scope={simulationScope} profile={account?.profile} security={sessionReady ? account?.security : undefined}
    canOpenBrvmAdmin={sessionReady && canOpenBrvmAdmin} snapshot={snapshot} sessionReady={sessionReady} loading={loading}
    xof={xof} status={status}
    funding={funding} created={saved === 'create' ? m.saved : undefined} resetFunding={() => {
      setAmount(''); setInvalid(false); setFundingError(''); setSaved(null);
    }} cashMovements={cashMovements} recent={recent} signOut={signOut} busy={busy} />;
}
