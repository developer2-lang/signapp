import { useRef, useState } from 'react';
import { Modal } from '../ui/Modal';
import { Field } from '../ui/Field';
import { pushToast } from '../../lib/toast';
import { toErrorMessage } from '../../lib/utils';
import { uploadTemplateFile } from '../../services/templates';
import type { TemplateKind } from '../../types/template';

const ALLOWED_EXTS = ['.docx', '.doc', '.pdf', '.html', '.htm'];

function hasAllowedExt(name: string): boolean {
  return ALLOWED_EXTS.some((e) => name.toLowerCase().endsWith(e));
}

export function TemplateUpload({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<TemplateKind>('employee');
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const reset = () => {
    setName('');
    setKind('employee');
    setFile(null);
    setDragOver(false);
    setUploading(false);
  };

  const close = () => {
    if (uploading) return;
    reset();
    onClose();
  };

  const pickFile = (f: File | undefined | null) => {
    if (!f) return;
    if (!hasAllowedExt(f.name)) {
      pushToast('Unsupported file type — use .docx, .doc, .pdf, .html or .htm');
      return;
    }
    setFile(f);
    if (!name.trim()) {
      setName(f.name.replace(/\.[^.]+$/, ''));
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    pickFile(e.dataTransfer.files?.[0]);
  };

  const upload = async () => {
    if (uploading) return;
    if (!name.trim()) {
      pushToast('Template name is required');
      return;
    }
    if (!file) {
      pushToast('Please choose a file to upload');
      return;
    }

    setUploading(true);
    try {
      const { template, mergeFields } = await uploadTemplateFile(file, name, kind);
      pushToast(
        `Uploaded "${template.name}" with ${mergeFields.length} merge ${mergeFields.length === 1 ? 'field' : 'fields'}`,
      );
      reset();
      onClose();
    } catch (err) {
      pushToast('Upload failed: ' + toErrorMessage(err));
      setUploading(false);
    }
  };

  return (
    <Modal open={open} onClose={close} maxWidth={640}>
      <h3>Upload template</h3>

      <Field label="Template Name">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Offer Letter - IT Department"
          disabled={uploading}
        />
      </Field>

      <Field label="Template Type">
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as TemplateKind)}
          disabled={uploading}
        >
          <option value="employee">Employee</option>
          <option value="vendor">Vendor</option>
        </select>
      </Field>

      <Field label="File">
        <div
          className="up-drop"
          style={{
            borderColor: dragOver ? 'var(--cobalt)' : undefined,
            cursor: 'pointer',
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          onClick={() => fileInputRef.current?.click()}
        >
          {file ? (
            <>
              <strong>{file.name}</strong>
              <div className="muted" style={{ marginTop: 4 }}>
                {((file.size / 1024) / 1024).toFixed(1)} MB — drag another file to replace it, or
                click to browse
              </div>
            </>
          ) : (
            <>
              Drag &amp; drop your document template here, or click to browse.
              <br />
              <span className="muted">Supports .docx, .doc, .pdf, .html, .htm</span>
            </>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept=".docx,.doc,.pdf,.html,.htm"
            className="hidden"
            onChange={(e) => pickFile(e.target.files?.[0])}
            disabled={uploading}
          />
        </div>
        <p className="muted" style={{ marginTop: 6 }}>
          Merge fields like {'{{name}}'} are auto-detected from the uploaded document.
        </p>
      </Field>

      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
        <button className="btn ghost" onClick={close} disabled={uploading}>
          Cancel
        </button>
        <button className="btn primary" onClick={upload} disabled={uploading}>
          {uploading ? 'Uploading…' : 'Upload Template'}
        </button>
      </div>
    </Modal>
  );
}
