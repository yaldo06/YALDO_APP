import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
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
  ArrowDown,
  Trash2,
  Volume2,
  VolumeX,
  Copy,
  Check,
  RotateCcw
} from 'lucide-react';
import {
  sendChatMessage,
  type ChatMessage,
  type ToolMode
} from '../services/yaldoApi';
import { RichMessage, ThinkingDots } from './components/RichMessage';
import { Settings as SettingsPanel } from './components/Settings';
import { readFile } from './components/readFile';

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

function MenuHalfBarIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <line
        x1="2.5"
        y1="6"
        x2="15.5"
        y2="6"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <line
        x1="2.5"
        y1="12"
        x2="10.5"
        y2="12"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}

function NewChatMarkIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path
        d="M3.2 5.2A2.2 2.2 0 0 1 5.4 3h7.2a2.2 2.2 0 0 1 2.2 2.2v5.4a2.2 2.2 0 0 1-2.2 2.2H8.4l-3.1 2.3v-2.3H5.4a2.2 2.2 0 0 1-2.2-2.2V5.2Z"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinejoin="round"
      />
      <path
        d="M9 5.6v4.6M6.7 7.9h4.6"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
      />
    </svg>
  );
}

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
    .replace(/^\s*--+\s*$/gm, '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/\|/g, ' ')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function accountEmail(): string {
  try {
    return JSON.parse(localStorage.getItem('yaldo_session') || '{}').user?.email || '';
  } catch {
    return '';
  }
}

function App() {
  const [dark, setDark] = useState(() => localStorage.getItem('yaldo_theme') !== 'clair');
  useEffect(() => {
    localStorage.setItem('yaldo_theme', dark ? 'sombre' : 'clair');
  }, [dark]);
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
  const [attachedText, setAttachedText] = useState('');
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [showScrollDown, setShowScrollDown] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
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

  async function handleCopyMessage(idx: number, text: string) {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1500);
    } catch {
      setError('Impossible de copier dans le presse-papiers.');
    }
  }

  useEffect(() => {
    return () => stopSpeech();
  }, []);

  useEffect(() => {
    stopSpeech();
  }, [section]);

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
        localStorage.setItem(
          STORAGE_KEY,
          // Les images générées sont trop lourdes pour être sauvegardées
          JSON.stringify(next, (key, value) =>
            key === 'images' && Array.isArray(value)
              ? value.filter((u: string) => !u.startsWith('data:'))
              : value
          )
        );
      } catch {
        // Ignore quota errors
      }
      return next;
    });
  }, [messages, activeConvId, activeMode]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollDown(distanceFromBottom > 160);
  }

  function resizeComposer() {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 108)}px`;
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

  async function runPrompt(promptText: string, baseHistory: ChatMessage[]) {
    stopSpeech();
    setError(null);
    setLoading(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const { reply, images } = await sendChatMessage(promptText, baseHistory, {
        mode: activeMode,
        signal: controller.signal,
        onToken: (text) =>
          setMessages([...baseHistory, { role: 'assistant', content: text }])
      });
      setMessages([
        ...baseHistory,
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

  async function handleRegenerate() {
    if (loading || messages.length === 0) return;
    const lastUserIdx = [...messages]
      .map((m, i) => ({ m, i }))
      .reverse()
      .find((entry) => entry.m.role === 'user')?.i;

    if (lastUserIdx === undefined) return;
    const promptText = messages[lastUserIdx].content;
    const historyBeforeReply = messages.slice(0, lastUserIdx + 1);
    setMessages(historyBeforeReply);
    await runPrompt(promptText, historyBeforeReply.slice(0, -1));
  }

  async function submitCurrentMessage() {
    const rawText = message.trim();
    if (!rawText || loading) return;

    const fullPrompt = attachedFileName
      ? `${rawText}\n\n[Fichier joint : ${attachedFileName}]\n${attachedText}`
      : rawText;

    const nextHistory: ChatMessage[] = [
      ...messages,
      { role: 'user', content: fullPrompt }
    ];

    setMessages(nextHistory);
    setMessage('');
    setAttachedFileName(null);
    if (textareaRef.current) textareaRef.current.style.height = 'auto';

    await runPrompt(fullPrompt, nextHistory);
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

  const floatingPillStyle = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 38,
    height: 38,
    padding: 0,
    borderRadius: 999,
    border: '1px solid rgba(196, 154, 108, 0.34)',
    backdropFilter: 'blur(14px)',
    WebkitBackdropFilter: 'blur(14px)',
    background: dark ? 'rgba(28, 22, 17, 0.88)' : 'rgba(255, 255, 255, 0.9)',
    color: dark ? '#f4ece1' : '#1b1612',
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.32)',
    cursor: 'pointer'
  } as const;

  const lastAssistantIdx = [...messages]
    .map((m, i) => ({ m, i }))
    .reverse()
    .find((entry) => entry.m.role === 'assistant')?.i;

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

          <button className="nav-item" onClick={() => setDark(!dark)}>
            {dark ? <Sun size={18} /> : <Moon size={18} />}
            <span>{dark ? 'Mode clair' : 'Mode sombre'}</span>
          </button>

          <div
            className="profile-card"
            role="button"
            tabIndex={0}
            style={{ cursor: 'pointer' }}
            onClick={() => {
              setSection('Paramètres');
              setMenuOpen(false);
            }}
          >
            <div className="profile-avatar">Y</div>
            <div className="profile-info">
              <strong>Mon espace</strong>
              <span>{accountEmail() || 'Se connecter'}</span>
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
          minHeight: 0,
          width: '100%',
          overflow: 'hidden'
        }}
      >
        {!menuOpen && (
          <div
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              zIndex: 20,
              padding: 'max(12px, env(safe-area-inset-top)) 14px 18px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              pointerEvents: 'none',
              background: dark
                ? 'linear-gradient(to bottom, rgba(16,13,10,0.94) 55%, rgba(16,13,10,0))'
                : 'linear-gradient(to bottom, rgba(250,248,245,0.94) 55%, rgba(250,248,245,0))'
            }}
          >
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Ouvrir le menu"
              style={{ ...floatingPillStyle, pointerEvents: 'auto' }}
            >
              <MenuHalfBarIcon />
            </button>

            <button
              type="button"
              onClick={handleNewChat}
              aria-label="Nouveau chat"
              style={{ ...floatingPillStyle, pointerEvents: 'auto' }}
            >
              <NewChatMarkIcon />
            </button>
          </div>
        )}

        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="main-content"
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            overflowX: 'hidden',
            WebkitOverflowScrolling: 'touch',
            paddingTop: 76,
            paddingBottom: 28,
            paddingLeft: 'clamp(12px, 3vw, 28px)',
            paddingRight: 'clamp(12px, 3vw, 28px)'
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

                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'center',
                      gap: 8,
                      marginTop: 18
                    }}
                  >
                    {TOOL_ITEMS.map(({ mode, label, starter, icon: Icon }) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => selectTool(mode, starter)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '7px 12px',
                          borderRadius: 999,
                          border: '1px solid rgba(196, 154, 108, 0.28)',
                          background:
                            activeMode === mode
                              ? 'rgba(196, 154, 108, 0.22)'
                              : 'rgba(255, 255, 255, 0.03)',
                          color: 'inherit',
                          fontSize: 12.5,
                          cursor: 'pointer'
                        }}
                      >
                        <Icon size={14} />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    width: '100%',
                    maxWidth: 820,
                    minWidth: 0,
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
                          maxWidth: 'min(84%, 640px)',
                          minWidth: 0,
                          padding: '10px 16px',
                          borderRadius: 20,
                          whiteSpace: 'pre-wrap',
                          overflowWrap: 'anywhere',
                          wordBreak: 'break-word',
                          lineHeight: 1.48,
                          fontSize: 'clamp(14px, 1.8vw, 15.5px)',
                          background: dark
                            ? 'rgba(196, 154, 108, 0.2)'
                            : 'rgba(196, 154, 108, 0.18)',
                          border: '1px solid rgba(196, 154, 108, 0.34)'
                        }}
                      >
                        {/* le contenu du fichier est envoyé mais pas affiché */}
                        {item.content.replace(/(\[Fichier joint : [^\n]*\])\n[\s\S]*$/, '$1')}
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
                            onClick={() => void handleCopyMessage(idx, item.content)}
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

                          {idx === lastAssistantIdx && !loading && (
                            <button
                              type="button"
                              onClick={() => void handleRegenerate()}
                              aria-label="Régénérer la réponse"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5,
                                padding: '4px 9px',
                                borderRadius: 999,
                                border: '1px solid rgba(196, 154, 108, 0.24)',
                                background: 'transparent',
                                color: 'inherit',
                                fontSize: 12,
                                opacity: 0.85,
                                cursor: 'pointer'
                              }}
                            >
                              <RotateCcw size={13} />
                              <span>Régénérer</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  )}

                  {loading && messages[messages.length - 1]?.role !== 'assistant' && (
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

                  <div style={{ height: 116, flexShrink: 0 }} />
                  <div ref={bottomRef} />
                </div>
              )}
            </div>
          )}

          {section === 'Historique' && (
            <div style={{ width: '100%', maxWidth: 820, margin: '0 auto' }}>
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

          {section === 'Paramètres' && (
            <SettingsPanel
              dark={dark}
              onToggleDark={() => setDark(!dark)}
              onClear={() => {
                localStorage.removeItem(STORAGE_KEY);
                // Recharge l'état : conversation en cours comprise
                window.location.reload();
              }}
            />
          )}

          {section !== 'Accueil' && section !== 'Historique' && section !== 'Paramètres' && (
            <div className="empty-section">
              <div className="empty-icon">
                {section === 'Fichiers' && <FolderOpen size={26} />}
                {section === 'Outils' && <Wrench size={26} />}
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

        {section === 'Accueil' && !menuOpen && (
          <div
            style={{
              position: 'fixed',
              left: 0,
              right: 0,
              bottom: 0,
              zIndex: 15,
              padding: '22px 14px max(14px, env(safe-area-inset-bottom))',
              pointerEvents: 'none',
              background: dark
                ? 'linear-gradient(to top, rgba(16,13,10,0.98) 62%, rgba(16,13,10,0))'
                : 'linear-gradient(to top, rgba(250,248,245,0.98) 62%, rgba(250,248,245,0))'
            }}
          >
            <div style={{ maxWidth: 820, margin: '0 auto', pointerEvents: 'auto' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  marginBottom: 6,
                  minHeight: 24
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  {activeMode !== 'chat' && (
                    <button
                      type="button"
                      onClick={() => setActiveMode('chat')}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        border: '1px solid rgba(196, 154, 108, 0.35)',
                        borderRadius: 999,
                        padding: '3px 9px',
                        fontSize: 11,
                        background: 'rgba(196, 154, 108, 0.18)',
                        color: 'inherit',
                        cursor: 'pointer'
                      }}
                    >
                      <span>{activeToolMeta?.label}</span>
                      <X size={11} />
                    </button>
                  )}

                  {attachedFileName && (
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: 12,
                        padding: '3px 10px',
                        borderRadius: 999,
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
                </div>

                {showScrollDown && (
                  <button
                    type="button"
                    onClick={() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' })}
                    aria-label="Aller en bas"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: 30,
                      height: 30,
                      borderRadius: '50%',
                      border: '1px solid rgba(196, 154, 108, 0.35)',
                      background: dark ? 'rgba(28, 22, 17, 0.92)' : 'rgba(255, 255, 255, 0.92)',
                      color: 'inherit',
                      cursor: 'pointer'
                    }}
                  >
                    <ArrowDown size={15} />
                  </button>
                )}
              </div>

              <form
                onSubmit={handleSubmit}
                style={{
                  display: 'flex',
                  alignItems: 'flex-end',
                  gap: 8,
                  width: '100%',
                  minWidth: 0,
                  padding: '6px 8px 6px 10px',
                  borderRadius: 26,
                  backdropFilter: 'blur(16px)',
                  WebkitBackdropFilter: 'blur(16px)',
                  border: '1px solid rgba(196, 154, 108, 0.38)',
                  boxShadow: '0 10px 30px rgba(0, 0, 0, 0.38)',
                  background: dark
                    ? 'rgba(28, 22, 17, 0.94)'
                    : 'rgba(255, 255, 255, 0.94)'
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    // permet de rechoisir le même fichier ensuite
                    e.target.value = '';
                    if (!f) return;
                    void readFile(f).then((text) => {
                      setError(null);
                      setAttachedFileName(f.name);
                      setAttachedText(
                        text.length > 8000
                          ? `${text.slice(0, 8000)}\n[Fichier coupé : seul le début a été lu]`
                          : text
                      );
                    }).catch((err: Error) => setError(err.message));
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
                  placeholder="Demander à YALDO..."
                  rows={1}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    border: 'none',
                    outline: 'none',
                    background: 'transparent',
                    color: 'inherit',
                    resize: 'none',
                    fontSize: 15,
                    lineHeight: 1.38,
                    padding: '6px 4px',
                    maxHeight: 108
                  }}
                />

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
