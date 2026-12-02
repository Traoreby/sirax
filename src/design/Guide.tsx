import { renderToStaticMarkup } from 'react-dom/server';
import { Button, Icon } from '../web/components/shared';
import { Checkbox, Field, Notice } from '../web/components/fields';

const colors = [
  ['Vert principal', 'forest'], ['Vert secondaire', 'green'], ['Vert sombre', 'green-dark'],
  ['Or principal', 'gold'], ['Or secondaire', 'gold-ink'], ['Ivoire', 'ivory'], ['Blanc', 'white'],
  ['Texte', 'ink'], ['Texte secondaire', 'muted'], ['Bordure', 'line'], ['Bordure de champ', 'border-control'],
  ['Succès', 'success'], ['Erreur', 'error'], ['Avertissement', 'warning']
] as const;

const specimens = [
  ['H1', '2,6–5,1 rem', 'Votre portefeuille numérique'],
  ['H2', '2,15–3,65 rem', 'Des expertises pour vos projets'],
  ['H3', '1,375 rem', 'Expertises et accompagnement'],
  ['H4', '1,125 rem', 'Préparer une consultation'],
  ['H5', '1 rem', 'Détails de la demande'],
  ['H6', '0,875 rem', 'Informations complémentaires']
] as const;

function LogoSample({ dark = false }: { dark?: boolean }) {
  return <div className={dark ? 'ds-logo ds-logo-dark' : 'ds-logo'}>
    <span className={dark ? 'brand brand-footer' : 'brand'}>
      <img src="../src/assets/LOGO.jpeg" alt="" width="46" height="46" /><span>SIRAX</span>
    </span>
    <small>{dark ? 'Fond vert sombre' : 'Fond clair'}</small>
  </div>;
}

function Guide({ css }: { css: string }) {
  const values = new Map([...css.matchAll(/^\s*--([\w-]+):\s*([^;]+);/gm)].map(([, name, value]) => [name, value.trim()]));
  return <html lang="fr"><head>
    <meta charSet="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" /><title>Design System SIRAX</title>
    <link rel="stylesheet" href="../src/styles.css" /><link rel="stylesheet" href="./design-system.css" />
  </head><body className="ds">
    <header className="ds-header"><div className="ds-wrap">
      <a className="brand brand-footer" href="#debut"><img src="../src/assets/LOGO.jpeg" alt="" width="46" height="46" /><span>SIRAX</span></a>
      <h1 id="debut">Design System</h1>
      <p>Fondations et composants du site public SIRAX.</p>
      <nav aria-label="Sections du guide">{[['palette', 'Palette'], ['typographie', 'Typographie'], ['actions', 'Boutons'], ['champs', 'Formulaires'], ['surfaces', 'Surfaces'], ['logo', 'Logo']].map(([id, text]) =>
        <a key={id} href={'#' + id}>{text}</a>)}</nav>
    </div></header>
    <main className="ds-wrap ds-main">
      <section id="palette" className="ds-section">
        <h2>Palette</h2>
        <p>Le vert structure les surfaces et les actions principales. L’or souligne les actions secondaires et les détails. L’ivoire sépare les ensembles de contenu.</p>
        <ul className="ds-swatches">{colors.map(([label, token]) => <li key={token}>
          <span className="ds-swatch" style={{ backgroundColor: 'var(--' + token + ')' }} aria-hidden="true" />
          <strong>{label}</strong><code>--{token}</code><small>{values.get(token)}</small>
        </li>)}</ul>
        <p>Utiliser les couleurs de statut avec un texte explicite. L’or clair sert d’accent sur un fond sombre. Pour un libellé doré sur ivoire, utiliser <code>--gold-ink</code>.</p>
      </section>
      <section id="typographie" className="ds-section">
        <h2>Typographie</h2>
        <p>Georgia pour H1 et H2. Segoe UI puis les polices système pour H3 à H6 et le texte d’interface.</p>
        <div className="ds-type">{specimens.map(([level, size, text], index) =>
          <div key={level}><small>{level} · {size}</small><div className={'ds-type-' + level.toLowerCase()} style={{ fontSize: 'var(--size-h' + (index + 1) + ')' }}>{text}</div></div>)}</div>
        <dl className="ds-pairs">
          <div><dt>Texte courant</dt><dd>1 rem, interligne 1,55</dd></div>
          <div><dt>Texte secondaire et libellés</dt><dd>0,875 rem, libellés semi-gras</dd></div>
          <div><dt>Boutons</dt><dd>0,88 rem, graisse 700, interligne 1,3</dd></div>
          <div><dt>Titres</dt><dd>Interligne 1,06 pour H1–H2 et 1,25 pour H3–H6</dd></div>
          <div><dt>Espacements</dt><dd>4, 8, 12, 16 et 24 px pour les composants</dd></div>
        </dl>
      </section>
      <section id="actions" className="ds-section">
        <h2>Boutons</h2>
        <div className="actions ds-actions">
          <Button>Action principale</Button><Button kind="gold">Action secondaire</Button>
          <Button kind="outline" icon={false}>Contour</Button><Button kind="quiet" icon={false}>Action discrète</Button>
        </div>
        <div className="actions ds-actions ds-actions-dark">
          <Button kind="outline-light">Contour sur fond sombre</Button>
        </div>
        <div className="actions ds-actions">
          <Button disabled>Désactivé</Button><Button loading>Chargement</Button>
        </div>
        <p><code>Button</code> déclenche une action. <code>ButtonLink</code> ouvre une page. <code>kind</code> définit la variante, <code>icon</code> accepte le nom d’une icône ou <code>false</code>. <code>loading</code> bloque l’action et expose <code>aria-busy</code>. Parcourez les exemples avec Tab et maintenez Espace sur un bouton pour observer les états focus et actif.</p>
      </section>
      <section id="champs" className="ds-section">
        <h2>Formulaires</h2>
        <div className="panel form-grid ds-fields">
          <Field label="Nom complet" control="input" input={{ autoComplete: 'name', placeholder: 'Votre nom' }} />
          <Field label="Pays de résidence" control="select" input={{ children: <><option>Sélectionnez un pays</option><option>Sénégal</option><option>Mali</option></> }} />
          <Field label="Adresse e-mail" control="input" input={{ type: 'email', defaultValue: 'adresse@' }}
            feedback={{ tone: 'error', text: 'Saisissez une adresse e-mail valide.' }} />
          <Field label="Référence" control="input" input={{ disabled: true, placeholder: 'Indisponible' }} />
          <Field full label="Message" control="textarea" input={{ rows: 3, placeholder: 'Votre message' }} />
          <div className="full"><Checkbox label="Case à cocher" /><Checkbox label="Option sélectionnée" defaultChecked /><Checkbox label="Option indisponible" disabled /></div>
        </div>
        <div className="ds-notices"><Notice tone="success">Succès · Les informations sont complètes.</Notice>
          <Notice tone="error">Erreur · Vérifiez les champs signalés.</Notice><Notice tone="warning">Avertissement · La demande est en attente.</Notice></div>
        <p><code>Field</code> accepte un champ texte, un sélecteur ou une zone de texte. Le libellé et le message sont associés au contrôle. <code>Checkbox</code> garde l’interaction native et <code>Notice</code> affiche un état dans un bloc séparé. Dans un formulaire dynamique, conserver une région de statut pour annoncer les réponses.</p>
      </section>
      <section id="surfaces" className="ds-section">
        <h2>Surfaces et mouvement</h2>
        <div className="ds-cards">
          <article className="service-card"><span className="service-icon"><Icon name="layers" /></span>
            <h3>Carte d’expertise</h3><p>Surface blanche et bordure de 1 px. Élévation de 3 px au survol avec une ombre légère.</p>
          </article>
          <div className="panel"><h3>Panneau de contenu</h3><p>Un rayon de 10 px, comme la carte. Le panneau reste stable pendant la lecture et la saisie.</p></div>
        </div>
        <dl className="ds-pairs">
          <div><dt>Rayons</dt><dd>6 px pour les contrôles, 10 px pour les cartes, 14 px pour les panneaux flottants.</dd></div>
          <div><dt>Ombres</dt><dd>Cartes en interaction et panneaux flottants. Les surfaces ordinaires reposent sur leur bordure.</dd></div>
          <div><dt>Durées</dt><dd>180 ms pour les réactions, 240 ms pour les panneaux, 440 ms pour les sections.</dd></div>
          <div><dt>Courbe</dt><dd><code>cubic-bezier(.22, .61, .36, 1)</code>. Donner la priorité à l’opacité et aux petits déplacements. Le mode mouvement réduit garde les états lisibles.</dd></div>
        </dl>
      </section>
      <section id="logo" className="ds-section">
        <h2>Logo</h2>
        <div className="ds-logos"><LogoSample /><LogoSample dark /></div>
        <p>Utiliser le JPEG officiel sur un fond blanc, ivoire ou vert sombre uni. Emblème de 46 px sur ordinateur et 39 px sur mobile, hauteur automatique. L’écart avec le mot-symbole est de 7 px. Préserver environ un quart de la largeur de l’emblème autour du bloc. Au survol, la couleur du mot-symbole change et l’emblème garde ses couleurs et dimensions. Le logo du site renvoie à l’accueil de la langue active.</p>
      </section>
    </main>
  </body></html>;
}

export function renderGuide(css: string) {
  return '<!doctype html>' + renderToStaticMarkup(<Guide css={css} />);
}
