import { useState } from 'react';
import { Dashboard } from '../../pages/Dashboard';
import { Envelopes } from '../../pages/Envelopes';
import { Templates } from '../../pages/Templates';
import { TemplateEditorPage } from '../../pages/TemplateEditorPage';
import { People } from '../../pages/People';
import { Settings } from '../../pages/Settings';
import { EnvelopeDetails } from '../../pages/EnvelopeDetails';

type Tab = 'dash' | 'envelopes' | 'templates' | 'template-editor' | 'people' | 'settings' | 'detail';

export function AdminShell() {
  const [tab, setTab] = useState<Tab>('dash');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);

  const go = (t: Tab) => {
    setTab(t);
    if (t !== 'detail') setDetailId(null);
    if (t !== 'template-editor') setEditingTemplateId(null);
  };
  const openEnvelope = (id: string) => {
    setDetailId(id);
    setTab('detail');
  };
  const openTemplateEditor = (templateId?: string) => {
    setEditingTemplateId(templateId ?? null);
    setTab('template-editor');
  };

  return (
    <>
      <div className="tabs">
        <button className={tab === 'dash' ? 'on' : ''} onClick={() => go('dash')}>
          Dashboard
        </button>
        <button className={tab === 'envelopes' ? 'on' : ''} onClick={() => go('envelopes')}>
          Envelopes
        </button>
        <button className={tab === 'templates' ? 'on' : ''} onClick={() => go('templates')}>
          Templates
        </button>
        <button className={tab === 'template-editor' ? 'on' : ''} onClick={() => go('template-editor')}>
          Template Editor
        </button>
        <button className={tab === 'people' ? 'on' : ''} onClick={() => go('people')}>
          People
        </button>
        <button className={tab === 'settings' ? 'on' : ''} onClick={() => go('settings')}>
          Settings
        </button>
      </div>
      {tab === 'dash' && (
        <Dashboard
          onOpenEnvelope={openEnvelope}
          onViewAllEnvelopes={() => go('envelopes')}
        />
      )}
      {tab === 'envelopes' && <Envelopes onOpenEnvelope={openEnvelope} />}
      {tab === 'templates' && <Templates onEditTemplate={openTemplateEditor} />}
      {tab === 'template-editor' && (
        <TemplateEditorPage
          onBack={() => go('templates')}
          initialTemplateId={editingTemplateId}
        />
      )}
      {tab === 'people' && <People />}
      {tab === 'settings' && <Settings />}
      {tab === 'detail' && detailId && (
        <EnvelopeDetails id={detailId} onBack={() => go('envelopes')} />
      )}
    </>
  );
}
