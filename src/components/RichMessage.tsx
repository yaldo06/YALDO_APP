export function ThinkingDots() {
  return (
    <div
      aria-label="En cours"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        padding: '6px 10px',
      }}
    >
      <style>{`
        @keyframes yaldoPulseDot {
          0%, 80%, 100% { transform: scale(0.65); opacity: 0.35; }
          40% { transform: scale(1); opacity: 1; }
        }
      `}</style>
      {[0, 1, 2].map((d) => (
        <i
          key={d}
          style={{
            width: 6,
            height: 6,
            borderRadius: '50%',
            background: '#e2ba8c',
            display: 'inline-block',
            animation: `yaldoPulseDot 1.2s ease-in-out ${d * 0.18}s infinite`,
          }}
        />
      ))}
    </div>
  );
}
