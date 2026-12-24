function App() {
  return (
    <main className="app">
      <header className="app-header">
        <div className="brand">
          <span className="brand-name">YALDO</span>
          <span className="brand-tagline">
            Intelligence • Création • Innovation
          </span>
        </div>
      </header>

      <section className="welcome-section">
        <p className="welcome-label">VOTRE ESPACE INTELLIGENT</p>

        <h1>
          Bienvenue sur <span>YALDO</span>
        </h1>

        <p className="welcome-description">
          Explorez, réfléchissez, créez et donnez vie à vos idées.
        </p>
      </section>

      <section className="chat-section">
        <div className="chat-placeholder">
          <p>Votre prochaine idée commence ici.</p>
        </div>

        <div className="chat-composer">
          <input
            type="text"
            placeholder="Posez votre question à YALDO..."
            aria-label="Votre message"
          />
          <button type="button" aria-label="Envoyer">
            ↑
          </button>
        </div>
      </section>

      <footer className="app-footer">
        <span>YALDO</span>
        <span>Intelligence • Création • Innovation</span>
      </footer>
    </main>
  );
}

export default App;
