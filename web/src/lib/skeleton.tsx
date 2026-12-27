/** Shared loading-placeholder primitives. Shimmer animation + sizing live in index.css (.skeleton). */

export function Skeleton({ width = "100%", height = "1em" }: { width?: string | number; height?: string | number }) {
  return <span className="skeleton" style={{ width, height, display: "inline-block" }} />;
}

export function SkeletonText({ lines = 3 }: { lines?: number }) {
  return (
    <div className="skeleton-text">
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} height="0.9em" width={i === lines - 1 ? "60%" : "100%"} />
      ))}
    </div>
  );
}

export function SkeletonTable({ rows = 4, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <table className="skeleton-table">
      <tbody>
        {Array.from({ length: rows }).map((_, r) => (
          <tr key={r}>
            {Array.from({ length: cols }).map((_, c) => (
              <td key={c}>
                <Skeleton height="1em" />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function SkeletonCard() {
  return (
    <div className="card skeleton-card">
      <Skeleton height="1.2em" width="50%" />
      <Skeleton height="1.8em" width="35%" />
    </div>
  );
}
