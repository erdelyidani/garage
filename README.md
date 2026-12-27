# Garage

A car logbook for fuel, maintenance and costs. It installs from the browser on iPhone, iPad and Mac.

- Fuel, maintenance and other costs, with photos and PDF attachments
- Statistics with linked charts, a map of fill-ups, a year in review and a forecast
- Export to a PDF report or CSV, full backup and restore, CSV import
- Four designs, each in light and dark; English and Hungarian

## Status

This version runs on demo data and keeps anything you add in the browser only. The hosted app keeps accounts and data in Firebase; see `docs/firebase-setup.md`.

## Develop

```
npm install
npm run dev      # local preview
npm run build    # production build in dist/
```

Pushing to `main` builds and publishes the app with GitHub Pages.

## Shared cars and the service-book link

`supabase/` holds the previous database setup, kept until the old data is no longer needed. Its `sharing.sql` added:

- `car_members`: the owner of a car can share it with another account by email; members can read and add to its log.
- `car_shares` and `service_book(token)`: a read-only public link to a car's maintenance history.

Until it has been run, the app works as before and the sharing panel says that sharing is not switched on.

## Estimated litres

Old fill-ups logged with only the amount get litres estimated from monthly average prices in `src/fuelprices.js`
(source: NAV, "alkalmazható üzemanyagárak"). Add a line for each new year when NAV publishes it.
