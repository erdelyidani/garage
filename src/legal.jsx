// Privacy notice and terms of use. Plain-language drafts for a small, invitation-only service.
import { useEffect } from 'react'
import { useApp, Icon } from './ui.jsx'
import { STR } from './i18n.js'

const UPDATED = '2026-11-28'

const TEXT = {
  en: {
    privacy: ['Privacy notice', [
      ['Who runs Garage', 'Garage is a private, non-commercial car logbook run by Dániel Erdélyi for himself, his family and people he invites. Questions and requests about your data go to him, the person who invited you.'],
      ['What is stored', 'Your email address and a protected form of your password (for signing in), the cars you add, your log entries (dates, amounts, odometer readings, litres, places, notes, tags), the photos and PDFs you attach, and your settings (design, language, budgets, reminders).'],
      ['Why', 'Only to show you your own logbook on your devices and to keep it in sync. Nothing is used for advertising, profiling or statistics about users, and nothing is sold or handed to anyone else. The legal basis is your consent and providing the service you asked for.'],
      ['Where it is kept', 'Data and files are stored with Supabase, the hosting provider of the database and file storage, in an account-protected project. The app itself is served as static files by GitHub Pages. Each account can read only its own cars, entries and files, plus cars another user has explicitly shared with it.'],
      ['What stays on your device', 'Receipt reading runs on your device; the photo is not sent to a text-recognition service. A copy of your logbook is cached in the browser so the app works offline.'],
      ['Other services the app contacts', 'When you search for a place or a fuel station, the search text and, for nearby stations, a position go to Photon (photon.komoot.io). Map tiles are loaded from OpenFreeMap. Exchange rates for foreign receipts come from Frankfurter, which receives only a date and a currency. These services see your network address like any website you visit; they do not receive your account or your logbook.'],
      ['Shared cars and links', 'If you share a car with another account, that person sees and can add to that car\'s entries and attachments, and sees your email address as the owner. A service-book link shows the car\'s maintenance history to anyone who has the link, until you turn it off.'],
      ['How long', 'Until you delete it. You can delete single entries, files and cars at any time. "Delete my account" in Settings removes the account with all its cars, entries and file records.'],
      ['Your rights', 'You can see, correct, export (Settings, Back up everything) and delete your data yourself, and you can ask for anything else by contacting the operator. If you believe your data is handled unlawfully you may turn to the Hungarian data protection authority (NAIH, naih.hu).'],
      ['Cookies', 'Garage sets no advertising or tracking cookies. The browser stores your sign-in session and the offline copy of your data.'],
    ]],
    terms: ['Terms of use', [
      ['The service', 'Garage is offered free of charge, as it is, to invited users. It is a personal project without any guarantee of availability, and it may change or stop.'],
      ['Your account', 'Keep your password to yourself. You are responsible for what is recorded with your account and for whom you share a car or a link with.'],
      ['Your content', 'What you record remains yours. Do not upload anything you have no right to store, or documents about other people beyond what a car logbook needs.'],
      ['Figures are estimates', 'Consumption, costs, forecasts, estimated litres, reminders and values are calculated from what was entered and from public average prices. They are aids, not professional advice, and deadlines such as inspection or insurance dates remain your responsibility.'],
      ['Backups', 'Data is kept with care but without a guarantee. Use the backup in Settings if the records matter to you.'],
      ['Liability', 'To the extent the law allows, the operator is not liable for damage arising from the use of the app, from errors in its calculations or from data loss.'],
      ['Ending', 'You may stop using Garage and delete your account at any time. The operator may close accounts that misuse the service.'],
      ['Law', 'Hungarian law applies.'],
    ]],
    updated: 'Last updated', draft: 'This text is a plain-language draft and has not been reviewed by a lawyer.',
  },
  hu: {
    privacy: ['Adatkezelési tájékoztató', [
      ['Ki üzemelteti', 'A Garage magáncélú, nem üzleti autós napló, amelyet Erdélyi Dániel üzemeltet saját maga, a családja és az általa meghívottak számára. Az adataiddal kapcsolatos kérdéssel, kéréssel hozzá fordulhatsz, vagyis ahhoz, aki meghívott.'],
      ['Milyen adatokat tárol', 'Az e-mail-címedet és a jelszavad védett formáját (a belépéshez), a felvett autókat, a naplóbejegyzéseket (dátum, összeg, kilométeróra-állás, liter, helyszín, megjegyzés, címke), a csatolt fotókat és PDF-eket, valamint a beállításaidat (megjelenés, nyelv, keretek, emlékeztetők).'],
      ['Mire használja', 'Kizárólag arra, hogy a saját naplódat megjelenítse az eszközeiden, és azok között szinkronban tartsa. Nincs hirdetés, profilalkotás vagy felhasználói statisztika, az adatokat senki nem kapja meg és nem vásárolhatja meg. A kezelés alapja a hozzájárulásod és a kért szolgáltatás nyújtása.'],
      ['Hol vannak az adatok', 'Az adatokat és a fájlokat a Supabase tárolja, amely az adatbázis és a fájltárhely szolgáltatója, fiókkal védett projektben. Magát az alkalmazást statikus fájlként a GitHub Pages szolgálja ki. Minden fiók csak a saját autóit, bejegyzéseit és fájljait olvashatja, továbbá azokat az autókat, amelyeket egy másik felhasználó kifejezetten megosztott vele.'],
      ['Ami az eszközödön marad', 'A blokkok beolvasása az eszközödön történik, a fotó nem kerül szövegfelismerő szolgáltatáshoz. A naplód másolata a böngészőben is tárolódik, hogy az alkalmazás kapcsolat nélkül is működjön.'],
      ['Más szolgáltatások, amelyeket az app megszólít', 'Hely vagy töltőállomás keresésekor a keresett szöveg, a közeli kutaknál pedig egy pozíció a Photon szolgáltatáshoz kerül (photon.komoot.io). A térképcsempék az OpenFreeMaptől töltődnek be. A külföldi blokkok árfolyamát a Frankfurter adja, amely csak egy dátumot és egy pénznemet kap. Ezek a szolgáltatások a hálózati címedet látják, mint bármely meglátogatott weboldal; a fiókodat és a naplódat nem kapják meg.'],
      ['Megosztott autók és linkek', 'Ha egy autót megosztasz egy másik fiókkal, az illető látja az autó bejegyzéseit és csatolmányait, újakat is rögzíthet, és tulajdonosként látja az e-mail-címedet. A szervizkönyv-link az autó karbantartási előzményeit bárkinek megmutatja, akinél a link megvan, amíg ki nem kapcsolod.'],
      ['Meddig', 'Amíg nem törlöd. Egyes bejegyzéseket, fájlokat és autókat bármikor törölhetsz. A Beállításokban a „Fiók törlése" a fiókot az összes autóval, bejegyzéssel és fájlnyilvántartással együtt eltávolítja.'],
      ['Jogaid', 'Az adataidat magad megnézheted, javíthatod, exportálhatod (Beállítások, Teljes biztonsági mentés) és törölheted, minden más kéréssel pedig az üzemeltetőhöz fordulhatsz. Ha úgy látod, hogy az adataidat jogellenesen kezelik, a Nemzeti Adatvédelmi és Információszabadság Hatósághoz fordulhatsz (NAIH, naih.hu).'],
      ['Sütik', 'A Garage nem használ hirdetési vagy követő sütiket. A böngésző a belépési munkamenetedet és az adataid kapcsolat nélküli másolatát tárolja.'],
    ]],
    terms: ['Felhasználási feltételek', [
      ['A szolgáltatás', 'A Garage ingyenes, a meghívott felhasználók úgy használhatják, ahogy van. Személyes projekt, az elérhetőségére nincs garancia, bármikor változhat vagy megszűnhet.'],
      ['A fiókod', 'A jelszavadat tartsd meg magadnak. Te felelsz azért, amit a fiókoddal rögzítenek, és azért, hogy kivel osztasz meg autót vagy linket.'],
      ['A tartalmad', 'Amit rögzítesz, az a tiéd marad. Ne tölts fel olyat, aminek a tárolására nincs jogod, és másokról se tölts fel többet, mint amennyi egy autós naplóhoz kell.'],
      ['A számok becslések', 'A fogyasztás, a költségek, az előrejelzések, a becsült literek, az emlékeztetők és az értékek a megadott adatokból és nyilvános átlagárakból számolódnak. Segédeszközök, nem szakmai tanácsok; a határidők, például a műszaki vizsga vagy a biztosítás fordulója, a te felelősséged maradnak.'],
      ['Biztonsági mentés', 'Az adatok tárolása gondos, de garancia nélküli. Ha fontosak a feljegyzéseid, használd a Beállításokban a biztonsági mentést.'],
      ['Felelősség', 'A jogszabályok által megengedett mértékben az üzemeltető nem felel az alkalmazás használatából, a számítások hibáiból vagy az adatvesztésből eredő károkért.'],
      ['Megszűnés', 'A Garage használatát bármikor abbahagyhatod, a fiókodat bármikor törölheted. Az üzemeltető megszüntetheti azokat a fiókokat, amelyek visszaélnek a szolgáltatással.'],
      ['Irányadó jog', 'A magyar jog az irányadó.'],
    ]],
    updated: 'Utolsó frissítés', draft: 'Ez a szöveg közérthető tervezet, jogász nem ellenőrizte.',
  },
}

// Works with or without the app around it, so it can also be opened from the sign-in screen.
export function LegalSheet({ page, onClose, lang }) {
  const app = useApp()
  const l = lang || app?.st?.lang || 'en'
  const [title, parts] = TEXT[l][page]
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet legal" role="dialog" aria-modal="true" aria-labelledby="legal-title">
        <header>
          <h2 id="legal-title">{title}</h2>
          <button className="icon-btn" aria-label={STR[l].close} onClick={onClose} autoFocus><Icon name="close" /></button>
        </header>
        <p className="sheet-car">{TEXT[l].updated}: {UPDATED}</p>
        {parts.map(([h, p]) => <section key={h}><h3>{h}</h3><p>{p}</p></section>)}
        <p className="sub">{TEXT[l].draft}</p>
      </div>
    </div>
  )
}
