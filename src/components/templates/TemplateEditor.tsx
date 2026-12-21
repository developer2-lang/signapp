import { useEffect, useRef, useState } from 'react';
import { Modal } from '../ui/Modal';
import { Field } from '../ui/Field';
import { compressImage } from '../../lib/utils';
import { pushToast } from '../../lib/toast';
import { toErrorMessage } from '../../lib/utils';
import {
  saveTemplateWithFile,
  getTemplate,
  extractTemplateText,
  validateTemplateFile,
} from '../../services/templates';
import type { TemplateKind } from '../../types/template';

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function TemplateEditor({
  open,
  editingId,
  onClose,
}: {
  open: boolean;
  editingId: string | null;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<TemplateKind>('employee');
  const [body, setBody] = useState('');
  const [letterhead, setLetterhead] = useState<string | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [existingFilename, setExistingFilename] = useState<string | null>(null);
  const [fileStatus, setFileStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const fileStatusRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setPendingFile(null);
    setExistingFilename(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (editingId) {
      getTemplate(editingId)
        .then((t) => {
          if (t) {
            setName(t.name);
            setKind(t.kind);
            setBody(t.body);
            setLetterhead(t.letterhead);
            setExistingFilename(t.originalFilename ?? null);
          }
        })
        .catch((e) => console.error('Failed to load template for edit', e));
    } else {
      setName('');
      setKind('employee');
      setBody('');
      setLetterhead(null);
    }
    setFileStatus('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingId]);

  const clearPendingFile = () => {
    setPendingFile(null);
    setFileStatus('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const onImport = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const f = ev.target.files?.[0];
    if (!f) return;

    try {
      validateTemplateFile(f);
    } catch (err) {
      setFileStatus('');
      pushToast(toErrorMessage(err));
      ev.target.value = '';
      return;
    }

    setPendingFile(f);
    if (!name.trim()) setName(f.name.replace(/\.[^.]+$/, ''));
    setFileStatus('Reading ' + f.name + '…');

    try {
      const text = await extractTemplateText(f);
      if (!text.trim()) {
        setFileStatus(
          `Attached "${f.name}" (no text layer found — scanned PDF). The file will still be uploaded to storage when you save.`,
        );
        pushToast('No text layer found — file will still be uploaded to storage');
      } else {
        setBody(text.trim());
        setFileStatus(
          `✓ Imported "${f.name}" (${formatFileSize(f.size)}) — file will be uploaded to storage and body text saved to the table. Replace names, dates and amounts with {{merge_fields}}.`,
        );
        pushToast('Text imported & file ready to upload');
      }
    } catch (err) {
      if ((err as Error).message === 'legacy-doc') {
        setFileStatus(
          `Attached "${f.name}" (legacy .doc text cannot be extracted in browser). The file will still be uploaded to storage when you save.`,
        );
        pushToast('Legacy .doc attached — text cannot be read in browser');
      } else if ((err as Error).message === 'unsupported') {
        setPendingFile(null);
        setFileStatus('');
        ev.target.value = '';
        pushToast('Unsupported format — use .docx, .pdf, .txt or .html');
      } else {
        setFileStatus(
          `Attached "${f.name}", but could not extract text: ${toErrorMessage(err)}. You can enter body text manually and save.`,
        );
        pushToast('Could not read file text: ' + toErrorMessage(err));
      }
    }
  };

  const onLetterhead = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const f = ev.target.files?.[0];
    if (!f) return;
    try {
      const d = await compressImage(f, 1600, 0.85);
      setLetterhead(d);
      pushToast('Letterhead added');
    } catch {
      pushToast('Could not read image');
    }
    ev.target.value = '';
  };

  const save = async () => {
    if (saving) return;
    if (!name.trim()) {
      pushToast('Template name is required');
      return;
    }
    if (!body.trim() && !pendingFile && !existingFilename) {
      pushToast('Body text or an uploaded file is required');
      return;
    }
    setSaving(true);
    try {
      await saveTemplateWithFile(
        editingId,
        { name: name.trim(), kind, body, letterhead },
        pendingFile,
      );
      pushToast(pendingFile ? 'Template and file saved' : 'Template saved');
      onClose();
    } catch (err) {
      pushToast('Could not save template: ' + toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} maxWidth={640}>
      <h3>{editingId ? 'Edit template' : 'New template'}</h3>
      <Field label="Import from a file (.docx, .pdf, .txt) — optional">
        <div className="up-drop">
          Upload an existing letter — the file will be saved in storage and its text loads into the
          body below.
          <br />
          <input
            ref={fileInputRef}
            type="file"
            accept=".docx,.pdf,.txt,.md,.doc,.html,.htm"
            style={{ marginTop: 10, border: 'none', padding: 0 }}
            onChange={onImport}
            disabled={saving}
          />
          {pendingFile && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                marginTop: 8,
              }}
            >
              <span className="muted">
                Selected: <strong>{pendingFile.name}</strong> ({formatFileSize(pendingFile.size)})
              </span>
              <button
                type="button"
                className="btn ghost sm"
                onClick={clearPendingFile}
                disabled={saving}
              >
                Remove
              </button>
            </div>
          )}
          {!pendingFile && existingFilename && (
            <div className="muted" style={{ marginTop: 8 }}>
              Stored file: <strong>{existingFilename}</strong> (choose a new file to replace)
            </div>
          )}
          <div className="muted" ref={fileStatusRef} style={{ marginTop: 6 }}>
            {fileStatus}
          </div>
        </div>
        <p className="muted" style={{ marginTop: 6 }}>
          Note: legacy .doc must be re-saved as .docx in Word to auto-extract text. Scanned PDFs
          (image-only) have no extractable text, though the file will still be uploaded to storage.
        </p>
      </Field>
      <Field label="Template name">
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Type">
        <select value={kind} onChange={(e) => setKind(e.target.value as TemplateKind)}>
          <option value="employee">Employee</option>
          <option value="vendor">Vendor</option>
        </select>
      </Field>
      <Field label="Body — use {{field_name}} for merge fields">
        <textarea
          rows={14}
          style={{ fontFamily: 'var(--mono)', fontSize: 12.5 }}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </Field>
      <Field label="Letterhead for this template (PNG/JPG banner) — overrides the company default">
        {letterhead ? (
          <div className="up-preview">
            <img src={letterhead} alt="letterhead preview" />
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn ghost sm" onClick={() => document.getElementById('tplLhFile')?.click()}>
                Replace
              </button>
              <button
                className="btn danger sm"
                onClick={() => setLetterhead(null)}
              >
                Remove
              </button>
            </div>
          </div>
        ) : (
          <button className="btn ghost sm" onClick={() => document.getElementById('tplLhFile')?.click()}>
            Upload letterhead image
          </button>
        )}
        <input
          type="file"
          id="tplLhFile"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={onLetterhead}
        />
      </Field>
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
        <button className="btn ghost" onClick={onClose} disabled={saving}>
          Cancel
        </button>
        <button className="btn primary" onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Save template'}
        </button>
      </div>
    </Modal>
  );
}
