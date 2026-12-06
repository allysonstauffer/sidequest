import "./MessageHistoryControls.css";

export default function MessageHistoryControls({
  loaded,
  hasOlder,
  loadingOlder,
  error,
  olderError,
  refresh,
  loadOlder
}: {
  loaded: boolean;
  hasOlder: boolean;
  loadingOlder: boolean;
  error: string;
  olderError: string;
  refresh: () => Promise<void>;
  loadOlder: () => Promise<void>;
}) {
  return (
    <div className="message-history-controls">
      {error && (
        <p role="alert">
          {error}{" "}
          <button type="button" onClick={() => void refresh()}>
            Retry messages
          </button>
        </p>
      )}
      {loaded && hasOlder && (
        <button
          type="button"
          disabled={loadingOlder}
          onClick={() => void loadOlder()}>
          {loadingOlder
            ? "Loading older messages…"
            : "Load older messages"}
        </button>
      )}
      {olderError && <p role="alert">{olderError}</p>}
    </div>
  );
}
