import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'

const resources = {
  de: {
    translation: {
      snacks: 'Snacks',
      restock: 'Auffüllen',
      activity: 'Verlauf',
      wishes: 'Wünsche',
      settings: 'Einstellungen',
      snackTime: 'Snack time!',
      snackSubtitle: 'Worauf hast du heute Lust?',
      search: 'Snacks suchen…',
      all: 'Alle',
      opened: 'Geöffnet',
      sweets: 'Süßigkeiten',
      salty: 'Salzige Snacks',
      drinks: 'Getränke',
      take: 'Entnehmen',
      openPackage: 'Packung öffnen',
      openAndTake: 'Öffnen & direkt entnehmen',
      receive: 'Bestand einbuchen',
      save: 'Speichern',
      cancel: 'Abbrechen',
      noInventory: 'Noch keine Snacks vorhanden',
      demo: 'DEMO-MODUS',
      online: 'Online',
      offline: 'Offline',
    },
  },
  en: {
    translation: {
      snacks: 'Snacks',
      restock: 'Restock',
      activity: 'Activity',
      wishes: 'Requests',
      settings: 'Settings',
      snackTime: 'Snack time!',
      snackSubtitle: 'What are you in the mood for?',
      search: 'Search snacks…',
      all: 'All',
      opened: 'Opened',
      sweets: 'Sweets',
      salty: 'Salty snacks',
      drinks: 'Drinks',
      take: 'Take some',
      openPackage: 'Open package',
      openAndTake: 'Open & take some',
      receive: 'Record contribution',
      save: 'Save',
      cancel: 'Cancel',
      noInventory: 'No snacks yet',
      demo: 'DEMO MODE',
      online: 'Online',
      offline: 'Offline',
    },
  },
}

void i18n.use(initReactI18next).init({
  resources,
  lng: localStorage.getItem('voidventory:locale') || import.meta.env.VITE_DEFAULT_LOCALE || 'de',
  fallbackLng: 'de',
  interpolation: { escapeValue: false },
})

export default i18n
