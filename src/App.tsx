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
  Trash2,
  Volume2,
  VolumeX,
  Copy,
  Check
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
  starter: string;
  icon: typeof Search;
}> = [
  { mode: 'recherche', label: 'Recherche', starter: 'Compare en tableau ', icon: Search },
  { mode: 'creation', label: 'Création', starter: 'Crée un concept visuel pour ', icon: Sparkles },
  { mode: 'documents', label: 'Documents', starter: 'Structure un document sur ', icon: FolderOpen },
  { mode: 'ingenierie', label: 'Ingénierie', starter: "Analyse l'architecture de ", icon: Wrench }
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

function stripMarkdownForSpeech(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' bloc de code ')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' illustration ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/#{1,4}\s+/g, '')
    .replace(/^\s*--\s*$/gm, '')
    .replace(/\|/g, ' ')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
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
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  function stopSpeech() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingIdx(null);
  }

  function toggleSpeak(idx: number, text: string) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setError("La lecture vocale n'est pas supportée sur cet appareil.");
      return;
    }

    if (speakingIdx === idx) {
      stopSpeech();
      return;
    }

    stopSpeech();
    const cleaned = stripMarkdownForSpeech(text);
    if (!cleaned) return;

    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.lang = 'fr-FR';
    utterance.rate = 1.02;
    utterance.onend = () => setSpeakingIdx(null);
    utterance.onerror = () => setSpeakingIdx(null);

    setSpeakingIdx(idx);
    window.speechSynthesis.speak(utterance);
  }

  function handleCopyMessage(idx: number, text: string) {
    navigator.clipboard?.writeText(text);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1500);
  }

  useEffect(() => {
    return () => stopSpeech();
  }, []);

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
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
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
    stopSpeech();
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

    stopSpeech();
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

  const floatingIconButtonStyle = {
    width: 42,
    height: 42,
    padding: 0,
    borderRadius: 15,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    border: '1px solid rgba(226, 186, 140, 0.34)',
    backdropFilter: 'blur(16px)',
    WebkitBackdropFilter: 'blur(16px)',
    background: dark
      ? 'linear-gradient(145deg, rgba(36, 28, 21, 0.88), rgba(20, 16, 12, 0.82))'
      : 'linear-gradient(145deg, rgba(255, 255, 255, 0.92), rgba(242, 236, 227, 0.86))',
    color: dark ? '#f3e5d3' : '#1b1612',
    boxShadow: dark
      ? '0 10px 26px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 226, 188, 0.14)'
      : '0 10px 24px rgba(0, 0, 0, 0.12)',
    cursor: 'pointer'
  } as const;

  return (
    <main
      className={`yaldo ${dark ? 'dark' : 'light'}`}
      style={{ height: '100dvh', overflow: 'hidden' }}
    >
      {menuOpen && (
        <button
          className="mobile-overlay"
          style={{ zIndex: 35 }}
          onClick={() => setMenuOpen(false)}
          aria-label="Fermer le menu"
        />
      )}

      <aside
        className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}
        style={{ zIndex: 40 }}
      >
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
          Nouveau chat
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

          <button
            className="nav-item"
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun size={18} /> : <Moon size={18} />}
            <span>{dark ? 'Mode clair' : 'Mode sombre'}</span>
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

      <section
        className="workspace"
        style={{
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          height: '100dvh',
          overflow: 'hidden'
        }}
      >
        {/* Deux boutons flottants : trois traits à gauche, + sobre à droite */}
        {!menuOpen && (
          <div
            style={{
              position: 'fixed',
              top: 12,
              left: 14,
              right: 14,
              zIndex: 20,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              pointerEvents: 'none'
            }}
          >
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Ouvrir le menu"
              style={{ ...floatingIconButtonStyle, pointerEvents: 'auto' }}
            >
              <Menu size={19} strokeWidth={1.9} />
            </button>

            <button
              type="button"
              onClick={handleNewChat}
              aria-label="Nouveau chat"
              title="Nouveau chat"
              style={{
                ...floatingIconButtonStyle,
                pointerEvents: 'auto',
                background: dark
                  ? 'linear-gradient(145deg, rgba(196, 154, 108, 0.24), rgba(28, 22, 17, 0.88))'
                  : 'linear-gradient(145deg, rgba(196, 154, 108, 0.22), rgba(255, 255, 255, 0.92))'
              }}
            >
              <Plus size={19} strokeWidth={2} />
            </button>
          </div>
        )}

        <div
          className="main-content"
          style={{
            flex: 1,
            overflowY: 'auto',
            paddingTop: 68,
            paddingBottom: 128
          }}
        >
          {section === 'Accueil' && (
            <div className="home-view" style={{ minHeight: '100%' }}>
              {messages.length === 0 ? (
                <div className="welcome-block">
                  <div className="welcome-emblem">
                    <Sparkles size={25} strokeWidth={1.4} />
                  </div>
                  <div className="eyebrow">INTELLIGENCE • CRÉATION • INNOVATION</div>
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
                    margin: '0 auto',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 18
                  }}
                >
                  {messages.map((item, idx) =>
                    item.role === 'user' ? (
                      <div
                        key={idx}
                        style={{
                          alignSelf: 'flex-end',
                          maxWidth: '84%',
                          minWidth: 0,
                          padding: '10px 16px',
                          borderRadius: 20,
                          whiteSpace: 'pre-wrap',
                          overflowWrap: 'anywhere',
                          wordBreak: 'break-word',
                          lineHeight: 1.48,
                          fontSize: 15,
                          background: dark
                            ? 'rgba(196, 154, 108, 0.2)'
                            : 'rgba(196, 154, 108, 0.18)',
                          border: '1px solid rgba(196, 154, 108, 0.34)'
                        }}
                      >
                        {item.content}
                      </div>
                    ) : (
                      <div
                        key={idx}
                        style={{
                          alignSelf: 'flex-start',
                          width: '100%',
                          minWidth: 0,
                          overflowWrap: 'anywhere',
                          wordBreak: 'break-word',
                          padding: '2px 2px 6px'
                        }}
                      >
                        <RichMessage content={item.content} images={item.images} />
                        <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => toggleSpeak(idx, item.content)}
                            aria-label={
                              speakingIdx === idx
                                ? 'Arrêter la lecture'
                                : 'Lire à voix haute'
                            }
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              padding: '4px 9px',
                              borderRadius: 999,
                              border: '1px solid rgba(196, 154, 108, 0.24)',
                              background:
                                speakingIdx === idx
                                  ? 'rgba(196, 154, 108, 0.22)'
                                  : 'transparent',
                              color: 'inherit',
                              fontSize: 12,
                              opacity: 0.85,
                              cursor: 'pointer'
                            }}
                          >
                            {speakingIdx === idx ? (
                              <>
                                <VolumeX size={13} />
                                <span>Arrêter</span>
                              </>
                            ) : (
                              <>
                                <Volume2 size={13} />
                                <span>Écouter</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleCopyMessage(idx, item.content)}
                            aria-label="Copier la réponse"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              padding: '4px 9px',
                              borderRadius: 999,
                              border: '1px solid rgba(196, 154, 108, 0.24)',
                              background:
                                copiedIdx === idx
                                  ? 'rgba(196, 154, 108, 0.22)'
                                  : 'transparent',
                              color: 'inherit',
                              fontSize: 12,
                              opacity: 0.85,
                              cursor: 'pointer'
                            }}
                          >
                            {copiedIdx === idx ? (
                              <>
                                <Check size={13} />
                                <span>Copié</span>
                              </>
                            ) : (
                              <>
                                <Copy size={13} />
                                <span>Copier</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    )
                  )}

                  {loading && (
                    <div style={{ alignSelf: 'flex-start' }}>
                      <ThinkingDots />
                    </div>
                  )}

                  {error && (
                    <div
                      style={{
                        padding: '10px 14px',
                        borderRadius: 14,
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
                        borderRadius: 14,
                        border: '1px solid rgba(196, 154, 108, 0.25)',
                        background: 'rgba(255,255,255,0.04)'
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          stopSpeech();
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

        {/* Voile dégradé sous la pilule du bas pour éviter tout texte collé/illisible */}
        {section === 'Accueil' && !menuOpen && (
          <div
            style={{
              position: 'fixed',
              left: 0,
              right: 0,
              bottom: 0,
              zIndex: 5,
              padding: '28px 14px 14px',
              pointerEvents: 'none',
              background: dark
                ? 'linear-gradient(to top, rgba(16,13,10,0.96) 58%, rgba(16,13,10,0))'
                : 'linear-gradient(to top, rgba(250,248,245,0.96) 58%, rgba(250,248,245,0))'
            }}
          >
            <div style={{ maxWidth: 780, margin: '0 auto', pointerEvents: 'auto' }}>
              {attachedFileName && (
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    padding: '4px 10px',
                    borderRadius: 999,
                    marginBottom: 6,
                    backdropFilter: 'blur(12px)',
                    background: 'rgba(196, 154, 108, 0.24)',
                    border: '1px solid rgba(196, 154, 108, 0.35)'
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
                    <X size={12} />
                  </button>
                </div>
              )}

              <form
                onSubmit={handleSubmit}
                style={{
                  display: 'flex',
                  alignItems: 'flex-end',
                  gap: 8,
                  padding: '6px 8px 6px 10px',
                  borderRadius: 26,
                  backdropFilter: 'blur(16px)',
                  WebkitBackdropFilter: 'blur(16px)',
                  border: '1px solid rgba(196, 154, 108, 0.38)',
                  boxShadow: '0 10px 30px rgba(0, 0, 0, 0.38)',
                  background: dark
                    ? 'rgba(28, 22, 17, 0.92)'
                    : 'rgba(255, 255, 255, 0.92)'
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    setAttachedFileName(f ? f.name : null);
                  }}
                />

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Joindre un fichier"
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: '50%',
                    border: 'none',
                    background: 'rgba(196, 154, 108, 0.16)',
                    color: 'inherit',
                    display: 'grid',
                    placeItems: 'center',
                    cursor: 'pointer',
                    flexShrink: 0
                  }}
                >
                  <Paperclip size={16} />
                </button>

                <textarea
                  ref={textareaRef}
                  value={message}
                  onChange={(event) => {
                    setMessage(event.target.value);
                    resizeComposer();
                  }}
                  onKeyDown={handleComposerKeyDown}
                  placeholder={
                    activeMode === 'chat'
                      ? 'Demander à YALDO...'
                      : `${activeToolMeta?.label} • Demander à YALDO...`
                  }
                  rows={1}
                  style={{
                    flex: 1,
                    border: 'none',
                    outline: 'none',
                    background: 'transparent',
                    color: 'inherit',
                    resize: 'none',
                    fontSize: 15,
                    lineHeight: 1.38,
                    padding: '6px 2px',
                    maxHeight: 120
                  }}
                />

                {activeMode !== 'chat' && (
                  <button
                    type="button"
                    onClick={() => setActiveMode('chat')}
                    style={{
                      border: '1px solid rgba(196, 154, 108, 0.35)',
                      borderRadius: 999,
                      padding: '4px 8px',
                      fontSize: 11,
                      background: 'rgba(196, 154, 108, 0.16)',
                      color: 'inherit',
                      cursor: 'pointer',
                      flexShrink: 0
                    }}
                  >
                    {activeToolMeta?.label} ×
                  </button>
                )}

                {loading ? (
                  <button
                    type="button"
                    onClick={handleStop}
                    aria-label="Arrêter"
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: '50%',
                      border: 'none',
                      background: '#c49a6c',
                      color: '#14100c',
                      display: 'grid',
                      placeItems: 'center',
                      cursor: 'pointer',
                      flexShrink: 0
                    }}
                  >
                    <Square size={14} />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!message.trim()}
                    aria-label="Envoyer"
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: '50%',
                      border: 'none',
                      background: message.trim()
                        ? '#c49a6c'
                        : 'rgba(196, 154, 108, 0.25)',
                      color: '#14100c',
                      display: 'grid',
                      placeItems: 'center',
                      cursor: message.trim() ? 'pointer' : 'not-allowed',
                      flexShrink: 0
                    }}
                  >
                    <ArrowUp size={18} />
                  </button>
                )}
              </form>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}

export default App;
