import { describe, it, expect } from 'vitest';
import { parseQuickTime, addMinutesToClock } from '../quickAddParse';
import { suggestEnd, formatMinutes, DEFAULT_DURATION_MINUTES } from '../suggestedDuration';

const read = (text: string) => {
  const r = parseQuickTime(text);
  return r && { start: r.start, end: r.end, title: r.title, phrase: r.phrase };
};

describe('parseQuickTime: reads a time', () => {
  it.each([
    ['Dinner at Sushi Dai at 8pm', '20:00', null, 'Dinner at Sushi Dai', 'at 8pm'],
    ['Dinner reservation at 8pm', '20:00', null, 'Dinner reservation', 'at 8pm'],
    ['Tour 14:00', '14:00', null, 'Tour', '14:00'],
    ['Lunch at noon', '12:00', null, 'Lunch', 'at noon'],
    ['Walk at midnight', '00:00', null, 'Walk', 'at midnight'],
    ['Check-in 3pm', '15:00', null, 'Check-in', '3pm'],
    ['Coffee 9:15 am', '09:15', null, 'Coffee', '9:15 am'],
    ['Sunrise 6:05AM', '06:05', null, 'Sunrise', '6:05AM'],
    ['Drinks @ 9:30pm', '21:30', null, 'Drinks', '@ 9:30pm'],
    ['Late show 12am', '00:00', null, 'Late show', '12am'],
    ['Brunch 12pm', '12:00', null, 'Brunch', '12pm'],
    ['Dinner 8pm at Sushi Dai', '20:00', null, 'Dinner at Sushi Dai', '8pm'],
    ['Pier 39 at 8pm', '20:00', null, 'Pier 39', 'at 8pm'],
    ['Train 7:45 p.m.', '19:45', null, 'Train', '7:45 p.m.'],
  ])('%s', (text, start, end, title, phrase) => {
    expect(read(text)).toEqual({ start, end, title, phrase });
  });

  it('reads a title with the time in front', () => {
    expect(read('8pm dinner')).toEqual({ start: '20:00', end: null, title: 'dinner', phrase: '8pm' });
  });
});

describe('parseQuickTime: reads a range', () => {
  it.each([
    ['Museum 10:30-12', '10:30', '12:00', 'Museum'],
    ['Breakfast 8am to 9am', '08:00', '09:00', 'Breakfast'],
    ['Tour 9-11am', '09:00', '11:00', 'Tour'],
    ['Tour 11-1pm', '11:00', '13:00', 'Tour'],
    ['Lunch 12:30 - 2pm', '12:30', '14:00', 'Lunch'],
    ['Class from 8 to 9am', '08:00', '09:00', 'Class'],
    ['Class 10am-12', '10:00', '12:00', 'Class'],
    ['Show 7pm–9pm', '19:00', '21:00', 'Show'],
    ['Hike 14:00-16:30', '14:00', '16:30', 'Hike'],
    ['Spa 1:30-3pm', '13:30', '15:00', 'Spa'],
    ['Market between 9am and 11am', '09:00', '11:00', 'Market'],
  ])('%s', (text, start, end, title) => {
    expect(read(text)).toMatchObject({ start, end, title });
  });

  it('drops a range that does not end after it starts', () => {
    expect(parseQuickTime('Party 10pm-2am')).toBeNull();
    expect(parseQuickTime('Thing 14:00-13:00')).toBeNull();
  });
});

describe('parseQuickTime: bare numbers are never a time', () => {
  it.each([
    'Pier 39',
    'Route 66',
    'Gate 12',
    '7 Eleven',
    'Studio 54',
    '9/11 Memorial',
    'Dinner at 8',
    'Terminal 5',
    'Lunch at 12',
    '3 days in Rome',
    'Apollo 13',
    'Room 101',
    'Boeing 747',
    'Tokyo 2020 museum',
    '9-5 office',
    'Highway 1',
    'Pier 39-41',
    'Sunset at Pier 39',
    'Visit 2 museums',
    'Bus 8 to the airport',
    'Journal for 2026-12-05',
    'Hotel 5.5 stars',
    'Version 2.30',
    'Ratio 16:9',
    '1:1 tour',
    'Meet 25:00',
    'Meet 12:75',
    'Seat 13pm',
    'Chapter 0am',
    'Amazing view',
    'Pier 39 amazing',
    'Noon Mosque',
    'Midnight Mass',
  ])('%s', (text) => {
    expect(parseQuickTime(text)).toBeNull();
  });
});

describe('parseQuickTime: stays conservative', () => {
  it('reads nothing when the title has two different times', () => {
    expect(parseQuickTime('Dinner 7pm, drinks 9pm')).toBeNull();
  });

  it('reads nothing when only a time was typed', () => {
    expect(parseQuickTime('8pm')).toBeNull();
    expect(parseQuickTime('at 8pm')).toBeNull();
    expect(parseQuickTime('   ')).toBeNull();
    expect(parseQuickTime('')).toBeNull();
  });

  it('ignores a time after a bare-number name', () => {
    expect(read('Gate 12 boarding 17:40')).toMatchObject({ start: '17:40', title: 'Gate 12 boarding' });
  });

  it('does not read a number glued to other characters', () => {
    expect(parseQuickTime('Room 12pm1')).toBeNull();
    expect(parseQuickTime('#8pm')).toBeNull();
    expect(parseQuickTime('$8pm')).toBeNull();
  });

  it('keeps the title tidy when the time sits in the middle', () => {
    expect(read('Dinner, 8pm, Sushi Dai')?.title).toBe('Dinner, Sushi Dai');
  });
});

describe('addMinutesToClock', () => {
  it('adds within the day', () => {
    expect(addMinutesToClock('20:00', 90)).toBe('21:30');
  });
  it('refuses to pass midnight', () => {
    expect(addMinutesToClock('23:00', 90)).toBeNull();
    expect(addMinutesToClock('22:30', 90)).toBeNull();
  });
  it('rejects bad input', () => {
    expect(addMinutesToClock('nope', 30)).toBeNull();
  });
});

describe('suggestEnd', () => {
  it('prefers the place duration', () => {
    expect(suggestEnd('10:00', { placeMinutes: 45, category: 'Dining' })).toEqual({
      end: '10:45',
      minutes: 45,
      source: 'place',
    });
  });
  it('falls back to the category table, case-insensitively', () => {
    expect(suggestEnd('19:00', { category: 'Dining' })).toEqual({ end: '20:30', minutes: 90, source: 'category' });
    expect(suggestEnd('19:00', { placeMinutes: null, category: 'dining' })?.minutes).toBe(
      DEFAULT_DURATION_MINUTES.dining
    );
  });
  it('gives nothing without a duration source', () => {
    expect(suggestEnd('10:00', {})).toBeNull();
    expect(suggestEnd('10:00', { category: 'My own category' })).toBeNull();
    expect(suggestEnd('10:00', { placeMinutes: 0, category: '' })).toBeNull();
    expect(suggestEnd('', { category: 'Dining' })).toBeNull();
  });
  it('gives nothing when the end would be after midnight', () => {
    expect(suggestEnd('23:00', { category: 'Dining' })).toBeNull();
  });
  it('formats minutes', () => {
    expect(formatMinutes(90)).toBe('1 h 30 min');
    expect(formatMinutes(45)).toBe('45 min');
    expect(formatMinutes(120)).toBe('2 h');
  });
});

describe('parseQuickTime: a colon time with no am/pm', () => {
  const full = (text: string) => {
    const r = parseQuickTime(text);
    return r && { start: r.start, end: r.end, alternate: r.alternate, title: r.title };
  };

  it.each([
    ['Dinner at 8:30', '20:30'],
    ['Supper 7:15', '19:15'],
    ['Drinks 9:00', '21:00'],
    ['Cocktails at 6:45', '18:45'],
    ['Nightcap 10:30', '22:30'],
    ['Evening stroll 7:00', '19:00'],
    ['Tonight 8:30 show', '20:30'],
    ['Sunset 5:30', '17:30'],
    ['DINNER 8:30', '20:30'],
  ])('an evening word makes %s PM', (text, start) => {
    expect(full(text)).toMatchObject({ start, alternate: null });
  });

  it('moves both ends of a range together', () => {
    expect(full('Dinner 7:30-9:30')).toMatchObject({ start: '19:30', end: '21:30', alternate: null });
  });

  it('reads lunch from 1:00 to 4:59 as PM', () => {
    expect(full('Lunch 1:30')).toMatchObject({ start: '13:30', alternate: null });
    expect(full('Lunch 4:59')).toMatchObject({ start: '16:59', alternate: null });
  });

  it('leaves lunch outside that window as written, with the switch offered', () => {
    expect(full('Lunch 11:30')).toMatchObject({ start: '11:30', alternate: { start: '23:30', end: null } });
    expect(full('Lunch 5:00')).toMatchObject({ start: '05:00', alternate: { start: '17:00', end: null } });
  });

  it.each(['Breakfast 8:30', 'Brunch 9:30', 'Morning walk 7:15'])('keeps %s as AM with no switch', (text) => {
    expect(full(text)?.alternate).toBeNull();
    expect(Number(full(text)?.start.slice(0, 2))).toBeLessThan(12);
  });

  it('keeps an explicit am/pm', () => {
    expect(full('Dinner 8:30am')).toMatchObject({ start: '08:30', alternate: null });
    expect(full('Dinner 8:30 pm')).toMatchObject({ start: '20:30', alternate: null });
  });

  it('keeps a leading zero and any 12-23 hour as 24-hour', () => {
    expect(full('Dinner at 08:30')).toMatchObject({ start: '08:30', alternate: null });
    expect(full('Dinner 20:30')).toMatchObject({ start: '20:30', alternate: null });
    expect(full('Dinner 12:30')).toMatchObject({ start: '12:30', alternate: null });
    expect(full('Dinner 07:30-09:30')).toMatchObject({ start: '07:30', end: '09:30', alternate: null });
  });

  it('offers the evening reading when nothing settles it', () => {
    expect(full('Tour 8:30')).toMatchObject({ start: '08:30', alternate: { start: '20:30', end: null } });
    expect(full('Tour 7:30-9:30')).toMatchObject({
      start: '07:30',
      end: '09:30',
      alternate: { start: '19:30', end: '21:30' },
    });
  });

  it('does not change Museum 10:30-12 and offers no impossible switch', () => {
    expect(full('Museum 10:30-12')).toMatchObject({ start: '10:30', end: '12:00', alternate: null });
  });

  it('matches whole words only', () => {
    expect(full('Sunsetter Tower 8:30')).toMatchObject({ start: '08:30', alternate: { start: '20:30', end: null } });
    expect(full('Drinksmith 8:30')?.start).toBe('08:30');
    expect(full('Lunchbox Cafe 1:30')).toMatchObject({ start: '01:30' });
  });

  it('lets a morning word win over an evening word', () => {
    expect(full('Breakfast then dinner prep 8:30')).toMatchObject({ start: '08:30', alternate: null });
  });
});
