'use client';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { button, buttonGhost, Card, ErrorNote } from '@/components/ui';
import { dateTime } from '@/lib/format';
import { publishManifest, type PublishResult } from './actions';

interface HistoryItem { revision: number; published_at: string; published_by: string | null; manifest: unknown }

interface Props {
  project: string;
  slug: string;
  live: { manifest: unknown; revision: number; updated_at: string };
  history: HistoryItem[];
  userId: string;
}

const pretty = (v: unknown) => JSON.stringify(v, null, 2);

export function ManifestEditor({ project, slug, live, history, userId }: Props) {
  const router = useRouter();
  const [text, setText] = useState(() => pretty(live.manifest));
  const [base, setBase] = useState(live.revision);
  const [result, setResult] = useState<PublishResult | null>(null);
  const [pending, start] = useTransition();
  const [viewing, setViewing] = useState<number | null>(null);
  const [follow, setFollow] = useState(false);

  const parse = useMemo(() => {
    try {
      const v = JSON.parse(text) as unknown;
      if (!v || typeof v !== 'object' || Array.isArray(v)) return { error: 'Must be a JSON object.' };
      if ((v as { schemaVersion?: unknown }).schemaVersion !== 1) return { error: 'schemaVersion must be 1.' };
      return { error: null };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [text]);
  const dirty = text !== pretty(live.manifest) || base !== live.revision;

  const publish = (expected: number) =>
    start(async () => {
      const r = await publishManifest({ project, slug, text, expectedRevision: expected });
      setResult(r);
      if (r.ok) {
        setBase(r.revision);
        router.refresh();
      }
    });

  const loadLive = () => {
    setFollow(true);
    setResult(null);
    router.refresh();
  };

  // After our own publish, show what the server stored (it sets app, manifestVersion, publishedAt).
  const publishedRevision = result?.ok ? result.revision : null;
  useEffect(() => {
    if (follow || (publishedRevision !== null && publishedRevision === live.revision)) {
      setText(pretty(live.manifest));
      setBase(live.revision);
      setFollow(false);
    }
    // Only when a refresh brings a new live revision.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live.revision]);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <Card
        title={<span>Live manifest <span className="ml-2 font-normal text-gray-500">revision {live.revision} · {dateTime(live.updated_at)}</span></span>}
        actions={
          <div className="flex gap-2">
            <button type="button" className={buttonGhost} disabled={Boolean(parse.error)} onClick={() => setText(pretty(JSON.parse(text)))}>Format</button>
            <button type="button" className={buttonGhost} disabled={!dirty} onClick={() => { setText(pretty(live.manifest)); setBase(live.revision); setResult(null); }}>Discard</button>
            <button type="button" className={button} disabled={pending || Boolean(parse.error) || !dirty} onClick={() => publish(base)}>
              {pending ? 'Publishing…' : `Publish revision ${base + 1}`}
            </button>
          </div>
        }
      >
        <div className="space-y-3 p-4">
          {result && !result.ok ? (
            <ErrorNote>
              <div>{result.error}</div>
              {result.conflict ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="text-red-600">Live is now revision {result.conflict.revision} ({dateTime(result.conflict.updatedAt)}).</span>
                  <button type="button" className={buttonGhost} onClick={loadLive}>Load it (drops my edits)</button>
                  <button
                    type="button"
                    className={buttonGhost}
                    onClick={() => { setBase(result.conflict!.revision); publish(result.conflict!.revision); }}
                  >
                    Publish mine over it
                  </button>
                </div>
              ) : null}
            </ErrorNote>
          ) : null}
          {result?.ok ? <div className="rounded-md bg-emerald-50 px-3 py-2 text-emerald-700">Published revision {result.revision}. Apps pick it up on their next launch.</div> : null}
          {base !== live.revision && !result ? (
            <div className="rounded-md bg-amber-50 px-3 py-2 text-amber-800">
              Editing on top of revision {base}; live is {live.revision}.{' '}
              <button type="button" className="underline" onClick={() => { setText(pretty(live.manifest)); setBase(live.revision); }}>Load live</button>
            </div>
          ) : null}
          <textarea
            value={text}
            onChange={(e) => { setText(e.target.value); if (result?.ok) setResult(null); }}
            spellCheck={false}
            rows={28}
            className={`block w-full resize-y rounded-md border bg-gray-50 px-3 py-2 font-mono text-xs leading-5 outline-none focus:bg-white focus:ring-2 ${parse.error ? 'border-red-300 focus:ring-red-200' : 'border-line focus:border-accent focus:ring-accent/20'}`}
          />
          <div className="flex justify-between text-xs">
            <span className={parse.error ? 'text-red-600' : 'text-emerald-700'}>{parse.error ? `Invalid: ${parse.error}` : 'Valid JSON'}</span>
            <span className="text-gray-400">manifestVersion and publishedAt are set when you publish; app is always the project slug.</span>
          </div>
        </div>
      </Card>

      <Card title="History">
        <ol className="max-h-[640px] divide-y divide-line overflow-y-auto">
          {history.map((h) => (
            <li key={h.revision} className="px-4 py-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-medium">
                    Revision {h.revision}
                    {h.revision === live.revision ? <span className="ml-2 rounded bg-emerald-50 px-1.5 text-xs text-emerald-700">live</span> : null}
                  </div>
                  <div className="text-xs text-gray-500">
                    {dateTime(h.published_at)} · {h.published_by === userId ? 'you' : h.published_by ? h.published_by.slice(0, 8) : 'unknown'}
                  </div>
                </div>
                <div className="flex gap-1">
                  <button type="button" className="text-xs text-gray-500 hover:text-gray-900" onClick={() => setViewing(viewing === h.revision ? null : h.revision)}>
                    {viewing === h.revision ? 'Hide' : 'View'}
                  </button>
                  <button type="button" className="text-xs text-accent" onClick={() => { setText(pretty(h.manifest)); setResult(null); }}>Load</button>
                </div>
              </div>
              {viewing === h.revision ? (
                <pre className="mt-2 max-h-64 overflow-auto rounded bg-gray-50 p-2 font-mono text-[11px]">{pretty(h.manifest)}</pre>
              ) : null}
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}
