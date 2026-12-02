import { Link } from 'react-router-dom';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowLeft01Icon, Compass01Icon, Home01Icon, Search01Icon } from '@hugeicons/core-free-icons';
import { EmptyState } from '../components/ui/Bits';
import { APP_NAME } from '../lib/config';

export function NotFoundPage() {
  return (
    <div className="shell page">
      <div className="page-head">
        <div className="page-head__copy">
          <div className="eyebrow">Lost in the archive</div>
          <h1 className="page-title">This shelf is empty.</h1>
          <p className="page-sub">
            The page you asked for is not part of {APP_NAME}. Head home, browse the archive, or search the messages
            directly.
          </p>
        </div>
      </div>

      <div className="card" style={{ padding: 0 }}>
        <EmptyState
          icon={<HugeiconsIcon icon={Compass01Icon} size={20} strokeWidth={1.8} />}
          title="404 · nothing here"
          description="The link may be old, mistyped, or pointing at a route that has moved. Your archive is still intact."
          action={
            <div className="row" style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
              <Link to="/" className="btn btn--primary">
                <HugeiconsIcon icon={Home01Icon} size={15} strokeWidth={2} />
                Go home
              </Link>
              <Link to="/archive" className="btn">
                <HugeiconsIcon icon={ArrowLeft01Icon} size={14} strokeWidth={2} />
                Open the archive
              </Link>
              <Link to="/search" className="btn btn--ghost">
                <HugeiconsIcon icon={Search01Icon} size={14} strokeWidth={2} />
                Search history
              </Link>
            </div>
          }
        />
      </div>
    </div>
  );
}
