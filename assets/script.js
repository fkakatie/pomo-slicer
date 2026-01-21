/**
 * Parses a single time token into minutes since midnight.
 * Handles formats: "8:30", "830", "8:30am", "1430", etc.
 * @param {string} raw - Raw time string to parse
 * @returns {number|null} Minutes since midnight, or `null` if invalid
 */
function parseTimeToken(raw) {
  raw = raw.trim().toLowerCase();
  if (!raw) return null;

  // Match "HH:MM" or "HMM"/"HHMM" with optional am/pm suffix
  const match = raw.match(/^(\d{1,2}:\d{2}|\d{3,4})(\s*(am|pm))?$/);
  if (!match) return null;

  const t = match[1];
  const suffix = match[3] || null;
  let hour, min;

  if (t.includes(':')) {
    const parts = t.split(':');
    hour = parseInt(parts[0], 10);
    min = parseInt(parts[1], 10);
  } else {
    // Compact format: "830" = 8:30, "1430" = 14:30
    if (t.length === 3) {
      hour = parseInt(t[0], 10);
      min = parseInt(t.slice(1), 10);
    } else {
      hour = parseInt(t.slice(0, 2), 10);
      min = parseInt(t.slice(2), 10);
    }
  }

  // Convert 12-hour to 24-hour format
  if (suffix === 'am') {
    if (hour === 12) hour = 0;
  } else if (suffix === 'pm') {
    if (hour !== 12) hour += 12;
  }

  // Treat 24:00 as midnight
  if (!suffix) {
    if (hour === 24) hour = 0;
  }

  if (hour < 0 || hour > 23 || min < 0 || min > 59) return null;
  return hour * 60 + min;
}

/**
 * Formats a duration in minutes as hours and minutes.
 * @param {number} minutes - Total minutes
 * @returns {string} Formatted duration like "2h 30m" or "45m"
 */
function formatDuration(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

/**
 * Converts minutes since midnight to a human-readable 12-hour time string.
 * @param {number} minutes - Minutes since midnight (0-1439)
 * @returns {string} Formatted time like "8:30am" or "2:15pm"
 */
function formatTime(minutes) {
  let h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const suffix = h >= 12 ? 'pm' : 'am';
  if (h === 0) h = 12;
  else if (h > 12) h -= 12;
  return `${h}:${m < 10 ? '0' + m : m}${suffix}`;
}

/**
 * Extracts hour from a time base string (e.g., "830" → 8, "1430" → 14, "8:30" → 8).
 * @param {string} base - Time string without suffix
 * @returns {number} The hour component
 */
function extractHour(base) {
  if (base.includes(':')) {
    return parseInt(base.split(':')[0], 10);
  }
  return base.length === 3
    ? parseInt(base[0], 10)
    : parseInt(base.slice(0, 2), 10);
}

/**
 * Parses a time range string like "8:30-11:10am" or "815-958" into start/end minutes.
 * @param {string} text - Range string to parse
 * @param {number|null} afterMinutes - Previous range's end time for context (optional)
 * @returns {{start: number, end: number}|null} Start and end in minutes, or `null` if invalid
 */
function parseRange(text, afterMinutes = null) {
  const timeRegex = /(\d{1,2}:\d{2}|\d{3,4})\s*(am|pm)?/gi;
  const times = [];
  let m;

  while ((m = timeRegex.exec(text)) !== null) {
    times.push({
      raw: m[0],
      base: m[1],
      suffix: (m[2] || '').toLowerCase() || null
    });
  }

  if (times.length < 2) return null;

  const first = times[0];
  const second = times[1];
  const noExplicitSuffix = !first.suffix && !second.suffix;

  let startSuffix, endSuffix;

  if (first.suffix && second.suffix) {
    // Both have suffixes → use each as-is
    startSuffix = first.suffix;
    endSuffix = second.suffix;
  } else if (first.suffix || second.suffix) {
    // One has suffix → inherit for both
    const shared = first.suffix || second.suffix;
    startSuffix = shared;
    endSuffix = shared;
  } else {
    // Neither has suffix → infer based on hour values
    const startHour = extractHour(first.base);
    const endHour = extractHour(second.base);

    // Hours > 12 are unambiguous 24-hour format
    // Hours ≤ 12 default to: start=AM, end=AM (will try PM below if invalid)
    startSuffix = startHour <= 12 ? 'am' : null;
    endSuffix = endHour <= 12 ? 'am' : null;
  }

  let start = parseTimeToken(first.base + (startSuffix || ''));
  let end = parseTimeToken(second.base + (endSuffix || ''));

  if (start === null || end === null) return null;

  // If end <= start and end hour ≤ 12 with no original suffix, try PM for end
  if (end <= start && !second.suffix && extractHour(second.base) <= 12) {
    end = parseTimeToken(second.base + 'pm');
    if (end === null || end <= start) return null;
  }

  // Context-aware: if this range would start before the previous range ended,
  // and we have no explicit suffixes, shift the whole range to PM
  if (noExplicitSuffix && afterMinutes !== null && start < afterMinutes) {
    const startHour = extractHour(first.base);
    const endHour = extractHour(second.base);
    if (startHour <= 12 && endHour <= 12) {
      const pmStart = parseTimeToken(first.base + 'pm');
      const pmEnd = parseTimeToken(second.base + 'pm');
      if (pmStart !== null && pmEnd !== null && pmStart >= afterMinutes && pmEnd > pmStart) {
        start = pmStart;
        end = pmEnd;
      }
    }
  }

  if (end <= start) return null;

  return { start, end };
}

/**
 * Slices a time range into consecutive 25-minute pomodoro chunks.
 * @param {{start: number, end: number}} range - Time range in minutes
 * @returns {string[]} Array of formatted pomo strings like "8:30am - 8:55am"
 */
function chopIntoPomos(range) {
  const result = [];
  let current = range.start;
  while (current + 25 <= range.end) {
    const end = current + 25;
    result.push(`${formatTime(current)} - ${formatTime(end)}`);
    current = end;
  }
  return result;
}

function init() {
  document.getElementById('go').addEventListener('click', () => {
    const input = document.getElementById('input').value;

    // Split on semicolons or newlines for separate time blocks
    const chunks = input.split(/[;\n]+/);
    const allPomos = [];
    const badChunks = [];
    let totalMinutes = 0;

    chunks.forEach((chunk) => {
      chunk = chunk.trim();
      if (!chunk) return;

      // Commas separate multiple ranges within a single line
      // Track previous end time for context-aware PM inference
      const subChunks = chunk.split(/,/);
      let prevEnd = null;

      subChunks.forEach((part) => {
        part = part.trim();
        if (!part) return;

        const range = parseRange(part, prevEnd);
        if (!range) {
          badChunks.push(part);
          return;
        }

        prevEnd = range.end;
        totalMinutes += range.end - range.start;

        const pomos = chopIntoPomos(range);
        allPomos.push(...pomos);
      });
    });

    document.getElementById('output').textContent =
      allPomos.length ? allPomos.join('\n') : '(no pomos, just vibes)';

    // Calculate stats for the summary
    const contiguousPomos = allPomos.length;
    const maxFullPomos = totalMinutes > 0 ? Math.floor(totalMinutes / 25) : 0;
    const leftoverMinutes = totalMinutes - maxFullPomos * 25;
    const strandedPomos = maxFullPomos - contiguousPomos;

    const summaryEl = document.getElementById('summary');
    summaryEl.innerHTML = '';

    if (totalMinutes > 0) {
      const minutesP = document.createElement('p');
      minutesP.className = 'summary-minutes';
      minutesP.textContent = formatDuration(totalMinutes);
      summaryEl.appendChild(minutesP);

      const pomosP = document.createElement('p');
      pomosP.className = 'summary-pomos';
      pomosP.textContent = `${maxFullPomos} pomos${leftoverMinutes > 0 ? ` + ${leftoverMinutes} min` : ''}`;
      summaryEl.appendChild(pomosP);

      if (strandedPomos > 0) {
        const detailP = document.createElement('p');
        detailP.className = 'summary-detail';
        detailP.textContent = `(${contiguousPomos} contiguous, ${strandedPomos} stranded)`;
        summaryEl.appendChild(detailP);
      }
    }

    if (badChunks.length) {
      const skippedP = document.createElement('p');
      skippedP.className = 'summary-detail';
      skippedP.textContent = `Skipped: ${badChunks.join(' | ')}`;
      summaryEl.appendChild(skippedP);
    }
  });
}

init();
