// Monthly fuel prices in Hungary (Ft per litre), used only to estimate the litres of an old fill-up
// that was logged with nothing but the amount paid.
// Source: NAV, "alkalmazható üzemanyagárak" (nav.gov.hu), petrol ESZ-95 and diesel. Where NAV lists a
// protected price next to the market price (May to July 2026), the protected one is used.
// NAV's figure for a month is the average pump price on the first day of the month before, plus one
// forint, so the price paid in month M is read from month M + 1.
const NAV = {
  2023: { petrol: [655, 645, 629, 608, 616, 583, 580, 577, 616, 647, 650, 615], diesel: [713, 721, 686, 622, 606, 573, 562, 569, 602, 661, 682, 645] },
  2024: { petrol: [583, 566, 601, 617, 646, 640, 604, 620, 617, 603, 588, 608], diesel: [614, 606, 638, 652, 653, 629, 610, 634, 625, 609, 593, 612] },
  2025: { petrol: [626, 631, 638, 624, 612, 594, 592, 596, 590, 593, 591, 580], diesel: [638, 651, 649, 638, 621, 603, 586, 600, 610, 597, 596, 587] },
  2026: { petrol: [572, 560, 564, 565, 595, 595, 595, 580, 604, 605, 639], diesel: [586, 572, 578, 590, 615, 615, 615, 592, 667, 681, 712] },
}
const nav = (y, m, fuel) => NAV[y]?.[fuel]?.[m]

// Typical pump price for the month of `date`, or null when the table does not cover it.
export function monthPrice(date, fuelType) {
  const fuel = fuelType === 'diesel' ? 'diesel' : fuelType === 'petrol' || fuelType === 'hybrid' ? 'petrol' : null
  if (!fuel) return null
  const y = date.getFullYear(), m = date.getMonth()
  const next = m === 11 ? nav(y + 1, 0, fuel) : nav(y, m + 1, fuel)
  if (next) return next - 1
  return nav(y, m, fuel) ?? null
}

// Litres for a fill-up that has only its amount, rounded to a tenth.
export function estimateLitres(entry, fuelType) {
  const p = monthPrice(entry.date, fuelType)
  return p && entry.amount > 0 ? Math.round((entry.amount / p) * 10) / 10 : null
}
