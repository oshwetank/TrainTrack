import { escapeHTML, icon } from '../utils/dataUtils.js';
import { calculateCountdown, formatTime, isFollowingDay, minutesUntil } from '../utils/timeUtils.js';

const bookmark = fill => `<svg width="18" height="18" viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>`;

export function createTrainCard(journey, { clock24, stationName, isSaved, onSave, onOpen }) {
  const { train, from, to, at, platform, stops } = journey;
  const card = document.createElement('article');
  card.className = `train-card line-${(train.line ?? '').replace(/_/g, '-')}`;
  card.dataset.trainId = journey.id;
  const name = escapeHTML(train.name || 'Local train');
  const origin = escapeHTML(stationName(from));
  const destination = escapeHTML(stationName(to));

  card.innerHTML = `
    <div class="train-header">
      <button type="button" class="train-name" aria-haspopup="dialog" aria-label="View ${name} journey from ${origin} to ${destination}">${name}</button>
      <span class="train-type-badge">${escapeHTML(train.type || 'Local')}</span>
      <button type="button" class="save-btn" aria-label="Save journey"></button>
    </div>
    <p class="train-route">${origin} <span aria-hidden="true">→</span><span class="sr-only">to</span> ${destination}</p>
    <div class="train-details">
      <span class="departure-time">${icon('clock')}${isFollowingDay(at) ? 'Tomorrow · ' : ''}${formatTime(at, clock24)}</span>
      ${platform ? `<span>Platform ${escapeHTML(platform)}</span>` : ''}
      <span>${stops.length - 1} ${stops.length === 2 ? 'stop' : 'stops'}</span>
      <span class="train-card-countdown"></span>
    </div>
`;

  const open = card.querySelector('.train-name');
  const save = card.querySelector('.save-btn');
  const countdown = card.querySelector('.train-card-countdown');
  open.addEventListener('click', () => onOpen(open));
  card.addEventListener('click', event => {
    if (!event.target.closest('button')) open.click();
  });
  save.addEventListener('click', event => {
    event.stopPropagation();
    onSave();
  });

  card.setSaved = saved => {
    save.classList.toggle('saved', saved);
    save.innerHTML = bookmark(saved ? 'currentColor' : 'none');
    save.setAttribute('aria-pressed', String(saved));
    save.title = saved ? 'Remove saved journey' : 'Save journey';
  };
  card.updateCountdown = timestamp => {
    countdown.hidden = minutesUntil(timestamp) > 120;
    countdown.textContent = calculateCountdown(timestamp);
  };
  card.setSaved(isSaved);
  card.updateCountdown(at);
  return card;
}
