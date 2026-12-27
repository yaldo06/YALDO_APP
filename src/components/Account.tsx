import { useEffect, useState } from 'react';

const CONFIG_URL = 'https://yaldo-api-v1.yz0ne-ultimate.workers.dev/api/config';
const SESSION_KEY = 'yaldo_session';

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

  if (user) {
    return (
      <>
        <span>Connecté : {user}</span>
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
      {info && <span>{info}</span>}
    </>
  );
}
