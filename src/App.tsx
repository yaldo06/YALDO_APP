import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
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
  Square,
  Sparkles,
  X,
  ChevronDown,
  Trash2
} from 'lucide-react';
import {
  sendChatMessage,
  type ChatMessage,
  type ToolMode
} from '../services/yaldoApi';
import { RichMessage, ThinkingDots } from './components/RichMessage';

type Section = 'Accueil' | 'Historique' | 'Fichiers' | 'Outils' | 'Paramètres';

interface Conversation {
  id: string;
  title: string;
  mode: ToolMode;
  updatedAt: number;
  messages: ChatMessage[];
}

const STORAGE_KEY = 'yaldo_conversations_v1';

const TOOL_ITEMS: Array<{
  mode: ToolMode;
  label: string;
  subtitle: string;
  starter: string;
  icon: typeof Search;
}> = [
  {
    mode: 'recherche',
    label: 'Recherche',
    subtitle: 'Explorer le web',
    starter: 'Compare en tableau les meilleures options pour ',
    icon: Search
  },
  {
    mode: 'creation',
    label: 'Création',
    subtitle: 'Images et idées',
    starter: 'Propose un concept visuel et une image pour ',
    icon: Sparkles
  },
  {
    mode: 'documents',
    label: 'Documents',
    subtitle: 'Créer et organiser',
    starter: 'Structure un document clair avec tableau récapitulatif sur ',
    icon: FolderOpen
  },
  {
    mode: 'ingenierie',
    label: 'Ingénierie',
    subtitle: 'Analyser et concevoir',
    starter: "Analyse l'architecture et les compromis de ",
    icon: Wrench
  }
];

function createId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function loadConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Conversation[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function App() {
  const [dark, setDark] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [section, setSection] = useState<Section>('Accueil');
  const [activeMode, setActiveMode] = useState<ToolMode>('chat');

  const [conversations, setConversations] = useState<Conversation[]>(() =>
    loadConversations()
  );
  const [activeConvId, setActiveConvId] = useState<string>(() => {
    const existing = loadConversations();
    return existing[0]?.id ?? createId();
  });

  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const existing = loadConversations();
    return existing[0]?.messages ?? [];
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attachedFileName, setAttachedFileName] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (messages.length === 0) return;
    const title =
      messages.find((m) => m.role === 'user')?.content.slice(0, 42) ||
      'Nouvelle conversation';

    setConversations((prev) => {
      const updated: Conversation = {
        id: activeConvId,
        title,
        mode: activeMode,
        updatedAt: Date.now(),
        messages
      };
      const rest = prev.filter((c) => c.id !== activeConvId);
      const next = [updated, ...rest].slice(0, 30);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota errors
      }
      return next;
    });
  }, [messages, activeConvId, activeMode]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  function resizeComposer() {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 210)}px`;
  }

  function selectTool(mode: ToolMode, starter?: string) {
    setActiveMode(mode);
    setSection('Accueil');
    setMenuOpen(false);
    if (starter && !message.trim()) {
      setMessage(starter);
      setTimeout(() => {
        resizeComposer();
        textareaRef.current?.focus();
      }, 0);
    }
  }

  function handleNewChat() {
    abortRef.current?.abort();
    setActiveConvId(createId());
    setActiveMode('chat');
    setSection('Accueil');
    setMessage('');
    setMessages([]);
    setAttachedFileName(null);
    setError(null);
    setLoading(false);
    setMenuOpen(false);
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
  }

  function handleStop() {
    abortRef.current?.abort();
    setLoading(false);
  }

  async function submitCurrentMessage() {
    const rawText = message.trim();
    if (!rawText || loading) return;

    const fullPrompt = attachedFileName
      ? `${rawText}\n\n[Fichier joint : ${attachedFileName}]`
      : rawText;

    const nextHistory: ChatMessage[] = [
      ...messages,
      { role: 'user', content: fullPrompt }
    ];

    setMessages(nextHistory);
    setMessage('');
    setAttachedFileName(null);
    setError(null);
    setLoading(true);
    if (textareaRef.current) textareaRef.current.style.height = 'auto';

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const { reply, images } = await sendChatMessage(fullPrompt, messages, {
        mode: activeMode,
        signal: controller.signal
      });
      setMessages([
        ...nextHistory,
        {
          role: 'assistant',
          content: reply || 'Aucune réponse reçue du moteur YALDO.',
          images
        }
      ]);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        setError('Génération interrompue.');
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Impossible de joindre le moteur YALDO.'
        );
      }
    } finally {
      setLoading(false);
      abortRef.current = null;
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void submitCurrentMessage();
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void submitCurrentMessage();
    }
  }

  const activeToolMeta = TOOL_ITEMS.find((t) => t.mode === activeMode);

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
          <button
            className={`nav-item ${section === 'Accueil' && activeMode === 'chat' ? 'active' : ''}`}
            onClick={() => {
              setActiveMode('chat');
              setSection('Accueil');
              setMenuOpen(false);
            }}
          >
            <MessageSquare size={18} strokeWidth={1.8} />
            <span>Accueil</span>
          </button>

          <button
            className={`nav-item ${section === 'Historique' ? 'active' : ''}`}
            onClick={() => {
              setSection('Historique');
              setMenuOpen(false);
            }}
          >
            <Search size={18} strokeWidth={1.8} />
            <span>Historique</span>
          </button>

          <button
            className={`nav-item ${section === 'Fichiers' ? 'active' : ''}`}
            onClick={() => {
              setSection('Fichiers');
              setMenuOpen(false);
            }}
          >
            <FolderOpen size={18} strokeWidth={1.8} />
            <span>Fichiers</span>
          </button>
        </nav>

        <div className="nav-label">OUTILS</div>

        <nav className="navigation">
          {TOOL_ITEMS.map(({ mode, label, starter, icon: Icon }) => (
            <button
              key={mode}
              className={`nav-item ${section === 'Accueil' && activeMode === mode ? 'active' : ''}`}
              onClick={() => selectTool(mode, starter)}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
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
            <span className="topbar-section">
              {section === 'Accueil' && activeToolMeta
                ? `${section} • ${activeToolMeta.label}`
                : section}
            </span>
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
                    maxWidth: 780,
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
                        maxWidth: item.role === 'user' ? '85%' : '96%',
                        width: item.role === 'assistant' ? '100%' : 'auto',
                        padding: '12px 16px',
                        borderRadius: 14,
                        background:
                          item.role === 'user'
                            ? 'rgba(196, 154, 108, 0.22)'
                            : 'rgba(255, 255, 255, 0.05)',
                        border: '1px solid rgba(196, 154, 108, 0.26)'
                      }}
                    >
                      <div
                        style={{
                          fontSize: 11,
                          opacity: 0.7,
                          marginBottom: 6,
                          fontWeight: 600,
                          letterSpacing: '0.06em'
                        }}
                      >
                        {item.role === 'user' ? 'VOUS' : 'YALDO'}
                      </div>
                      {item.role === 'user' ? (
                        <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.55 }}>
                          {item.content}
                        </div>
                      ) : (
                        <RichMessage content={item.content} images={item.images} />
                      )}
                    </div>
                  ))}

                  {loading && (
                    <div style={{ alignSelf: 'flex-start' }}>
                      <ThinkingDots
                        label={
                          activeMode === 'creation'
                            ? 'YALDO prépare la création'
                            : activeMode === 'recherche'
                              ? 'YALDO compare les sources'
                              : 'YALDO réfléchit'
                        }
                      />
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
                  <div ref={bottomRef} />
                </div>
              )}

              <div className="conversation-area">
                <div className="conversation-heading">
                  <span>VOTRE ESPACE DE CONVERSATION</span>
                  <span className="private-label">
                    {activeToolMeta ? `Outil : ${activeToolMeta.label}` : 'Espace personnel'}
                  </span>
                </div>

                <form className="composer" onSubmit={handleSubmit}>
                  <input
                    ref={fileInputRef}
                    type="file"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      setAttachedFileName(f ? f.name : null);
                    }}
                  />

                  <textarea
                    ref={textareaRef}
                    value={message}
                    onChange={(event) => {
                      setMessage(event.target.value);
                      resizeComposer();
                    }}
                    onKeyDown={handleComposerKeyDown}
                    placeholder="Posez une question, partagez une idée, décrivez un projet..."
                    rows={1}
                  />

                  {attachedFileName && (
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: 12,
                        padding: '4px 10px',
                        borderRadius: 8,
                        marginBottom: 8,
                        background: 'rgba(196, 154, 108, 0.16)'
                      }}
                    >
                      <span>{attachedFileName}</span>
                      <button
                        type="button"
                        onClick={() => setAttachedFileName(null)}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: 'inherit',
                          cursor: 'pointer',
                          padding: 0
                        }}
                        aria-label="Retirer le fichier"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  )}

                  <div className="composer-bottom">
                    <div className="composer-tools">
                      <button
                        type="button"
                        className="composer-tool"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <Paperclip size={17} />
                        <span>Joindre</span>
                      </button>

                      {activeMode !== 'chat' && (
                        <button
                          type="button"
                          className="composer-tool"
                          onClick={() => setActiveMode('chat')}
                        >
                          <X size={14} />
                          <span>{activeToolMeta?.label}</span>
                        </button>
                      )}
                    </div>

                    {loading ? (
                      <button
                        type="button"
                        className="send-button"
                        onClick={handleStop}
                        aria-label="Arrêter la génération"
                      >
                        <Square size={16} />
                      </button>
                    ) : (
                      <button
                        type="submit"
                        className="send-button"
                        disabled={!message.trim()}
                        aria-label="Envoyer le message"
                      >
                        <ArrowUp size={20} />
                      </button>
                    )}
                  </div>
                </form>

                <div className="composer-note">
                  Entrée pour envoyer • Maj+Entrée pour un saut de ligne • YALDO peut se tromper.
                </div>
              </div>

              {messages.length === 0 && (
                <div className="quick-access">
                  <div className="quick-access-title">
                    EXPLORER LES POSSIBILITÉS
                  </div>
                  <div className="quick-grid">
                    {TOOL_ITEMS.map(({ mode, label, subtitle, starter, icon: Icon }) => (
                      <button
                        key={mode}
                        onClick={() => selectTool(mode, starter)}
                        className="quick-item"
                      >
                        <span className="quick-icon">
                          <Icon size={19} />
                        </span>
                        <span>
                          <strong>{label}</strong>
                          <small>{subtitle}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {section === 'Historique' && (
            <div style={{ width: '100%', maxWidth: 760, margin: '0 auto' }}>
              <h2 style={{ marginBottom: 14 }}>Historique local</h2>
              {conversations.length === 0 ? (
                <p style={{ opacity: 0.75 }}>Aucune conversation enregistrée.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {conversations.map((conv) => (
                    <div
                      key={conv.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '12px 14px',
                        borderRadius: 12,
                        border: '1px solid rgba(196, 154, 108, 0.25)',
                        background: 'rgba(255,255,255,0.04)'
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveConvId(conv.id);
                          setActiveMode(conv.mode);
                          setMessages(conv.messages);
                          setSection('Accueil');
                        }}
                        style={{
                          flex: 1,
                          textAlign: 'left',
                          background: 'transparent',
                          border: 'none',
                          color: 'inherit',
                          cursor: 'pointer'
                        }}
                      >
                        <strong>{conv.title}</strong>
                        <div style={{ fontSize: 12, opacity: 0.7 }}>
                          {conv.messages.length} messages • Mode {conv.mode}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConversations((prev) => {
                            const next = prev.filter((c) => c.id !== conv.id);
                            localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
                            return next;
                          });
                        }}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: '#ff9b9b',
                          cursor: 'pointer'
                        }}
                        aria-label="Supprimer la conversation"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {section !== 'Accueil' && section !== 'Historique' && (
            <div className="empty-section">
              <div className="empty-icon">
                {section === 'Fichiers' && <FolderOpen size={26} />}
                {section === 'Outils' && <Wrench size={26} />}
                {section === 'Paramètres' && <Settings size={26} />}
              </div>
              <h2>{section}</h2>
              <p>
                Cet espace sera développé dans une prochaine étape.
                Son fonctionnement sera intégré à l&apos;écosystème YALDO.
              </p>
              <button onClick={() => setSection('Accueil')}>
                Retour à l&apos;accueil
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
