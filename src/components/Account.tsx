import { useEffect, useState } from 'react';

const CONFIG_URL = 'https://yaldo-api-v1.yz0ne-ultimate.workers.dev/api/config';
const SESSION_KEY = 'yaldo_session';
const HISTORY_KEY = 'yaldo_conversations_v1';
const APP_URL = 'https://yaldo-app.yz0ne-ultimate.workers.dev';

// Lien « mot de passe oublié » : le jeton arrive dans l'adresse
const hash = new URLSearchParams(window.location.hash.slice(1));
let recoveryToken = hash.get('type') === 'recovery' ? hash.get('access_token') : null;
export const isRecovery = Boolean(recoveryToken);
if (recoveryToken) history.replaceState(null, '', window.location.pathname);

function readEmail(): string {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || '{}').user?.email || '';
  } catch {
    return '';
  }
}

export function Account() {
  const [user, setUser] = useState(readEmail);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  const [config, setConfig] = useState<{ url: string; key: string } | null>(null);

  useEffect(() => {
    fetch(CONFIG_URL)
      .then((res) => res.json())
      .then((data) => {
        if (data.success) setConfig(data);
      })
      .catch(() => {});
  }, []);

  async function forgot() {
    if (!config) return;
    try {
      const res = await fetch(`${config.url}/auth/v1/recover?redirect_to=${encodeURIComponent(APP_URL)}`, {
        method: 'POST',
        headers: { apikey: config.key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() })
      });
      setInfo(res.ok ? 'Si ce compte existe, un e-mail vient de partir.' : 'Envoi impossible. Réessaie plus tard.');
    } catch {
      setInfo('Pas de connexion au serveur. Réessaie.');
    }
  }

  async function changePassword() {
    if (!config) return;
    try {
      const res = await fetch(`${config.url}/auth/v1/user`, {
        method: 'PUT',
        headers: { apikey: config.key, Authorization: `Bearer ${recoveryToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ password })
      });
      if (!res.ok) return setInfo('Échec. Le lien a peut-être expiré : redemande un e-mail.');
      recoveryToken = null;
      setPassword('');
      setInfo('Mot de passe changé. Tu peux te connecter.');
    } catch {
      setInfo('Pas de connexion au serveur. Réessaie.');
    }
  }

  // Réunit les conversations du téléphone et celles du compte
  async function sync() {
    if (!config) return;
    setBusy(true);
    setInfo('Synchronisation…');
    try {
      const old = JSON.parse(localStorage.getItem(SESSION_KEY) || '{}');
      const auth = await fetch(`${config.url}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: { apikey: config.key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: old.refresh_token })
      });
      if (!auth.ok) throw new Error('Session expirée : déconnecte-toi puis reconnecte-toi.');
      const session = await auth.json();
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));

      const headers = {
        apikey: config.key,
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json'
      };
      const table = `${config.url}/rest/v1/sauvegardes`;
      const got = await fetch(`${table}?select=data`, { headers });
      if (!got.ok) throw new Error('Lecture impossible. Le tableau « sauvegardes » est-il créé ?');
      const remote = (await got.json())[0]?.data || [];
      const local = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');

      // Pour une même conversation, la plus récente gagne
      const byId = new Map<string, { id: string; updatedAt: number }>();
      for (const c of [...remote, ...local]) {
        const seen = byId.get(c.id);
        if (!seen || c.updatedAt >= seen.updatedAt) byId.set(c.id, c);
      }
      const merged = [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt);

      const sent = await fetch(table, {
        method: 'POST',
        headers: { ...headers, Prefer: 'resolution=merge-duplicates' },
        body: JSON.stringify({ user_id: session.user.id, data: merged, updated_at: new Date().toISOString() })
      });
      if (!sent.ok) throw new Error('Envoi impossible.');
      localStorage.setItem(HISTORY_KEY, JSON.stringify(merged));
      window.location.reload();
    } catch (error) {
      setInfo(error instanceof Error ? error.message : 'Échec de la synchronisation.');
      setBusy(false);
    }
  }

  if (!config) {
    return <span>Connexion indisponible pour le moment.</span>;
  }

  async function send(path: string) {
    if (!config) return;
    setBusy(true);
    setInfo('');
    try {
      const res = await fetch(`${config.url}/auth/v1/${path}`, {
        method: 'POST',
        headers: { apikey: config.key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setInfo(data.msg || data.error_description || 'Échec. Vérifie tes informations.');
      } else if (data.access_token) {
        localStorage.setItem(SESSION_KEY, JSON.stringify(data));
        setUser(data.user?.email || email);
        setPassword('');
      } else {
        setInfo('Vérifie ta boîte e-mail pour confirmer ton compte, puis connecte-toi.');
      }
    } catch {
      setInfo('Pas de connexion au serveur. Réessaie.');
    }
    setBusy(false);
  }

  if (recoveryToken) {
    return (
      <>
        <input className="set-btn" type="password" autoComplete="new-password" placeholder="Nouveau mot de passe"
          value={password} onChange={(e) => setPassword(e.target.value)} />
        <button type="button" className="set-btn on" disabled={password.length < 6}
          onClick={() => void changePassword()}>
          Changer le mot de passe
        </button>
        {info && <span>{info}</span>}
      </>
    );
  }

  if (user) {
    return (
      <>
        <span>Connecté : {user}</span>
        <button type="button" className="set-btn on" disabled={busy} onClick={() => void sync()}>
          Synchroniser mes conversations
        </button>
        {info && <span>{info}</span>}
        <button
          type="button"
          className="set-btn"
          onClick={() => {
            localStorage.removeItem(SESSION_KEY);
            setUser('');
          }}
        >
          Se déconnecter
        </button>
      </>
    );
  }

  const ready = !busy && email.includes('@') && password.length >= 6;

  return (
    <>
      <input className="set-btn" type="email" autoComplete="email" placeholder="Adresse e-mail"
        value={email} onChange={(e) => setEmail(e.target.value)} />
      <input className="set-btn" type="password" autoComplete="current-password" placeholder="Mot de passe (6 caractères min.)"
        value={password} onChange={(e) => setPassword(e.target.value)} />
      <button type="button" className="set-btn on" disabled={!ready}
        onClick={() => void send('token?grant_type=password')}>
        Se connecter
      </button>
      <button type="button" className="set-btn" disabled={!ready}
        onClick={() => void send('signup')}>
        Créer un compte
      </button>
      <button type="button" className="set-btn" disabled={!email.includes('@')}
        onClick={() => void forgot()}>
        Mot de passe oublié
      </button>
      {info && <span>{info}</span>}
    </>
  );
}
