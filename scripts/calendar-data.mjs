import { isDeepStrictEqual } from 'node:util';
import { isoDate, timeZones } from './extraction.mjs';

export const dotted = date => date.split('-').map(Number).join('.');
export const dateRange = (start,end) => start === end ? dotted(start) : dotted(start) + '〜' + (start.slice(0,7) === end.slice(0,7) ? Number(end.slice(8)) : start.slice(0,4) === end.slice(0,4) ? end.slice(5).split('-').map(Number).join('.') : dotted(end));

export function applyExtraction(event, result, now) {
  const next = structuredClone(event);
  const today = new Intl.DateTimeFormat('en-CA',{timeZone:timeZones[event.key]||'UTC',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now)), d = result.dates, a = result.accreditation;
  next.check = { ...event.check, attemptedAt: now, datesResult: d.state, accreditationResult: a.state };
  delete next.check.error;
  if (d.state !== 'unreadable') {
    next.check.datesCheckedAt = now;
    next.check.dateSources = d.evidence;
  }
  if (d.state === 'confirmed') {
    next.name = d.name;
    next.dates = { start: d.start, end: d.end };
    next.dateJP = dateRange(d.start,d.end);
    next.sort = Number(d.start.replaceAll('-',''));
    next.kind = 'confirmed';
    if (!next.acc) next.acc = 'Press/photographer registration could not be established from the latest official pages.';
    for (const key of ['est','ref','reason']) delete next[key];
  } else if (d.state === 'unannounced') {
    next.kind = 'estimate';
    next.est = 'Next edition dates TBA';
    next.ref = event.dateJP ? `Previously listed: ${event.name}, ${event.dateJP}` : event.ref || `Previous listing: ${event.name}`;
    next.reason = 'The organizer states that the next edition dates have not been announced.';
    next.sort = 99999999;
    delete next.dates;
    delete next.dateJP;
  }
  if (a.state !== 'unreadable') {
    next.check.accreditationCheckedAt = now;
    next.check.accreditationSources = a.evidence;
    next.registration = { state: a.state, opensAt: a.opensAt, closesAt: a.closesAt };
    next.acc = a.note;
    next.status = a.state === 'open' ? 'open' : a.state === 'closed' ? 'closed' : 'amber';
    if (a.opensAt && Date.parse(a.opensAt) > Date.parse(now)) next.status = 'amber';
    if (a.closesAt && Date.parse(a.closesAt) < Date.parse(now)) next.status = 'closed';
  }
  if (next.dates?.end < today) {
    next.kind = 'estimate';
    next.status = 'tbd';
    next.est = 'Next edition dates TBA';
    next.ref = `Previous edition: ${next.name}, ${dateRange(next.dates.start,next.dates.end)}`;
    next.reason = 'The previous edition has ended. New dates require an official announcement.';
    next.sort = 99999999;
    delete next.dateJP;
    delete next.acc;
  } else if (next.kind === 'estimate') {
    next.status = 'tbd';
  }
  return next;
}

export function validateData(before, after) {
  if (!Array.isArray(after.events) || !Array.isArray(after.pins) || after.events.length !== before.events.length || after.pins.length !== before.pins.length) throw new Error('Event or pin count changed');
  if (new Set(after.events.map(e => e.key)).size !== after.events.length || new Set(after.pins.map(p => p.k)).size !== after.pins.length) throw new Error('Duplicate event or pin key');
  for (const old of before.events) {
    const e = after.events.find(e => e.key === old.key);
    if (!e) throw new Error('Missing event key');
    for (const key of ['key','city','country','link','ig']) if (!isDeepStrictEqual(e[key], old[key])) throw new Error(`Changed event identity: ${old.key}.${key}`);
    if (!['open','amber','closed','tbd'].includes(e.status) || !['confirmed','estimate'].includes(e.kind) || !Number.isInteger(e.sort)) throw new Error('Invalid event state');
    if (e.kind === 'confirmed' && (!e.dateJP || !e.acc)) throw new Error('Missing confirmed event content');
    if (e.kind === 'estimate' && (!e.est || !e.ref || !e.reason || e.status !== 'tbd')) throw new Error('Missing estimated event content');
    if (e.dates && (!isoDate(e.dates.start) || !isoDate(e.dates.end) || e.dates.start > e.dates.end)) throw new Error('Invalid event date range');
  }
  for (const old of before.pins) {
    const p = after.pins.find(p => p.k === old.k);
    if (!p || !isDeepStrictEqual({ ...p, s: null }, { ...old, s: null })) throw new Error('Pin geometry or label changed');
    if (p.s !== after.events.find(e => e.key === p.k)?.status) throw new Error('Pin status mismatch');
  }
}
