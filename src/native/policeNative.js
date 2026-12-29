// Bridge to the small native Android plugin in
// android/app/src/main/java/pk/policerecords/app/PoliceNativePlugin.java
// It handles the things a WebView cannot do on its own: the Android file picker
// (save/open), copying the database file for backup/restore, and printing/PDF.
import { registerPlugin } from '@capacitor/core';

const web = {
  // Browser fallbacks — used only while developing on a computer.
  async saveText({ filename, mime, text }) {
    const blob = new Blob([text], { type: mime || 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    return { saved: true, displayName: filename };
  },
  async printHtml({ html }) {
    const w = window.open('', '_blank');
    w.document.write(html);
    w.document.close();
    w.onload = () => w.print();
    setTimeout(() => w.print(), 600);
    return {};
  },
  async generatePdf({ html, filename }) { web.lastHtml = html; return { name: filename, title: filename, web: true }; },
  async viewPdf() {
    const w = window.open('', '_blank');
    w.document.write(web.lastHtml);
    w.document.close();
    return {};
  },
  async sharePdf() { throw new Error('Sharing works in the Android app only.'); },
  async setCapture() { return {}; },
  async pdfPage() { throw new Error('PDF files can be opened in the Android app only.'); },
  async cleanTemp() { return {}; },
  async clearScanTemp() { return {}; },
  // In the browser the server key is kept for this tab only. On Android it is encrypted by the Keystore.
  async secretSet({ key, value }) { sessionStorage.setItem(`secret_${key}`, value); return {}; },
  async secretGet({ key }) { return { value: sessionStorage.getItem(`secret_${key}`) }; },
  async secretDelete({ key }) { sessionStorage.removeItem(`secret_${key}`); return {}; },
  async autoBackup() { return { created: false }; },
  async listAutoBackups() { return { backups: [] }; },
  async saveDatabase() { throw new Error('Database backup works in the Android app only.'); },
  async pickBackup() { throw new Error('Restore works in the Android app only.'); },
  async validateAuto() { throw new Error('Android only'); },
  async restoreFrom() { throw new Error('Android only'); },
  async dbInfo() { return { path: 'Browser (development) — IndexedDB', size: 0 }; },
};

export const PoliceNative = registerPlugin('PoliceNative', { web });
