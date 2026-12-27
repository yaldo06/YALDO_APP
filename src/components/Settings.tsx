import { useState } from 'react';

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
  const [confirm, setConfirm] = useState(false);

  const button = (active = false) => ({
    padding: '12px 16px',
    borderRadius: 12,
    border: '1px solid #c49a6c',
    background: active ? '#c49a6c' : 'transparent',
    color: active ? '#1c1a17' : 'inherit',
    cursor: 'pointer'
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: '72px 20px 24px', width: '100%', maxWidth: 480, margin: '0 auto' }}>
      <h2>Paramètres</h2>

      <strong>Apparence</strong>
      <button type="button" style={button()} onClick={onToggleDark}>
        {dark ? 'Passer au mode clair' : 'Passer au mode sombre'}
      </button>

      <strong>Longueur des réponses</strong>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {['courte', 'normale', 'détaillée'].map((value) => (
          <button
            key={value}
            type="button"
            style={button(length === value)}
            onClick={() => {
              localStorage.setItem(KEY, value);
              setLength(value);
            }}
          >
            {value}
          </button>
        ))}
      </div>

      <strong>Données</strong>
      <button
        type="button"
        style={button(confirm)}
        onClick={() => {
          if (confirm) onClear();
          setConfirm(!confirm);
        }}
      >
        {confirm ? 'Toucher à nouveau pour confirmer' : 'Effacer l’historique'}
      </button>
    </div>
  );
}
