import { useRef, useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { HugeiconsIcon } from '@hugeicons/react';
import { Copy01Icon, Tick02Icon } from '@hugeicons/core-free-icons';

function CodeBlock({ children }: { children?: ReactNode }) {
  const preRef = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);
  const child = children as { props?: { className?: string } } | undefined;
  const className = child?.props?.className ?? '';
  const language = /language-([\w-]+)/.exec(className)?.[1] ?? '';

  const copy = async () => {
    const text = preRef.current?.innerText ?? '';
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard can be blocked; leave the UI unchanged.
    }
  };

  return (
    <div className="code-block">
      <div className="code-block__bar">
        <span className="code-block__lang">{language || 'code'}</span>
        <button type="button" className="code-block__copy" onClick={copy} aria-label="Copy code">
          <HugeiconsIcon icon={copied ? Tick02Icon : Copy01Icon} size={12} strokeWidth={2} />
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre ref={preRef}>{children}</pre>
    </div>
  );
}

export function Markdown({
  children,
  className = '',
  onCitation
}: {
  children: string;
  className?: string;
  onCitation?: (n: number) => void;
}) {
  return (
    <div className={`md ${className}`.trim()}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { detect: true, ignoreMissing: true }]]}
        components={{
          pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
          a: ({ href, children: linkChildren }) => {
            const citation = href && /^#source-\d+$/.test(href);
            if (citation && onCitation) {
              const n = Number(href.slice('#source-'.length));
              return (
                <button
                  type="button"
                  className="cite-ref"
                  onClick={() => onCitation(n)}
                  aria-label={`Open source ${n}`}
                >
                  {n}
                </button>
              );
            }
            const external = Boolean(href && /^https?:/i.test(href));
            return (
              <a
                href={href}
                target={external ? '_blank' : undefined}
                rel={external ? 'noreferrer noopener' : undefined}
              >
                {linkChildren}
              </a>
            );
          },
          table: ({ children: tableChildren }) => (
            <div style={{ overflowX: 'auto' }}>
              <table>{tableChildren}</table>
            </div>
          )
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
