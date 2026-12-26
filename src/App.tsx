import { useState, type FormEvent } from 'react';
import {
  Menu,
  Plus,
  Search,
  MessageSquare,
  FolderOpen,
  Wrench,
  Settings,
  Sun,
  Moon,
  Paperclip,
  ArrowUp,
  Sparkles,
  X,
  ChevronDown,
  Loader2
} from 'lucide-react';
import { sendChatMessage, type ChatMessage } from '../services/yaldoApi';

type Section = 'Accueil' | 'Historique' | 'Fichiers' | 'Outils' | 'Paramètres';

function App() {
  const [dark, setDark] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [section, setSection] = useState<Section>('Accueil');
  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const navigation = [
    { name: 'Accueil' as Section, icon: MessageSquare },
    { name: 'Historique' as Section, icon: Search },
    { name: 'Fichiers' as Section, icon: FolderOpen },
    { name: 'Outils' as Section, icon: Wrench }
  ];

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const text = message.trim();
    if (!text || loading) return;

    const nextHistory: ChatMessage[] = [
      ...messages,
      { role: 'user', content: text }
    ];

    setMessages(nextHistory);
    setMessage('');
    setError(null);
    setLoading(true);

    try {
      const { reply } = await sendChatMessage(text, messages);
      setMessages([
        ...nextHistory,
        {
          role: 'assistant',
          content: reply || "Aucune réponse reçue du moteur YALDO."
        }
      ]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de joindre le moteur YALDO.'
      );
    } finally {
      setLoading(false);
    }
  }

  function handleNewChat() {
    setSection('Accueil');
    setMessage('');
    setMessages([]);
    setError(null);
    setLoading(false);
    setMenuOpen(false);
  }

  return (
    <main className={`yaldo ${dark ? 'dark' : 'light'}`}>
      {menuOpen && (
        <button
          className="mobile-overlay"
          onClick={() => setMenuOpen(false)}
          aria-label="Fermer le menu"
        />
      )}

      <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-symbol">Y</div>
          <div>
            <div className="brand-name">YALDO</div>
            <div className="brand-subtitle">INTELLIGENCE STUDIO</div>
          </div>
          <button
            className="icon-button close-menu"
            onClick={() => setMenuOpen(false)}
            aria-label="Fermer"
          >
            <X size={19} />
          </button>
        </div>

        <button className="new-chat" onClick={handleNewChat}>
          <Plus size={18} />
          Nouvelle conversation
        </button>

        <div className="nav-label">ESPACE DE TRAVAIL</div>

        <nav className="navigation">
          {navigation.map(({ name, icon: Icon }) => (
            <button
              key={name}
              className={`nav-item ${section === name ? 'active' : ''}`}
              onClick={() => {
                setSection(name);
                setMenuOpen(false);
              }}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{name}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <button
            className={`nav-item ${section === 'Paramètres' ? 'active' : ''}`}
            onClick={() => {
              setSection('Paramètres');
              setMenuOpen(false);
            }}
          >
            <Settings size={18} />
            <span>Paramètres</span>
          </button>

          <div className="profile-card">
            <div className="profile-avatar">Y</div>
            <div className="profile-info">
              <strong>Mon espace</strong>
              <span>Compte personnel</span>
            </div>
            <ChevronDown size={16} />
          </div>
        </div>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-button menu-toggle"
              onClick={() => setMenuOpen(true)}
              aria-label="Ouvrir le menu"
            >
              <Menu size={21} />
            </button>
            <span className="topbar-section">{section}</span>
          </div>

          <div className="topbar-actions">
            <span className="status-indicator">
              <i />
              Espace YALDO
            </span>
            <button
              className="icon-button theme-toggle"
              onClick={() => setDark(!dark)}
              aria-label="Changer de thème"
            >
              {dark ? <Sun size={19} /> : <Moon size={19} />}
            </button>
          </div>
        </header>

        <div className="main-content">
          {section === 'Accueil' && (
            <div className="home-view">
              {messages.length === 0 ? (
                <div className="welcome-block">
                  <div className="welcome-emblem">
                    <Sparkles size={25} strokeWidth={1.4} />
                  </div>

                  <div className="eyebrow">
                    INTELLIGENCE • CRÉATION • INNOVATION
                  </div>

                  <h1>
                    Les idées prennent
                    <br />
                    <span>une nouvelle dimension.</span>
                  </h1>

                  <p>
                    Réfléchissez, explorez, apprenez et construisez.
                    Quel sera votre prochain projet ?
                  </p>
                </div>
              ) : (
                <div
                  style={{
                    width: '100%',
                    maxWidth: 760,
                    margin: '0 auto 24px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 14
                  }}
                >
                  {messages.map((item, idx) => (
                    <div
                      key={idx}
                      style={{
                        alignSelf:
                          item.role === 'user' ? 'flex-end' : 'flex-start',
                        maxWidth: '88%',
                        padding: '12px 16px',
                        borderRadius: 14,
                        whiteSpace: 'pre-wrap',
                        lineHeight: 1.55,
                        background:
                          item.role === 'user'
                            ? 'rgba(196, 154, 108, 0.22)'
                            : 'rgba(255, 255, 255, 0.06)',
                        border: '1px solid rgba(196, 154, 108, 0.28)'
                      }}
                    >
                      <div
                        style={{
                          fontSize: 11,
                          opacity: 0.7,
                          marginBottom: 4,
                          fontWeight: 600,
                          letterSpacing: '0.06em'
                        }}
                      >
                        {item.role === 'user' ? 'VOUS' : 'YALDO'}
                      </div>
                      <div>{item.content}</div>
                    </div>
                  ))}

                  {loading && (
                    <div
                      style={{
                        alignSelf: 'flex-start',
                        padding: '10px 14px',
                        borderRadius: 12,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        opacity: 0.85,
                        border: '1px solid rgba(196, 154, 108, 0.2)'
                      }}
                    >
                      <Loader2 size={16} />
                      <span>YALDO réfléchit...</span>
                    </div>
                  )}

                  {error && (
                    <div
                      style={{
                        padding: '10px 14px',
                        borderRadius: 10,
                        background: 'rgba(220, 60, 60, 0.14)',
                        border: '1px solid rgba(220, 60, 60, 0.4)',
                        color: '#ff9b9b',
                        fontSize: 14
                      }}
                    >
                      {error}
                    </div>
                  )}
                </div>
              )}

              <div className="conversation-area">
                <div className="conversation-heading">
                  <span>VOTRE ESPACE DE CONVERSATION</span>
                  <span className="private-label">Espace personnel</span>
                </div>

                <form className="composer" onSubmit={handleSubmit}>
                  <textarea
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                    placeholder="Posez une question, partagez une idée, décrivez un projet..."
                    rows={3}
                  />

                  <div className="composer-bottom">
                    <div className="composer-tools">
                      <button
                        type="button"
                        className="composer-tool"
                        onClick={() =>
                          alert(
                            'Le téléchargement de fichiers sera ajouté prochainement.'
                          )
                        }
                      >
                        <Paperclip size={17} />
                        <span>Joindre</span>
                      </button>
                    </div>

                    <button
                      type="submit"
                      className="send-button"
                      disabled={!message.trim() || loading}
                      aria-label="Envoyer le message"
                    >
                      <ArrowUp size={20} />
                    </button>
                  </div>
                </form>

                <div className="composer-note">
                  YALDO peut se tromper. Vérifiez les informations importantes.
                </div>
              </div>

              {messages.length === 0 && (
                <div className="quick-access">
                  <div className="quick-access-title">
                    EXPLORER LES POSSIBILITÉS
                  </div>
                  <div className="quick-grid">
                    <button
                      onClick={() => setSection('Outils')}
                      className="quick-item"
                    >
                      <span className="quick-icon">
                        <Search size={19} />
                      </span>
                      <span>
                        <strong>Recherche</strong>
                        <small>Explorer le web</small>
                      </span>
                    </button>

                    <button
                      onClick={() => setSection('Outils')}
                      className="quick-item"
                    >
                      <span className="quick-icon">
                        <Sparkles size={19} />
                      </span>
                      <span>
                        <strong>Création</strong>
                        <small>Images et idées</small>
                      </span>
                    </button>

                    <button
                      onClick={() => setSection('Fichiers')}
                      className="quick-item"
                    >
                      <span className="quick-icon">
                        <FolderOpen size={19} />
                      </span>
                      <span>
                        <strong>Documents</strong>
                        <small>Créer et organiser</small>
                      </span>
                    </button>

                    <button
                      onClick={() => setSection('Outils')}
                      className="quick-item"
                    >
                      <span className="quick-icon">
                        <Wrench size={19} />
                      </span>
                      <span>
                        <strong>Ingénierie</strong>
                        <small>Analyser et concevoir</small>
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {section !== 'Accueil' && (
            <div className="empty-section">
              <div className="empty-icon">
                {section === 'Historique' && <MessageSquare size={26} />}
                {section === 'Fichiers' && <FolderOpen size={26} />}
                {section === 'Outils' && <Wrench size={26} />}
                {section === 'Paramètres' && <Settings size={26} />}
              </div>
              <h2>{section}</h2>
              <p>
                Cet espace sera développé dans une prochaine étape.
                Son fonctionnement sera intégré à l'écosystème YALDO.
              </p>
              <button onClick={() => setSection('Accueil')}>
                Retour à l'accueil
              </button>
            </div>
          )}
        </div>

        <footer className="workspace-footer">
          <span>YALDO</span>
          <span>Intelligence • Création • Innovation</span>
        </footer>
      </section>
    </main>
  );
}

export default App;
