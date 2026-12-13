import { useEffect, useRef, useState } from 'react';
import { shareText } from '../interfaceText';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const field = document.createElement('textarea');
      field.value = text;
      field.setAttribute('readonly', '');
      field.style.position = 'fixed';
      field.style.left = '-9999px';
      document.body.appendChild(field);
      field.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(field);
      return ok;
    } catch {
      return false;
    }
  }
}

/** True when this browser can hand the link to the system share sheet. */
function canNativeShare(data: ShareData): boolean {
  if (typeof navigator.share !== 'function') return false;
  if (typeof navigator.canShare !== 'function') return true;
  try {
    return navigator.canShare(data);
  } catch {
    return false;
  }
}

/** The sheet was closed without sending. That is not a failed share. */
function shareDismissed(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'name' in err && err.name === 'AbortError';
}

/** Share through the system sheet when available, otherwise copy the link. */
export function ShareLinks({
  url,
  message,
  sealed = false,
}: {
  url: string;
  message?: string;
  sealed?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const copiedTimer = useRef<number | null>(null);
  const data = message
    ? { text: message, url }
    : sealed
      ? { url }
      : { title: shareText.appTitle, url };
  const copyLabel = sealed
    ? shareText.copyTicket
    : message
      ? shareText.copyFilm
      : shareText.copyDate;
  const shareLabel = sealed
    ? shareText.shareTicket
    : message
      ? shareText.shareFilm
      : shareText.shareDate;
  const linkLabel = sealed
    ? shareText.ticketLink
    : message
      ? shareText.filmLink
      : shareText.dateLink;
  const canShare = canNativeShare(data);

  useEffect(
    () => () => {
      if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current);
    },
    []
  );

  const markCopied = () => {
    setCopyFailed(false);
    setCopied(true);
    if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current);
    copiedTimer.current = window.setTimeout(() => {
      setCopied(false);
      copiedTimer.current = null;
    }, 2000);
  };

  const markFailed = () => {
    if (copiedTimer.current !== null) {
      window.clearTimeout(copiedTimer.current);
      copiedTimer.current = null;
    }
    setCopied(false);
    setCopyFailed(true);
  };

  const copy = async () => {
    if (await copyText(url)) markCopied();
    else markFailed();
  };

  const share = async () => {
    if (typeof navigator.share !== 'function') {
      await copy();
      return;
    }
    try {
      await navigator.share(data);
    } catch (err) {
      if (shareDismissed(err)) return;
      await copy();
    }
  };

  return (
    <>
      <button
        type="button"
        className="card-link share-action"
        onClick={() => void (canShare ? share() : copy())}
        aria-live="polite"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          {copied ? (
            <path d="m5 12 4 4L19 6" />
          ) : canShare ? (
            <path d="M12 15V3m-4 4 4-4 4 4M8 11H5v10h14V11h-3" />
          ) : (
            <path d="M9 8h10v13H9zM15 8V3H5v13h4" />
          )}
        </svg>
        {copied ? shareText.copied : canShare ? shareLabel : copyLabel}
      </button>
      {copyFailed && (
        <span className="card-copy-note" role="status">
          {shareText.copyFailed}
          <input
            aria-label={linkLabel}
            readOnly
            value={url}
            onFocus={(event) => event.target.select()}
          />
        </span>
      )}
    </>
  );
}
