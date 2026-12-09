import { Link } from '@tanstack/react-router';
import r from '../components/Receipt.module.css';

export function NotFound() {
  return (
    <div className="wrap" style={{ maxWidth: 520, paddingBlock: '4rem 2rem' }}>
      <div className={r.stage}>
        <div className={r.slot} aria-hidden />
        <div className={r.paper}>
          <div className={r.center}>
            <div className={r.brand}>Receipts</div>
            <h1
              className={r.caps}
              style={{ fontWeight: 'inherit', fontFamily: 'inherit', margin: 0, lineHeight: 1.5 }}
            >
              Error 404 · Page not found
            </h1>
          </div>
          <hr className={r.dash} />
          <div className={r.heading}>
            <span>This page</span>
            <span className={r.leader} />
            <span>0.00</span>
          </div>
          <p className={r.line} style={{ paddingLeft: 0 }}>
            We looked everywhere and found no receipt for this page. It may have moved, or it never existed.
          </p>
          <hr className={r.double} />
          <div className={r.center}>
            <span className={r.stampMark} style={{ borderColor: '#c8432b' }}>
              Not found
            </span>
          </div>
        </div>
      </div>
      <p style={{ marginTop: '2.2rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
        <Link to="/" className="btn">
          Go home
        </Link>
        <Link to="/sample" className="btn ghost">
          See a sample year
        </Link>
      </p>
    </div>
  );
}
