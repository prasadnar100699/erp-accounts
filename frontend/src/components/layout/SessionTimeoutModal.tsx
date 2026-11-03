// frontend/src/components/layout/SessionTimeoutModal.tsx
import React, { useEffect, useState } from 'react';

interface Props {
  reason: 'idle' | 'token';
  /** Epoch ms at which the user will be signed out. */
  deadline: number;
  onStay: () => void;
  onLogout: () => void;
}

const format = (secs: number) =>
  `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

export const SessionTimeoutModal: React.FC<Props> = ({ reason, deadline, onStay, onLogout }) => {
  const [secs, setSecs] = useState(() => Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));

  useEffect(() => {
    const tick = () => setSecs(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [deadline]);

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="session-timeout-title"
        className="w-full max-w-sm rounded-xl bg-white dark:bg-slate-800 p-6 shadow-2xl"
      >
        <h2 id="session-timeout-title" className="text-lg font-semibold text-slate-900 dark:text-white">
          {reason === 'idle' ? 'Are you still there?' : 'Your session is about to end'}
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          {reason === 'idle'
            ? 'You have been inactive. For security you will be signed out in '
            : 'Your login session expires in '}
          <span className="font-mono font-semibold">{format(secs)}</span>.
          {reason === 'token' && ' Save your work, then sign in again.'}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={onLogout}
            className="rounded-lg border border-slate-300 dark:border-slate-600 px-4 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
          >
            Sign out now
          </button>
          {reason === 'idle' && (
            <button
              autoFocus
              onClick={onStay}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Stay signed in
            </button>
          )}
        </div>
      </div>
    </div>
  );
};