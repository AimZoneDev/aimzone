# AIMZONE Desktop — Windows, macOS et Linux

AIMZONE Desktop transforme la plateforme AIMZONE en application installable. Le projet utilise Electron et conserve les comptes et scores dans le dossier de données de l'application.

## Important : mode local et classement partagé

Par défaut, l'application démarre son serveur sur l'ordinateur et stocke les comptes/scores localement. Chaque ordinateur a donc sa propre base : les classements ne sont PAS partagés entre les membres Discord.

Pour avoir des comptes et un classement communs à tous les joueurs, il faut d'abord héberger le serveur AIMZONE en ligne avec HTTPS, puis renseigner son URL dans `app-config.json` avant de construire les installateurs. Exemple :

```json
{
  "serverUrl": "https://aimzone.example.com"
}
```

Ne publie pas l'application avec une URL d'exemple. Une URL publique réelle doit être configurée et testée. Les utilisateurs peuvent aussi remplacer le fichier `config.json` situé dans le dossier de données utilisateur de l'application, mais il est préférable de configurer l'URL avant de distribuer les installateurs.

## Construire les installateurs

Prérequis : Node.js 20+ (Node 22 recommandé) et npm.

```bash
npm install
```

Construire pour le système de l'ordinateur courant :

```bash
npm run dist
```

Commandes spécifiques :

```bash
npm run dist:win    # Windows : AIMZONE Setup .exe
npm run dist:mac    # macOS : image .dmg
npm run dist:linux  # Linux : AppImage
```

Les fichiers sont générés dans `release/`. Pour produire les trois systèmes de manière fiable, utilise le workflow GitHub Actions `.github/workflows/build-desktop.yml` : envoie le projet dans un dépôt GitHub, puis ouvre Actions et lance « Build AIMZONE desktop installers ». Le workflow construit chaque installateur sur le système correspondant et publie les trois artefacts à télécharger.

## Publication sur Discord

Crée un salon `#telechargement-aimzone` et ajoute les installateurs issus du workflow. Ajoute aussi une courte note sur les versions compatibles. Les fichiers d'installation macOS non signés peuvent afficher un avertissement Gatekeeper ; pour une diffusion publique régulière, il faut signer et notariser l'application avec un compte développeur Apple. Les installateurs Windows non signés peuvent également déclencher un avertissement SmartScreen.

## Développement

- `npm start` : lance l'application de bureau.
- `npm run start:server` : lance seulement le serveur web sur le port 3000.
- Les données locales sont stockées dans le dossier de données utilisateur d'AIMZONE.

Le système de classement n'est pas certifié anti-triche. Pour un classement compétitif public, il faudra renforcer la validation des résultats côté serveur.
