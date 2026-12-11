/** ★★★★☆ for a 1-5 rating (rounded to the nearest whole star). */
export function Stars({ rating, label = true }: { rating: number; label?: boolean }) {
  const full = Math.round(rating);
  return (
    <span className="stars" aria-label={label ? `${rating} out of 5 stars` : undefined}>
      {'★'.repeat(full)}
      <span className="off">{'★'.repeat(5 - full)}</span>
    </span>
  );
}
