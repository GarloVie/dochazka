import {isoDate, localDate} from './invoice-core.mjs?v=texty-1';

const isPeriod = value => /^\d{4}-(0[1-9]|1[0-2])$/.test(value) && !!isoDate(value+'-01');

function movePeriod(period, offset) {
  if (!isPeriod(period)) return '';
  const [year, month] = period.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 + offset, 1, 12)).toISOString().slice(0,7);
}

function monthEnd(period) {
  if (!isPeriod(period)) return '';
  const [year, month] = period.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0, 12)).toISOString().slice(0,10);
}

// An explicitly selected closed report period takes precedence over today's defaults.
export function invoicePeriod(reportPeriod, today = new Date()) {
  const thisPeriod = localDate(today).slice(0,7);
  return isPeriod(reportPeriod) && reportPeriod < thisPeriod ? reportPeriod : movePeriod(thisPeriod,-1);
}

export function defaultDue(issued) {
  const valid = isoDate(issued);
  return valid ? monthEnd(movePeriod(valid.slice(0,7),1)) : '';
}

export function invoiceDates(period) {
  const issue = monthEnd(period);
  return {issue,due:defaultDue(issue)};
}
