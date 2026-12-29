import type { Locale } from '../data/types.js';
import {
  CROWD_LEVELS,
  formatRelativeTime,
  getCrowdMeta,
  retractCrowdReport,
  submitCrowdReport,
  type CrowdSnapshot,
  type CrowdTargetSummary,
  type CrowdTargetType,
} from '../data/live-feed.js';

const DISMISSED_KEY_PREFIX = 'trakarta-v2-crowd-dismiss:';

function isPromptDismissed(targetKey: string): boolean {
  try {
    return sessionStorage.getItem(`${DISMISSED_KEY_PREFIX}${targetKey}`) === '1';
  } catch {
    return false;
  }
}

function setPromptDismissed(targetKey: string, dismissed: boolean): void {
  try {
    if (dismissed) sessionStorage.setItem(`${DISMISSED_KEY_PREFIX}${targetKey}`, '1');
    else sessionStorage.removeItem(`${DISMISSED_KEY_PREFIX}${targetKey}`);
  } catch {
    // Ignore
  }
}

/**
 * Renders the color-coded community crowd pill ONLY when >= 3 fresh reports exist,
 * or a muted "Data terbatas" note when 1-2 reports exist (never claims empty carriage!).
 */
export function renderCrowdBadge(
  summary: CrowdTargetSummary | null,
  locale: Locale,
  compact = false
): HTMLElement | null {
  if (!summary || summary.count <= 0) return null;
  const isId = locale === 'id';

  const pill = document.createElement('span');
  pill.className = `crowd-status-pill${compact ? ' is-compact' : ''}`;
  pill.title = isId
    ? 'Data sukarela komunitas penumpang (20 menit terakhir) — bukan data resmi KAI Commuter.'
    : 'Voluntary commuter community reports (last 20 min) — not official KAI Commuter data.';

  if (summary.confidence === 'SUFFICIENT' && summary.level) {
    const meta = getCrowdMeta(summary.level);
    if (!meta) return null;
    pill.style.background = meta.bgTint;
    pill.style.borderColor = meta.borderTint;
    pill.style.color = '#0F172A';

    const dot = document.createElement('span');
    dot.className = 'crowd-dot';
    dot.style.background = meta.color;

    const label = isId ? meta.labelId : meta.labelEn;
    const text = compact
      ? `${label} (${summary.count})`
      : isId
        ? `KOMUNITAS · ${label} · ${summary.count} laporan · ${formatRelativeTime(summary.updatedAt, locale)}`
        : `COMMUNITY · ${label} · ${summary.count} reports · ${formatRelativeTime(summary.updatedAt, locale)}`;
    pill.append(dot, document.createTextNode(text));
    return pill;
  }

  // Sparse (1-2 reports): neutral muted pill, never claims empty/quiet!
  pill.classList.add('is-sparse');
  pill.textContent = compact
    ? isId
      ? `Komunitas (${summary.count})`
      : `Community (${summary.count})`
    : isId
      ? `KOMUNITAS · Data terbatas (${summary.count} laporan)`
      : `COMMUNITY · Limited data (${summary.count} ${summary.count === 1 ? 'report' : 'reports'})`;
  return pill;
}

export interface CrowdPromptOptions {
  targetType: CrowdTargetType;
  targetId: string;
  locale: Locale;
  onSnapshotUpdated: (snapshot: CrowdSnapshot) => void;
}

/**
 * Inline, non-modal, dismissible voluntary crowd prompt for Station, Train, and Lane panels.
 */
export function renderCrowdPrompt(opts: CrowdPromptOptions): HTMLElement | null {
  const targetKey = `${opts.targetType}:${opts.targetId}`;
  if (isPromptDismissed(targetKey)) return null;

  const isId = opts.locale === 'id';
  const box = document.createElement('div');
  box.className = 'crowd-prompt-box';

  let step: 'ask' | 'no' | 'pick' | 'submitting' | 'sent' | 'error' = 'ask';
  let lastReportId: string | null = null;
  let errorMsg = '';
  let autoHideTimer: number | null = null;

  const targetNoun =
    opts.targetType === 'station'
      ? (isId ? 'stasiun ini' : 'this station')
      : opts.targetType === 'train'
        ? (isId ? 'kereta ini' : 'this train')
        : (isId ? 'jalur ini' : 'this track');

  const clearTimer = () => {
    if (autoHideTimer !== null) {
      window.clearTimeout(autoHideTimer);
      autoHideTimer = null;
    }
  };

  const render = () => {
    box.innerHTML = '';

    if (step === 'ask') {
      const top = document.createElement('div');
      top.className = 'crowd-prompt-row';

      const q = document.createElement('span');
      q.className = 'crowd-prompt-q';
      q.textContent = isId
        ? `Apakah kamu sedang di ${targetNoun}?`
        : `Are you currently at ${targetNoun}?`;

      const dismiss = document.createElement('button');
      dismiss.type = 'button';
      dismiss.className = 'crowd-prompt-dismiss';
      dismiss.setAttribute('aria-label', isId ? 'Tutup pertanyaan' : 'Dismiss');
      dismiss.textContent = '×';
      dismiss.addEventListener('click', () => {
        setPromptDismissed(targetKey, true);
        box.remove();
      });
      top.append(q, dismiss);

      const btns = document.createElement('div');
      btns.className = 'crowd-prompt-btns';

      const yesBtn = document.createElement('button');
      yesBtn.type = 'button';
      yesBtn.className = 'crowd-yn-btn is-yes';
      yesBtn.textContent = isId ? 'Ya' : 'Yes';
      yesBtn.addEventListener('click', () => {
        step = 'pick';
        render();
      });

      const noBtn = document.createElement('button');
      noBtn.type = 'button';
      noBtn.className = 'crowd-yn-btn';
      noBtn.textContent = isId ? 'Tidak' : 'No';
      noBtn.addEventListener('click', () => {
        step = 'no';
        render();
        clearTimer();
        autoHideTimer = window.setTimeout(() => {
          setPromptDismissed(targetKey, true);
          box.remove();
        }, 4500);
      });

      btns.append(yesBtn, noBtn);
      box.append(top, btns);
      return;
    }

    if (step === 'no') {
      const row = document.createElement('div');
      row.className = 'crowd-prompt-row';
      const msg = document.createElement('span');
      msg.className = 'crowd-prompt-q';
      msg.textContent = isId ? 'Terima kasih!' : 'Thank you!';

      const undoBtn = document.createElement('button');
      undoBtn.type = 'button';
      undoBtn.className = 'crowd-undo-btn';
      undoBtn.textContent = isId ? 'Urungkan' : 'Undo';
      undoBtn.addEventListener('click', () => {
        clearTimer();
        setPromptDismissed(targetKey, false);
        step = 'ask';
        render();
      });

      row.append(msg, undoBtn);
      box.append(row);
      return;
    }

    if (step === 'pick' || step === 'submitting') {
      const top = document.createElement('div');
      top.className = 'crowd-prompt-row';
      const q = document.createElement('span');
      q.className = 'crowd-prompt-q';
      q.textContent = isId ? 'Seberapa ramai saat ini?' : 'How crowded is it right now?';

      const dismiss = document.createElement('button');
      dismiss.type = 'button';
      dismiss.className = 'crowd-prompt-dismiss';
      dismiss.textContent = '×';
      dismiss.addEventListener('click', () => {
        setPromptDismissed(targetKey, true);
        box.remove();
      });
      top.append(q, dismiss);

      const scaleRow = document.createElement('div');
      scaleRow.className = 'crowd-scale-row';
      for (const lvl of CROWD_LEVELS) {
        const rect = document.createElement('button');
        rect.type = 'button';
        rect.className = 'crowd-scale-rect';
        rect.style.background = lvl.color;
        rect.disabled = step === 'submitting';
        rect.title = isId ? lvl.labelId : lvl.labelEn;
        rect.setAttribute('aria-label', `${lvl.level}/5 ${isId ? lvl.labelId : lvl.labelEn}`);
        rect.addEventListener('click', async () => {
          step = 'submitting';
          render();
          try {
            const res = await submitCrowdReport(opts.targetType, opts.targetId, lvl.level);
            if (!res.ok) {
              errorMsg = res.error ?? (isId ? 'Gagal mengirim laporan.' : 'Failed to submit.');
              step = 'error';
              render();
              return;
            }
            lastReportId = res.reportId ?? null;
            step = 'sent';
            render();
            if (res.summary) opts.onSnapshotUpdated(res.summary);
          } catch {
            errorMsg = isId ? 'Koneksi gagal. Coba lagi.' : 'Network error. Please retry.';
            step = 'error';
            render();
          }
        });
        scaleRow.append(rect);
      }

      const legend = document.createElement('div');
      legend.className = 'crowd-scale-legend';
      const leftLbl = document.createElement('span');
      leftLbl.textContent = isId ? 'Tidak ramai' : 'Quiet';
      const rightLbl = document.createElement('span');
      rightLbl.textContent = isId ? 'Sangat ramai' : 'Packed';
      legend.append(leftLbl, rightLbl);

      const note = document.createElement('div');
      note.className = 'crowd-disclosure';
      note.textContent = isId
        ? 'Laporan sukarela komunitas · bukan data resmi KAI Commuter · tampil berwarna setelah ≥3 laporan.'
        : 'Voluntary commuter report · not official KAI Commuter data · color shown after ≥3 reports.';

      box.append(top, scaleRow, legend, note);
      return;
    }

    if (step === 'sent') {
      const row = document.createElement('div');
      row.className = 'crowd-prompt-row';
      const msg = document.createElement('span');
      msg.className = 'crowd-prompt-q';
      msg.textContent = isId
        ? 'Laporan komunitas terkirim · Terima kasih!'
        : 'Community report sent · Thank you!';

      const rightBtns = document.createElement('div');
      rightBtns.className = 'crowd-prompt-btns';
      if (lastReportId) {
        const undoBtn = document.createElement('button');
        undoBtn.type = 'button';
        undoBtn.className = 'crowd-undo-btn';
        undoBtn.textContent = isId ? 'Urungkan' : 'Undo';
        undoBtn.addEventListener('click', async () => {
          if (lastReportId) {
            const res = await retractCrowdReport(lastReportId).catch(() => ({ ok: false, summary: undefined }));
            if (res.summary) opts.onSnapshotUpdated(res.summary);
          }
          lastReportId = null;
          step = 'pick';
          render();
        });
        rightBtns.append(undoBtn);
      }
      const dismiss = document.createElement('button');
      dismiss.type = 'button';
      dismiss.className = 'crowd-prompt-dismiss';
      dismiss.textContent = '×';
      dismiss.addEventListener('click', () => {
        setPromptDismissed(targetKey, true);
        box.remove();
      });
      rightBtns.append(dismiss);

      row.append(msg, rightBtns);
      const note = document.createElement('div');
      note.className = 'crowd-disclosure';
      note.textContent = isId
        ? 'Data sukarela komunitas (berlaku 20 menit) · bukan data resmi KAI Commuter.'
        : 'Voluntary community data (20-min window) · not official KAI Commuter data.';
      box.append(row, note);
      return;
    }

    if (step === 'error') {
      const row = document.createElement('div');
      row.className = 'crowd-prompt-row';
      const msg = document.createElement('span');
      msg.className = 'crowd-prompt-q';
      msg.textContent = errorMsg;
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'crowd-undo-btn';
      retry.textContent = isId ? 'Coba lagi' : 'Retry';
      retry.addEventListener('click', () => {
        step = 'pick';
        render();
      });
      row.append(msg, retry);
      box.append(row);
    }
  };

  render();
  return box;
}
