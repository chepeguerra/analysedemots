const { app, BrowserWindow, ipcMain, dialog, Menu, shell, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');

function createWindow() {
  const win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 980, minHeight: 640,
    backgroundColor: '#FBF6EA',
    title: 'Mots Étrangers',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  // Les liens externes s'ouvrent dans le navigateur, jamais dans l'app
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
}

ipcMain.handle('read-dict', () => fs.readFileSync(path.join(__dirname, 'src', 'dict-fr.txt.gz')));

ipcMain.handle('copy', (_e, text) => { clipboard.writeText(String(text)); return true; });

ipcMain.handle('open-file', async () => {
  const r = await dialog.showOpenDialog({
    title: 'Choisir un livre ou un manuscrit',
    properties: ['openFile'],
    filters: [{ name: 'Livres et textes', extensions: ['pdf', 'docx', 'txt', 'md', 'html', 'htm'] }, { name: 'Tous les fichiers', extensions: ['*'] }]
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const p = r.filePaths[0];
  return { name: path.basename(p), data: fs.readFileSync(p) };
});

ipcMain.handle('open-dict', async () => {
  const r = await dialog.showOpenDialog({ title: 'Ajouter des mots français', properties: ['openFile'], filters: [{ name: 'Liste de mots', extensions: ['txt', 'dic', 'csv', 'tsv'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  return fs.readFileSync(r.filePaths[0], 'utf8');
});

ipcMain.handle('save-text', async (_e, { name, text }) => {
  const r = await dialog.showSaveDialog({ title: 'Enregistrer la liste', defaultPath: name, filters: [{ name: 'Texte', extensions: ['txt'] }] });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, '﻿' + text, 'utf8'); // BOM : accents corrects dans Excel / Bloc-notes
  return r.filePath;
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
