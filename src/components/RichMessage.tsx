import { ExternalLink, Copy, Check } from 'lucide-react';
import { useState } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

function isSafeHttpsUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function renderInline(
  text: string,
  brokenImages: Record<string, boolean>,
  onBrokenImage: (src: string) => void
) {
  const tokenRegex =
    /(\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$\$[\s\S]+?\$\$|<br\s*\/?>|<\/?canvas>|!\[[^\]]*\]\([^)]+\)|\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`\n]+`|https?:\/\/[^\s)]+)/gi;
  const parts = text.split(tokenRegex).filter(Boolean);

  return parts.map((part, i) => {
    // Formules mathématiques : \( ... \), \[ ... \] et $$ ... $$
    const math = part.match(/^(\\\[|\\\(|\$\$)([\s\S]+?)(\\\]|\\\)|\$\$)$/);
    if (math) {
      const display = math[1] !== '\\(';
      return (
        <span
          key={i}
          style={display ? { display: 'block', overflowX: 'auto', overflowY: 'hidden' } : undefined}
          dangerouslySetInnerHTML={{
            __html: katex.renderToString(math[2], { displayMode: display, throwOnError: false })
          }}
        />
      );
    }

    if (/^<br\s*\/?>$/i.test(part)) {
      return <br key={i} />;
    }

    if (/^<\/?canvas>$/i.test(part)) {
      return (
        <code
          key={i}
          style={{
            padding: '1px 5px',
            borderRadius: 5,
            background: 'rgba(255,255,255,0.08)',
            fontSize: '0.9em'
          }}
        >
          {part}
        </code>
      );
    }

    const imgMatch = part.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch && isSafeHttpsUrl(imgMatch[2])) {
      const src = imgMatch[2].trim();
      if (brokenImages[src]) return null;
      return (
        <img
          key={i}
          src={src}
          alt={imgMatch[1] || 'Illustration YALDO'}
          loading="lazy"
          onError={() => onBrokenImage(src)}
          style={{
            display: 'block',
            maxWidth: '100%',
            borderRadius: 12,
            margin: '10px 0',
            border: '1px solid rgba(196, 154, 108, 0.25)'
          }}
        />
      );
    }

    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch && isSafeHttpsUrl(linkMatch[2])) {
      return (
        <a
          key={i}
          href={linkMatch[2]}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            color: '#e2ba8c',
            textDecoration: 'underline',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 3
          }}
        >
          <span>{linkMatch[1]}</span>
          <ExternalLink size={12} width={12} height={12} />
        </a>
      );
    }

    if (isSafeHttpsUrl(part)) {
      return (
        <a
          key={i}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            color: '#e2ba8c',
            textDecoration: 'underline',
            wordBreak: 'break-all'
          }}
        >
          {part}
        </a>
      );
    }

    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={i}>{renderInline(part.slice(2, -2), brokenImages, onBrokenImage)}</strong>;
    }

    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={i}>{part.slice(1, -1)}</em>;
    }

    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={i}
          style={{
            padding: '1px 5px',
            borderRadius: 5,
            background: 'rgba(255,255,255,0.08)',
            fontSize: '0.9em'
          }}
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    return <span key={i}>{part.replace(/`/g, '')}</span>;
  });
}

function parseTable(lines: string[]) {
  const rows = lines
    .map((line) =>
      line
        .trim()
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((c) => c.trim())
    )
    .filter((r) => r.some((cell) => cell.length > 0));

  if (rows.length < 2) return null;

  const isSeparator = (row: string[]) =>
    row.every((cell) => /^:?-{2,}:?$/.test(cell));

  const headers = rows[0];
  const body = rows.slice(1).filter((row) => !isSeparator(row));

  if (body.length === 0) return null;

  return { headers, body };
}

// Ouvre la fenêtre d'impression : « Enregistrer au format PDF »
function savePdf(node: HTMLElement) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  const styles = [...document.querySelectorAll('style, link[rel="stylesheet"]')].map((e) => e.outerHTML).join('');
  const copy = node.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('button').forEach((b) => b.remove());
  doc.open();
  doc.write(`<!doctype html><title>YALDO</title>${styles}<style>
    html, body { height: auto !important; overflow: visible !important; background: #fff !important; }
    body * { color: #000 !important; background: transparent !important; }
    pre { white-space: pre-wrap !important; }
    table { width: 100% !important; } th, td { min-width: 0 !important; }
  </style><body>${copy.innerHTML}</body>`);
  doc.close();
  setTimeout(() => {
    frame.contentWindow!.print();
    setTimeout(() => frame.remove(), 60000);
  }, 500);
}

export function RichMessage({
  content,
  images = []
}: {
  content: string;
  images?: string[];
}) {
  const [copiedBlock, setCopiedBlock] = useState<number | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const markBroken = (src: string) => {
    setBrokenImages((prev) => (prev[src] ? prev : { ...prev, [src]: true }));
  };

  // Le nettoyage ne touche jamais l'intérieur des blocs de code
  const normalized = content
    .replace(/\r\n/g, '\n')
    .split(/(```[\s\S]*?(?:```|$))/)
    .map((part) =>
      part.startsWith('```')
        ? part
        : part
            .replace(/\\\[[\s\S]+?\\\]|\$\$[\s\S]+?\$\$/g, (formula) => formula.replace(/\n+/g, ' '))
            .replace(/^\s*--+\s*$/gm, '')
            .replace(/\s+--+\s+(?=#{1,4}\s)/g, '\n\n')
            .replace(/\)\s*>\s+/g, ')\n\n> ')
            .replace(/\n{3,}/g, '\n\n')
    )
    .join('');

  const lines = normalized.split('\n');
  const blocks: Array<
    | { type: 'code'; code: string; lang: string }
    | { type: 'heading'; level: number; text: string }
    | { type: 'quote'; text: string }
    | { type: 'table'; headers: string[]; body: string[][] }
    | { type: 'list'; items: string[] }
    | { type: 'text'; text: string }
  > = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    if (line.trim().startsWith('```')) {
      const lang = line.trim().slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      blocks.push({ type: 'code', code: codeLines.join('\n'), lang });
      i++;
      continue;
    }

    const headingMatch = line.trim().match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2].trim()
      });
      i++;
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      const joinedQuote = quoteLines.join(' ').trim();
      if (joinedQuote) {
        blocks.push({ type: 'quote', text: joinedQuote });
      }
      continue;
    }

    if (line.includes('|') && i + 1 < lines.length && lines[i + 1].includes('|')) {
      const tableLines: string[] = [line];
      i++;
      while (i < lines.length && (lines[i].includes('|') || !lines[i].trim())) {
        if (lines[i].includes('|')) {
          tableLines.push(lines[i]);
        } else if (i + 1 < lines.length && lines[i + 1].includes('|')) {
          // Ignore blank lines inside a table
        } else {
          break;
        }
        i++;
      }
      const parsed = parseTable(tableLines);
      if (parsed) {
        blocks.push({ type: 'table', ...parsed });
        continue;
      }
    }

    if (/^\s*[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*•]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'list', items });
      continue;
    }

    const textLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('```') &&
      !/^(#{1,4})\s+/.test(lines[i].trim()) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !(lines[i].includes('|') && i + 1 < lines.length && lines[i + 1].includes('|'))
    ) {
      textLines.push(lines[i]);
      i++;
    }
    const joined = textLines.join('\n').trim();
    if (joined) blocks.push({ type: 'text', text: joined });
  }

  async function handleCopyCode(idx: number, code: string) {
    try {
      await navigator.clipboard?.writeText(code);
      setCopiedBlock(idx);
      setTimeout(() => setCopiedBlock(null), 1500);
    } catch {
      // Ignore clipboard permission errors
    }
  }

  const validImages = images
    .map((url) => url.trim())
    .filter(
      (url) =>
        (isSafeHttpsUrl(url) || url.startsWith('data:image/jpeg;base64,')) &&
        !brokenImages[url]
    );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, width: '100%', minWidth: 0 }}>
      {blocks.map((block, idx) => {
        if (block.type === 'heading') {
          const size = block.level <= 2 ? 18 : 16;
          return (
            <div
              key={idx}
              style={{
                fontWeight: 700,
                fontSize: size,
                lineHeight: 1.35,
                marginTop: idx === 0 ? 0 : 6,
                color: '#f2dec3'
              }}
            >
              {renderInline(block.text, brokenImages, markBroken)}
            </div>
          );
        }

        if (block.type === 'quote') {
          return (
            <blockquote
              key={idx}
              style={{
                margin: 0,
                padding: '10px 14px',
                borderRadius: 12,
                borderLeft: '3px solid #c49a6c',
                background: 'rgba(196, 154, 108, 0.08)',
                lineHeight: 1.56,
                fontSize: 14.5
              }}
            >
              {renderInline(block.text, brokenImages, markBroken)}
            </blockquote>
          );
        }

        if (block.type === 'code') {
          return (
            <div
              key={idx}
              style={{
                borderRadius: 12,
                overflow: 'hidden',
                border: '1px solid rgba(196, 154, 108, 0.25)',
                background: 'rgba(0,0,0,0.35)'
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  padding: '6px 10px',
                  fontSize: 11,
                  opacity: 0.85,
                  borderBottom: '1px solid rgba(255,255,255,0.08)'
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {block.lang || 'code'}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyCode(idx, block.code)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    background: 'transparent',
                    color: 'inherit',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 11,
                    flexShrink: 0,
                    whiteSpace: 'nowrap'
                  }}
                >
                  {copiedBlock === idx ? (
                    <Check size={13} style={{ flexShrink: 0 }} />
                  ) : (
                    <Copy size={13} style={{ flexShrink: 0 }} />
                  )}
                  <span>{copiedBlock === idx ? 'Copié' : 'Copier'}</span>
                </button>
              </div>
              <pre
                style={{
                  margin: 0,
                  padding: 12,
                  overflowX: 'auto',
                  WebkitOverflowScrolling: 'touch',
                  fontSize: 13,
                  lineHeight: 1.5
                }}
              >
                <code>{block.code}</code>
              </pre>
            </div>
          );
        }

        if (block.type === 'table') {
          return (
            <div
              key={idx}
              style={{
                width: '100%',
                overflowX: 'auto',
                WebkitOverflowScrolling: 'touch',
                borderRadius: 12,
                border: '1px solid rgba(196, 154, 108, 0.28)',
                background: 'rgba(255,255,255,0.02)'
              }}
            >
              <table
                style={{
                  width: 'max-content',
                  minWidth: '100%',
                  borderCollapse: 'collapse',
                  fontSize: 13.5,
                  lineHeight: 1.5
                }}
              >
                <thead>
                  <tr>
                    {block.headers.map((h, hIdx) => (
                      <th
                        key={hIdx}
                        style={{
                          textAlign: 'left',
                          padding: '10px 12px',
                          minWidth: hIdx === 0 ? 140 : 190,
                          maxWidth: 280,
                          fontWeight: 700,
                          color: '#f2dec3',
                          background: 'rgba(196, 154, 108, 0.16)',
                          borderBottom: '1px solid rgba(196, 154, 108, 0.3)',
                          verticalAlign: 'top'
                        }}
                      >
                        {renderInline(h, brokenImages, markBroken)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.body.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      style={{
                        background:
                          rIdx % 2 === 1 ? 'rgba(255,255,255,0.025)' : 'transparent'
                      }}
                    >
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          style={{
                            padding: '10px 12px',
                            minWidth: cIdx === 0 ? 140 : 190,
                            maxWidth: 280,
                            fontWeight: cIdx === 0 ? 600 : 400,
                            borderTop: '1px solid rgba(255,255,255,0.08)',
                            verticalAlign: 'top',
                            overflowWrap: 'break-word',
                            wordBreak: 'normal'
                          }}
                        >
                          {renderInline(cell, brokenImages, markBroken)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        if (block.type === 'list') {
          return (
            <ul
              key={idx}
              style={{
                margin: 0,
                paddingLeft: 18,
                display: 'flex',
                flexDirection: 'column',
                gap: 5
              }}
            >
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>{renderInline(item, brokenImages, markBroken)}</li>
              ))}
            </ul>
          );
        }

        return (
          <p key={idx} style={{ margin: 0, lineHeight: 1.58 }}>
            {renderInline(block.text, brokenImages, markBroken)}
          </p>
        );
      })}

      {content.length > 200 && (
        <button
          type="button"
          onClick={(e) => savePdf(e.currentTarget.parentElement!)}
          style={{ alignSelf: 'flex-start', padding: '8px 14px', borderRadius: 999, border: '1px solid rgba(196,154,108,0.5)', background: 'transparent', color: 'inherit', fontSize: 13, cursor: 'pointer' }}
        >
          ⬇ Enregistrer en PDF
        </button>
      )}

      {validImages.length > 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
            gap: 8,
            marginTop: 4
          }}
        >
          {validImages.map((url, idx) => (
            <div key={`img-${idx}`} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <img
              src={url}
              alt={`Visuel YALDO ${idx + 1}`}
              loading="lazy"
              onError={() => markBroken(url)}
              style={{
                display: 'block',
                width: '100%',
                maxHeight: 260,
                objectFit: 'cover',
                borderRadius: 12,
                border: '1px solid rgba(196, 154, 108, 0.25)'
              }}
            />
              <a
                href={url}
                download={`yaldo-image-${Date.now()}-${idx + 1}.jpg`}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  alignSelf: 'flex-start',
                  padding: '8px 14px',
                  borderRadius: 999,
                  border: '1px solid rgba(196, 154, 108, 0.5)',
                  color: 'inherit',
                  textDecoration: 'none',
                  fontSize: 13
                }}
              >
                ⬇ Télécharger
              </a>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ThinkingDots({ label }: { label?: string }) {
  return (
    <div
      aria-label={label || 'En cours'}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        padding: '6px 10px'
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
            animation: `yaldoPulseDot 1.2s ease-in-out ${d * 0.18}s infinite`
          }}
        />
      ))}
    </div>
  );
}
