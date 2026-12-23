interface AppHeaderProps {
  role: 'admin' | 'signer';
  onRole: (r: 'admin' | 'signer') => void;
}

export function AppHeader({ role, onRole }: AppHeaderProps) {
  return (
    <header className="app">
      <div className="brand">
        <span className="brand-logo" aria-hidden>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <path
              d="M13 2L4.5 13H11l-1 9 8.5-11H12l1-9z"
              fill="#5b3df5"
            />
          </svg>
        </span>
        <span className="wordmark">IUOVA SIGN</span>
        <span className="brand-sep" aria-hidden />
        <span className="sub">Digital Execution Desk · IT Act 2000 §10A</span>
      </div>
      <div className="role-switch" role="tablist" aria-label="Portal">
        <button className={role === 'admin' ? 'on' : ''} onClick={() => onRole('admin')}>
          Admin
        </button>
        <button className={role === 'signer' ? 'on' : ''} onClick={() => onRole('signer')}>
          Signer portal
        </button>
      </div>
    </header>
  );
}
