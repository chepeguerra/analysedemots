# Mots Étrangers

Application de bureau (Windows) qui lit un livre ou un manuscrit (**PDF, Word .docx, texte, Markdown, HTML**), repère les mots non français et produit une liste à copier-coller :

```
p. 67 : Helion → hélionn
```

Langues : anglais, allemand, suédois, espagnol, portugais, japonais, polonais (les noms propres sont gardés).
Tout se passe sur votre ordinateur : aucun fichier n'est envoyé nulle part, l'app fonctionne hors ligne.

## Utilisation

1. Déposez le fichier dans la fenêtre (ou cliquez dessus).
2. Corrigez au besoin : cliquez sur un mot ou une prononciation pour la modifier, changez la langue dans la liste déroulante (la prononciation est recalculée), `✕` supprime une ligne, `⊘` ignore le mot pour toujours.
3. **Copier la liste** (ou `Ctrl+Maj+C`) puis collez dans votre tableur / votre document, ou **Enregistrer .txt**.

Réglages à gauche : langues actives, première occurrence seulement, décalage de page, mots à ignorer (mémorisés), etc.
Une langue en italique grisé est une *langue supposée* (déduite du contexte) : à vérifier.

La prononciation est une transcription approximative « à la française » : à relire à l'oreille pour les noms propres.

## Développement

```bash
npm install
npm start        # lance l'application
npm test         # tests du moteur de détection
npm run dist     # fabrique l'installateur Windows dans dist/
```

## Compiler pour Windows avec GitHub

1. Créez un dépôt GitHub et poussez ce dossier :
   ```bash
   git init && git add . && git commit -m "Première version"
   git branch -M main
   git remote add origin https://github.com/VOTRE_NOM/mots-etrangers.git
   git push -u origin main
   ```
2. Onglet **Actions → Build Windows → Run workflow** : au bout de quelques minutes, l'installateur (`.exe`) est téléchargeable dans *Artifacts*.
3. Pour publier une version : `git tag v1.0.0 && git push --tags` — l'installateur apparaît dans *Releases*.

Windows peut afficher « SmartScreen » au premier lancement (l'application n'est pas signée) : *Informations complémentaires → Exécuter quand même*.

## Structure

| Fichier | Rôle |
|---|---|
| `main.js`, `preload.js` | processus Electron (fenêtre, fichiers, presse-papiers) |
| `src/engine.js` | moteur : détection des langues, filtrage du français, prononciation |
| `src/logo.png` | logo affiché dans l'en-tête |
| `src/app.js`, `index.html`, `styles.css` | interface |
| `src/dict-fr.txt.gz` | dictionnaire français (336 000 formes) |
| `src/vendor/` | pdf.js (Apache-2.0), embarqué pour fonctionner hors ligne |
