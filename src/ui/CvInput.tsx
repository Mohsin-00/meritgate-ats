import { FileText, Upload } from 'lucide-react';
import { useState } from 'react';
import { messageOf } from '../lib/api.ts';
import { Alert, Button } from './kit.tsx';

const MAX_BYTES = 10 * 1024 * 1024;
const MIN_CHARACTERS = 25;

/** Upload or paste a CV. The file is read in the browser and only its text is passed on. */
export function CvInput({ onText, submitLabel, sample }: { onText: (text: string) => void; submitLabel: string; sample?: string }) {
  const [text, setText] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = (value: string) => {
    if (value.trim().length < MIN_CHARACTERS) {
      setError('That is too short to be a CV. Upload a file or paste the full text.');
      return;
    }
    setError(null);
    onText(value);
  };
  const readFile = async (file: File) => {
    setError(null);
    if (file.size > MAX_BYTES) {
      setError('That file is larger than 10 MB.');
      return;
    }
    setStatus('Reading file…');
    try {
      const { extractTextFromResumeFile } = await import('../utils/fileTextExtractor.ts');
      const extracted = await extractTextFromResumeFile(file, setStatus);
      setText(extracted);
      submit(extracted);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setStatus(null);
    }
  };

  return (
    <div className="space-y-3">
      <label
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          const file = event.dataTransfer.files[0];
          if (file && !status) void readFile(file);
        }}
        className="flex flex-col items-center gap-1.5 border border-dashed border-line rounded-2xl px-4 py-7 text-center hover:border-mark transition-colors focus-within:outline-2 focus-within:outline-mark"
      >
        <Upload className="w-5 h-5 text-brand" aria-hidden />
        <span className="text-sm font-semibold text-ink" role="status">{status ?? 'Drop your CV here or choose a file'}</span>
        <span className="text-xs text-muted">PDF, TXT, PNG, JPG or WebP, up to 10 MB</span>
        <input
          type="file" className="sr-only" disabled={status !== null} accept=".pdf,.txt,.md,.png,.jpg,.jpeg,.webp"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void readFile(file);
          }}
        />
      </label>
      <textarea aria-label="CV text" rows={6} value={text} onChange={(event) => setText(event.target.value)} placeholder="Or paste the text of your CV" className="field" />
      {error && <Alert>{error}</Alert>}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => submit(text)} disabled={status !== null || !text.trim()}>{submitLabel}</Button>
        {sample && <Button variant="ghost" icon={FileText} disabled={status !== null} onClick={() => { setText(sample); submit(sample); }}>Try a sample CV</Button>}
      </div>
    </div>
  );
}
