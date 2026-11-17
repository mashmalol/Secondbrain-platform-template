import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Add01Icon,
  Cancel01Icon,
  ConstellationIcon,
  Cursor01Icon,
  MinusSignIcon,
  RefreshIcon,
  Search01Icon
} from '@hugeicons/core-free-icons';
import Galaxy from '../components/reactbits/Galaxy';
import { EmptyState, LoadingBlock } from '../components/ui/Bits';
import { useAsync, useSessions } from '../hooks/useAsync';
import { useSettings } from '../hooks/useSettings';
import { formatDate, formatNumber, sourceLabel } from '../lib/format';
import { loadConstellation } from '../lib/constellation';
import type { SourceId } from '../types/brain';

const TAU = Math.PI * 2;
const MIN_ZOOM = 0.6;
const MAX_ZOOM = 6;

const SOURCE_RGB: Record<SourceId, [number, number, number]> = {
  deepseek: [179, 157, 255],
  chatgpt: [110, 231, 168]
};
const CROSS_RGB: [number, number, number] = [244, 244, 245];

const rgba = (rgb: [number, number, number], alpha: number) =>
  `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;

type SourceFilter = SourceId | 'all';

interface SceneNode {
  id: string;
  x: number;
  y: number;
  degree: number;
  title: string;
  source: SourceId;
  topics: string[];
  preview: string;
  messageCount: number;
  updatedAt: string | null;
}

interface SceneLink {
  a: string;
  b: string;
  w: number;
  cross: boolean;
}

interface Scene {
  nodes: SceneNode[];
  links: SceneLink[];
  byId: Map<string, SceneNode>;
  adjacency: Map<string, { id: string; w: number }[]>;
  crossProvider: number;
  generatedAt: string;
}

interface ScreenPoint {
  x: number;
  y: number;
  r: number;
}

const radiusOf = (node: SceneNode) => 2.1 + Math.min(node.degree, 8) * 0.42;

export function ConstellationPage() {
  const navigate = useNavigate();
  const constellation = useAsync(loadConstellation, []);
  const sessions = useSessions();
  const { settings } = useSettings();

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SourceFilter>('all');
  const [hovered, setHovered] = useState<string | null>(null);

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef({ x: 0, y: 0, k: 1 });
  const hoveredRef = useRef<string | null>(null);
  const screenRef = useRef<Map<string, ScreenPoint>>(new Map());
  const dragRef = useRef<{
    id: number;
    x: number;
    y: number;
    vx: number;
    vy: number;
    moved: boolean;
  } | null>(null);

  /* --------------------------------------------------------------- model */

  const scene = useMemo<Scene | null>(() => {
    const graph = constellation.data;
    if (!graph) return null;
    const meta = new Map((sessions.data ?? []).map(session => [session.id, session]));

    const nodes: SceneNode[] = graph.nodes.map(node => {
      const session = meta.get(node.id);
      return {
        id: node.id,
        x: node.x,
        y: node.y,
        degree: node.degree,
        title: session?.title ?? 'Untitled chat',
        source: session?.source ?? 'deepseek',
        topics: session?.topics ?? [],
        preview: session?.preview ?? '',
        messageCount: session?.messageCount ?? 0,
        updatedAt: session?.updatedAt ?? null
      };
    });

    const byId = new Map(nodes.map(node => [node.id, node]));
    const links: SceneLink[] = graph.links.map(link => ({
      a: link.a,
      b: link.b,
      w: link.w,
      cross: byId.get(link.a)?.source !== byId.get(link.b)?.source
    }));

    const adjacency = new Map<string, { id: string; w: number }[]>();
    for (const node of nodes) adjacency.set(node.id, []);
    for (const link of links) {
      adjacency.get(link.a)?.push({ id: link.b, w: link.w });
      adjacency.get(link.b)?.push({ id: link.a, w: link.w });
    }
    for (const list of adjacency.values()) list.sort((a, b) => b.w - a.w);

    return {
      nodes,
      links,
      byId,
      adjacency,
      crossProvider: graph.crossProvider,
      generatedAt: graph.generatedAt
    };
  }, [constellation.data, sessions.data]);

  const matched = useMemo(() => {
    if (!scene) return null;
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return null;
    const found = new Set<string>();
    for (const node of scene.nodes) {
      const haystack = `${node.title} ${node.topics.join(' ')} ${node.preview}`.toLowerCase();
      if (terms.every(term => haystack.includes(term))) found.add(node.id);
    }
    return found;
  }, [query, scene]);

  const matches = useMemo(() => {
    if (!scene || !matched || !matched.size) return [];
    return [...matched]
      .map(id => scene.byId.get(id))
      .filter((node): node is SceneNode => Boolean(node))
      .sort((a, b) => b.degree - a.degree || a.title.localeCompare(b.title))
      .slice(0, 6);
  }, [matched, scene]);

  const hoveredNode = hovered && scene ? scene.byId.get(hovered) ?? null : null;
  const hoveredLinks = hovered && scene ? (scene.adjacency.get(hovered) ?? []).slice(0, 4) : [];

  /* ------------------------------------------------------------ rendering */

  const draw = () => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap || !scene) return;

    const rect = wrap.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const view = viewRef.current;
    const pad = width < 640 ? 26 : 54;
    const gw = Math.max(1, width - pad * 2);
    const gh = Math.max(1, height - pad * 2);
    const zoom = Math.min(1.7, Math.max(0.75, Math.sqrt(view.k)));
    const hoveredId = hoveredRef.current;

    const hiddenBySource = (node: SceneNode) => filter !== 'all' && node.source !== filter;
    const matching = matched && matched.size ? matched : null;

    const neighbours = new Set<string>();
    if (hoveredId) {
      neighbours.add(hoveredId);
      for (const edge of scene.adjacency.get(hoveredId) ?? []) neighbours.add(edge.id);
    }

    // Project once; links, dots and hit-testing all share these coordinates.
    const screen = new Map<string, ScreenPoint>();
    for (const node of scene.nodes) {
      screen.set(node.id, {
        x: (pad + node.x * gw) * view.k + view.x,
        y: (pad + node.y * gh) * view.k + view.y,
        r: radiusOf(node) * zoom
      });
    }
    screenRef.current = screen;

    /* links */
    for (const link of scene.links) {
      const from = scene.byId.get(link.a);
      const to = scene.byId.get(link.b);
      const a = screen.get(link.a);
      const b = screen.get(link.b);
      if (!from || !to || !a || !b) continue;
      if (hiddenBySource(from) || hiddenBySource(to)) continue;

      let alpha = 0.09 + link.w * 0.33;
      let width2 = 0.5 + link.w * 2.2;
      if (matching) {
        alpha = matching.has(link.a) && matching.has(link.b) ? 0.22 + link.w * 0.45 : 0.025;
        width2 = 0.4 + link.w * 1.6;
      }
      if (hoveredId) {
        if (link.a === hoveredId || link.b === hoveredId) {
          alpha = 0.5 + link.w * 0.42;
          width2 = 1 + link.w * 2.4;
        } else {
          alpha = 0.035;
          width2 = 0.4;
        }
      }
      if (alpha <= 0.03) continue;

      const rgb = link.cross ? CROSS_RGB : SOURCE_RGB[from.source];
      ctx.strokeStyle = rgba(rgb, link.cross ? alpha * 0.82 : alpha);
      ctx.lineWidth = width2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    /* dots */
    const labels: { node: SceneNode; point: ScreenPoint; alpha: number }[] = [];
    for (const node of scene.nodes) {
      const point = screen.get(node.id);
      if (!point) continue;

      let alpha = 0.92;
      if (hiddenBySource(node)) alpha = 0.1;
      if (matching && !hiddenBySource(node)) {
        alpha = matching.has(node.id) ? 1 : node.id === hoveredId ? 0.9 : 0.12;
      }
      if (hoveredId) {
        if (node.id === hoveredId) alpha = 1;
        else if (neighbours.has(node.id) && alpha > 0.2) alpha = Math.max(alpha, 0.92);
        else if (!matching || !matching.has(node.id)) alpha = Math.min(alpha, 0.18);
      }
      if (alpha <= 0.03) continue;

      const rgb = SOURCE_RGB[node.source];
      const r = point.r;

      ctx.fillStyle = rgba(rgb, alpha * 0.1);
      ctx.beginPath();
      ctx.arc(point.x, point.y, r * 2.2, 0, TAU);
      ctx.fill();

      ctx.fillStyle = rgba(rgb, alpha);
      ctx.beginPath();
      ctx.arc(point.x, point.y, r, 0, TAU);
      ctx.fill();

      const ringed = node.id === hoveredId || Boolean(matching?.has(node.id));
      if (ringed) {
        ctx.strokeStyle = rgba(rgb, 0.85);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(point.x, point.y, r + 3.6, 0, TAU);
        ctx.stroke();
      }

      if (node.id === hoveredId) {
        labels.push({ node, point, alpha: 1 });
      } else if (matching?.has(node.id) && matching.size <= 14) {
        labels.push({ node, point, alpha: 0.9 });
      }
    }

    /* labels for the focused few */
    ctx.font = '500 10.5px Inter, ui-sans-serif, system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    for (const { node, point, alpha } of labels) {
      const text = node.title.length > 42 ? `${node.title.slice(0, 41)}…` : node.title;
      const textWidth = ctx.measureText(text).width;
      const left = point.x + point.r + 10 + textWidth > width - 8;
      const x = left ? point.x - point.r - 10 - textWidth : point.x + point.r + 10;
      ctx.fillStyle = 'rgba(8, 7, 11, 0.72)';
      ctx.fillRect(x - 4, point.y - 8, textWidth + 8, 16);
      ctx.fillStyle = `rgba(244, 244, 245, ${alpha * 0.92})`;
      ctx.fillText(text, x, point.y);
    }

    /* cursor */
    canvas.style.cursor = dragRef.current ? 'grabbing' : hoveredId ? 'pointer' : 'grab';

    /* tooltip follows the hovered dot */
    const tip = tooltipRef.current;
    if (tip) {
      const point = hoveredId ? screen.get(hoveredId) : null;
      if (point) {
        const tipWidth = tip.offsetWidth || 250;
        const tipHeight = tip.offsetHeight || 140;
        const left = point.x + 18 + tipWidth > width - 10 ? point.x - 18 - tipWidth : point.x + 18;
        const top = Math.min(Math.max(10, point.y - 24), height - tipHeight - 10);
        tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
        tip.style.opacity = '1';
      }
    }
  };

  const drawRef = useRef(draw);
  drawRef.current = draw;

  useEffect(() => {
    drawRef.current();
  });

  const hovering = (id: string | null) => {
    if (hoveredRef.current === id) return;
    hoveredRef.current = id;
    setHovered(id);
  };

  const hitTest = (clientX: number, clientY: number) => {
    const wrap = wrapRef.current;
    if (!wrap) return null;
    const rect = wrap.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    let found: { id: string; distance: number } | null = null;
    for (const [id, point] of screenRef.current) {
      const distance = Math.hypot(point.x - x, point.y - y);
      if (distance > Math.max(9, point.r + 7)) continue;
      if (!found || distance < found.distance) found = { id, distance };
    }
    return found?.id ?? null;
  };

  const resetView = () => {
    viewRef.current = { x: 0, y: 0, k: 1 };
    drawRef.current();
  };

  const zoomBy = (factor: number) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const view = viewRef.current;
    const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.k * factor));
    const ratio = k / view.k;
    viewRef.current = {
      k,
      x: cx - (cx - view.x) * ratio,
      y: cy - (cy - view.y) * ratio
    };
    drawRef.current();
  };

  /* ------------------------------------------------------------- gestures */

  useEffect(() => {
    const element = wrapRef.current;
    if (!element) return;

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const cx = event.clientX - rect.left;
      const cy = event.clientY - rect.top;
      const view = viewRef.current;
      const factor = Math.exp(-event.deltaY * 0.0016);
      const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.k * factor));
      const ratio = k / view.k;
      viewRef.current = {
        k,
        x: cx - (cx - view.x) * ratio,
        y: cy - (cy - view.y) * ratio
      };
      drawRef.current();
    };

    const observer = new ResizeObserver(() => drawRef.current());
    element.addEventListener('wheel', onWheel, { passive: false });
    observer.observe(element);
    return () => {
      element.removeEventListener('wheel', onWheel);
      observer.disconnect();
    };
  }, [scene]);

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic or already-released pointers cannot be captured.
    }
    dragRef.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      vx: viewRef.current.x,
      vy: viewRef.current.y,
      moved: false
    };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (drag && drag.id === event.pointerId) {
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      viewRef.current = { ...viewRef.current, x: drag.vx + dx, y: drag.vy + dy };
      drawRef.current();
      return;
    }
    hovering(hitTest(event.clientX, event.clientY));
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    dragRef.current = null;
    if (drag.moved) {
      drawRef.current();
      return;
    }
    const id = hitTest(event.clientX, event.clientY);
    if (id) navigate(`/session/${id}`);
    else drawRef.current();
  };

  const onPointerLeave = () => {
    if (dragRef.current) return;
    hovering(null);
  };

  /* ---------------------------------------------------------------- views */

  if (constellation.loading) {
    return (
      <div className="shell">
        <LoadingBlock label="Mapping the constellation" />
      </div>
    );
  }

  if (constellation.error || !scene) {
    return (
      <div className="shell">
        <EmptyState
          icon={<HugeiconsIcon icon={ConstellationIcon} size={20} strokeWidth={1.8} />}
          title="The constellation could not be drawn"
          description={constellation.error ?? 'Run the data build and reload the page.'}
        />
      </div>
    );
  }

  const firstMatch = matches[0] ?? null;

  return (
    <div className="shell page constellation-page">
      <div className="page-head">
        <div className="page-head__copy">
          <div className="eyebrow">The constellation</div>
          <h1 className="page-title">Every chat, connected.</h1>
          <p className="page-sub">
            {formatNumber(scene.nodes.length)} chats placed by what they are about, joined by{' '}
            {formatNumber(scene.links.length)} lines of shared language —{' '}
            {formatNumber(scene.crossProvider)} of them across DeepSeek and ChatGPT. Brighter lines mean closer
            subjects.
          </p>
        </div>
        <div className="page-actions">
          <Link to="/archive" className="btn">
            Open the archive
          </Link>
          <Link to="/brain" className="btn btn--primary">
            Ask your brain
          </Link>
        </div>
      </div>

      <section className="constellation-panel" ref={wrapRef} aria-label="Chat constellation">
        <Galaxy
          className="constellation__sky"
          density={0.9}
          starSpeed={0.2}
          speed={0.4}
          glowIntensity={0.42}
          saturation={0.65}
          twinkleIntensity={0.3}
          flareIntensity={0.7}
          layers={3}
          opacity={0.5}
          starColors={['#b39dff', '#6ee7a8', '#ffffff', '#7dd3fc']}
          mouseInteraction={false}
          disableAnimation={settings.reduceMotion}
        />
        <div className="constellation__veil" aria-hidden="true" />

        <canvas
          ref={canvasRef}
          className="constellation__canvas"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerLeave={onPointerLeave}
          onDoubleClick={resetView}
          aria-label="Chat constellation. Dots are chats, lines join chats with shared topics. Use the search field to open a chat."
        />

        <div className="constellation__hud">
          <label className="constellation__search">
            <HugeiconsIcon icon={Search01Icon} size={14} strokeWidth={2} />
            <input
              value={query}
              onChange={event => setQuery(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter' && firstMatch) navigate(`/session/${firstMatch.id}`);
                if (event.key === 'Escape') {
                  setQuery('');
                  event.currentTarget.blur();
                }
              }}
              placeholder="Find a chat in the sky…"
              aria-label="Find a chat"
            />
            {query ? (
              <button type="button" onClick={() => setQuery('')} aria-label="Clear search">
                <HugeiconsIcon icon={Cancel01Icon} size={13} strokeWidth={2} />
              </button>
            ) : null}
          </label>

          <div className="constellation__chips">
            {(['all', 'deepseek', 'chatgpt'] as SourceFilter[]).map(value => (
              <button
                key={value}
                type="button"
                className="chip chip--button"
                data-on={filter === value ? '' : undefined}
                onClick={() => {
                  setFilter(value);
                  hovering(null);
                }}
              >
                {value === 'all' ? 'All chats' : sourceLabel(value)}
              </button>
            ))}
          </div>

          {query.trim() && matched ? (
            matches.length ? (
              <ul className="constellation__matches">
                {matches.map(node => (
                  <li key={node.id}>
                    <button type="button" onClick={() => navigate(`/session/${node.id}`)}>
                      <i className="constellation__dot" data-source={node.source} aria-hidden="true" />
                      <span>{node.title}</span>
                      <em>{node.degree} links</em>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="constellation__no-match">No chat matches “{query.trim()}”.</p>
            )
          ) : null}
        </div>

        <div className="constellation__legend" aria-hidden="true">
          <span>
            <i data-source="deepseek" /> DeepSeek
          </span>
          <span>
            <i data-source="chatgpt" /> ChatGPT
          </span>
          <span>
            <b data-line="same" /> Closest topics
          </span>
          <span>
            <b data-line="cross" /> Across providers
          </span>
        </div>

        <div className="constellation__hint">
          <HugeiconsIcon icon={Cursor01Icon} size={12} strokeWidth={2} />
          Drag to pan · scroll to zoom · hover for neighbours · click to open
        </div>

        <div className="constellation__zoom">
          <button type="button" onClick={() => zoomBy(1.3)} aria-label="Zoom in">
            <HugeiconsIcon icon={Add01Icon} size={14} strokeWidth={2} />
          </button>
          <button type="button" onClick={() => zoomBy(1 / 1.3)} aria-label="Zoom out">
            <HugeiconsIcon icon={MinusSignIcon} size={14} strokeWidth={2} />
          </button>
          <button type="button" onClick={resetView} aria-label="Reset the view">
            <HugeiconsIcon icon={RefreshIcon} size={14} strokeWidth={2} />
          </button>
        </div>

        {hoveredNode ? (
          <div className="constellation-tip" ref={tooltipRef}>
            <div className="constellation-tip__head">
              <span className="source-tag" data-source={hoveredNode.source}>
                {sourceLabel(hoveredNode.source)}
              </span>
              <span>{formatDate(hoveredNode.updatedAt)}</span>
            </div>
            <strong>{hoveredNode.title}</strong>
            {hoveredNode.topics.length ? (
              <div className="constellation-tip__topics">
                {hoveredNode.topics.slice(0, 4).map(topic => (
                  <span key={topic}>{topic}</span>
                ))}
              </div>
            ) : null}

            {hoveredLinks.length ? (
              <>
                <div className="constellation-tip__label">Connected to</div>
                <ul>
                  {hoveredLinks.map(edge => {
                    const neighbour = scene.byId.get(edge.id);
                    if (!neighbour) return null;
                    return (
                      <li key={edge.id}>
                        <i className="constellation__dot" data-source={neighbour.source} aria-hidden="true" />
                        <span>{neighbour.title}</span>
                        <b>{Math.round(edge.w * 100)}%</b>
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : (
              <div className="constellation-tip__label">No close neighbours</div>
            )}

            <div className="constellation-tip__foot">
              {hoveredNode.messageCount} messages · click to open
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
