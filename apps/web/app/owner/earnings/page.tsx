export const metadata = { title: 'Earnings' };

export default function OwnerEarningsPage() {
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1 className="admin-title">💰 Earnings</h1>
          <p className="page-sub">Your weekly payouts and booking income will show here.</p>
        </div>
      </div>
      <div className="empty-state">
        <span aria-hidden>💳</span>
        <p>Available once online payments are switched on. During the pilot, studios are paid weekly by bank transfer.</p>
      </div>
    </div>
  );
}
