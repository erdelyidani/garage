// Suggested maintenance intervals. There is no free public database of manufacturers' schedules
// (the existing ones are paid, keyed services aimed at workshops), so the app carries its own small
// catalogue: general starting values by drivetrain, plus notes for models that have been looked up.
// Every figure is a suggestion to check against the service booklet and can be changed in the plan.
//
// An item: { km, months, off?, src }. `src` says where the figure comes from:
//   'maker'    stated in the manufacturer's service documents
//   'practice' no maker interval ("filled for life"); the figure is common workshop practice
//   'general'  a usual value for this kind of car, not specific to the model

const GENERAL = {
  oil: { km: 15000, months: 12, src: 'general' },
  brakefluid: { km: null, months: 24, src: 'general' },
  airfilter: { km: 60000, months: 48, src: 'general' },
  fuelfilter: { km: 60000, months: 48, src: 'general' },
  cabinfilter: { km: 30000, months: 24, src: 'general' },
  coolant: { km: null, months: 60, src: 'general' },
  gearoil: { auto: { km: 60000, months: null, src: 'general' }, manual: { km: 100000, months: null, off: true, src: 'practice' } },
  diffoil: { km: 100000, months: null, src: 'practice' },
}

// Mercedes-Benz C-Class W203 (2000 to 2007). Sources: Mercedes service sheets for the W203 as published
// by owners (automatic gearbox oil and filter at 60 000 km; air cleaner at 80 000 km or 4 years; diesel
// fuel filter at 60 000 km or 4 years), the Haynes maintenance plan for the 2000-2007 C-Class (brake
// fluid every 24 months). Engine oil follows the car's own ASSYST service indicator; the figure here is
// a ceiling for a car used mostly in town. Mercedes gives no interval for the manual gearbox or the rear axle.
const MB_W203 = {
  oil: { km: 15000, months: 12, src: 'general' },
  brakefluid: { km: null, months: 24, src: 'maker' },
  airfilter: { km: 80000, months: 48, src: 'maker' },
  fuelfilter: { km: 60000, months: 48, src: 'maker' },
  gearoil: { auto: { km: 60000, months: null, src: 'maker' }, manual: { km: 100000, months: null, off: true, src: 'practice' } },
  diffoil: { km: 100000, months: null, src: 'practice' },
}

const CATALOGUE = [
  { id: 'mb-w203', name: 'Mercedes-Benz C-Class (W203)', items: MB_W203,
    match: (c) => /merc/i.test(c.make || '') && /\bC ?(1[68]0|2[0-4]0|2[0237]0|3[025]0|32|55)\b|c-?class|c-?oszt/i.test(`${c.name || ''}`) && (!c.year || (c.year >= 2000 && c.year <= 2007)) },
]

// The suggestion for one car: the matching catalogue entry laid over the general values.
export function suggestedPlan(car, gearbox) {
  const hit = CATALOGUE.find((x) => x.match(car))
  const merged = { ...GENERAL, ...(hit?.items || {}) }
  const out = {}
  for (const [id, v] of Object.entries(merged)) out[id] = id === 'gearoil' ? v[gearbox === 'auto' ? 'auto' : 'manual'] : v
  if (car.fuelType === 'electric') { for (const id of ['oil', 'fuelfilter', 'airfilter', 'gearoil']) out[id] = { ...out[id], off: true } }
  return { id: hit?.id || 'general', name: hit?.name || null, items: out }
}
