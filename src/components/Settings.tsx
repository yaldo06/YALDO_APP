import { useState } from 'react';

import { Account } from './Account';

type InstallEvent = Event & { prompt: () => Promise<unknown> };

// Chrome envoie cet événement au chargement : on le garde pour plus tard
let installEvent: InstallEvent | null = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e as InstallEvent;
});

const KEY = 'yaldo_longueur';

export function Settings({
  dark,
  onToggleDark,
  onClear
}: {
  dark: boolean;
  onToggleDark: () => void;
  onClear: () => void;
}) {
  const [length, setLength] = useState(() => localStorage.getItem(KEY) || 'normale');
  const [revision, setRevision] = useState(() => localStorage.getItem('yaldo_revision') === 'oui');
  const [confirm, setConfirm] = useState(false);

  const [installHelp, setInstallHelp] = useState('');

  async function install() {
    if (window.matchMedia('(display-mode: standalone)').matches) {
      setInstallHelp('YALDO est déjà installée.');
    } else if (installEvent) {
      await installEvent.prompt();
      installEvent = null;
    } else {
      setInstallHelp(
        'Dans Chrome : menu ⋮ puis « Installer l’application » ou « Ajouter à l’écran d’accueil ». Sur iPhone : Partager puis « Sur l’écran d’accueil ».'
      );
    }
  }

  function exportHistory() {
    const data = localStorage.getItem('yaldo_conversations_v1') || '[]';
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    link.download = 'yaldo-conversations.json';
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: '72px 20px 24px', width: '100%', maxWidth: 480, margin: '0 auto' }}>
      <style>{`
        .set-card { display: flex; flex-direction: column; gap: 10px; padding: 16px; border-radius: 16px; border: 1px solid rgba(196,154,108,0.3); }
        .set-btn { padding: 12px 16px; border-radius: 12px; border: 1px solid #c49a6c; background: transparent; color: inherit; font: inherit; cursor: pointer; }
        .set-btn.on { background: #c49a6c; color: #1c1a17; }
        .set-btn:disabled { opacity: 0.45; }
      `}</style>
      <h2>Paramètres</h2>

      <section className="set-card">
        <strong>Mon compte</strong>
        <Account />
      </section>

      <section className="set-card">
        <strong>Apparence</strong>
        <button type="button" className="set-btn" onClick={onToggleDark}>
          {dark ? 'Passer au mode clair' : 'Passer au mode sombre'}
        </button>
      </section>

      <section className="set-card">
        <strong>Longueur des réponses</strong>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {['courte', 'normale', 'détaillée'].map((value) => (
            <button
              key={value}
              type="button"
              className={length === value ? 'set-btn on' : 'set-btn'}
              onClick={() => {
                localStorage.setItem(KEY, value);
                setLength(value);
              }}
            >
              {value}
            </button>
          ))}
        </div>
      </section>

      <section className="set-card">
        <strong>Révision Bac</strong>
        <button
          type="button"
          className={revision ? 'set-btn on' : 'set-btn'}
          onClick={() => {
            localStorage.setItem('yaldo_revision', revision ? 'non' : 'oui');
            setRevision(!revision);
          }}
        >
          {revision ? 'Mode activé (toucher pour arrêter)' : 'Activer le mode Révision Bac'}
        </button>
      </section>

      <section className="set-card">
        <strong>Application</strong>
        <button type="button" className="set-btn" onClick={() => void install()}>
          Télécharger l’application
        </button>
        {installHelp && <span>{installHelp}</span>}
      </section>

      <section className="set-card">
        <strong>Mes données</strong>
        <button type="button" className="set-btn" onClick={exportHistory}>
          Exporter mes conversations
        </button>
        <button
          type="button"
          className={confirm ? 'set-btn on' : 'set-btn'}
          onClick={() => {
            if (confirm) onClear();
            setConfirm(!confirm);
          }}
        >
          {confirm ? 'Toucher à nouveau pour confirmer' : 'Effacer l’historique'}
        </button>
      </section>
      <details className="set-card">
        <summary>Confidentialité</summary>
        <p>Tes conversations sont gardées sur ton appareil. Si tu synchronises ton compte, elles sont aussi enregistrées chez Supabase, avec ton e-mail.</p>
        <p>Tes messages, fichiers et photos sont envoyés à des services d’IA (Groq, Cloudflare, OpenRouter) pour obtenir une réponse. Certaines questions déclenchent une recherche sur internet.</p>
        <p>Ton adresse IP sert à limiter les abus. N’envoie pas de mot de passe, de pièce d’identité ni d’information médicale sensible.</p>
        <p>Tu peux effacer l’historique de cet appareil ici. Pour supprimer ton compte et ses données, contacte le créateur de YALDO.</p>
      </details>
    </div>
  );
}
