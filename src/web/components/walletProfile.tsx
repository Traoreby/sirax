import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, Ref } from 'react';
import { copy } from '../../content';
import { validateNewPassword } from '../../core/password';
import type { ProfileServices } from '../../core/services';
import { authCopy } from '../authCopy';
import { interactionCopy } from '../interactionCopy';
import { AccountError } from '../serviceErrors';
import { Field, Notice } from './fields';
import { Button, Icon } from './shared';
import type { LocaleProps } from './types';

const messages = {
  fr: {
    title: 'Profil', personal: 'Informations personnelles', labels: ['Adresse e-mail', 'Nom complet', 'Contact'],
    missing: 'Non renseigné', loading: 'Chargement du profil…', notFound: 'Le profil est introuvable.', retry: 'Réessayer',
    change: 'Changer de mot de passe', current: 'Mot de passe actuel', submit: 'Mettre à jour le mot de passe',
    incorrect: 'Le mot de passe actuel est incorrect.', success: 'Votre mot de passe a été mis à jour.',
    expired: 'Votre session a expiré. Reconnectez-vous pour continuer.', verification: 'Supabase demande une vérification supplémentaire. Reconnectez-vous et réessayez.',
    emailRequired: 'Une adresse e-mail est nécessaire pour vérifier votre mot de passe.'
  },
  en: {
    title: 'Profile', personal: 'Personal information', labels: ['Email address', 'Full name', 'Contact'],
    missing: 'Not provided', loading: 'Loading profile…', notFound: 'Your profile could not be found.', retry: 'Try again',
    change: 'Change password', current: 'Current password', submit: 'Update password',
    incorrect: 'The current password is incorrect.', success: 'Your password has been updated.',
    expired: 'Your session has expired. Sign in again to continue.', verification: 'Supabase requires additional verification. Sign in again and retry.',
    emailRequired: 'An email address is required to verify your password.'
  }
};

type Profile = Awaited<ReturnType<ProfileServices['read']>>;
const passwordFields = ['currentPassword', 'password', 'confirmation'] as const;
type PasswordField = (typeof passwordFields)[number];

export function WalletProfile({ lang, service, heading }: LocaleProps & {
  service?: ProfileServices; heading: Ref<HTMLHeadingElement>;
}) {
  const m = messages[lang];
  const a = authCopy[lang];
  const c = copy[lang];
  const id = useId();
  const generation = useRef(0);
  const pending = useRef(false);
  const [revision, setRevision] = useState(0);
  const [profile, setProfile] = useState<Profile>();
  const [loadError, setLoadError] = useState('');
  const [visible, setVisible] = useState<Partial<Record<PasswordField, boolean>>>({});
  const [problem, setProblem] = useState<{ field?: PasswordField; message: string }>();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!service) return;
    const request = ++generation.current;
    const unsubscribe = service.onAccountChanged(() => {
      generation.current++;
      pending.current = false;
      setProfile(undefined);
      setLoadError('');
      setVisible({});
      setProblem(undefined);
      setSaved(false);
      setBusy(false);
      setRevision(previous => previous + 1);
    });
    service.read().then(value => {
      if (generation.current === request) setProfile(value);
    }).catch(error => {
      if (generation.current !== request) return;
      setLoadError(error instanceof AccountError && (error.code === 'user_not_found' || error.status === 404) ? m.notFound
        : error instanceof AccountError && error.status === 401 ? m.expired : c.serviceError);
    });
    return () => { generation.current++; unsubscribe(); };
  }, [service, revision, c.serviceError, m.expired, m.notFound]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!service || !profile?.email || pending.current) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const current = String(values.get('currentPassword') ?? '');
    const password = String(values.get('password') ?? '');
    const confirmation = String(values.get('confirmation') ?? '');
    const missing = passwordFields.find(name => !values.get(name));
    const invalid = validateNewPassword(password, confirmation);
    setSaved(false);
    setProblem(undefined);
    if (missing || invalid) {
      const field = missing ?? (invalid === 'passwordMismatch' ? 'confirmation' : 'password');
      setProblem({ field, message: missing || !invalid ? interactionCopy[lang].required : a[invalid] });
      (form.elements.namedItem(field) as HTMLInputElement | null)?.focus();
      return;
    }

    const request = generation.current;
    pending.current = true;
    setBusy(true);
    try {
      await service.changePassword(current, password);
      if (generation.current !== request) return;
      form.reset();
      setVisible({});
      setSaved(true);
    } catch (error) {
      if (generation.current !== request) return;
      const code = error instanceof AccountError ? error.code : undefined;
      if (code === 'invalid_credentials' || code === 'current_password_invalid') {
        setProblem({ field: 'currentPassword', message: m.incorrect });
      } else if (code === 'weak_password' || code === 'same_password') {
        setProblem({ field: 'password', message: code === 'weak_password' ? a.weakPassword : a.samePassword });
      } else {
        const message = code === 'insufficient_aal' || code === 'reauthentication_needed' ? m.verification
          : error instanceof AccountError && error.status === 429 ? a.rateLimited
          : error instanceof AccountError && error.status === 401 ? m.expired : c.serviceError;
        setProblem({ message });
      }
    } finally {
      if (generation.current === request) { pending.current = false; setBusy(false); }
    }
  }

  const details = [profile?.email, profile?.fullName, profile?.contact];
  const fields = [m.current, a.newPassword, a.confirmPassword];
  const error = service ? loadError : c.serviceError;
  return <div className="wallet-profile">
    <header className="wallet-heading"><h1 id="wallet-profile-heading" ref={heading} tabIndex={-1}>{m.title}</h1></header>
    <div className="wallet-profile-grid">
      <section className="wallet-card" aria-labelledby="profile-personal">
        <h2 id="profile-personal">{m.personal}</h2>
        {error ? <div role="alert"><Notice tone="error">{error}</Notice>{service && <Button kind="quiet" icon={false}
          onClick={() => { setLoadError(''); setRevision(previous => previous + 1); }}>{m.retry}</Button>}</div>
          : profile ? <dl>{m.labels.map((label, index) => <div key={label}><dt>{label}</dt><dd>{details[index] ?? m.missing}</dd></div>)}</dl>
          : <p role="status">{m.loading}</p>}
      </section>
      <section className="wallet-card" aria-labelledby="profile-password">
        <h2 id="profile-password">{m.change}</h2>
        <form key={revision} className="wallet-profile-form form-grid" noValidate method="post" onSubmit={submit}>
          {passwordFields.map((name, index) => {
            const inputId = id + '-' + name;
            const shown = !!visible[name];
            const action = name === 'confirmation' ? shown ? a.hideConfirmation : a.showConfirmation : shown ? a.hidePassword : a.showPassword;
            return <Field key={name} full label={fields[index]} control="input"
              feedback={problem?.field === name ? { tone: 'error', text: problem.message } : undefined}
              trailing={<button className="password-eye" type="button" aria-controls={inputId} aria-label={action}
                title={action} disabled={busy || !profile?.email}
                onClick={() => setVisible(previous => ({ ...previous, [name]: !previous[name] }))}><Icon name={shown ? 'eyeOff' : 'eye'} /></button>}
              input={{ id: inputId, name, type: shown ? 'text' : 'password', required: true, spellCheck: false, autoCapitalize: 'none',
                disabled: busy || !profile?.email, autoComplete: index === 0 ? 'current-password' : 'new-password',
                'aria-describedby': index === 1 ? id + '-hint' : undefined,
                onChange: () => { setProblem(undefined); setSaved(false); } }} />;
          })}
          <p className="field-message full" id={id + '-hint'}>{a.passwordTooShort}</p>
          {profile && !profile.email && <p className="field-message full">{m.emailRequired}</p>}
          <div className="full" role="status">
            {problem && <p className="field-message is-error">{problem.message}</p>}
            {saved && <Notice tone="success">{m.success}</Notice>}
          </div>
          <div className="full"><Button type="submit" loading={busy} disabled={!profile?.email}>{m.submit}</Button></div>
        </form>
      </section>
    </div>
  </div>;
}
